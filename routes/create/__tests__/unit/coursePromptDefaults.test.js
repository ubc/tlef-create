import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { GENERAL_SYSTEM_PROMPTS } from '../../services/coursePromptDefaults.js';
import coursePromptService from '../../services/coursePromptService.js';
import CoursePromptOverride from '../../models/CoursePromptOverride.js';
import SystemPromptTemplate from '../../models/SystemPromptTemplate.js';
import UserPromptOverride from '../../models/UserPromptOverride.js';

afterEach(() => jest.restoreAllMocks());

describe('course prompt task responsibilities', () => {
  test('keeps blueprint planning separate from question writing', () => {
    const blueprint = GENERAL_SYSTEM_PROMPTS['quiz-blueprint'];
    const generation = GENERAL_SYSTEM_PROMPTS['question-generation'];

    expect(blueprint).toContain('QUIZ BLUEPRINT PLANNING');
    expect(blueprint).toContain('Do not draft question stems');
    expect(generation).toContain('QUESTION CONTENT GENERATION');
    expect(generation).toContain('Write the individual question');
    expect(blueprint).not.toBe(generation);
  });

  test('uses stored system allocation rules for planning and preserves explicit generation overrides', async () => {
    const course = jest.spyOn(CoursePromptOverride, 'findOne').mockReturnValue({
      sort: () => ({ lean: async () => null })
    });
    jest.spyOn(UserPromptOverride, 'findOne').mockReturnValue({ lean: async () => null });
    const legacyRule = 'ONLY use these types: flashcard, summary, mark-the-words';
    const template = jest.spyOn(SystemPromptTemplate, 'findOne').mockReturnValue({
      lean: async () => ({ innerPrompt: legacyRule })
    });
    const options = { folderId: 'course', userId: 'teacher', approach: 'support' };
    const generation = await coursePromptService.resolveCoursePrompt({ ...options, promptType: 'question-generation' });
    expect(generation.innerPrompt).toBe(GENERAL_SYSTEM_PROMPTS['question-generation']);
    expect(template).not.toHaveBeenCalled();
    const plan = await coursePromptService.resolveCoursePrompt({ ...options, promptType: 'quiz-blueprint' });
    expect(plan.innerPrompt).toContain(legacyRule);

    course.mockReturnValue({ sort: () => ({ lean: async () => ({ customInnerPrompt: 'Use Canadian English.' }) }) });
    const overridden = await coursePromptService.resolveCoursePrompt({ ...options, promptType: 'question-generation' });
    expect(overridden).toMatchObject({ source: 'course', innerPrompt: expect.stringContaining('Use Canadian English.') });
  });
});
