import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { stripMultimediaChoiceProtectedComparison } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';

const actualStore = await import('../../services/h5pMediaVersionService.js');
let activeStore;
const scopedResolve = jest.fn((id, scope) => activeStore.resolveMediaActivityVersion(id, scope));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: scopedResolve }));
const { multimediaChoiceStoreFixture, owner, quizId, secondQuizId, clone } = await import('../fixtures/multimediaChoiceGenerationFixture.js');
const { materializeMediaQuestions, getMaterializedMediaQuestion } = await import('../../services/h5pMediaMaterialization.js');
const { convertMultimediaChoiceToH5P } = await import('../../services/h5pTypeAdapters/multimediaChoiceAdapter.js');
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const { default: Question } = await import('../../models/Question.js');
const fixtures = [], hash = value => createHash('sha256').update(value).digest('hex');
const type = 'multimedia-choice', library = 'H5P.MultiMediaChoice 0.3';
const otherTypes = ['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot'];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); activeStore = undefined; jest.clearAllMocks(); });
async function fixture(options) {
  const f = await multimediaChoiceStoreFixture(options); fixtures.push(f); activeStore = f.privateStore;
  const find = imageHotspotQuestionOwnedFixture(); f.sources.set('teacher-find-hotspot', clone(find.source));
  for (const [name, bytes] of find.files) f.files.set(name, bytes);
  return f;
}
const contentIdFor = questionType => ({ 'memory-game': 'teacher-memory', agamotto: 'teacher-agamotto', 'image-hotspots': 'teacher-hotspots',
  'image-juxtaposition': 'teacher-juxtaposition', 'image-pair': 'teacher-pairing', 'find-the-hotspot': 'teacher-find-hotspot' }[questionType]);
const typedPin = (f, questionType) => f.privateStore.pinMediaTemplate({ owner, quizId, type: questionType,
  contentId: contentIdFor(questionType), requestId: `other-type-${questionType}` });
const patches = template => [{ slotId: template.slots[0].id, text: 'Recall source energy & sugar.\n选择原有教师图片答案。' }];
const imageChildren = params => [...params.options.map(option => option.media), ...(params.media?.type ? [params.media.type] : [])];
const mappedPaths = (value, id) => Array.isArray(value) ? value.map(child => mappedPaths(child, id))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && typeof child === 'string' ? `media/${id}/${child}` : mappedPaths(child, id)])) : value;

