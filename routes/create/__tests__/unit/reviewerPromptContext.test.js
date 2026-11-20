import { describe, expect, jest, test } from '@jest/globals';

const review = jest.fn(async ({ draft }) => ({ ...draft, qualityReview: 'ai-reviewed' }));
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { default: llmService } = await import('../../services/llmService.js');
jest.spyOn(questionAuthoringStrategies, 'resolve').mockReturnValue({ review });

const base = {
  questionType: 'multiple-choice',
  repairDraft: { questionText: 'Where does photosynthesis occur?', content: { options: [] } },
  learningObjective: 'Describe photosynthesis.',
  courseContext: 'Biology 12',
  customPrompt: 'COURSE-LEVEL PROMPT INSTRUCTIONS (system):\nWrite the individual question.\n\nSINGLE-QUESTION TASK: one item',
  instructorPrompt: 'SINGLE-QUESTION TASK: one item',
  relevantContent: [],
  llmConfig: { provider: 'openai', model: 'gpt-test' }
};

describe('reviewer instructor context', () => {
  test('a batch-supplied review context replaces generator guidance', async () => {
    review.mockClear();
    await llmService.repairQuestionFeedback({ ...base, reviewContext: 'COURSE-LEVEL PROMPT INSTRUCTIONS (course):\nUse SI units.' });
    const { instructorContext, instructorRequest } = review.mock.calls[0][0];
    expect(instructorContext).toContain('Use SI units.');
    expect(instructorContext).toContain('Describe photosynthesis.');
    expect(instructorContext).not.toContain('Write the individual question');
    expect(instructorRequest).toBe('SINGLE-QUESTION TASK: one item');
  });

  test('an empty batch review context sends only the objective and course context', async () => {
    review.mockClear();
    await llmService.repairQuestionFeedback({ ...base, reviewContext: '' });
    expect(review.mock.calls[0][0].instructorContext).toBe('Describe photosynthesis.\n\nBiology 12');
  });

  test('callers without a review context keep the full prompt', async () => {
    review.mockClear();
    await llmService.repairQuestionFeedback(base);
    expect(review.mock.calls[0][0].instructorContext).toContain('Write the individual question');
  });
});
