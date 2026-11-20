import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { stripMultimediaChoiceProtectedComparison } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { clone, multimediaChoiceGenerationFixture, owner, quizId, verdict } from '../fixtures/multimediaChoiceGenerationFixture.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function fixture(options) {
  const value=await multimediaChoiceGenerationFixture(options);fixtures.push(value);
  const find=imageHotspotQuestionOwnedFixture();value.sources.set('teacher-find-hotspot',clone(find.source));
  for(const[name,bytes]of find.files)value.files.set(name,bytes);
  value.draftUsage={prompt_tokens:100,completion_tokens:20,total_tokens:120,prompt_tokens_details:{cached_tokens:10,cache_write_tokens:2},completion_tokens_details:{reasoning_tokens:3}};
  value.reviewUsage={input_tokens:40,output_tokens:12,total_tokens:52,input_tokens_details:{cached_tokens:4,cache_write_tokens:1},output_tokens_details:{reasoning_tokens:5}};
  const complete=value.llm.streamCompletion.getMockImplementation();
  value.llm.streamCompletion.mockImplementation(async(options,chunks)=>({...await complete(options,chunks),usage:clone(options.jsonSchema?.name==='question_semantic_review'?value.reviewUsage:value.draftUsage)}));
  return value;
}
const usage={promptTokens:140,completionTokens:32,totalTokens:172,cachedTokens:14,cacheWriteTokens:3,reasoningTokens:8};
const pinOther=(f,type)=>['image-pair','find-the-hotspot'].includes(type)?f.privateStore.pinMediaTemplate({owner,quizId,type,
  contentId:type==='image-pair'?'teacher-pairing':'teacher-find-hotspot',requestId:`other-type-${type}`}):f.pinOther(type);

