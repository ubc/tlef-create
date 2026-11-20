import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { createMediaVersionStore, mediaVersionSummary } from '../../services/h5pMediaVersionService.js';
import { extractAgamottoSlots, stripAgamottoProtectedComparison } from '../../services/ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

const owner = '111111111111111111111111', otherOwner = '222222222222222222222222';
const quizId = '333333333333333333333333', otherQuiz = '444444444444444444444444', secondQuiz = '555555555555555555555555';
const hash = value => createHash('sha256').update(value).digest('hex');
const clone = value => structuredClone(value);
const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
function matches(record, filter) { return Object.entries(filter).every(([key, value]) => String(record[key]) === String(value)); }
async function fixture() {
  const teacher = agamottoOwnedFixture('alpha', 3), files = new Map([...teacher.images].map(([filename, bytes]) => [filename, Buffer.from(bytes)]));
  const source = { library: teacher.library, parameters: clone(teacher.params), metadata: { ...clone(teacher.metadata), title: teacher.title } };
  const memory = { library: 'H5P.MemoryGame 1.3', parameters: { cards: [1, 2].map(index => ({
    image: { path: `images/view-${index}.png`, mime: 'image/png', width: 128, height: 128 }, imageAlt: `Teacher ${index}`, description: 'Teacher note' })) },
    metadata: { title: 'Teacher Memory', license: 'CC BY' } };
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'agamotto-owned-store-')); roots.push(storageRoot);
  const records = [];
  const Model = { init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => { const record = records.find(row => matches(row, filter)); return record ? H5PMediaVersion.hydrate(record) : null; }),
    create: jest.fn(async value => {
      if (records.some(row => matches(row, { owner: value.owner, quiz: value.quiz, operation: value.operation })))
        throw Object.assign(new Error('Duplicate'), { code: 11000 });
      // Real schema casting/validation/serialization; storage is deliberately
      // an isolated in-process collection so no MongoDB connection is needed.
      const model = new H5PMediaVersion(value); await model.validate();
      model.createdAt = new Date('2026-10-14T00:00:00.000Z'); model.updatedAt = model.createdAt;
      const record = model.toObject(); records.push(record); return H5PMediaVersion.hydrate(record);
    }) };
  const readContent = jest.fn(async (id, actor) => {
    if (actor !== owner || !['teacher-agamotto', 'teacher-memory'].includes(id)) throw Object.assign(new Error('Not owned'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    return clone(id === 'teacher-agamotto' ? source : memory);
  });
  const readAsset = jest.fn(async (_id, filename, actor) => {
    if (actor !== owner || !files.has(filename)) throw new Error('Only this test teacher\'s listed PNG files may be read.');
    return Buffer.from(files.get(filename));
  });
  const store = createMediaVersionStore({ Version: Model, storageRoot, readContent, readAsset,
    ownedQuiz: async (actor, id) => actor === owner && [quizId, secondQuiz].includes(id) || actor === otherOwner && id === otherQuiz });
  const pin = (change = {}) => store.pinMediaTemplate({ owner, quizId, contentId: 'teacher-agamotto', requestId: 'pin-agamotto-1', type: 'agamotto', ...change });
  return { teacher, source, memory, files, storageRoot, records, Model, readContent, readAsset, store, pin };
}

describe('Agamotto typed policy with the actual owned-media store and Mongoose schema', () => {
  test('pin, hydrate and resolve retain exact slot IDs, media bytes, native settings and complete title/child/asset licenses', async () => {
    const f = await fixture(), version = await f.pin();
    expect(version.library).toBe('H5P.Agamotto 1.6'); expect(version.kind).toBe('template');
    expect(version.parameters).toEqual(f.source.parameters); expect(version.metadata).toEqual(f.source.metadata);
    expect(version.slots).toHaveLength(7); expect(new Set(version.slots.map(slot => slot.id)).size).toBe(7);
    expect(version.slots.map(slot => slot.kind)).toEqual(['title', 'label', 'description', 'label', 'description', 'label', 'description']);
    expect(version.slots[2].path).toEqual(['items', 0, 'description']); expect(version.slots.every(slot => !Object.hasOwn(slot, '_id'))).toBe(true);
    expect(version.cards).toEqual([]); expect(version.assets).toHaveLength(3);
    const restored = H5PMediaVersion.hydrate(f.records[0]); await restored.validate();
    expect(restored.toJSON().slots).toEqual(version.slots);
    const resolved = await f.store.resolveMediaTemplate(version.id, { owner, quizId });
    expect(resolved.slots).toEqual(version.slots); expect(resolved.parameters).toEqual(f.source.parameters);
    for (const asset of resolved.assets) {
      expect(asset.sha256).toBe(hash(f.teacher.images.get(asset.path))); expect(asset.storageFile).toBe(`${asset.sha256}.bin`);
      expect(resolved.files.get(asset.path)).toEqual(f.teacher.images.get(asset.path));
      expect(await fs.readFile(path.join(f.storageRoot, version.id, asset.storageFile))).toEqual(f.teacher.images.get(asset.path));
    }
    const summary = mediaVersionSummary(version);
    expect(summary).toMatchObject({ title: f.teacher.title, library: f.teacher.library, slotCount: 7, imageCount: 3, cardCount: 0 });
    expect(summary).not.toHaveProperty('parameters'); expect(summary).not.toHaveProperty('slots'); expect(summary).not.toHaveProperty('assets');
    expect(JSON.stringify(summary)).not.toContain('images/'); expect(JSON.stringify(summary)).not.toContain('storageFile');
  });
  test('source edit/delete and same pin request replay cannot mutate the immutable baseline or reread source bytes', async () => {
    const f = await fixture(), first = await f.pin(), original = clone(first.parameters);
    f.source.parameters.items.reverse(); f.source.parameters.title = 'A changed mutable source'; f.files.clear();
    f.readContent.mockRejectedValue(new Error('Teacher source deleted'));
    const replay = await f.pin(); const resolved = await f.store.resolveMediaTemplate(first.id, { owner, quizId });
    expect(replay.id).toBe(first.id); expect(replay.digest).toBe(first.digest); expect(resolved.parameters).toEqual(original); expect(resolved.slots).toEqual(first.slots);
    expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.readAsset).toHaveBeenCalledTimes(3); expect(f.Model.create).toHaveBeenCalledTimes(1);
  });
  test('text result updates its slot inventory and allowed title while keeping exact base/media/UUIDs/settings/licenses; replay does not create again', async () => {
    const f = await fixture(), base = await f.pin(), original = clone(base.parameters);
    const patches = base.slots.map(slot => ({ slotId: slot.id, text: slot.kind === 'title' ? 'Course reading notes'
      : slot.kind === 'label' ? `Reading ${slot.path[1] + 1}` : `Source note ${slot.path[1] + 1}: energy drives motion.\n请阅读课程材料。` }));
    const input = { owner, quizId, templateVersionId: base.id, requestId: 'result-agamotto-1', title: 'Source-grounded reading', patches };
    const result = await f.store.createMediaActivityVersion(input);
    expect(result.templateVersionId).toBe(base.id); expect(result.kind).toBe('activity'); expect(result.title).toBe(input.title);
    expect(result.metadata).toEqual({ ...base.metadata, title: input.title }); expect(result.assets).toEqual(base.assets);
    expect(result.slots.map(slot => slot.id)).toEqual(base.slots.map(slot => slot.id)); expect(result.slots.map(slot => slot.text)).toEqual(patches.map(patch => patch.text));
    expect(stripAgamottoProtectedComparison(result.parameters)).toEqual(stripAgamottoProtectedComparison(base.parameters));
    expect(result.parameters.items.map(item => item.image)).toEqual(base.parameters.items.map(item => item.image));
    expect((await f.store.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(original);
    expect((await f.store.resolveMediaActivityVersion(result.id, { owner, quizId })).slots).toEqual(result.slots);
    const replay = await f.store.createMediaActivityVersion(input);
    expect(replay.id).toBe(result.id); expect(replay.digest).toBe(result.digest); expect(f.Model.create).toHaveBeenCalledTimes(2);
    await expect(f.store.createMediaActivityVersion({ ...input, title: 'Changed intent' })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT', status: 409 });
    await expect(f.store.resolveMediaTemplate(result.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
  });
  test('cross-owner/quiz resolution is denied before exposing any bytes or applying text changes', async () => {
    const f = await fixture(), version = await f.pin();
    for (const scope of [{ owner: otherOwner, quizId: otherQuiz }, { owner, quizId: secondQuiz }]) {
      await expect(f.store.resolveMediaActivityVersion(version.id, scope)).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
      await expect(f.store.createMediaActivityVersion({ ...scope, templateVersionId: version.id, requestId: 'foreign-result', title: 'Foreign task',
        patches: version.slots.map(slot => ({ slotId: slot.id, text: '' })) })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    }
    expect(f.records).toHaveLength(1); expect(f.readAsset).toHaveBeenCalledTimes(3);
  });
  test.each(['memory-as-agamotto', 'agamotto-as-memory'])('wrong type %s is rejected before asset reads or private writes', async kind => {
    const f = await fixture();
    const input = kind === 'memory-as-agamotto' ? { contentId: 'teacher-memory', type: 'agamotto' } : { contentId: 'teacher-agamotto', type: 'memory-game' };
    await expect(f.pin(input)).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.records).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });
  test('private byte or slot tampering fails closed without rematerializing a trusted reference', async () => {
    const f = await fixture(), first = await f.pin();
    f.records[0].slots[1].path = ['items', 0, 'image', 'params', 'alt'];
    await expect(f.store.resolveMediaTemplate(first.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    f.records[0].slots[1].path = ['items', 0, 'labelText'];
    const filename = path.join(f.storageRoot, first.id, first.assets[0].storageFile); await fs.writeFile(filename, Buffer.alloc(first.assets[0].bytes));
    await expect(f.store.resolveMediaTemplate(first.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    expect(f.records).toHaveLength(1);
  });
  test('slot inventory uses one normal/native bounded representation; source root heading and document title remain distinct', async () => {
    const f = await fixture(); delete f.source.metadata.title;
    const version = await f.pin();
    expect(version.title).toBe('Agamotto'); expect(version.metadata).toEqual(f.source.metadata);
    expect(version.slots[0].text).toBe(f.source.parameters.title);
    let index = 0; expect(extractAgamottoSlots(version.parameters, { idFactory: () => version.slots[index++].id })).toEqual(version.slots);
  });
});
