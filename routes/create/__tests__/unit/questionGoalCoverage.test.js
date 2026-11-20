import { expect, jest, test } from '@jest/globals';
import { reviewQuestionWithDefaultPolicy } from '../../services/questionSemanticReview.js';
import { QuestionAIStrategyRegistry } from '../../services/questionAuthoringStrategies.js';
import { generateWithRework } from '../../services/questionRework.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_GOAL_COVERAGE_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS,
  QUESTION_SUPPORT_GOAL_COVERAGE_POLICY_VERSION, requiredLearningGoalReviewMode,
  requiredLearningGoalReviewInstruction, learningGoalCoverageSummary } from '../../services/questionReviewContract.js';
import { listH5PTypeAdapters } from '../../config/h5pTypeAdapterRegistry.js';
import Question from '../../models/Question.js';
import RejectedQuestionDraft from '../../models/RejectedQuestionDraft.js';

const goals = [{ id: 'lo-2', text: 'Apply Newton II to infer acceleration from the net force.' },
  { id: 'lo-3', text: 'Identify the equal and opposite interaction forces acting on different objects under Newton III.' }];
const draft = { questionText: 'A net force acts on a cart. Calculate its acceleration.', correctAnswer: '2', explanation: 'Use F=ma.',
  content: { options: [
    { text: '2', isCorrect: true, chosenFeedback: 'Correct.', notChosenFeedback: 'Missed.' },
    { text: '4', isCorrect: false, chosenFeedback: 'Incorrect.', notChosenFeedback: 'Correct omission.' }
  ] } };
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
  followsInstructorRequest: true, feedbackIsConsistent: true, evidenceIsSufficient: true, issues: [], calculations: [],
  explanation: draft.explanation, feedback: draft.content.options.map(option => ({
    optionText: option.text, isCorrect: option.isCorrect, rationale: 'Calculate acceleration from the supplied force and mass.', calculations: []
  })) };
const formats = ['multiple-choice', 'essay', 'cloze'];
const completion = verdict => jest.fn().mockResolvedValue({ content: JSON.stringify(verdict) });
const payload = (questionType, goalCoverage) => {
  const { feedback, explanation, ...generic } = passed;
  return { ...(questionType === 'multiple-choice' ? passed : generic), ...(goalCoverage === undefined ? {} : { goalCoverage }) };
};
const covered = goals.map(goal => ({ id: goal.id, isCovered: true }));

test.each(formats)('%s rejects an omitted merged goal even when every general verdict is true, in the same review call', async questionType => {
  const complete = completion(payload(questionType, [{ id: 'lo-2', isCovered: true }, { id: 'lo-3', isCovered: false }]));
  await expect(reviewQuestionWithDefaultPolicy({ draft, questionType, requiredLearningGoals: goals, complete }))
    .rejects.toMatchObject({ qualityFailureReason: 'INSTRUCTION_MISMATCH', repairKind: 'redraft', rejectedDraft: {
      issues: [expect.stringContaining('lo-3')], reviewSummary: {
        checks: { followsInstructorRequest: false }, goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION,
        goalCoverage: [{ id: 'lo-2', isCovered: true }, { id: 'lo-3', isCovered: false }]
      }
    } });
  expect(complete).toHaveBeenCalledTimes(1);
  const request = complete.mock.calls[0][0];
  for (const goal of goals) expect(request.prompt).toContain(goal.text);
  expect(request.prompt).toContain('Merely listing the goal');
  expect(request.prompt).toContain('Do not delegate these required goals to other batch questions');
  expect(request.jsonSchema.schema.required).toContain('goalCoverage');
  expect(request.jsonSchema.schema.properties.goalCoverage.items.properties.id.enum).toEqual(goals.map(goal => goal.id));
});

test.each([
  ['missing', undefined], ['partial', [covered[0]]], ['duplicate', [covered[0], covered[0]]],
  ['unknown ID', [covered[0], { id: 'unrelated', isCovered: true }]],
  ['nonboolean', [covered[0], { id: 'lo-3', isCovered: 'yes' }]],
  ['extra item', [...covered, { id: 'lo-4', isCovered: true }]],
  ['extra field', [covered[0], { ...covered[1], correctedQuestion: 'A different task.' }]]
])('%s coverage cannot pass either default reviewer', async (_label, goalCoverage) => {
  for (const questionType of ['multiple-choice', 'essay']) {
    const complete = completion(payload(questionType, goalCoverage));
    await expect(reviewQuestionWithDefaultPolicy({ draft, questionType, requiredLearningGoals: goals, complete }))
      .rejects.toMatchObject({ qualityFailureReason: 'INSTRUCTION_MISMATCH' });
    expect(complete).toHaveBeenCalledTimes(1);
  }
});

