import { expect, jest, test } from '@jest/globals';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE as guidance,
  MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE as taskScope } from '../../services/multimediaChoiceActivityContracts.js';
import { multimediaChoiceNativeReviewContext } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { QUESTION_MEDIA_REVIEW_INSTRUCTION } from '../../services/questionReviewContract.js';

const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const completion = verdict => jest.fn().mockResolvedValue({ content: JSON.stringify(verdict), model: 'offline-review' });
const draft = () => ({ questionText: 'Recall source facts using the existing teacher image choices.',
  content: multimediaChoiceOwnedFixture().source.parameters });

test('the production native prompt uses the original question, merged representation and bounded text scope after the unchanged media rule', async () => {
  const data = draft(), before = structuredClone(data), complete = completion(passed);
  const result = await reviewQuestionSemantics(data, { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity',
    instructorContext: JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review' },
      ...multimediaChoiceNativeReviewContext({ library: 'H5P.MultiMediaChoice 0.3', parameters: data.content }) }),
    instructorRequest: 'Revise question wording using source evidence while retaining the same teacher target.',
    relevantContent: [{ content: 'Energy drives motion.' }], complete });
  const prompt = complete.mock.calls[0][0].prompt;
  expect(prompt).toContain(guidance); expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
  expect(prompt.lastIndexOf(taskScope)).toBeGreaterThan(prompt.indexOf(QUESTION_MEDIA_REVIEW_INSTRUCTION));
  expect(prompt).toContain('trustedBaselineTaskInstructions');
  expect(prompt).toContain('For answerIsCorrect, compare the revised written question with the original teacher task');
  expect(prompt).toContain('For evidenceIsSufficient, require selected-source support');
  expect(prompt).toContain('inherited text is not exempt from normal semantic checks');
  expect(prompt).toContain('remain unverified and require human inspection');
  expect(result.qualityReview).toBe('ai-semantic-reviewed');
  expect(result.reviewSummary.mediaInspection).toBe('not-performed'); expect(data).toEqual(before);
});

test('normal compact review retains the trusted question-body slot contract without inheriting native merged guidance', async () => {
  const complete = completion(passed);
  await reviewQuestionSemantics({ questionText: 'Source task', correctAnswer: null,
    content: { textPatches: [{ slotId: 'opaque-question', text: 'Retain the existing teacher image target.' }] } },
  { questionType: 'multimedia-choice', complete });
  const prompt = complete.mock.calls[0][0].prompt;
  expect(prompt).not.toContain(guidance); expect(prompt).not.toContain(taskScope);
  expect(prompt).toContain('one required question-body text slot'); expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
});

test.each(['H5P.ImagePair 1.4', 'H5P.ImageHotspotQuestion 1.8', 'H5P.Chart 1.2', 'H5P.MultiMediaChoice 0.4'])(
  'the Multimedia Choice text scope does not apply to %s', async questionType => {
    const complete = completion(passed); await reviewQuestionSemantics(draft(), { questionType, complete });
    const prompt = complete.mock.calls[0][0].prompt;
    expect(prompt).not.toContain(taskScope); expect(prompt).toContain(QUESTION_MEDIA_REVIEW_INSTRUCTION);
  });

test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'])(
  'a negative native %s verdict remains blocking', async field => {
    const data = draft(), before = structuredClone(data), complete = completion({ ...passed, [field]: false,
      issues: ['The revision conflicts with its teacher task or selected evidence.'] });
    await expect(reviewQuestionSemantics(data, { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity', complete }))
      .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', rejectedDraft: { reviewSummary: { checks: { [field]: false } } } });
    expect(complete).toHaveBeenCalledTimes(1); expect(data).toEqual(before);
  });

test.each([
  ['changed target', 'answerIsCorrect', 'Select different teacher images.', 'ANSWER_INVALID'],
  ['new visual assertion', 'answerIsCorrect', 'The first image visibly contains a red cell.', 'ANSWER_INVALID'],
  ['contradictory question', 'contentIsValid', 'Select the teacher images without selecting any image.', 'ANSWER_INVALID'],
  ['unsupported source claim', 'evidenceIsSufficient', 'The source says energy is created from nothing.', 'EVIDENCE_INSUFFICIENT']
])('bounded native review still rejects %s', async (label, field, wording, reason) => {
  const data = draft(); data.content.question = `<p>${wording}</p>`;
  const complete = completion({ ...passed, [field]: false, issues: [`Rejected ${label}.`] });
  await expect(reviewQuestionSemantics(data, { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity',
    relevantContent: [{ content: 'Energy drives motion.' }], complete }))
    .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: reason });
  expect(complete).toHaveBeenCalledTimes(1);
});

test('a negative visual-inspection verdict cannot be silently converted into text approval', async () => {
  const complete = completion({ ...passed, answerIsCorrect: false, evidenceIsSufficient: false,
    issues: ['The reviewer cannot inspect the retained teacher images or certify their key.'] });
  await expect(reviewQuestionSemantics(draft(), { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity', complete }))
    .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
  expect(complete).toHaveBeenCalledTimes(1);
});

test('inherited visible feedback still receives ordinary semantic and independent arithmetic checks', async () => {
  const data = draft(); data.content.overallFeedback[0].feedback = 'Two plus two equals five.';
  await expect(reviewQuestionSemantics(data, { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity',
    complete: completion({ ...passed, feedbackIsConsistent: false, issues: ['The inherited feedback contradicts the task.'] }) }))
    .rejects.toMatchObject({ qualityFailureReason: 'FEEDBACK_INVALID' });
  await expect(reviewQuestionSemantics(data, { questionType: 'H5P.MultiMediaChoice 0.3', scope: 'activity',
    complete: completion({ ...passed, calculations: [{ expression: '2+2', result: 5 }] }) }))
    .rejects.toMatchObject({ qualityFailureReason: expect.stringMatching(/^ARITHMETIC_/) });
});
