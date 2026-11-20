import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', versionId = '507f1f77bcf86cd799439014';
const resolveTemplate = jest.fn(async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' }));
const removeMediaVersions = jest.fn(async () => {});
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaTemplate: resolveTemplate,
  resolveMediaActivityVersion: jest.fn(async () => ({})), removeMediaVersionsForQuizzes: removeMediaVersions }));
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: jobs } = await import('../../services/questionGenerationJobs.js');
const { default: streaming } = await import('../../controllers/streamingController.js');
const { default: quizRouter } = await import('../../controllers/quizController.js');
const config = () => ({ questionType: 'memory-game', nativeTemplateVersionId: versionId, learningObjective: null,
  customPrompt: 'Use the course-grounded template descriptions.', useCustomPromptOnly: true });
function invoke(router, routePath, body, method = 'post') {
  const route = router.stack.find(layer => layer.route?.path === routePath && layer.route.methods[method]).route;
  return new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { resolve({ status: this.statusCode, body: value }); } };
    route.stack.at(-1).handle({ body, params: { id: quizId }, user: { id: owner } }, res, reject);
  });
}
let quiz, start;
beforeEach(() => {
  jest.clearAllMocks(); resolveTemplate.mockResolvedValue({ id: versionId, library: 'H5P.MemoryGame 1.3' });
  quiz = { _id: quizId, createdBy: owner, name: 'Memory QA', materials: [], questions: ['published-question'], learningObjectives: [],
    settings: { targetFormat: 'column' }, set: jest.fn(), save: jest.fn(), populate: jest.fn() };
  const query = { populate: () => query, then: (resolve, reject) => Promise.resolve(quiz).then(resolve, reject) };
  jest.spyOn(Quiz, 'findOne').mockReturnValue(query); jest.spyOn(jobs, 'get').mockResolvedValue(null);
  start = jest.spyOn(jobs, 'start').mockImplementation(async () => { throw new Error('Should not reach job admission in this preflight test'); });
});
afterEach(() => {
  expect(removeMediaVersions).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});
describe('Memory template preflight before replacement/save', () => {
  test('readiness verifies the exact owner/quiz template before the UI can start replacement', async () => {
    expect(await invoke(streaming, '/generation-readiness', { quizId, questionConfigs: [config()] })).toMatchObject({ status: 200 });
    expect(resolveTemplate).toHaveBeenCalledWith(versionId, { owner, quizId }); expect(start).not.toHaveBeenCalled();
  });
  test('another owned activity library cannot be bound to Memory before replacement', async () => {
    resolveTemplate.mockResolvedValue({ id: versionId, library: 'H5P.Agamotto 1.6' });
    await expect(invoke(streaming, '/generation-readiness', { quizId, questionConfigs: [config()] }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(start).not.toHaveBeenCalled();
    expect(quiz.questions).toEqual(['published-question']);
  });
  test.each(['/generation-readiness', '/generate-questions'])('%s rejects an unavailable pin before job replacement or paid work', async path => {
    resolveTemplate.mockRejectedValue(Object.assign(new Error('Unavailable'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    const work = invoke(streaming, path, { quizId, requestId: 'stable-request-123456', mode: 'replace', questionConfigs: [config()] });
    if (path === '/generation-readiness') await expect(work).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
    else expect(await work).toMatchObject({ status: 404, body: { error: { code: 'H5P_MEDIA_NOT_FOUND' } } });
    expect(start).not.toHaveBeenCalled(); expect(quiz.questions).toEqual(['published-question']);
  });
  test('a saved Blueprint rejects unowned bindings before Document#set or save can strip unknown fields', async () => {
    resolveTemplate.mockRejectedValue(Object.assign(new Error('Unavailable'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(invoke(quizRouter, '/:id', { settings: { planItems: [{ type: 'memory-game', nativeTemplateVersionId: versionId, count: 1, customPrompt: 'Evidence' }] } }, 'put'))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
    expect(quiz.set).not.toHaveBeenCalled(); expect(quiz.save).not.toHaveBeenCalled();
  });
  test('a Memory Blueprint cannot inject native parameters under an otherwise valid reference', async () => {
    await expect(invoke(quizRouter, '/:id', { settings: { planItems: [{ type: 'memory-game', nativeTemplateVersionId: versionId, count: 1, params: { cards: [] } }] } }, 'put'))
      .rejects.toMatchObject({ code: 'INVALID_MEMORY_GAME_CONTENT' });
    expect(resolveTemplate).not.toHaveBeenCalled(); expect(quiz.set).not.toHaveBeenCalled();
  });
  test('format change to Question Set cannot admit the owned template', async () => {
    quiz.settings.targetFormat = 'question-set';
    await expect(invoke(streaming, '/generation-readiness', { quizId, questionConfigs: [config()] })).rejects.toThrow('delivery format');
    expect(resolveTemplate).not.toHaveBeenCalled();
  });
});