test.each(formats)('%s exact passing coverage is persisted in bounded summaries without changing the original task', async questionType => {
  const complete = completion(payload(questionType, [...covered].reverse()));
  const checked = await reviewQuestionWithDefaultPolicy({ draft, questionType, requiredLearningGoals: goals, complete });
  expect(complete).toHaveBeenCalledTimes(1);
  expect(checked.questionText).toBe(draft.questionText); expect(checked.correctAnswer).toBe(draft.correctAnswer);
  expect(checked.reviewSummary).toMatchObject({ policyVersion: QUESTION_REVIEW_POLICY_VERSION,
    goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION, goalCoverage: covered });
  const stored = new Question({ generationMetadata: { reviewSummary: checked.reviewSummary } }).toObject();
  expect(stored.generationMetadata.reviewSummary.goalCoverage).toEqual(covered);
  const rejected = new RejectedQuestionDraft({ reviewSummary: checked.reviewSummary }).toObject();
  expect(rejected.reviewSummary.goalCoverage).toEqual(covered);
  expect(JSON.stringify(checked.reviewSummary)).not.toContain(goals[0].text);
});

test('missing merged-goal coverage uses the existing one full-item repair, retaining the exact obligations', async () => {
  const complete = completion(payload('multiple-choice', covered));
  complete.mockResolvedValueOnce({ content: JSON.stringify(payload('multiple-choice', [covered[0], { ...covered[1], isCovered: false }])) });
  const generate = jest.fn(async config => reviewQuestionWithDefaultPolicy({ draft, questionType: config.questionType,
    requiredLearningGoals: config.requiredLearningGoals, complete }));
  const onRepair = jest.fn();
  await expect(generateWithRework({ config: { questionType: 'multiple-choice', requiredLearningGoals: goals, customPrompt: 'Combine the two original goals in this item.' },
    generate, onAttempt: async () => {}, onRepair, enabled: true })).resolves.toMatchObject({ reviewSummary: { goalCoverage: covered } });
  expect(generate).toHaveBeenCalledTimes(2); expect(complete).toHaveBeenCalledTimes(2);
  expect(onRepair).toHaveBeenCalledWith('instructions');
  expect(generate.mock.calls[1][0].requiredLearningGoals).toEqual(goals);
  expect(generate.mock.calls[1][0].repairDraft).toBeUndefined();
});

test('a custom strategy cannot bypass the additional goal contract with generic passing metadata', async () => {
  const summary = { kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION, mediaInspection: 'not-performed',
    checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) };
  const registry = new QuestionAIStrategyRegistry();
  for (const goalSummary of [{}, { goalCoveragePolicyVersion: 'older', goalCoverage: covered },
    { goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION, goalCoverage: [covered[0]] }]) {
    registry.register('essay', { id: 'custom-goal-review', review: async ({ draft }) => ({ ...draft,
      qualityReview: 'ai-semantic-reviewed', reviewSummary: { ...summary, ...goalSummary } }) }, { replace: true });
    await expect(registry.resolve('essay').review({ draft, requiredLearningGoals: goals })).rejects.toMatchObject({
      qualityFailureReason: 'INSTRUCTION_MISMATCH', repairKind: 'redraft'
    });
  }
  registry.register('essay', { id: 'custom-complete-goal-review', review: async ({ draft }) => ({ ...draft,
    qualityReview: 'ai-semantic-reviewed', reviewSummary: { ...summary, goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION, goalCoverage: covered } }) }, { replace: true });
  await expect(registry.resolve('essay').review({ draft, requiredLearningGoals: goals })).resolves.toMatchObject({ reviewSummary: { goalCoverage: covered } });
  // A prior ordinary review remains valid when this extra contract is absent.
  registry.register('essay', { id: 'ordinary-review', review: async ({ draft }) => ({ ...draft,
    qualityReview: 'ai-semantic-reviewed', reviewSummary: summary }) }, { replace: true });
  await expect(registry.resolve('essay').review({ draft })).resolves.toMatchObject({ reviewSummary: summary });
});

test('the extra coverage check preserves insufficient-evidence priority and never automatically redrafts unsupported content', async () => {
  const complete = completion({ ...payload('essay'), evidenceIsSufficient: false });
  const generate = jest.fn(async () => reviewQuestionWithDefaultPolicy({ draft, questionType: 'essay', requiredLearningGoals: goals, complete }));
  await expect(generateWithRework({ config: {}, generate, onAttempt: async () => {}, enabled: true }))
    .rejects.toMatchObject({ qualityFailureReason: 'EVIDENCE_INSUFFICIENT', repairKind: 'none' });
  expect(generate).toHaveBeenCalledTimes(1); expect(complete).toHaveBeenCalledTimes(1);
});

