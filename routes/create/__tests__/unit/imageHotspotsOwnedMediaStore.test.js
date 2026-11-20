import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { imageHotspotsOwnedFixture } from '../fixtures/imageHotspotsOwnedFixture.js';
import { stripImageHotspotsProtectedComparison } from '../../services/ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';

const actualStore = await import('../../services/h5pMediaVersionService.js');
let activeStore;
const scopedResolve = jest.fn((id, scope) => activeStore.resolveMediaActivityVersion(id, scope));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: scopedResolve }));
const { imageHotspotsStoreFixture, owner, quizId, secondQuizId, clone } = await import('../fixtures/imageHotspotsGenerationFixture.js');
const { materializeMediaQuestions, getMaterializedMediaQuestion } = await import('../../services/h5pMediaMaterialization.js');
const { convertImageHotspotsToH5P } = await import('../../services/h5pTypeAdapters/imageHotspotsAdapter.js');
const fixtures = [], hash = value => createHash('sha256').update(value).digest('hex');
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); activeStore = undefined; jest.clearAllMocks(); });
async function fixture() { const f = await imageHotspotsStoreFixture(); fixtures.push(f); activeStore = f.privateStore; return f; }
const patches = template => template.slots.map(slot => ({ slotId: slot.id, text: slot.kind === 'header' ? `Source reading ${slot.path[1] + 1}`
  : `Source-grounded energy reading ${slot.path[1] + 1}.\n阅读课程材料。` }));
const typedPin = (f, type) => f.pin({ type, contentId: type === 'memory-game' ? 'teacher-memory' : 'teacher-agamotto', requestId: `pin-cross-${type}` });

