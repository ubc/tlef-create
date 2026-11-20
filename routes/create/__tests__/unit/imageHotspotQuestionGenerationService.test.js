import { afterEach, expect, jest, test } from '@jest/globals';
import { imageHotspotQuestionGenerationFixture, owner, quizId, verdict } from '../fixtures/imageHotspotQuestionGenerationFixture.js';
import { stripImageHotspotQuestionProtectedComparison } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
const fixtures=[];
async function fixture(){const f=await imageHotspotQuestionGenerationFixture();fixtures.push(f);return f;}
afterEach(async()=>{await Promise.all(fixtures.splice(0).map(f=>f.dispose()));});

test('same-request concurrent generation, saved replay and source-grounded review retain the immutable visual task with only one draft/review',async()=>{
  const f=await fixture(),onStreamChunk=jest.fn();
  // Real template byte checks may finish in either order. Hold the first
  // draft so the streaming caller owns the operation before its peer joins.
  let releaseDraft, startedDraft;
  const heldDraft=new Promise(resolve=>{releaseDraft=resolve;});
  const draftStarted=new Promise(resolve=>{startedDraft=resolve;});
  const complete=f.llm.streamCompletion.getMockImplementation();
  f.llm.streamCompletion.mockImplementation(async(...args)=>{
    if(args[0].jsonSchema?.name!=='question_semantic_review'){startedDraft();await heldDraft;}
    return complete(...args);
  });
  const firstRequest=f.run({}, {streaming:true,onStreamChunk});
  await draftStarted;
  const joinedRequest=f.run();
  releaseDraft();
  const [first,joined]=await Promise.all([firstRequest,joinedRequest]);
  expect(joined).toEqual(first);expect(await f.run()).toEqual(first);expect(onStreamChunk).toHaveBeenCalled();
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.review).toHaveBeenCalledTimes(1);expect(f.createActivity).toHaveBeenCalledTimes(1);
  expect(f.receipts.rows[0].phase).toBe('completed');expect(first.questionData).toMatchObject({type:'find-the-hotspot',correctAnswer:null,
    generationMetadata:{qualityReview:'ai-semantic-reviewed',nativeTemplateVersionId:f.template.id,usage:{promptTokens:200,completionTokens:40,totalTokens:240}}});
  const id=first.questionData.content.nativeActivityVersionId;
  expect(first.questionData.content).toEqual({nativeActivityVersionId:id});
  const result=await f.privateStore.resolveMediaActivityVersion(id,{owner,quizId});
  expect(stripImageHotspotQuestionProtectedComparison(result.parameters)).toEqual(stripImageHotspotQuestionProtectedComparison(f.template.parameters));
  expect(result.slots[0].text).toBe(f.draft.content.textPatches[0].text);expect(result.assets).toEqual(f.template.assets);
  const draftPrompt=f.llm.streamCompletion.mock.calls[0][0].prompt,reviewPrompt=f.llm.streamCompletion.mock.calls[1][0].prompt;
  for(const prompt of [draftPrompt,reviewPrompt]){
    expect(prompt).toContain('SOURCEONLY');expect(prompt).not.toContain('images/teacher-hotspot-question.png');
    expect(prompt).not.toContain('computedSettings');expect(prompt).not.toContain('Teacher correct region & original feedback');
  }
  expect(draftPrompt).toContain('PRIOR_SOURCE_TASK');
  expect(reviewPrompt).toContain('TRUSTED ORIGINAL TEACHER TASK (server-provided task data):');
  expect(reviewPrompt).toContain(JSON.stringify({originalTeacherTask:f.template.slots[0].text}).slice(1,-1));
  expect(reviewPrompt).toContain(f.draft.content.textPatches[0].text);
  expect(f.draft.content.textPatches[0].text).not.toBe(f.template.slots[0].text);expect(reviewPrompt).toContain('minLength":1');expect(reviewPrompt).toContain('maxLength":255');
  expect(first.questionData.reviewSummary.mediaInspection).toBe('not-performed');
});

test.each(['instructions','evidence'])('changed %s under the saved operation fails409 without another draft/review/result',async kind=>{
  const f=await fixture();await f.run();
  await expect(f.run(kind==='instructions'?{customPrompt:'Use a different source note.'}:{relevantContent:[{content:'Changed source evidence.'}]}))
    .rejects.toMatchObject({status:409,code:'H5P_MEDIA_OPERATION_CONFLICT'});
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).toHaveBeenCalledTimes(1);
});

test.each(['Move the correct hotspot.','Change teacher feedback.','Replace the background image.','Disable retry.'])('protected request %s fails before draft/review or persisted operation',async customPrompt=>{
  const f=await fixture();await expect(f.run({customPrompt})).rejects.toMatchObject({status:400,code:'H5P_MEDIA_REQUEST'});
  expect(f.llm.streamCompletion).not.toHaveBeenCalled();expect(f.receipts.rows).toHaveLength(0);expect(f.createActivity).not.toHaveBeenCalled();
});

test('negative independent evidence verdict is durable and cannot produce a result or buy another review',async()=>{
  const f=await fixture();f.llm.streamCompletion.mockImplementation(async options=>({content:JSON.stringify(options.jsonSchema.name==='question_semantic_review'
    ?{...verdict,evidenceIsSufficient:false,issues:['The task invents an unsupported source fact.']}:f.draft)}));
  await expect(f.run()).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:'EVIDENCE_INSUFFICIENT'});
  expect(f.receipts.rows[0].phase).toBe('failed');await expect(f.run()).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',status:422});
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);expect(f.createActivity).not.toHaveBeenCalled();expect(f.versions).toHaveLength(1);
});

test.each(['draft','review'])('uncertain %s response cannot silently buy another model call or materialize native content',async phase=>{
  const f=await fixture();f.llm.streamCompletion.mockImplementation(async options=>{
    const review=options.jsonSchema.name==='question_semantic_review';if(review===(phase==='review'))throw new Error('Unknown provider response');
    return {content:JSON.stringify(f.draft),model:'offline-draft'};
  });
  await expect(f.run()).rejects.toThrow();const calls=f.llm.streamCompletion.mock.calls.length;
  await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_OUTCOME_UNCERTAIN',status:409});
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(calls);expect(f.createActivity).not.toHaveBeenCalled();
});

test.each(['', 'x'.repeat(256)])('invalid required/oversized native task is refused after draft and before semantic review or media copy %#',async text=>{
  const f=await fixture();f.draft.content.textPatches[0].text=text;
  await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT'});
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);expect(f.review).not.toHaveBeenCalled();expect(f.createActivity).not.toHaveBeenCalled();
});