describe('Multimedia Choice typed private storage uses actual Mongoose, semantics and licensed PNG bytes', () => {
  test.each(['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal','文'.repeat(256)])(
    'unstable native root metadata %j is rejected at pin before reading protected bytes',async title=>{
      const f=await fixture({rootTitle:title});await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
      expect(f.readAsset).not.toHaveBeenCalled();expect(f.versions).toHaveLength(0);
    });
  test('a mismatched existing metadata alias is rejected before source bytes, without silently synchronizing it',async()=>{
    const f=await fixture({rootTitle:'Teacher stable title',rootExtraTitle:'Different old teacher alias'}),before=clone(f.source.metadata);
    await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});expect(f.source.metadata).toEqual(before);
    expect(f.readAsset).not.toHaveBeenCalled();expect(f.versions).toHaveLength(0);
  });
  test.each([false,true])('canonical252-serialized-character metadata aliases presence=%s remain exact in source and private result',async alias=>{
    const title='&quot;'.repeat(42),f=await fixture({rootTitle:title,...(alias&&{rootExtraTitle:title})}),base=await f.pin();
    const result=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'preserve-canonical-root',title:'New CREATE label',patches:patches(base)});
    expect(result.metadata).toEqual(f.source.metadata);expect(base.metadata).toEqual(f.source.metadata);
    expect(Object.hasOwn(result.metadata,'extraTitle')).toBe(alias);expect(result.title).toBe('New CREATE label');
    expect(result.parameters.options).toEqual(base.parameters.options);expect(result.parameters.media).toEqual(base.parameters.media);
    await H5PMediaVersion.hydrate(f.versions[1]).validate();
  });
  test('pin/resolution keep three options/two correct flags, four Image references/three unique files, all UUIDs and full attribution', async () => {
    const f = await fixture(), base = await f.pin();
    expect(base).toMatchObject({ library, kind: 'template' }); expect(base.parameters).toEqual(f.source.parameters); expect(base.metadata).toEqual(f.source.metadata);
    expect(base.parameters.options.map(option => option.correct)).toEqual([true, false, true]); expect(base.cards).toEqual([]);
    expect(base.slots).toEqual([{ id: expect.any(String), kind: 'body', path: ['question'], text: expect.any(String), maxLength: 2000, label: 'Question body' }]);
    const hydrated = H5PMediaVersion.hydrate(f.versions[0]); await hydrated.validate(); expect(hydrated.toJSON().slots).toEqual(base.slots);
    const resolved = await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId }); expect(resolved.assets).toHaveLength(3);
    expect(imageChildren(resolved.parameters)).toHaveLength(4); expect(new Set(imageChildren(resolved.parameters).map(child => child.subContentId)).size).toBe(4);
    expect(resolved.parameters.media.type.params.file.path).toBe(resolved.parameters.options[0].media.params.file.path);
    for (const asset of resolved.assets) {
      expect(asset).toMatchObject({ sha256: hash(f.teacherFiles.get(asset.path)), mime: 'image/png', storageFile: `${asset.sha256}.bin` });
      expect(resolved.files.get(asset.path)).toEqual(f.teacherFiles.get(asset.path));
      expect(await fs.readFile(path.join(f.storageRoot, base.id, asset.storageFile))).toEqual(f.teacherFiles.get(asset.path));
    }
    expect(f.readAsset).toHaveBeenCalledTimes(3);
    for (const child of imageChildren(base.parameters)) {
      expect(child).toMatchObject({ library: 'H5P.Image 1.1', subContentId: expect.stringMatching(/^[a-f0-9-]{36}$/),
        metadata: { license: 'CC BY', licenseVersion: '4.0', authors: expect.any(Array), changes: expect.any(Array) } });
      expect(child.params.file.copyright).toMatchObject({ license: 'CC BY', version: '4.0', author: 'Synthetic QA teacher' });
    }
    expect(base.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', licenseExtras: 'Retain complete teacher choice attribution', authors: expect.any(Array), changes: expect.any(Array) });
    const summary = actualStore.mediaVersionSummary(base); expect(summary).toMatchObject({ library, slotCount: 1, optionCount: 3, imageCount: 3, cardCount: 0 });
    for (const field of ['parameters', 'slots', 'assets', 'digest', 'files']) expect(summary).not.toHaveProperty(field);
    expect(JSON.stringify(summary)).not.toMatch(/images\/|storageFile|correct|alt|behaviour/);
  });
  test('actual Lumi root/child ContentMetadata optional undefined properties become JSON absence without changing populated teacher data', async () => {
    const f = await fixture(), raw = clone(f.source); raw.metadata = new ContentMetadata(raw.metadata);
    raw.parameters.options[0].media.metadata = new ContentMetadata(raw.parameters.options[0].media.metadata);
    expect(Object.values(raw.metadata)).toContain(undefined); const expected = clone(raw); f.readContent.mockResolvedValue(raw);
    const base = await f.pin(); expect(base.metadata).toEqual(expected.metadata); expect(base.parameters).toEqual(expected.parameters);
    expect(base.assets).toHaveLength(3); expect(f.readAsset).toHaveBeenCalledTimes(3);
  });
  test('actual new/hydrated Question validates owned scope and preserves a ref-only/null key plus every source and usage field', async () => {
    const f = await fixture(), base = await f.pin(), reference = { materialId: '777777777777777777777777', materialName: 'Source.pdf', sourceFile: 'Source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Source energy and sugar.', relevanceScore: 0.93, section: 'Energy', sectionId: 'energy-section' };
    const usage = { promptTokens: 140, completionTokens: 32, totalTokens: 172, cachedTokens: 14, cacheWriteTokens: 3, reasoningTokens: 8 };
    const question = new Question({ type, questionText: 'Recall source facts while choosing teacher images.', quiz: quizId, createdBy: owner, difficulty: 'easy',
      content: { nativeActivityVersionId: base.id }, correctAnswer: [0, 2], generationMetadata: { sourceReferences: [reference], usage } });
    await question.validate(); const restoredModel = Question.hydrate(question.toObject()); await restoredModel.validate(); const restored = clone(restoredModel.toJSON());
    expect(restored.content).toEqual({ nativeActivityVersionId: base.id }); expect(restored.correctAnswer).toBeNull();
    const { _id: id, id: virtualId, ...fields } = restored.generationMetadata.sourceReferences[0]; expect(fields).toEqual(reference);
    expect(id).toMatch(/^[a-f0-9]{24}$/); expect(virtualId).toBe(id); expect(restored.generationMetadata.usage).toEqual(usage);
    expect(scopedResolve).toHaveBeenCalledWith(base.id, { owner, quizId }); expect(JSON.stringify(restored.content)).not.toMatch(/textPatches|options|params|images\//);
  });
  test('pin replay survives mutable teacher option/key/settings edits, source deletion and asset removal without rereading the source', async () => {
    const f = await fixture(), base = await f.pin(), original = clone(base.parameters);
    f.source.parameters.options.reverse(); f.source.parameters.options.forEach(option => { option.correct = false; }); f.source.parameters.behaviour.enableRetry = false;
    f.files.clear(); f.sources.delete('teacher-multimedia-choice');
    expect((await f.pin()).id).toBe(base.id); expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(original);
    expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.readAsset).toHaveBeenCalledTimes(3); expect(f.versions).toHaveLength(1);
  });
  test.each([true, false])('exact question patches retain retry=%s and all teacher key/media/metadata; same operation replays without a second result', async retry => {
    const f = await fixture({ retry }), base = await f.pin();
    const input = { owner, quizId, templateVersionId: base.id, requestId: 'choice-question-result', title: 'Source question', patches: patches(base) };
    const result = await f.privateStore.createMediaActivityVersion(input); expect(result.kind).toBe('activity'); expect(result.templateVersionId).toBe(base.id);
    expect(result.parameters.behaviour.enableRetry).toBe(retry); expect(result.parameters.options).toEqual(base.parameters.options);
    expect(result.parameters.question).toBe('<p>Recall source energy &amp; sugar.<br>选择原有教师图片答案。</p>');
    expect(result.slots.map(slot => slot.id)).toEqual(base.slots.map(slot => slot.id)); expect(result.slots[0].text).toBe(patches(base)[0].text);
    expect(stripMultimediaChoiceProtectedComparison(result.parameters)).toEqual(stripMultimediaChoiceProtectedComparison(base.parameters));
    expect(result.metadata).toEqual(base.metadata); expect(result.title).toBe(input.title); expect(result.assets).toEqual(base.assets);
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.teacherFiles.get(asset.path));
    expect((await f.privateStore.createMediaActivityVersion(input)).id).toBe(result.id); expect(f.versions).toHaveLength(2);
    await expect(f.privateStore.createMediaActivityVersion({ ...input, title: 'Changed intent' })).rejects.toMatchObject({ status: 409 });
    await expect(f.privateStore.resolveMediaTemplate(result.id, { owner, quizId })).rejects.toMatchObject({ status: 404 });
    await H5PMediaVersion.hydrate(f.versions[1]).validate();
  });
  test('no-op rich question HTML remains exact; changed text is escaped while clearing remains invalid', async () => {
    const f = await fixture(); f.source.parameters.question = '<h2>Teacher &amp; target</h2><p>Choose <strong>existing</strong> images.<br/>Second line.</p>';
    const base = await f.pin(), noOp = await f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'choice-html-noop', title: 'Same target', patches: [{ slotId: base.slots[0].id, text: base.slots[0].text }] });
    expect(noOp.parameters).toEqual(base.parameters);
    await expect(f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id, requestId: 'choice-clear-invalid', title: 'Invalid',
      patches: [{ slotId: base.slots[0].id, text: '' }] })).rejects.toMatchObject({ status: 400 }); expect(f.versions).toHaveLength(2);
  });
  test.each(['missing-body', 'blank-body', 'boolean-behaviour', 'no-correct', 'single-multiple-correct', 'missing-feedback', 'zero-pass', 'missing-image',
    'external-file', 'destructive-html', 'lossy-list', 'unknown-field', 'invalid-child-id'])('%s source refuses before byte reads/private writes', async invalid => {
    const f = await fixture(), params = f.source.parameters;
    if (invalid === 'missing-body') delete params.question; if (invalid === 'blank-body') params.question = ' ';
    if (invalid === 'boolean-behaviour') params.behaviour = true; if (invalid === 'no-correct') params.options.forEach(option => { option.correct = false; });
    if (invalid === 'single-multiple-correct') params.behaviour.questionType = 'single'; if (invalid === 'missing-feedback') delete params.overallFeedback;
    if (invalid === 'zero-pass') params.behaviour.passPercentage = 0; if (invalid === 'missing-image') delete params.options[0].media.params.file;
    if (invalid === 'external-file') params.options[0].media.params.file.path = 'https://example.invalid/foreign.png';
    if (invalid === 'destructive-html') params.question = '<p>Task<script>unsafe()</script></p>'; if (invalid === 'lossy-list') params.question = '<ul><li>Original target</li></ul>';
    if (invalid === 'unknown-field') params.inventedNativeSetting = true; if (invalid === 'invalid-child-id') params.options[0].media.subContentId = 'invented';
    await expect(f.pin()).rejects.toMatchObject({ status: 400 }); expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });
  test.each(['missing-slot', 'duplicate-slot', 'foreign-slot', 'protected-path', 'correct-key', 'body-limit'])('%s patch cannot authorize changes outside the required body', async invalid => {
    const f = await fixture(), base = await f.pin(), input = patches(base);
    if (invalid === 'missing-slot') input.splice(0, 1); if (invalid === 'duplicate-slot') input.push({ ...input[0] });
    if (invalid === 'foreign-slot') input[0].slotId = 'foreign'; if (invalid === 'protected-path') input[0].path = ['options', 0, 'correct'];
    if (invalid === 'correct-key') input[0].correct = true; if (invalid === 'body-limit') input[0].text = 'x'.repeat(2001);
    await expect(f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id, requestId: 'invalid-choice-patch', title: 'Invalid', patches: input }))
      .rejects.toMatchObject({ status: 400 }); expect(f.versions).toHaveLength(1);
    expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
  });
  test.each(otherTypes)('%s and Multimedia Choice cannot share a pin type, before any private media copy', async otherType => {
    const f = await fixture();
    await expect(f.pin({ contentId: contentIdFor(otherType) })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    await expect(f.pin({ type: otherType })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });
  test.each([{ owner: '222222222222222222222222', quizId }, { owner, quizId: secondQuizId }])('foreign scope %j cannot resolve or patch the private result', async scope => {
    const f = await fixture(), base = await f.pin();
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, scope)).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    await expect(f.privateStore.createMediaActivityVersion({ ...scope, templateVersionId: base.id, requestId: 'foreign-patch', title: 'Invalid', patches: patches(base) })).rejects.toMatchObject({ status: 404 });
    expect(f.versions).toHaveLength(1); expect(f.readAsset).toHaveBeenCalledTimes(3);
  });
  test.each(['retry', 'key', 'option-order', 'alt', 'childUUID', 'headerUUID', 'slot-path', 'metadata', 'copyright', 'bytes'])('private %s tampering fails integrity before trusting its reference', async field => {
    const f = await fixture(), base = await f.pin(), record = f.versions[0];
    if (field === 'retry') record.parameters.behaviour.enableRetry = false; if (field === 'key') record.parameters.options[0].correct = false;
    if (field === 'option-order') record.parameters.options.reverse(); if (field === 'alt') record.parameters.options[0].media.params.alt = 'Invented visual claim';
    if (field === 'childUUID') record.parameters.options[0].media.subContentId = 'aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';
    if (field === 'headerUUID') record.parameters.media.type.subContentId = record.parameters.options[0].media.subContentId;
    if (field === 'slot-path') record.slots[0].path = ['options', 0, 'correct']; if (field === 'metadata') record.metadata.licenseVersion = '3.0';
    if (field === 'copyright') record.parameters.options[0].media.params.file.copyright.license = 'U';
    if (field === 'bytes') await fs.writeFile(path.join(f.storageRoot, base.id, base.assets[0].storageFile), Buffer.alloc(base.assets[0].bytes));
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
  });
  test('only the scoped server WeakMap object can convert, and copy mutation cannot affect its private key or fields', async () => {
    const f = await fixture(), base = await f.pin(), raw = { _id: '666666666666666666666666', type,
      questionText: 'Recall source notes.', content: { nativeActivityVersionId: base.id }, nativeParams: base.parameters };
    expect(() => convertMultimediaChoiceToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] });
    const stored = output.quiz.questions[0], native = convertMultimediaChoiceToH5P(stored);
    expect(scopedResolve).toHaveBeenCalledWith(base.id, { owner, quizId }); expect(native.library).toBe(library); expect(native.metadata).toEqual(base.metadata);
    expect(native.params).toEqual(mappedPaths(base.parameters, base.id)); for (const asset of output.assets) expect(asset.bytes).toEqual(f.teacherFiles.get(asset.sourcePath));
    native.params.options[0].correct = false; native.params.options[0].media.params.alt = 'Changed copy';
    expect(getMaterializedMediaQuestion(stored).params.options[0]).toEqual(mappedPaths(base.parameters.options[0], base.id));
    expect(() => convertMultimediaChoiceToH5P({ ...stored })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });
  test.each(otherTypes)('Multimedia Choice references cannot hydrate %s, nor can that trusted type hydrate Multimedia Choice', async otherType => {
    const f = await fixture(), base = await f.pin(), other = await typedPin(f, otherType);
    for (const [questionType, versionId] of [[otherType, base.id], [type, other.id]])
      await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type: questionType,
        content: { nativeActivityVersionId: versionId } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });
  test.each([['standalone', library], ['column', 'H5P.Column 1.18'], ['interactive-book', 'H5P.InteractiveBook 1.11'],
    ['question-set', 'H5P.QuestionSet 1.20'], ['mixed-activity', 'H5P.Column 1.18']])('%s produces a real archive with the same protected native child and PNG byte bindings', async (format, mainLibrary) => {
    const f = await fixture(), base = await f.pin(), id = '666666666666666666666666';
    const quiz = { _id: quizId, createdBy: owner, name: 'Teacher image-choice activity', settings: { targetFormat: format },
      questions: [{ _id: id, type, questionText: 'Answer the same teacher visual question.', content: { nativeActivityVersionId: base.id }, correctAnswer: null }],
      chapters: [{ title: 'Teacher chapter', questionIds: [id], containerType: 'column' }] };
    const document = await buildNativeH5PDocument(quiz); expect(document.library).toBe(mainLibrary);
    const matches = []; const visit = value => { if (!value || typeof value !== 'object') return;
      if (value.library === library) matches.push(value); Object.values(value).forEach(visit); };
    if (document.library === library) matches.push({ params: document.parameters, metadata: document.metadata }); else visit(document.parameters);
    expect(matches).toHaveLength(1); expect(matches[0].params).toEqual(mappedPaths(base.parameters, base.id));
    for (const key of ['license', 'licenseVersion', 'licenseExtras', 'authors', 'changes']) expect(matches[0].metadata[key]).toEqual(base.metadata[key]);
    const filename = path.join(f.storageRoot, `archive-${format}.h5p`); await createH5PPackage(quiz, filename, { document });
    const zip = new AdmZip(await fs.readFile(filename)); expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);
    expect(JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json')).patchVersion).toBe(44);
    for (const asset of document.packaging.mediaAssets) expect(hash(zip.readFile(`content/${asset.path}`))).toBe(hash(f.teacherFiles.get(asset.sourcePath)));
    expect(document.packaging.mediaAssets).toHaveLength(3); expect(f.source.parameters).toEqual(base.parameters);
    // Mixed's downloadable native representation is a Column; its actual
    // Canvas multi-frame learner/grade flow is a separate browser proof.
  });
});