describe('Image Hotspots typed private storage with actual Mongoose and licensed PNG files', () => {
  test('pin and hydration retain exact coordinates zero, slot paths/IDs, child UUIDs and full metadata/file licenses', async () => {
    const f = await fixture(), base = await f.pin();
    expect(base.library).toBe('H5P.ImageHotspots 1.10'); expect(base.kind).toBe('template');
    expect(base.parameters).toEqual(f.source.parameters); expect(base.metadata).toEqual(f.source.metadata);
    expect(base.parameters.hotspots[1].position).toEqual({ x: 0, y: 0, legacyPositioning: false });
    expect(base.slots.map(slot => slot.kind)).toEqual(['header', 'body', 'header', 'body']);
    expect(base.slots.map(slot => slot.path)).toEqual([['hotspots', 0, 'header'], ['hotspots', 0, 'content', 0, 'params', 'text'],
      ['hotspots', 1, 'header'], ['hotspots', 1, 'content', 0, 'params', 'text']]);
    expect(new Set(base.slots.map(slot => slot.id)).size).toBe(4); expect(base.cards).toEqual([]);
    const hydrated = H5PMediaVersion.hydrate(f.versions[0]); await hydrated.validate();
    expect(hydrated.toJSON().slots).toEqual(base.slots); expect(base.slots.every(slot => !Object.hasOwn(slot, '_id'))).toBe(true);
    const resolved = await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId });
    expect(resolved.parameters).toEqual(f.source.parameters); expect(resolved.slots).toEqual(base.slots); expect(resolved.assets).toHaveLength(2);
    for (const asset of resolved.assets) {
      expect(asset.sha256).toBe(hash(f.files.get(asset.path))); expect(asset.mime).toBe('image/png');
      expect(asset.storageFile).toBe(`${asset.sha256}.bin`); expect(resolved.files.get(asset.path)).toEqual(f.files.get(asset.path));
      expect(await fs.readFile(path.join(f.storageRoot, base.id, asset.storageFile))).toEqual(f.files.get(asset.path));
    }
    expect(base.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', licenseExtras: 'Retain complete teacher attribution',
      authors: expect.any(Array), changes: expect.any(Array) });
    expect(base.parameters.image.copyright).toEqual(f.source.parameters.image.copyright);
    expect(base.parameters.hotspots[0].content[1]).toEqual(f.source.parameters.hotspots[0].content[1]);
    const summary = actualStore.mediaVersionSummary(base);
    expect(summary).toMatchObject({ library: base.library, slotCount: 4, hotspotCount: 2, imageCount: 2, cardCount: 0 });
    for (const forbidden of ['parameters', 'slots', 'assets', 'digest', 'files']) expect(summary).not.toHaveProperty(forbidden);
    expect(JSON.stringify(summary)).not.toMatch(/images\/|storageFile/);
  });

  test('actual Lumi optional metadata fields are omitted like persisted JSON while full populated root and child licenses survive pin', async () => {
    const f = await fixture(), raw = clone(f.source);
    raw.metadata = new ContentMetadata(raw.metadata);
    raw.parameters.hotspots.forEach(hotspot => hotspot.content.forEach(child => { child.metadata = new ContentMetadata(child.metadata); }));
    expect(Object.values(raw.metadata)).toContain(undefined);
    const expected = clone(raw); f.readContent.mockResolvedValue(raw);
    const base = await f.pin();
    expect(base.metadata).toEqual(expected.metadata); expect(base.parameters).toEqual(expected.parameters);
    expect(base.parameters.hotspots[0].content[1].metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', authors: expected.metadata.authors });
    expect(base.assets).toHaveLength(2); expect(f.readAsset).toHaveBeenCalledTimes(2);
  });

  test('mutable source edit/deletion and pin replay preserve the original private baseline without rereading media', async () => {
    const f = await fixture(), base = await f.pin(), original = clone(base.parameters);
    f.source.parameters.hotspots.reverse(); f.source.parameters.hotspots[0].position.x = 42; f.files.clear(); f.sources.delete('teacher-hotspots');
    expect((await f.pin()).id).toBe(base.id);
    expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(original);
    expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.readAsset).toHaveBeenCalledTimes(2); expect(f.versions).toHaveLength(1);
  });

  test('exact text patches create one private result preserving settings, order, child associations, images and licenses; replay creates nothing', async () => {
    const f = await fixture(), base = await f.pin();
    const input = { owner, quizId, templateVersionId: base.id, requestId: 'hotspots-text-result', title: 'Source reading resource', patches: patches(base) };
    const result = await f.privateStore.createMediaActivityVersion(input);
    expect(result.kind).toBe('activity'); expect(result.templateVersionId).toBe(base.id); expect(result.library).toBe(base.library);
    expect(result.slots.map(slot => slot.id)).toEqual(base.slots.map(slot => slot.id)); expect(result.slots.map(slot => slot.text)).toEqual(input.patches.map(patch => patch.text));
    expect(result.parameters.hotspots[1].position).toEqual(base.parameters.hotspots[1].position);
    expect(stripImageHotspotsProtectedComparison(result.parameters)).toEqual(stripImageHotspotsProtectedComparison(base.parameters));
    expect(result.metadata).toEqual({ ...base.metadata, title: input.title }); expect(result.assets).toEqual(base.assets);
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.files.get(asset.path));
    expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
    expect((await f.privateStore.createMediaActivityVersion(input)).id).toBe(result.id); expect(f.versions).toHaveLength(2);
    await expect(f.privateStore.createMediaActivityVersion({ ...input, title: 'Changed client intent' })).rejects.toMatchObject({ status: 409 });
    await expect(f.privateStore.resolveMediaTemplate(result.id, { owner, quizId })).rejects.toMatchObject({ status: 404 });
  });

  test('unchanged HTML and cleared optional headers preserve every required body and all native protection fields', async () => {
    const f = await fixture(), base = await f.pin(), unchanged = base.slots.map(slot => ({ slotId: slot.id, text: slot.text }));
    const noOp = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'hotspots-html-no-op', title: 'Unchanged reading', patches: unchanged });
    expect(noOp.parameters).toEqual(base.parameters);
    unchanged[0].text = ''; unchanged[1].text = 'Source energy & sugar.\n阅读课程材料。';
    const changed = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'hotspots-clear-header', title: 'Changed reading', patches: unchanged });
    expect(changed.parameters.hotspots[0]).not.toHaveProperty('header');
    expect(changed.parameters.hotspots[0].content[0].params.text).toBe('<p>Source energy &amp; sugar.<br>阅读课程材料。</p>');
    expect(changed.parameters.hotspots[1].content[0].params.text).toBe(base.parameters.hotspots[1].content[0].params.text);
    expect(stripImageHotspotsProtectedComparison(changed.parameters)).toEqual(stripImageHotspotsProtectedComparison(base.parameters));
  });

  test.each(['uploaded-icon', 'no-text', '21-hotspots', '41-texts', 'video', 'unknown-field'])('%s source is refused before copying any PNG files', async unsupported => {
    const f = await fixture();
    if (unsupported === 'uploaded-icon') { f.source.parameters.iconType = 'image'; f.source.parameters.iconImage = clone(f.source.parameters.image); }
    if (unsupported === 'no-text') f.source.parameters.hotspots[1].content = [clone(f.source.parameters.hotspots[0].content[1])];
    if (unsupported === '21-hotspots') f.source.parameters = imageHotspotsOwnedFixture(21).source.parameters;
    if (unsupported === '41-texts') { f.source.parameters = imageHotspotsOwnedFixture(2, 20).source.parameters;
      f.source.parameters.hotspots[0].content.unshift(clone(imageHotspotsOwnedFixture(3).source.parameters.hotspots[2].content[0])); }
    if (unsupported === 'video') f.source.parameters.hotspots[1].content.push({ library: 'H5P.Video 1.6', params: {} });
    if (unsupported === 'unknown-field') f.source.parameters.inventedNativeSetting = true;
    await expect(f.pin()).rejects.toMatchObject({ status: 400 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test.each(['missing-body', 'blank-body', 'foreign-slot', 'protected-path'])('%s result cannot modify an admitted source', async invalid => {
    const f = await fixture(), base = await f.pin(), textPatches = patches(base);
    if (invalid === 'missing-body') textPatches.splice(1, 1);
    if (invalid === 'blank-body') textPatches[1].text = ' ';
    if (invalid === 'foreign-slot') textPatches[1].slotId = 'foreign-slot';
    if (invalid === 'protected-path') textPatches[1].path = ['image', 'path'];
    await expect(f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'invalid-patch-request', title: 'Source task', patches: textPatches })).rejects.toMatchObject({ status: 400 });
    expect(f.versions).toHaveLength(1); expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
  });

  test.each(['memory-game', 'agamotto'])('%s cannot be pinned as Hotspots, and Hotspots cannot be pinned as that type before byte reads', async type => {
    const f = await fixture();
    await expect(f.pin({ contentId: type === 'memory-game' ? 'teacher-memory' : 'teacher-agamotto' })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    await expect(f.pin({ type })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test.each([{ owner: '222222222222222222222222', quizId }, { owner, quizId: secondQuizId }])('foreign scope %j cannot resolve or patch private files', async scope => {
    const f = await fixture(), base = await f.pin();
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, scope)).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    await expect(f.privateStore.createMediaActivityVersion({ ...scope, templateVersionId: base.id, requestId: 'foreign-patch',
      title: 'Foreign source task', patches: patches(base) })).rejects.toMatchObject({ status: 404 });
    expect(f.versions).toHaveLength(1); expect(f.readAsset).toHaveBeenCalledTimes(2);
  });

  test.each(['coordinates', 'slot-path', 'metadata', 'bytes'])('private %s tampering is detected before trusting the reference', async field => {
    const f = await fixture(), base = await f.pin(), record = f.versions[0];
    if (field === 'coordinates') record.parameters.hotspots[1].position.x = 20;
    if (field === 'slot-path') record.slots[1].path = ['image', 'path'];
    if (field === 'metadata') record.metadata.licenseVersion = '3.0';
    if (field === 'bytes') await fs.writeFile(path.join(f.storageRoot, base.id, base.assets[0].storageFile), Buffer.alloc(base.assets[0].bytes));
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
  });

  test('actual WeakMap hydration permits only scoped server identity and exports the exact private PNG bytes', async () => {
    const f = await fixture(), base = await f.pin(), raw = { _id: '666666666666666666666666', type: 'image-hotspots',
      questionText: 'Read source notes.', content: { nativeActivityVersionId: base.id }, nativeParams: base.parameters };
    expect(() => convertImageHotspotsToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] });
    const stored = output.quiz.questions[0], runnable = convertImageHotspotsToH5P(stored);
    expect(scopedResolve).toHaveBeenCalledWith(base.id, { owner, quizId }); expect(runnable.library).toBe(base.library);
    expect(runnable.metadata).toEqual(base.metadata); expect(runnable.params.hotspots[1].position).toEqual(base.parameters.hotspots[1].position);
    expect(runnable.params.image.path).toBe(`media/${base.id}/${base.parameters.image.path}`);
    expect(runnable.params.hotspots[0].content[1].params.file.path).toBe(`media/${base.id}/${base.parameters.hotspots[0].content[1].params.file.path}`);
    for (const asset of output.assets) expect(asset.bytes).toEqual(f.files.get(asset.sourcePath));
    runnable.params.hotspots[1].position.x = 50;
    expect(getMaterializedMediaQuestion(stored).params.hotspots[1].position.x).toBe(0);
    expect(() => convertImageHotspotsToH5P({ ...stored })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });

  test.each(['memory-game', 'agamotto'])('a Hotspots private reference cannot masquerade as %s in the WeakMap', async type => {
    const f = await fixture(), base = await f.pin();
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type,
      content: { nativeActivityVersionId: base.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });

  test.each(['memory-game', 'agamotto'])('actual trusted %s version cannot hydrate a Hotspots reference', async type => {
    const f = await fixture(), wrong = await typedPin(f, type);
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type: 'image-hotspots',
      content: { nativeActivityVersionId: wrong.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });
});
