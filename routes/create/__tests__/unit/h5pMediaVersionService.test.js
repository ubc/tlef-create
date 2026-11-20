import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, jest, test } from '@jest/globals';
import { createMediaVersionStore, mergeMemoryCardDescriptions, mediaPathIsSafe, mediaVersionSummary,
  validateMemoryMediaDocument } from '../../services/h5pMediaVersionService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const owner = '111111111111111111111111', other = '222222222222222222222222', quizId = '333333333333333333333333';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXkQAAAAASUVORK5CYII=', 'base64');
const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
const clone = value => JSON.parse(JSON.stringify(value));
function sourceDocument() {
  const image = filename => ({ path: filename, mime: 'image/png', width: 1, height: 1,
    copyright: { license: 'CC BY', author: 'Synthetic teacher' } });
  return { library: 'H5P.MemoryGame 1.3', metadata: { title: 'Teacher deck', license: 'CC BY', authors: [{ name: 'Teacher', role: 'Author' }] },
    parameters: { cards: [{ image: image('images/1.png'), imageAlt: 'Teacher first image', match: image('images/2.png'), matchAlt: 'Teacher first partner', description: 'Original first description' },
      { image: image('images/3.png'), imageAlt: 'Teacher second image', description: 'Original second description' }],
    behaviour: { useGrid: false, allowRetry: true }, lookNFeel: { themeColor: '#123456' } } };
}
async function setup() {
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'h5p-private-unit-')); roots.push(storageRoot);
  const records = [], source = sourceDocument(), sourceFiles = new Map(['images/1.png', 'images/2.png', 'images/3.png'].map(filename => [filename, Buffer.from(png)]));
  const Version = { init: jest.fn(), findOne: jest.fn(async query => clone(records.find(record => Object.entries(query).every(([key, value]) => String(record[key]) === String(value))) || null)),
    create: jest.fn(async record => { if (records.some(item => item.owner === record.owner && item.quiz === record.quiz && item.operation === record.operation)) throw Object.assign(new Error('duplicate'), { code: 11000 });
      const saved = { ...clone(record), createdAt: '2026-10-14T00:00:00Z' }; records.push(saved); return clone(saved); }) };
  const readContent = jest.fn(async (_contentId, actor) => { if (actor !== owner) throw new Error('wrong owner'); return clone(source); });
  const readAsset = jest.fn(async (_contentId, filename, actor) => { if (actor !== owner) throw new Error('wrong owner'); const bytes = sourceFiles.get(filename); if (!bytes) throw new Error('missing source file'); return Buffer.from(bytes); });
  const store = createMediaVersionStore({ Version, storageRoot, readContent, readAsset, ownedQuiz: async (actor, id) => [owner, other].includes(actor) && id === quizId });
  const pin = requestId => store.pinMediaTemplate({ owner, quizId, contentId: 'owned-content', requestId: requestId || 'pin-1' });
  return { store, records, source, sourceFiles, readContent, readAsset, pin, storageRoot, Version };
}
test('pins native media into a private immutable version and exposes no raw paths in its summary', async () => {
  const state = await setup(), version = await state.pin();
  expect(version.kind).toBe('template'); expect(version.assets).toHaveLength(3); expect(version.cards).toHaveLength(2);
  expect(version.parameters.cards[0].image).toEqual(state.source.parameters.cards[0].image);
  expect(version.parameters.behaviour.useGrid).toBe(false); expect(version.metadata.authors).toEqual(state.source.metadata.authors);
  expect(mediaVersionSummary(version)).toEqual({ id: version.id, title: 'Teacher deck', library: 'H5P.MemoryGame 1.3', cardCount: 2, createdAt: '2026-10-14T00:00:00Z', sourceTitle: 'Teacher deck' });
  expect(await fs.readdir(path.join(state.storageRoot, version.id))).toEqual([version.assets[0].storageFile]);
  for (const asset of version.assets) expect(version.files.get(asset.path)).toEqual(png);
});
test('source changes/deletion and pin replay preserve the first fixed parameters and bytes without reading source again', async () => {
  const state = await setup(), first = await state.pin(); state.source.parameters.cards[0].description = 'Changed source'; state.sourceFiles.clear(); state.readContent.mockRejectedValue(new Error('deleted'));
  const replay = await state.pin(), historical = await state.store.resolveMediaTemplate(first.id, { owner, quizId });
  expect(replay.id).toBe(first.id); expect(historical.parameters.cards[0].description).toBe('Original first description');
  expect(historical.files.get('images/1.png')).toEqual(png); expect(state.readContent).toHaveBeenCalledTimes(1); expect(state.Version.create).toHaveBeenCalledTimes(1);
});
test('other owner and another Learning Object cannot resolve a pinned reference', async () => {
  const state = await setup(), first = await state.pin();
  await expect(state.store.resolveMediaActivityVersion(first.id, { owner: other, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
  await expect(state.store.resolveMediaTemplate(first.id, { owner, quizId: '444444444444444444444444' })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
});
test('result changes only descriptions and title, retaining IDs, native associations, settings and licenses', async () => {
  const state = await setup(), first = await state.pin(), patches = first.cards.map((card, index) => ({ cardId: card.id, description: `Source-supported description ${index + 1}.` }));
  const result = await state.store.createMediaActivityVersion({ owner, quizId, templateVersionId: first.id, requestId: 'generate-1', title: 'Revised source activity', patches });
  const expected = clone(first.parameters); expected.cards.forEach((card, index) => { card.description = patches[index].description; });
  expect(result.parameters).toEqual(expected); expect(result.cards.map(card => card.id)).toEqual(first.cards.map(card => card.id));
  expect(result.assets).toEqual(first.assets); expect(result.templateVersionId).toBe(first.id);
  expect(result.metadata).toEqual({ ...first.metadata, title: 'Revised source activity' });
  await expect(state.store.resolveMediaTemplate(result.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
  expect((await state.store.resolveMediaActivityVersion(first.id, { owner, quizId })).kind).toBe('template');
});
test('replayed result operation returns the same immutable version; changed inputs with same request are refused', async () => {
  const state = await setup(), template = await state.pin(), input = { owner, quizId, templateVersionId: template.id, requestId: 'result-1', title: 'New title', patches: template.cards.map(card => ({ cardId: card.id, description: 'Grounded note.' })) };
  const first = await state.store.createMediaActivityVersion(input), second = await state.store.createMediaActivityVersion(input);
  expect(second.id).toBe(first.id); expect(state.records).toHaveLength(2);
  await expect(state.store.createMediaActivityVersion({ ...input, title: 'Changed request' })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
});
test.each(['file', 'parameters', 'manifest'])('tampered %s is refused before materialization', async kind => {
  const state = await setup(), first = await state.pin();
  if (kind === 'file') await fs.writeFile(path.join(state.storageRoot, first.id, first.assets[0].storageFile), Buffer.alloc(png.length));
  else if (kind === 'parameters') state.records[0].parameters.cards[0].image.path = 'images/other.png';
  else state.records[0].assets.pop();
  await expect(state.store.resolveMediaActivityVersion(first.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' });
});
test('a symlink replacing a private file is refused even when its target contains the expected bytes', async () => {
  const state = await setup(), first = await state.pin(), filename = path.join(state.storageRoot, first.id, first.assets[0].storageFile), outside = path.join(state.storageRoot, 'other-file');
  await fs.writeFile(outside, png); await fs.unlink(filename); await fs.symlink(outside, filename);
  await expect(state.store.resolveMediaActivityVersion(first.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' });
});
test.each(['https://example.test/image.png', '../tmp/a.png', '/images/a.png', 'images/../a.png', 'images//a.png'])('unsafe source path %s is refused without source-file reads', async filename => {
  const state = await setup(); state.source.parameters.cards[0].image.path = filename;
  await expect(state.pin()).rejects.toBeDefined(); expect(state.readAsset).not.toHaveBeenCalled(); expect(state.records).toHaveLength(0);
});
test('a fake image containing executable HTML is refused without creating a version', async () => {
  const state = await setup(); state.sourceFiles.set('images/1.png', Buffer.from('<script>private-data()</script>'));
  await expect(state.pin()).rejects.toMatchObject({ code: 'H5P_MEDIA_FILE_TYPE' }); expect(state.records).toHaveLength(0);
});
test('unsupported fields and missing real images are not silently dropped from saved templates', () => {
  const libraries = getStudioCatalog().libraries, extra = sourceDocument(); extra.parameters.unknownMediaFeature = true;
  expect(() => validateMemoryMediaDocument(extra, libraries)).toThrow('cannot be preserved');
  const missing = sourceDocument(); delete missing.parameters.cards[0].image;
  expect(() => validateMemoryMediaDocument(missing, libraries)).toThrow();
});
test('preserves known native runtime instructions and empty optional media defaults across private pin and result copies', async () => {
  const state = await setup();
  state.source.parameters.l10n = { labelInstructions: 'Keep these teacher instructions.' };
  state.source.parameters.lookNFeel.themeColor = null;
  for (const card of state.source.parameters.cards) { card.audio = []; card.matchAudio = []; }
  const first = await state.pin();
  expect(first.parameters.l10n.labelInstructions).toBe('Keep these teacher instructions.');
  expect(first.parameters.lookNFeel.themeColor).toBeNull();
  expect(first.parameters.cards[0]).toMatchObject({ audio: [], matchAudio: [] });
  const result = await state.store.createMediaActivityVersion({ owner, quizId, templateVersionId: first.id,
    requestId: 'preserve-defaults', title: 'Revised descriptions', patches: first.cards.map(card => ({ cardId: card.id, description: 'Grounded note.' })) });
  expect(result.parameters.l10n).toEqual(first.parameters.l10n);
  expect(result.parameters.lookNFeel).toEqual(first.parameters.lookNFeel);
  expect(result.parameters.cards[1]).toMatchObject({ audio: [], matchAudio: [] });
  expect((await state.store.resolveMediaActivityVersion(result.id, { owner, quizId })).parameters).toEqual(result.parameters);
});
test.each(['<script>unsafe()</script>', '字'.repeat(5001)])('refuses unsafe or oversized native instruction placeholders', text => {
  const document = sourceDocument(); document.parameters.l10n = { labelInstructions: text };
  expect(() => validateMemoryMediaDocument(document, getStudioCatalog().libraries)).toThrow();
});
test.each(['unknown-id', 'duplicate', 'path', 'too-long', 'html', 'url'])('invalid %s card patch cannot replace media or native fields', type => {
  const source = sourceDocument(), cards = [{ id: 'first' }, { id: 'second' }], patches = [{ cardId: 'first', description: 'One.' }, { cardId: 'second', description: 'Two.' }];
  if (type === 'unknown-id') patches[0].cardId = 'other';
  if (type === 'duplicate') patches[1].cardId = 'first';
  if (type === 'path') patches[0].image = { path: 'bad.png' };
  if (type === 'too-long') patches[0].description = 'x'.repeat(151);
  if (type === 'html') patches[0].description = '<b>One</b>';
  if (type === 'url') patches[0].description = 'https://example.test/';
  expect(() => mergeMemoryCardDescriptions(source.parameters, cards, patches)).toThrow();
  expect(source.parameters.cards[0].description).toBe('Original first description');
});
test('path check accepts local saved filenames only', () => {
  expect(mediaPathIsSafe('images/teacher-1.png')).toBe(true); expect(mediaPathIsSafe('images/./teacher.png')).toBe(false);
});
