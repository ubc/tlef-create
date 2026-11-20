import { expect,jest,test } from '@jest/globals';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { IMAGE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE as guidance,
  IMAGE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE as taskScope } from '../../services/imageHotspotQuestionActivityContracts.js';
import { imageHotspotQuestionNativeReviewContext } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { QUESTION_MEDIA_REVIEW_INSTRUCTION } from '../../services/questionReviewContract.js';
const passed={contentIsValid:true,answerIsCorrect:true,rubricIsAppropriate:true,feedbackIsConsistent:true,followsInstructorRequest:true,evidenceIsSufficient:true,issues:[],calculations:[]};
const completion=verdict=>jest.fn().mockResolvedValue({content:JSON.stringify(verdict),model:'offline-review'});
const draft=()=>({questionText:'Recall the course source while using the original teacher visual task.',content:imageHotspotQuestionOwnedFixture().source.parameters});
test('actual native review receives the production merged-representation guidance without harness-only exemptions',async()=>{
  const data=draft(),before=structuredClone(data),complete=completion(passed);
  const result=await reviewQuestionSemantics(data,{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',
    instructorContext:JSON.stringify({workflowContext:{stage:'native_revision_candidate_review'},
      ...imageHotspotQuestionNativeReviewContext({library:'H5P.ImageHotspotQuestion 1.8',parameters:data.content})}),
    instructorRequest:'Revise task wording using selected source evidence and preserve the teacher visual target.',relevantContent:[{content:'Energy drives motion.'}],complete});
  const prompt=complete.mock.calls[0][0].prompt;expect(prompt).toContain(guidance);expect(prompt).toContain('require human inspection');
  expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
  expect(prompt.lastIndexOf(taskScope)).toBeGreaterThan(prompt.indexOf(QUESTION_MEDIA_REVIEW_INSTRUCTION));
  expect(prompt).toContain('trustedBaselineTaskInstructions');
  expect(prompt).toContain('For answerIsCorrect, compare the revised written instructions with that original teacher task');
  expect(prompt).toContain('For evidenceIsSufficient, require selected-source support for all newly introduced course claims');
  expect(prompt).toContain('Lack of image pixels alone is not a reason');
  expect(prompt).toContain('inherited text is not exempt from normal semantic checks');
  expect(prompt).toContain('does not certify the visual meaning, placement or correctness of the teacher image/key');
  expect(prompt).toContain('imageHotspotQuestion.hotspotSettings.taskDescription');expect(prompt).toContain('not themselves automatically graded');
  expect(prompt).not.toContain('Revise only its single required AI taskDescription text slot through the exact trusted opaque ID.');
  expect(result.qualityReview).toBe('ai-semantic-reviewed');expect(result.reviewSummary.mediaInspection).toBe('not-performed');expect(data).toEqual(before);
});
test('normal compact review still requires the trusted single task slot',async()=>{
  const complete=completion(passed);await reviewQuestionSemantics({questionText:'Source task',correctAnswer:null,content:{textPatches:[{slotId:'opaque-task',text:'Recall source facts while locating the same teacher target.'}]}},{questionType:'find-the-hotspot',complete});
  const prompt=complete.mock.calls[0][0].prompt;expect(prompt).not.toContain(guidance);expect(prompt).toContain('Revise only its single required AI taskDescription text slot through the exact trusted opaque ID.');
  expect(prompt).not.toContain(taskScope);expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
});
test.each(['H5P.ImagePair 1.4','H5P.ImageHotspots 1.10','H5P.Chart 1.2','H5P.ImageHotspotQuestion 1.9'])('native task-revision scope does not change the media rules for %s',async questionType=>{
  const complete=completion(passed);await reviewQuestionSemantics(draft(),{questionType,complete});
  const prompt=complete.mock.calls[0][0].prompt;
  expect(prompt).not.toContain(taskScope);expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
});
test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'])('native owned-template guidance does not bypass negative %s',async field=>{
  const complete=completion({...passed,[field]:false,issues:['The revision violates the supplied teacher task or evidence.']});
  await expect(reviewQuestionSemantics(draft(),{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',complete})).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW'});
  expect(complete).toHaveBeenCalledTimes(1);
});
test.each([
  ['changed teacher target','answerIsCorrect','Find a different lower-right target.','The candidate changes the original teacher-defined target.','ANSWER_INVALID'],
  ['new visual assertion','answerIsCorrect','The upper-left target visibly contains a red cell.','The candidate invents image contents not described by the original teacher task or source.','ANSWER_INVALID'],
  ['contradictory visible task text','contentIsValid','Find the teacher target and do not select any region.','The candidate instructions contradict the existing learner action.','ANSWER_INVALID'],
  ['unsupported course claim','evidenceIsSufficient','The course states that energy is created from nothing.','The added course claim is absent from and contradicts the supplied source.','EVIDENCE_INSUFFICIENT']
])('bounded scope still rejects %s without rewriting the reviewer verdict',async(_case,field,task,issue,reason)=>{
  const data=draft();data.content.imageHotspotQuestion.hotspotSettings.taskDescription=task;
  const complete=completion({...passed,[field]:false,issues:[issue]});
  await expect(reviewQuestionSemantics(data,{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',
    relevantContent:[{content:'Energy drives motion.'}],complete}))
    .rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:reason,
      rejectedDraft:{reviewSummary:{checks:{[field]:false}}}});
  expect(complete).toHaveBeenCalledTimes(1);
});
test('a negative pixel-inspection verdict is never automatically coerced into a passing text review',async()=>{
  const complete=completion({...passed,answerIsCorrect:false,evidenceIsSufficient:false,
    issues:['The supplied wording follows the original teacher task, but the reviewer cannot inspect the unchanged teacher image/key.']});
  await expect(reviewQuestionSemantics(draft(),{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',complete}))
    .rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:'EVIDENCE_INSUFFICIENT',
      rejectedDraft:{reviewSummary:{checks:{answerIsCorrect:false,evidenceIsSufficient:false}}}});
  expect(complete).toHaveBeenCalledTimes(1);
});
test('an inherited visible feedback contradiction remains a blocking negative verdict',async()=>{
  const data=draft();data.content.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText='The correct target is the incorrect target.';
  const complete=completion({...passed,feedbackIsConsistent:false,issues:['The supplied inherited feedback visibly contradicts the teacher task.']});
  await expect(reviewQuestionSemantics(data,{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',complete}))
    .rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:'FEEDBACK_INVALID'});
  expect(complete).toHaveBeenCalledTimes(1);
});
test('the bounded text scope keeps independent arithmetic verification despite an all-true verdict',async()=>{
  const data=draft();data.content.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText='Two plus two equals five.';
  const complete=completion({...passed,calculations:[{expression:'2+2',result:5}]});
  await expect(reviewQuestionSemantics(data,{questionType:'H5P.ImageHotspotQuestion 1.8',scope:'activity',complete}))
    .rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:expect.stringMatching(/^ARITHMETIC_/)});
  expect(complete).toHaveBeenCalledTimes(1);
});
