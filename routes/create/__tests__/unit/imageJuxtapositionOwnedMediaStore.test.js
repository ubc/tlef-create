import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { stripImageJuxtapositionProtectedComparison } from '../../services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';

const actualStore = await import('../../services/h5pMediaVersionService.js');
let activeStore;
const scopedResolve = jest.fn((id, scope) => activeStore.resolveMediaActivityVersion(id, scope));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: scopedResolve }));
const { imageJuxtapositionStoreFixture, owner, quizId, secondQuizId, clone } = await import('../fixtures/imageJuxtapositionGenerationFixture.js');
const { materializeMediaQuestions, getMaterializedMediaQuestion } = await import('../../services/h5pMediaMaterialization.js');
const { convertImageJuxtapositionToH5P } = await import('../../services/h5pTypeAdapters/imageJuxtapositionAdapter.js');
const fixtures = [], hash = value => createHash('sha256').update(value).digest('hex');
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); activeStore = undefined; jest.clearAllMocks(); });
async function fixture(options) { const f = await imageJuxtapositionStoreFixture(options); fixtures.push(f); activeStore = f.privateStore; return f; }
const patches = template => [{ slotId: template.slots[0].id, text: 'Source energy & sugar.\n阅读课程材料。' }];
const typedPin = (f, type) => f.pinOther(type);

