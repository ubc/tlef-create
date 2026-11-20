import { expect, jest, test } from '@jest/globals';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { IMAGE_PAIR_NATIVE_REVIEW_GUIDANCE } from '../../services/imagePairActivityContracts.js';
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
  feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const completion = verdict => jest.fn().mockResolvedValue({ content: JSON.stringify(verdict), model: 'offline-native-pair-review' });
const draft = () => ({ questionText: 'Use course evidence to guide matching.', content: imagePairOwnedFixture().source.parameters });
test('actual native review receives its merged-template guidance through the production service without a harness-only override', async () => {
  const value = draft(), before = structuredClone(value), model = completion(passed);
  const result = await reviewQuestionSemantics(value, { questionType: 'H5P.ImagePair 1.4', scope: 'activity',
    instructorContext: JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review' } }),
    instructorRequest: 'Revise task wording using the selected course source; preserve the teacher pairs and settings.',
    relevantContent: [{ content: 'The course source states its relationships explicitly.' }], complete: model });
  const prompt = model.mock.calls[0][0].prompt;
  expect(prompt).toContain(IMAGE_PAIR_NATIVE_REVIEW_GUIDANCE);
  expect(prompt).not.toContain('Revise only its single required task-description text slot through the exact trusted opaque slot ID.');
  expect(prompt).toContain('not themselves automatically graded'); expect(prompt).toContain('requires human inspection');
  expect(prompt).toContain(JSON.stringify(value)); expect(model).toHaveBeenCalledTimes(1);
  expect(result.qualityReview).toBe('ai-semantic-reviewed'); expect(result.reviewSummary.mediaInspection).toBe('not-performed');
  expect(value).toEqual(before);
});
test('normal compact Pair review continues to require its exact trusted slot rather than native representation', async () => {
  const model = completion(passed);
  await reviewQuestionSemantics({ questionText: 'Source-guided task', correctAnswer: null,
    content: { textPatches: [{ slotId: 'opaque-owned-slot', text: 'Read the course source and match teacher images.' }] } },
  { questionType: 'image-pair', complete: model });
  expect(model.mock.calls[0][0].prompt).toContain('Revise only its single required task-description text slot through the exact trusted opaque slot ID.');
  expect(model.mock.calls[0][0].prompt).not.toContain(IMAGE_PAIR_NATIVE_REVIEW_GUIDANCE);
});
test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'])
('preserved-template native guidance does not bypass a failed %s verdict', async field => {
  const model = completion({ ...passed, [field]: false, issues: ['The proposed task violates the supplied teaching evidence.'] });
  await expect(reviewQuestionSemantics(draft(), { questionType: 'H5P.ImagePair 1.4', scope: 'activity', complete: model }))
    .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
  expect(model).toHaveBeenCalledTimes(1);
});
test('other owned native types retain their established review path', async () => {
  const model = completion(passed);
  await reviewQuestionSemantics({ questionText: 'Reading', content: {} }, { questionType: 'H5P.ImageJuxtaposition 1.5', complete: model });
  expect(model.mock.calls[0][0].prompt).not.toContain(IMAGE_PAIR_NATIVE_REVIEW_GUIDANCE);
});
