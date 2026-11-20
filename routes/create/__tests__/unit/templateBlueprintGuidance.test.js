import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';

// Invoke the actual Express handler with declared in-memory model/LLM seams.
// No listener, database, provider configuration or credentials are loaded.
const quiz = { folder: 'course', learningObjectives: [{ text: 'Explain the selected course evidence.' }], materials: [], questions: [] };
const quizQuery = { populate: () => quizQuery, then: (resolve, reject) => Promise.resolve(quiz).then(resolve, reject) };
const createPlan = jest.fn();
const updateQuiz = jest.fn();
const complete = jest.fn();
for (const [name, value] of Object.entries({
  GenerationPlan: { create: createPlan }, Quiz: { findOne: () => quizQuery, updateOne: updateQuiz },
  LearningObjective: {}, Material: {},
  Question: { find: () => ({ select: () => ({ sort: () => ({ lean: async () => [] }) }) }) },
  SystemPromptTemplate: { findOne: async () => ({ outerPrompt: '{{learningObjectives}} {{innerPrompt}}', questionTypeRules: { allowedTypes: ['iframe-embed', 'ar-scavenger', 'memory-game', 'image-slider'] } }) },
  UserPromptOverride: { findOne: async () => null },
  CoursePromptOverride: { findOne: () => ({ sort: async () => null }) }
})) jest.unstable_mockModule(`../../models/${name}.js`, () => ({ default: value }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: {
  resolveUserLLMConfig: async () => ({ provider: 'offline-fixture', model: 'offline-fixture' }), streamCompletion: complete
} }));
jest.unstable_mockModule('../../services/coursePromptService.js', () => ({ default: {
  resolveCoursePrompt: async () => ({ innerPrompt: 'Return one question plan.', source: 'test' })
} }));
jest.unstable_mockModule('../../services/sseService.js', () => ({ default: {} }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../middleware/validator.js', () => ({ validateGeneratePlan: (_req, _res, next) => next(),
  validateMongoId: () => (_req, _res, next) => next(), validateQuizId: (_req, _res, next) => next() }));
const { default: router } = await import('../../controllers/planController.js');
const handler = router.stack.find(layer => layer.route?.path === '/generate-ai').route.stack.at(-1).handle;
const logs = ['log', 'warn', 'error'].map(name => jest.spyOn(console, name).mockImplementation(() => {}));
afterAll(() => logs.forEach(log => log.mockRestore()));
beforeEach(() => { complete.mockReset(); createPlan.mockClear(); updateQuiz.mockClear(); });

test.each(['ar-scavenger', 'memory-game', 'image-slider'])('actual AutoBlueprint rejects %s with generic actionable Manual Mode guidance before saving a plan', async type => {
  complete.mockResolvedValue({ content: JSON.stringify({ planItems: [{ type, learningObjectiveIndex: 0, count: 1 }] }) });
  const response = await new Promise((resolve, reject) => {
    const res = { locals: {}, statusCode: 200, status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; } };
    handler({ body: { quizId: 'quiz', approach: 'support', targetFormat: 'standalone', totalQuestions: 1 }, user: { id: 'owner' } }, res, reject);
  });
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
  expect(response.body.error.message).toContain('teacher-selected saved media template');
  expect(response.body.error.message).toContain('Use Manual Mode to select the activity type and its saved template, then generate questions');
  expect(response.body.error.message).not.toContain('Memory Game');
  expect(complete).toHaveBeenCalledTimes(1);
  expect(createPlan).not.toHaveBeenCalled(); expect(updateQuiz).not.toHaveBeenCalled();
});