describe('Image Juxtaposition typed private storage with actual Mongoose and licensed PNG files', () => {
  test('pin and hydration retain slider start zero, slot paths/IDs, child UUIDs and full metadata/file licenses', async () => {
    const f = await fixture(), base = await f.pin();
    expect(base.library).toBe('H5P.ImageJuxtaposition 1.5'); expect(base.kind).toBe('template');
    expect(base.parameters).toEqual(f.source.parameters); expect(base.metadata).toEqual(f.source.metadata);
    expect(base.parameters.behavior).toEqual({ startingPosition: 0, sliderOrientation: 'vertical', sliderColor: '#123456' });
    expect(base.parameters.a11y).not.toHaveProperty('Dummy');
    expect(base.slots.map(slot => slot.kind)).toEqual(['description']);
    expect(base.slots.map(slot => slot.path)).toEqual([['taskDescription']]);
    expect(new Set(base.slots.map(slot => slot.id)).size).toBe(1); expect(base.cards).toEqual([]);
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
    expect(base.parameters.imageBefore.imageBefore.params.file.copyright).toEqual(f.source.parameters.imageBefore.imageBefore.params.file.copyright);
    expect(base.parameters.imageBefore).toEqual(f.source.parameters.imageBefore); expect(base.parameters.imageAfter).toEqual(f.source.parameters.imageAfter);
    const summary = actualStore.mediaVersionSummary(base);
    expect(summary).toMatchObject({ library: base.library, slotCount: 1, imageCount: 2, cardCount: 0 });
    for (const forbidden of ['parameters', 'slots', 'assets', 'digest', 'files']) expect(summary).not.toHaveProperty(forbidden);
    expect(JSON.stringify(summary)).not.toMatch(/images\/|storageFile/);
  });

  test('actual Lumi optional metadata fields are omitted like persisted JSON while full populated root and child licenses survive pin', async () => {
    const f = await fixture(), raw = clone(f.source);
    raw.metadata = new ContentMetadata(raw.metadata);
    for (const child of [raw.parameters.imageBefore.imageBefore, raw.parameters.imageAfter.imageAfter]) child.metadata = new ContentMetadata(child.metadata);
    expect(Object.values(raw.metadata)).toContain(undefined);
    const expected = clone(raw); f.readContent.mockResolvedValue(raw);
    const base = await f.pin();
    expect(base.metadata).toEqual(expected.metadata); expect(base.parameters).toEqual(expected.parameters);
    expect(base.parameters.imageAfter.imageAfter.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', authors: expected.metadata.authors });
    expect(base.assets).toHaveLength(2); expect(f.readAsset).toHaveBeenCalledTimes(2);
  });

  test('mutable source edit/deletion and pin replay preserve the original private baseline without rereading media', async () => {
    const f = await fixture(), base = await f.pin(), original = clone(base.parameters);
    [f.source.parameters.imageBefore, f.source.parameters.imageAfter] = [f.source.parameters.imageAfter, f.source.parameters.imageBefore]; f.source.parameters.behavior.startingPosition = 50; f.files.clear(); f.sources.delete('teacher-juxtaposition');
    expect((await f.pin()).id).toBe(base.id);
    expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(original);
    expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.readAsset).toHaveBeenCalledTimes(2); expect(f.versions).toHaveLength(1);
  });

  test('exact text patches create one private result preserving settings, order, child associations, images and licenses; replay creates nothing', async () => {
    const f = await fixture(), base = await f.pin();
    const input = { owner, quizId, templateVersionId: base.id, requestId: 'juxtaposition-text-result', title: 'Source reading resource', patches: patches(base) };
    const result = await f.privateStore.createMediaActivityVersion(input);
    expect(result.kind).toBe('activity'); expect(result.templateVersionId).toBe(base.id); expect(result.library).toBe(base.library);
    expect(result.slots.map(slot => slot.id)).toEqual(base.slots.map(slot => slot.id)); expect(result.slots.map(slot => slot.text)).toEqual(input.patches.map(patch => patch.text));
    expect(result.parameters.behavior).toEqual(base.parameters.behavior);
    expect(stripImageJuxtapositionProtectedComparison(result.parameters)).toEqual(stripImageJuxtapositionProtectedComparison(base.parameters));
    expect(result.metadata).toEqual({ ...base.metadata, title: input.title }); expect(result.assets).toEqual(base.assets);
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.files.get(asset.path));
    expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
    expect((await f.privateStore.createMediaActivityVersion(input)).id).toBe(result.id); expect(f.versions).toHaveLength(2);
    await expect(f.privateStore.createMediaActivityVersion({ ...input, title: 'Changed client intent' })).rejects.toMatchObject({ status: 409 });
    await expect(f.privateStore.resolveMediaTemplate(result.id, { owner, quizId })).rejects.toMatchObject({ status: 404 });
  });

  test.each(['missing', 'null', 'empty'])('optional %s description retains exact JSON presence through pin, no-op result and resolution', async description => {
    const f = await fixture({ description }), base = await f.pin();
    const result = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: `description-presence-${description}`, title: 'Teacher comparison', patches: [{ slotId: base.slots[0].id, text: '' }] });
    expect(base.parameters).toEqual(f.source.parameters); expect(result.parameters).toEqual(base.parameters);
    expect(Object.hasOwn(result.parameters, 'taskDescription')).toBe(description !== 'missing');
    expect(result.slots[0].text).toBe('');
    expect((await f.privateStore.resolveMediaActivityVersion(result.id, { owner, quizId })).parameters).toEqual(f.source.parameters);
  });

  test.each([false, true])('absent or teacher-populated invisible Dummy=%s survives source, text result and Mongoose roundtrip', async dummy => {
    const f = await fixture({ dummy }), base = await f.pin();
    const result = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'preserve-invisible-a11y-field', title: 'Teacher comparison', patches: patches(base) });
    expect(result.parameters.a11y).toEqual(base.parameters.a11y); expect(Object.hasOwn(result.parameters.a11y, 'Dummy')).toBe(dummy);
    const hydrated = H5PMediaVersion.hydrate(f.versions[1]); await hydrated.validate();
    expect(hydrated.toObject().parameters.a11y).toEqual(f.source.parameters.a11y);
    expect(base.slots).toHaveLength(1); expect(base.slots[0].path).toEqual(['taskDescription']);
  });

  test('unchanged HTML remains exact; changed plain description escapes ampersands/newlines and clearing removes only optional text', async () => {
    const f = await fixture(), base = await f.pin(), unchanged = [{ slotId: base.slots[0].id, text: base.slots[0].text }];
    const noOp = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'juxtaposition-html-no-op', title: 'Unchanged reading', patches: unchanged });
    expect(noOp.parameters).toEqual(base.parameters);
    const changed = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'juxtaposition-revise-description', title: 'Changed reading', patches: patches(base) });
    expect(changed.parameters.taskDescription).toBe('<p>Source energy &amp; sugar.<br>阅读课程材料。</p>');
    expect(stripImageJuxtapositionProtectedComparison(changed.parameters)).toEqual(stripImageJuxtapositionProtectedComparison(base.parameters));
    const cleared = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'juxtaposition-clear-description', title: 'Clear optional reading', patches: [{ slotId: base.slots[0].id, text: '' }] });
    expect(cleared.parameters).not.toHaveProperty('taskDescription'); expect(cleared.parameters.a11y).toEqual(base.parameters.a11y);
  });

  test.each(['wrong-before', 'wrong-after', 'external-file', 'destructive-text', 'unknown-field'])('%s source refuses admission before copying PNG bytes', async unsupported => {
    const f = await fixture();
    if (unsupported === 'wrong-before') f.source.parameters.imageBefore.imageBefore.library = 'H5P.Image 1.0';
    if (unsupported === 'wrong-after') f.source.parameters.imageAfter.imageAfter.library = 'H5P.Video 1.6';
    if (unsupported === 'external-file') f.source.parameters.imageBefore.imageBefore.params.file.path = 'https://example.test/new.png';
    if (unsupported === 'destructive-text') f.source.parameters.taskDescription = '<script>Unsupported()</script><p>Source reading.</p>';
    if (unsupported === 'unknown-field') f.source.parameters.inventedNativeSetting = true;
    await expect(f.pin()).rejects.toMatchObject({ status: 400 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test.each(['missing-slot', 'duplicate-slot', 'foreign-slot', 'protected-path', 'description-limit'])('%s patch refuses mutation of an admitted source', async invalid => {
    const f = await fixture(), base = await f.pin(), textPatches = patches(base);
    if (invalid === 'missing-slot') textPatches.splice(0, 1);
    if (invalid === 'duplicate-slot') textPatches.push({ ...textPatches[0] });
    if (invalid === 'foreign-slot') textPatches[0].slotId = 'foreign-slot';
    if (invalid === 'protected-path') textPatches[0].path = ['imageBefore', 'imageBefore', 'params', 'alt'];
    if (invalid === 'description-limit') textPatches[0].text = 'a'.repeat(2001);
    await expect(f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'invalid-patch-request', title: 'Source task', patches: textPatches })).rejects.toMatchObject({ status: 400 });
    expect(f.versions).toHaveLength(1); expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots'])('%s cannot be pinned as Juxtaposition, and Juxtaposition cannot be pinned as that type before byte reads', async type => {
    const f = await fixture();
    await expect(f.pin({ contentId: { 'memory-game': 'teacher-memory', agamotto: 'teacher-agamotto', 'image-hotspots': 'teacher-hotspots' }[type] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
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

  test.each(['starting-zero', 'child-id', 'image-order', 'slot-path', 'metadata', 'bytes'])('private %s tampering is detected before trusting the reference', async field => {
    const f = await fixture(), base = await f.pin(), record = f.versions[0];
    if (field === 'starting-zero') record.parameters.behavior.startingPosition = 20;
    if (field === 'child-id') record.parameters.imageBefore.imageBefore.subContentId = '11111111-1111-4111-8111-111111111111';
    if (field === 'image-order') [record.parameters.imageBefore, record.parameters.imageAfter] = [record.parameters.imageAfter, record.parameters.imageBefore];
    if (field === 'slot-path') record.slots[0].path = ['imageBefore', 'imageBefore', 'params', 'alt'];
    if (field === 'metadata') record.metadata.licenseVersion = '3.0';
    if (field === 'bytes') await fs.writeFile(path.join(f.storageRoot, base.id, base.assets[0].storageFile), Buffer.alloc(base.assets[0].bytes));
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
  });

  test('actual WeakMap hydration permits only scoped server identity and exports the exact private PNG bytes', async () => {
    const f = await fixture(), base = await f.pin(), raw = { _id: '666666666666666666666666', type: 'image-juxtaposition',
      questionText: 'Read source notes.', content: { nativeActivityVersionId: base.id }, nativeParams: base.parameters };
    expect(() => convertImageJuxtapositionToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] });
    const stored = output.quiz.questions[0], runnable = convertImageJuxtapositionToH5P(stored);
    expect(scopedResolve).toHaveBeenCalledWith(base.id, { owner, quizId }); expect(runnable.library).toBe(base.library);
    expect(runnable.metadata).toEqual(base.metadata); expect(runnable.params.behavior).toEqual(base.parameters.behavior);
    expect(runnable.params.imageBefore.imageBefore.params.file.path).toBe(`media/${base.id}/${base.parameters.imageBefore.imageBefore.params.file.path}`);
    expect(runnable.params.imageAfter.imageAfter.params.file.path).toBe(`media/${base.id}/${base.parameters.imageAfter.imageAfter.params.file.path}`);
    for (const asset of output.assets) expect(asset.bytes).toEqual(f.files.get(asset.sourcePath));
    runnable.params.behavior.startingPosition = 50;
    expect(getMaterializedMediaQuestion(stored).params.behavior.startingPosition).toBe(0);
    expect(() => convertImageJuxtapositionToH5P({ ...stored })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots'])('a Juxtaposition private reference cannot masquerade as %s in the WeakMap', async type => {
    const f = await fixture(), base = await f.pin();
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type,
      content: { nativeActivityVersionId: base.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots'])('actual trusted %s version cannot hydrate a Juxtaposition reference', async type => {
    const f = await fixture(), wrong = await typedPin(f, type);
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type: 'image-juxtaposition',
      content: { nativeActivityVersionId: wrong.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });
});
