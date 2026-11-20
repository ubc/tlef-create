import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { stripImagePairProtectedComparison } from '../../services/ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';

const actualStore = await import('../../services/h5pMediaVersionService.js');
let activeStore;
const scopedResolve = jest.fn((id, scope) => activeStore.resolveMediaActivityVersion(id, scope));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: scopedResolve }));
const { imagePairStoreFixture, owner, quizId, secondQuizId, clone } = await import('../fixtures/imagePairGenerationFixture.js');
const { materializeMediaQuestions, getMaterializedMediaQuestion } = await import('../../services/h5pMediaMaterialization.js');
const { convertImagePairToH5P } = await import('../../services/h5pTypeAdapters/imagePairAdapter.js');
const { default: Question } = await import('../../models/Question.js');
const fixtures = [], hash = value => createHash('sha256').update(value).digest('hex');
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); activeStore = undefined; jest.clearAllMocks(); });
async function fixture(options) { const f = await imagePairStoreFixture(options); fixtures.push(f); activeStore = f.privateStore; return f; }
const patches = template => [{ slotId: template.slots[0].id, text: 'Source energy & sugar.\n阅读课程材料。' }];
const typedPin = (f, type) => f.pinOther(type);

describe('Image Pair typed private storage with actual Mongoose and licensed PNG files', () => {
  test('pin/hydration retain exact two flat teacher pairs, four PNGs, alternative text, bool retry and full metadata/copyright', async () => {
    const f = await fixture(), base = await f.pin();
    expect(base.library).toBe('H5P.ImagePair 1.4'); expect(base.kind).toBe('template');
    expect(base.parameters).toEqual(f.source.parameters); expect(base.metadata).toEqual(f.source.metadata); expect(base.parameters.behaviour).toBe(true);
    expect(base.parameters.cards).toHaveLength(2); expect(base.cards).toEqual([]);
    expect(base.slots.map(slot => slot.kind)).toEqual(['description']); expect(base.slots.map(slot => slot.path)).toEqual([['taskDescription']]);
    expect(new Set(base.slots.map(slot => slot.id)).size).toBe(1);
    const hydrated = H5PMediaVersion.hydrate(f.versions[0]); await hydrated.validate();
    expect(hydrated.toJSON().slots).toEqual(base.slots); expect(base.slots.every(slot => !Object.hasOwn(slot, '_id'))).toBe(true);
    const resolved = await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId });
    expect(resolved.parameters).toEqual(f.source.parameters); expect(resolved.slots).toEqual(base.slots); expect(resolved.assets).toHaveLength(4);
    for (const asset of resolved.assets) {
      expect(asset.sha256).toBe(hash(f.pairFiles.get(asset.path))); expect(asset.mime).toBe('image/png');
      expect(asset.storageFile).toBe(`${asset.sha256}.bin`); expect(resolved.files.get(asset.path)).toEqual(f.pairFiles.get(asset.path));
      expect(await fs.readFile(path.join(f.storageRoot, base.id, asset.storageFile))).toEqual(f.pairFiles.get(asset.path));
    }
    expect(base.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', licenseExtras: 'Retain complete teacher pair attribution', authors: expect.any(Array), changes: expect.any(Array) });
    for(const card of base.parameters.cards) {
      expect(card.image.copyright).toMatchObject({license:'CC BY',version:'4.0',author:'Synthetic QA teacher'});
      expect(card.match.copyright).toEqual(card.image.copyright); expect(card).not.toHaveProperty('subContentId'); expect(card.image).not.toHaveProperty('library');
    }
    const summary = actualStore.mediaVersionSummary(base); expect(summary).toMatchObject({ library: base.library, slotCount: 1, pairCount: 2, imageCount: 4, cardCount: 0 });
    for (const forbidden of ['parameters', 'slots', 'assets', 'digest', 'files']) expect(summary).not.toHaveProperty(forbidden);
    expect(JSON.stringify(summary)).not.toMatch(/images\/|storageFile|imageAlt|matchAlt|behaviour/);
  });

  test('actual Lumi ContentMetadata optional undefined fields become JSON absence without modifying populated root/file copyright', async () => {
    const f=await fixture(), raw=clone(f.source); raw.metadata=new ContentMetadata(raw.metadata);
    expect(Object.values(raw.metadata)).toContain(undefined); const expected=clone(raw); f.readContent.mockResolvedValue(raw);
    const base=await f.pin(); expect(base.metadata).toEqual(expected.metadata); expect(base.parameters).toEqual(expected.parameters);
    expect(base.assets).toHaveLength(4);expect(f.readAsset).toHaveBeenCalledTimes(4);
  });

  test('real Mongoose Question serializes only the private reference/null key and every evidence/usage field', async () => {
    const f=await fixture(),base=await f.pin(),reference={materialId:'777777777777777777777777',materialName:'Source.pdf',sourceFile:'Source.pdf',
      chunkIndex:2,pageNumber:3,pageStart:3,pageEnd:3,excerpt:'Source energy and sugar.',relevanceScore:0.93,section:'Energy',sectionId:'energy-section'};
    const usage={promptTokens:140,completionTokens:32,totalTokens:172,cachedTokens:14,cacheWriteTokens:3,reasoningTokens:8};
    const question=new Question({type:'image-pair',questionText:'Recall source facts while matching teacher cards.',quiz:quizId,createdBy:owner,difficulty:'easy',
      content:{nativeActivityVersionId:base.id},correctAnswer:null,generationMetadata:{sourceReferences:[reference],usage}});
    expect(question.validateSync()).toBeUndefined();await question.generationMetadata.usage.validate();
    const restored=clone(Question.hydrate(question.toObject()).toJSON());
    expect(restored.content).toEqual({nativeActivityVersionId:base.id});expect(restored.correctAnswer).toBeNull();
    expect(restored.generationMetadata.sourceReferences).toHaveLength(1);
    const { _id: referenceId, id: referenceVirtualId, ...referenceFields } = restored.generationMetadata.sourceReferences[0];
    expect(referenceFields).toEqual(reference); expect(referenceId).toMatch(/^[a-f0-9]{24}$/); expect(referenceVirtualId).toBe(referenceId);
    expect(String(question.generationMetadata.sourceReferences[0]._id)).toBe(referenceId);
    expect(restored.generationMetadata.usage).toEqual(usage);
    expect(JSON.stringify(restored.content)).not.toMatch(/textPatches|cards|matchAlt|images\//);
  });

  test('mutable source pairing/retry edit, image removal and pin replay preserve the original private baseline without rereading files', async () => {
    const f=await fixture(),base=await f.pin(),original=clone(base.parameters);
    [f.source.parameters.cards[0].match,f.source.parameters.cards[1].match]=[f.source.parameters.cards[1].match,f.source.parameters.cards[0].match];
    f.source.parameters.behaviour=false; f.files.clear(); f.sources.delete('teacher-pairing');
    expect((await f.pin()).id).toBe(base.id); expect((await f.privateStore.resolveMediaTemplate(base.id,{owner,quizId})).parameters).toEqual(original);
    expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(4);expect(f.versions).toHaveLength(1);
  });

  test.each([true,false])('exact text patches retain canonical retry=%s, teacher answer associations/order and four PNGs; replay creates no result',async retry=>{
    const f=await fixture({retry}),base=await f.pin();
    const input={owner,quizId,templateVersionId:base.id,requestId:'pair-task-result',title:'Source matching task',patches:patches(base)};
    const result=await f.privateStore.createMediaActivityVersion(input);expect(result.kind).toBe('activity');expect(result.templateVersionId).toBe(base.id);
    expect(result.slots.map(slot=>slot.id)).toEqual(base.slots.map(slot=>slot.id));expect(result.slots.map(slot=>slot.text)).toEqual(['Source energy & sugar. 阅读课程材料。']);
    expect(result.parameters.behaviour).toBe(retry);expect(result.parameters.cards).toEqual(base.parameters.cards);
    expect(stripImagePairProtectedComparison(result.parameters)).toEqual(stripImagePairProtectedComparison(base.parameters));
    expect(result.metadata).toEqual({...base.metadata,title:input.title});expect(result.assets).toEqual(base.assets);
    for(const asset of result.assets)expect(result.files.get(asset.path)).toEqual(f.pairFiles.get(asset.path));
    expect((await f.privateStore.createMediaActivityVersion(input)).id).toBe(result.id);expect(f.versions).toHaveLength(2);
    await expect(f.privateStore.createMediaActivityVersion({...input,title:'Changed intent'})).rejects.toMatchObject({status:409});
    await expect(f.privateStore.resolveMediaTemplate(result.id,{owner,quizId})).rejects.toMatchObject({status:404});
    const hydrated=H5PMediaVersion.hydrate(f.versions[1]);await hydrated.validate();expect(hydrated.toObject().parameters.behaviour).toBe(retry);
  });

  test('optional match absence preserves teacher same-image pairs with two private PNG assets instead of invented child associations',async()=>{
    const f=await fixture({repeatedImages:true}),base=await f.pin();expect(base.assets).toHaveLength(2);
    for(const card of base.parameters.cards){expect(card).not.toHaveProperty('match');expect(card).not.toHaveProperty('matchAlt');}
    const result=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'same-image-pair-task',title:'Teacher pairing',patches:patches(base)});
    expect(result.parameters.cards).toEqual(base.parameters.cards);expect(result.assets).toHaveLength(2);
  });

  test.each(['missing','null','empty'])('required %s taskDescription is refused before any byte/private writes',async description=>{
    const f=await fixture({description});await expect(f.pin()).rejects.toMatchObject({status:400});
    expect(f.readAsset).not.toHaveBeenCalled();expect(f.versions).toHaveLength(0);expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test('no-op task entities remain exact; changed plain instructions escape literal symbols without html-widget markup; clearing is refused',async()=>{
    const f=await fixture();f.source.parameters.taskDescription='Teacher &amp; original instructions.';const base=await f.pin();
    const noOp=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'pair-plain-noop',title:'Unchanged task',patches:[{slotId:base.slots[0].id,text:base.slots[0].text}]});
    expect(noOp.parameters).toEqual(base.parameters);
    const changed=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'pair-plain-edit',title:'Changed task',patches:patches(base)});
    expect(changed.parameters.taskDescription).toBe('Source energy &amp; sugar. 阅读课程材料。');
    expect(stripImagePairProtectedComparison(changed.parameters)).toEqual(stripImagePairProtectedComparison(base.parameters));
    await expect(f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'pair-clear-invalid',title:'Invalid clear',patches:[{slotId:base.slots[0].id,text:''}]})).rejects.toMatchObject({status:400});
    expect(f.versions).toHaveLength(3);
  });

  test.each(['wrong-retry-object', 'missing-image', 'external-file', 'destructive-text', 'unknown-field', 'invented-child-id'])('%s source refuses admission before copying PNG bytes', async unsupported => {
    const f = await fixture();
    if (unsupported === 'wrong-retry-object') f.source.parameters.behaviour = {allowRetry:false};
    if (unsupported === 'missing-image') delete f.source.parameters.cards[0].image;
    if (unsupported === 'external-file') f.source.parameters.cards[0].image.path = 'https://example.test/new.png';
    if (unsupported === 'destructive-text') f.source.parameters.taskDescription = '<script>Unsupported()</script><p>Source reading.</p>';
    if (unsupported === 'unknown-field') f.source.parameters.inventedNativeSetting = true;
    if (unsupported === 'invented-child-id') f.source.parameters.cards[0].subContentId='aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';
    await expect(f.pin()).rejects.toMatchObject({ status: 400 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test.each(['missing-slot', 'duplicate-slot', 'foreign-slot', 'protected-path', 'description-limit'])('%s patch refuses mutation of an admitted source', async invalid => {
    const f = await fixture(), base = await f.pin(), textPatches = patches(base);
    if (invalid === 'missing-slot') textPatches.splice(0, 1);
    if (invalid === 'duplicate-slot') textPatches.push({ ...textPatches[0] });
    if (invalid === 'foreign-slot') textPatches[0].slotId = 'foreign-slot';
    if (invalid === 'protected-path') textPatches[0].path = ['cards', 0, 'imageAlt'];
    if (invalid === 'description-limit') textPatches[0].text = 'a'.repeat(2001);
    await expect(f.privateStore.createMediaActivityVersion({ owner, quizId, templateVersionId: base.id,
      requestId: 'invalid-patch-request', title: 'Source task', patches: textPatches })).rejects.toMatchObject({ status: 400 });
    expect(f.versions).toHaveLength(1); expect((await f.privateStore.resolveMediaTemplate(base.id, { owner, quizId })).parameters).toEqual(base.parameters);
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition'])('%s cannot be pinned as Image Pair, and Image Pair cannot be pinned as that type before byte reads', async type => {
    const f = await fixture();
    await expect(f.pin({ contentId: { 'memory-game': 'teacher-memory', agamotto: 'teacher-agamotto', 'image-hotspots': 'teacher-hotspots', 'image-juxtaposition': 'teacher-juxtaposition' }[type] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    await expect(f.pin({ type })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.readAsset).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
  });

  test.each([{ owner: '222222222222222222222222', quizId }, { owner, quizId: secondQuizId }])('foreign scope %j cannot resolve or patch private files', async scope => {
    const f = await fixture(), base = await f.pin();
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, scope)).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    await expect(f.privateStore.createMediaActivityVersion({ ...scope, templateVersionId: base.id, requestId: 'foreign-patch',
      title: 'Foreign source task', patches: patches(base) })).rejects.toMatchObject({ status: 404 });
    expect(f.versions).toHaveLength(1); expect(f.readAsset).toHaveBeenCalledTimes(4);
  });

  test.each(['retry-boolean', 'pair-key', 'image-order', 'alt', 'slot-path', 'metadata', 'copyright', 'bytes'])('private %s tampering is detected before trusting the reference', async field => {
    const f = await fixture(), base = await f.pin(), record = f.versions[0];
    if (field === 'retry-boolean') record.parameters.behaviour = false;
    if (field === 'pair-key') [record.parameters.cards[0].match, record.parameters.cards[1].match] = [record.parameters.cards[1].match, record.parameters.cards[0].match];
    if (field === 'image-order') record.parameters.cards.reverse();
    if (field === 'alt') record.parameters.cards[0].matchAlt='Altered teacher alternative';
    if (field === 'copyright') record.parameters.cards[0].image.copyright.license='U';
    if (field === 'slot-path') record.slots[0].path = ['cards', 0, 'imageAlt'];
    if (field === 'metadata') record.metadata.licenseVersion = '3.0';
    if (field === 'bytes') await fs.writeFile(path.join(f.storageRoot, base.id, base.assets[0].storageFile), Buffer.alloc(base.assets[0].bytes));
    await expect(f.privateStore.resolveMediaActivityVersion(base.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
  });

  test('actual WeakMap hydration permits only scoped server identity and exports the exact private PNG bytes', async () => {
    const f = await fixture(), base = await f.pin(), raw = { _id: '666666666666666666666666', type: 'image-pair',
      questionText: 'Read source notes.', content: { nativeActivityVersionId: base.id }, nativeParams: base.parameters };
    expect(() => convertImagePairToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] });
    const stored = output.quiz.questions[0], runnable = convertImagePairToH5P(stored);
    expect(scopedResolve).toHaveBeenCalledWith(base.id, { owner, quizId }); expect(runnable.library).toBe(base.library);
    expect(runnable.metadata).toEqual(base.metadata); expect(runnable.params.behaviour).toBe(base.parameters.behaviour);
    for(let index=0;index<2;index++)for(const side of ['image','match'])expect(runnable.params.cards[index][side].path).toBe(`media/${base.id}/${base.parameters.cards[index][side].path}`);
    for (const asset of output.assets) expect(asset.bytes).toEqual(f.pairFiles.get(asset.sourcePath));
    runnable.params.behaviour=false; runnable.params.cards[0].matchAlt='Changed copy';
    expect(getMaterializedMediaQuestion(stored).params.behaviour).toBe(true);
    expect(getMaterializedMediaQuestion(stored).params.cards[0].matchAlt).toBe(base.parameters.cards[0].matchAlt);
    expect(() => convertImagePairToH5P({ ...stored })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition'])('a Image Pair private reference cannot masquerade as %s in the WeakMap', async type => {
    const f = await fixture(), base = await f.pin();
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type,
      content: { nativeActivityVersionId: base.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });

  test.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition'])('actual trusted %s version cannot hydrate a Image Pair reference', async type => {
    const f = await fixture(), wrong = await typedPin(f, type);
    await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ _id: '666666666666666666666666', type: 'image-pair',
      content: { nativeActivityVersionId: wrong.id } }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });
});