const resourceTypes = ['summary', 'information-wall', 'advent-calendar', 'impressive-presentation', 'kewar-code',
  'timeline', 'chart', 'course-presentation', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'virtual-tour',
  'interactive-video', 'collage', 'image-slider', 'audio', 'iframe-embed', 'ar-scavenger'];
const responseTypes = ['discussion', 'documentation-tool', 'structure-strip', 'cornell-notes', 'personality-quiz',
  'questionnaire', 'audio-recorder'];
const assessmentTypes = ['multiple-choice', 'true-false', 'flashcard', 'guess-the-answer', 'matching', 'ordering', 'cloze',
  'mark-the-words', 'single-choice-set', 'essay', 'sort-paragraphs', 'crossword', 'branching-scenario', 'find-the-words',
  'advanced-blanks', 'flashcards', 'game-map', 'speak-the-words', 'speak-the-words-set', 'h5p-summary', 'arithmetic-quiz',
  'drag-and-drop', 'memory-game', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation',
  'image-sequencing', 'find-multiple-hotspots'];

test('all54 normal contracts have an explicit audited role, with only the two dedicated native-reading aliases admitted', () => {
  const normal = listH5PTypeAdapters().filter(adapter => adapter.aiEnabled).map(adapter => adapter.type);
  expect(normal).toHaveLength(54);
  expect([...resourceTypes, ...responseTypes, ...assessmentTypes].sort()).toEqual([...normal].sort());
  for (const type of resourceTypes) expect(requiredLearningGoalReviewMode(type)).toBe('instructional-support');
  for (const type of responseTypes) expect(requiredLearningGoalReviewMode(type)).toBe('learner-response-support');
  for (const type of assessmentTypes) expect(requiredLearningGoalReviewMode(type)).toBe('assessment');
  for (const type of ['H5P.IFrameEmbed 1.0', 'H5P.ARScavenger 1.4']) expect(requiredLearningGoalReviewMode(type)).toBe('instructional-support');
  for (const type of ['H5P.Column 1.18', 'H5P.InteractiveBook 1.11', 'H5P.CoursePresentation 1.26',
    'H5P.CoursePresentation 1.27', 'H5P.Accordion 1.0', 'H5P.Audio 1.5', 'H5P.Questionnaire 1.3',
    'H5P.InteractiveVideo 1.28', 'H5P.ThreeImage 0.5', 'H5P.ARScavenger 1.5', 'H5P.IFrameEmbed 1.1',
    'iframe-embed-lookalike', undefined]) expect(requiredLearningGoalReviewMode(type)).toBe('assessment');
});

test.each([...resourceTypes, ...responseTypes])('%s keeps exact goal mechanics and records role provenance without changing legacy policy or no-goal readers', questionType => {
  const summary = learningGoalCoverageSummary(goals, covered, { questionType });
  expect(summary).toEqual({ goalCoveragePolicyVersion: 'required-goal-coverage-v1', goalCoverage: covered,
    goalCoverageMode: requiredLearningGoalReviewMode(questionType), goalCoverageModePolicyVersion: QUESTION_SUPPORT_GOAL_COVERAGE_POLICY_VERSION });
  expect(requiredLearningGoalReviewInstruction(goals, { questionType })).toContain(JSON.stringify(goals));
  expect(requiredLearningGoalReviewInstruction([], { questionType })).toBe('');
  expect(learningGoalCoverageSummary([], [], { questionType })).toEqual({});
  expect(learningGoalCoverageSummary(goals, covered)).toEqual({ goalCoveragePolicyVersion: 'required-goal-coverage-v1', goalCoverage: covered });
});

test('the arithmetic exception remains assessment and checks actual generator capability rather than demanding an impossible fixed key', () => {
  const instruction = requiredLearningGoalReviewInstruction(goals, { questionType: 'arithmetic-quiz' });
  expect(requiredLearningGoalReviewMode('arithmetic-quiz')).toBe('assessment');
  expect(instruction).toContain('saved generator operation, arithmetic/equation mode, level and active fraction settings');
  expect(instruction).toContain('Do not demand or invent fixed operands');
  expect(instruction).toContain('fixed-source-question requirements');
  expect(learningGoalCoverageSummary(goals, covered, { questionType: 'arithmetic-quiz' })).not.toHaveProperty('goalCoverageMode');
  expect(requiredLearningGoalReviewInstruction(goals, { questionType: 'essay' }))
    .toBe(requiredLearningGoalReviewInstruction(goals));
});