describe('Multimedia Choice shared durable generation using real owned PNG versions and the real review policy', () => {
  test.each([false,true])('body-only generation keeps native root metadata and extraTitle presence=%s while allowing a new CREATE label',async alias=>{
    const title='Teacher &quot;quoted&quot; & original',f=await fixture({rootTitle:title,...(alias&&{rootExtraTitle:title})}),before=clone(f.template.metadata);
    const result=await f.run(),version=await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId,{owner,quizId});
    expect(version.metadata).toEqual(before);expect(Object.hasOwn(version.metadata,'extraTitle')).toBe(alias);
    expect(version.parameters.options).toEqual(f.template.parameters.options);expect(version.parameters.media).toEqual(f.template.parameters.media);
    expect(version.title).toBe(f.draft.questionText);expect(result.questionData.questionText).toBe(f.draft.questionText);
    expect(await f.run()).toEqual(result);expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test('concurrent generation and completed replay buy one draft/review and create one private result without changing protected bytes/fields', async () => {
    const f = await fixture(), onStreamChunk = jest.fn();
    let startDraft, releaseDraft, secondTemplateRead;
    const draftStarted = new Promise(resolve => { startDraft = resolve; });
    const draftReleased = new Promise(resolve => { releaseDraft = resolve; });
    const joinedTemplateRead = new Promise(resolve => { secondTemplateRead = resolve; });
    const complete = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (options, chunks) => {
      if (options.jsonSchema?.name !== 'question_semantic_review') { startDraft(); await draftReleased; }
      return complete(options, chunks);
    });
    const readTemplate = f.resolveTemplate.getMockImplementation();
    let reads = 0;
    f.resolveTemplate.mockImplementation(async (...args) => {
      const result = await readTemplate(...args);
      if (++reads === 2) secondTemplateRead();
      return result;
    });
    const firstPending = f.run({}, { streaming: true, onStreamChunk });
    await draftStarted;
    const joinedPending = f.run();
    await joinedTemplateRead;
    await Promise.resolve();
    releaseDraft();
    const [first, joined] = await Promise.all([firstPending, joinedPending]);
    expect(joined).toEqual(first); expect(await f.run()).toEqual(first);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.review).toHaveBeenCalledTimes(1);
    expect(f.createActivity).toHaveBeenCalledTimes(1); expect(onStreamChunk).toHaveBeenCalled();
    expect(f.versions).toHaveLength(2); expect(f.receipts.rows[0].phase).toBe('completed');
    const id = first.questionData.content.nativeActivityVersionId;
    expect(first.questionData).toMatchObject({ type: 'multimedia-choice', correctAnswer: null,
      generationMetadata: { nativeTemplateVersionId: f.template.id, qualityReview: 'ai-semantic-reviewed', usage } });
    expect(first.questionData.content).toEqual({ nativeActivityVersionId: id });
    expect(JSON.stringify(first.questionData.content)).not.toMatch(/textPatches|images\/|params|cardDescriptions/);
    const result = await f.privateStore.resolveMediaActivityVersion(id, { owner, quizId });
    expect(result.kind).toBe('activity'); expect(result.templateVersionId).toBe(f.template.id);
    expect(result.slots.map(slot => slot.id)).toEqual(f.template.slots.map(slot => slot.id));
    expect(result.slots.map(slot => slot.text)).toEqual(f.draft.content.textPatches.map(patch => patch.text));
    expect(stripMultimediaChoiceProtectedComparison(result.parameters)).toEqual(stripMultimediaChoiceProtectedComparison(f.template.parameters));
    expect(result.parameters.options).toEqual(f.template.parameters.options);expect(result.parameters.behaviour.enableRetry).toBe(true);
    expect(result.parameters.l10n).toEqual(f.template.parameters.l10n);
    expect(result.parameters.options.map(option=>option.media.subContentId)).toEqual(f.template.parameters.options.map(option=>option.media.subContentId));
    expect(result.assets).toEqual(f.template.assets); expect(result.metadata).toEqual(f.template.metadata); expect(result.title).toBe(f.draft.questionText);
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.teacherFiles.get(asset.path));
    expect((await f.privateStore.resolveMediaTemplate(f.template.id, { owner, quizId })).parameters).toEqual(f.source.parameters);
    expect(f.readAsset).toHaveBeenCalledTimes(3);
  });

  test('all six normalized provider usage counts survive receipts and real Question schema serialization, without invented unknown counts', async () => {
    const f = await fixture(), result = await f.run();
    expect(result.tokenUsage).toEqual(usage); expect(result.questionData.generationMetadata.usage).toEqual(usage);
    expect(f.receipts.rows[0].draftResponse.tokenUsage).toEqual(f.draftUsage);
    expect(f.receipts.rows[0].reviewResponse.tokenUsage).toEqual(f.reviewUsage);
    const question = new Question({ ...result.questionData, quiz: quizId, createdBy: owner });
    // Validate the actual optional usage subdocument without invoking external
    // ownership persistence: all private-version checks above use the real store.
    await question.generationMetadata.usage.validate();
    const restored = Question.hydrate(question.toObject()).toJSON();
    expect(restored.generationMetadata.usage).toEqual(usage); expect(restored.generationMetadata.usage).not.toHaveProperty('_id');
    expect(restored.content).toEqual(result.questionData.content); expect(restored.correctAnswer).toBeNull();
    const partial = await fixture(); partial.llm.streamCompletion.mockImplementation(async options => ({
      content: JSON.stringify(options.jsonSchema?.name === 'question_semantic_review' ? verdict : partial.draft),
      model: 'configured-model', usage: { total_tokens: 2, input_tokens_details: { cached_tokens: 0 } }
    }));
    expect((await partial.run()).tokenUsage).toEqual({ totalTokens: 4, cachedTokens: 0 });
  });

  test('normal full outer schema uses only exact typed slot IDs, selected sources and prior tasks; review has source lineage and no image inspection', async () => {
    const f = await fixture(); await f.run();
    const request = f.llm.streamCompletion.mock.calls[0][0];
    expect(request.jsonSchema.name).toBe('multimedia_choice_question_text');
    expect(request.jsonSchema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
    const patchSchema = request.jsonSchema.schema.properties.content.properties.textPatches;
    expect(patchSchema.minItems).toBe(1); expect(patchSchema.maxItems).toBe(1);
    expect(patchSchema.items.properties.slotId.enum).toEqual([f.template.slots[0].id]);
    expect(patchSchema.items.properties.text).toMatchObject({ minLength: 1, maxLength: 2000 });
    expect(request.prompt).toContain('SOURCEONLY'); expect(request.prompt).toContain('PRIOR_SOURCE_TASK');
    expect(request.prompt).toContain('FULL OUTER RESPONSE JSON SCHEMA'); expect(request.prompt).toContain('not image inspection');
    expect(request.prompt).not.toContain('images/view-');
    for(const option of f.source.parameters.options)for(const protectedValue of [option.media.params.file.path,option.media.params.alt,option.media.subContentId])expect(request.prompt).not.toContain(protectedValue);
    expect(f.review.mock.calls[0][0]).toMatchObject({ questionType: 'multimedia-choice', relevantContent: f.evidence });
    const reviewPrompt = f.llm.streamCompletion.mock.calls[1][0].prompt;
    expect(reviewPrompt).toContain('SOURCE EXCERPTS (task data): SOURCEONLY');
    const inventory = JSON.parse(reviewPrompt.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\n([^\n]+)/)[1]);
    expect(inventory).toEqual([{ slotId: f.template.slots[0].id, kind: 'body', maxLength: 2000, minLength: 1 }]);
    expect(reviewPrompt).toContain('No image inspection is performed'); expect(reviewPrompt).toContain('required question-body');
    expect(reviewPrompt).not.toContain('images/view-');
    for(const option of f.source.parameters.options)for(const value of [option.media.params.file.path,option.media.params.alt,option.media.subContentId])expect(reviewPrompt).not.toContain(value);
    expect(reviewPrompt).toContain(JSON.stringify(f.template.slots[0].text));expect(reviewPrompt).toContain(JSON.stringify(f.draft.content.textPatches[0].text));
    expect(f.receipts.rows[0].result.questionData.reviewSummary.mediaInspection).toBe('not-performed');
  });

  test.each(['instructions', 'evidence', 'template'])('changed %s under a completed request returns 409 without another draft/review/result', async changed => {
    const f = await fixture(); await f.run();
    const config = changed === 'instructions' ? { customPrompt: 'Use a different source note.' }
      : changed === 'evidence' ? { relevantContent: [{ content: 'Changed selected source.', metadata: { materialId: '888888888888888888888888' } }] }
        : { nativeTemplateVersionId: (await f.privateStore.pinMediaTemplate({ owner, quizId, type: 'multimedia-choice', contentId: 'teacher-multimedia-choice', requestId: 'different-pinned-base' })).id };
    await expect(f.run(config)).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  });

  test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'])
  ('known negative %s verdict remains durable and cannot be replaced by a text/media-scope exemption or paid retry', async field => {
    const f = await fixture(); f.llm.streamCompletion.mockImplementation(async options => ({ content: JSON.stringify(
      options.jsonSchema.name === 'question_semantic_review' ? { ...verdict, [field]: false, issues: ['Invented reading fact.'] } : f.draft), usage: f.draftUsage }));
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    expect(f.receipts.rows[0].phase).toBe('failed'); expect(f.receipts.rows[0].reviewResponse.content).toContain('Invented reading fact');
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', status: 422 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });

  test.each(['draft', 'review'])('unknown %s response fails closed on replay with zero further model calls', async phase => {
    const f = await fixture(); f.llm.streamCompletion.mockImplementation(async options => {
      const review = options.jsonSchema.name === 'question_semantic_review';
      if (review === (phase === 'review')) throw new Error('Unknown provider response');
      return { content: JSON.stringify(f.draft), model: 'draft-model', usage: f.draftUsage };
    });
    if (phase === 'review') await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'REVIEW_UNAVAILABLE' });
    else await expect(f.run()).rejects.toThrow('Unknown provider response');
    const calls = f.llm.streamCompletion.mock.calls.length;
    expect(f.receipts.rows[0].phase).toBe(phase === 'draft' ? 'draft-started' : 'review-started');
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(calls); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });

  test('known draft resumes review only and materialization failure resumes the same private operation without model calls', async () => {
    const f = await fixture(); await f.run();
    Object.assign(f.receipts.rows[0], { phase: 'draft-completed', reviewedDraft: undefined, result: undefined, resultVersionId: undefined });
    f.llm.streamCompletion.mockClear(); f.createActivity.mockClear();
    await f.run(); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.llm.streamCompletion.mock.calls[0][0].jsonSchema.name).toBe('question_semantic_review');
    Object.assign(f.receipts.rows[0], { phase: 'review-completed', result: undefined, resultVersionId: undefined });
    f.llm.streamCompletion.mockClear(); f.createActivity.mockClear(); f.createActivity.mockRejectedValueOnce(new Error('Private write interrupted'));
    await expect(f.run()).rejects.toThrow('Private write interrupted'); expect(f.receipts.rows[0].phase).toBe('review-completed');
    await f.run(); expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.createActivity).toHaveBeenCalledTimes(2);
    expect(f.createActivity.mock.calls[0][0]).toEqual(f.createActivity.mock.calls[1][0]); expect(f.versions).toHaveLength(2);
  });

  test('actual private bytes are rehashed after review; corruption blocks result materialization', async () => {
    const f = await fixture(), review = f.review.getMockImplementation(), asset = f.template.assets[0];
    f.review.mockImplementation(async context => {
      const checked = await review(context);
      await fs.writeFile(path.join(f.storageRoot, f.template.id, asset.storageFile), Buffer.alloc(asset.bytes));
      return checked;
    });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1); expect(f.receipts.rows[0].phase).toBe('review-completed');
    expect(f.resolveTemplate).toHaveBeenNthCalledWith(2, f.template.id, { owner, quizId });
  });

  test('completed replay also checks owned result byte integrity and never republishes corrupted content or buys another model call', async () => {
    const f = await fixture(), first = await f.run(), id = first.questionData.content.nativeActivityVersionId;
    const result = await f.privateStore.resolveMediaActivityVersion(id, { owner, quizId }), asset = result.assets[0];
    await fs.writeFile(path.join(f.storageRoot, id, asset.storageFile), Buffer.alloc(asset.bytes));
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].result).toEqual(first); expect(f.receipts.rows[0].phase).toBe('completed');
  });

  test('full plain multiline task remains intact while the private activity title is collapsed and bounded at a Unicode boundary', async () => {
    const f = await fixture(); f.draft.questionText = 'Reading heading\n' + 'a'.repeat(238) + '🧠' + 'b'.repeat(500);
    const original = f.draft.questionText, result = await f.run(), title = f.createActivity.mock.calls[0][0].title;
    expect(result.questionData.questionText).toBe(original); expect(title.length).toBeLessThanOrEqual(255);
    expect(title).not.toMatch(/[<>\u0000-\u001f]/); expect(Buffer.from(title, 'utf8').toString('utf8')).toBe(title);
    expect((await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId, { owner, quizId })).title).toBe(title);
  });

  test.each(['Turn off the retry setting.','Rename the native activity title.','Change the content title.','修改标题'])('protected request %s is refused before any paid phase or text-only result', async customPrompt => {
    const f = await fixture();
    await expect(f.run({ customPrompt })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST', status: 400 });
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0); expect(f.createActivity).not.toHaveBeenCalled();
  });

  test.each(['cross-owner', 'cross-quiz', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition','image-pair','find-the-hotspot'])('%s template cannot reach draft payment', async change => {
    const f = await fixture(); let config = {};
    if (change === 'cross-owner') config = { userId: '222222222222222222222222' };
    if (change === 'cross-quiz') config = { quizId: '555555555555555555555555' };
    if (['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition','image-pair','find-the-hotspot'].includes(change)) {
      const wrong = await pinOther(f,change);
      config = { nativeTemplateVersionId: wrong.id };
    }
    await expect(f.run(config)).rejects.toMatchObject({ status: 404 });
    expect(f.llm.resolveUserLLMConfig).not.toHaveBeenCalled(); expect(f.llm.streamCompletion).not.toHaveBeenCalled();
    expect(f.receipts.rows).toHaveLength(0); expect(f.createActivity).not.toHaveBeenCalled();
  });

  test.each([undefined, null,'H5P.MemoryGame 1.3','H5P.Agamotto 1.6','H5P.ImageHotspots 1.10','H5P.ImageJuxtaposition 1.5','H5P.ImagePair 1.4','H5P.ImageHotspotQuestion 1.8',
    'H5P.MultiMediaChoice 0.4', 'H5P.MultiMediaChoice 0.3.44'])('trusted resolver library %j must be the exact supported minor', async library => {
    const f = await fixture(); f.resolveTemplate.mockResolvedValue({ ...clone(f.template), library });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0);
  });
  test('a null initial trusted template fails404 before model configuration, receipt allocation or paid calls',async()=>{
    const f=await fixture();f.resolveTemplate.mockResolvedValue(null);
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});expect(f.llm.resolveUserLLMConfig).not.toHaveBeenCalled();
    expect(f.llm.streamCompletion).not.toHaveBeenCalled();expect(f.receipts.rows).toHaveLength(0);
  });
  test.each([undefined,null,'H5P.MemoryGame 1.3','H5P.ImageHotspotQuestion 1.8'])('post-review template library %j cannot pass a same-digest lookalike',async library=>{
    const f=await fixture(),resolve=f.resolveTemplate.getMockImplementation();let reads=0;
    f.resolveTemplate.mockImplementation(async(...args)=>{const value=await resolve(...args);return ++reads%2?value:library===null?null:{...value,library};});
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).not.toHaveBeenCalled();
    expect(f.receipts.rows[0].phase).toBe('review-completed');expect(f.versions).toHaveLength(1);
  });
  test.each([undefined,null,'H5P.MemoryGame 1.3','H5P.ImageHotspotQuestion 1.8'])('new private result library %j fails before completed receipt and can resume with no further model calls',async library=>{
    const f=await fixture();f.createActivity.mockResolvedValueOnce(library===null?null:{id:'888888888888888888888888',library});
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});expect(f.receipts.rows[0].phase).toBe('review-completed');
    expect(f.receipts.rows[0].resultVersionId).toBeUndefined();expect(f.versions).toHaveLength(1);
    const result=await f.run();expect(result.questionData.content.nativeActivityVersionId).toBe(f.receipts.rows[0].resultVersionId);
    expect(f.receipts.rows[0].phase).toBe('completed');expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).toHaveBeenCalledTimes(2);
  });
  test.each([undefined,null,'H5P.MemoryGame 1.3','H5P.ImageHotspotQuestion 1.8'])('completed replay result library %j is never accepted and buys no extra calls or artifact',async library=>{
    const f=await fixture(),first=await f.run();f.resolveActivity.mockResolvedValueOnce(library===null?null:{id:first.questionData.content.nativeActivityVersionId,library});
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].result).toEqual(first);expect(f.receipts.rows[0].phase).toBe('completed');
  });
  test.each([{requestId:undefined},{requestId:'short'},{questionId:'../invalid'},{questionId:undefined}])('invalid stable operation identity %# fails before configuration or payment',async change=>{
    const f=await fixture();await expect(f.run(change)).rejects.toMatchObject({code:'H5P_MEDIA_GENERATION_INPUT',status:400});
    expect(f.llm.resolveUserLLMConfig).not.toHaveBeenCalled();expect(f.llm.streamCompletion).not.toHaveBeenCalled();expect(f.receipts.rows).toHaveLength(0);
  });
  test('mutable teacher source edits/deletion cannot change the pinned baseline or completed replay',async()=>{
    const f=await fixture();f.source.parameters.options.reverse();f.source.parameters.options.forEach(option=>{option.correct=false;});
    f.sources.delete('teacher-multimedia-choice');f.files.clear();const first=await f.run();expect(await f.run()).toEqual(first);
    const result=await f.privateStore.resolveMediaActivityVersion(first.questionData.content.nativeActivityVersionId,{owner,quizId});
    expect(result.parameters.options).toEqual(f.template.parameters.options);expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(3);
  });
  test.each(['page','section','material','excerpt'])('completed operation rechecks exact selected-source %s context before any paid replay',async field=>{
    const f=await fixture();await f.run();const relevantContent=clone(f.evidence);
    if(field==='page')relevantContent[0].metadata.pageNumber=4;if(field==='section')relevantContent[0].metadata.sectionId='changed';
    if(field==='material')relevantContent[0].metadata.materialId='888888888888888888888888';if(field==='excerpt')relevantContent[0].content='Changed source byte.';
    await expect(f.run({relevantContent})).rejects.toMatchObject({code:'H5P_MEDIA_OPERATION_CONFLICT',status:409});
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).toHaveBeenCalledTimes(1);
  });

  test('required question body cannot clear: a blank draft is rejected after one draft without review/artifact',async()=>{
    const f=await fixture();f.draft.content.textPatches[0].text='';
    await expect(f.run()).rejects.toMatchObject({status:400});expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.review).not.toHaveBeenCalled();expect(f.createActivity).not.toHaveBeenCalled();expect(f.versions).toHaveLength(1);
  });

  test.each(['flat-content', 'image-path', 'foreign-slot', 'missing-slot', 'duplicate-slot', 'retry-settings', 'description-limit'])('%s model draft is rejected before review/private version writes', async shape => {
    const f = await fixture();
    if (shape === 'image-path') f.draft.content.image = { path: 'images/invented.png' };
    if (shape === 'foreign-slot') f.draft.content.textPatches[0].slotId = 'invented-foreign-slot';
    if (shape === 'missing-slot') f.draft.content.textPatches.splice(0, 1);
    if (shape === 'duplicate-slot') f.draft.content.textPatches.push({ ...f.draft.content.textPatches[0] });
    if (shape === 'retry-settings') f.draft.content.textPatches[0].behaviour = false;
    if (shape === 'description-limit') f.draft.content.textPatches[0].text = 'h'.repeat(2001);
    const output = shape === 'flat-content' ? f.draft.content : f.draft;
    f.llm.streamCompletion.mockResolvedValue({ content: JSON.stringify(output), usage: f.draftUsage });
    await expect(f.run()).rejects.toThrow(); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.review).not.toHaveBeenCalled(); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });
});
