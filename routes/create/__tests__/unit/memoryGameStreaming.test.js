import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', versionId = '507f1f77bcf86cd799439014', savedId = '507f1f77bcf86cd799439015';
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' }), resolveMediaTemplate: async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' }) }));
const { default: llm } = await import('../../services/llmService.js');
const { default: streaming } = await import('../../services/questionStreamingService.js');
const { default: memory } = await import('../../services/questionMemoryService.js');
const { default: sse } = await import('../../services/sseService.js');
const { default: Question } = await import('../../models/Question.js');
const evidence = [{ content: 'Energy drives motion.', metadata: { materialId: versionId, materialName: 'Course.pdf', sourceFile: 'Course.pdf', chunkIndex: 2,
  pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'energy' }, score: 0.92 }];
const args = () => ({ quizId, questionId: 'question-1', userId: owner, sessionId: 'memory-synthetic-session', learningObjective: null, relevantContent: evidence,
  questionConfig: { questionType: 'memory-game', nativeTemplateVersionId: versionId, customPrompt: 'Ground existing descriptions in the course.', useCustomPromptOnly: false },
  generationContext: { jobId: '507f1f77bcf86cd799439016', savedQuestionId: savedId, requestId: 'stable-request-123456', order: 0, assertActive: async () => {} } });
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(llm, 'resolveUserLLMConfig').mockResolvedValue({ provider: 'test', model: 'test-model' });
  jest.spyOn(llm, 'questionMatchesPlannedTask').mockReturnValue({ valid: true });
  jest.spyOn(memory, 'reserveIfNovel').mockResolvedValue({ novel: true, noveltyScore: 1, similarity: 0 });
  jest.spyOn(sse, 'streamQuestionProgress').mockImplementation(() => {}); jest.spyOn(sse, 'streamTextChunk').mockImplementation(() => {});
  jest.spyOn(sse, 'notifyQuestionComplete').mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());
test('production streaming persists only the private reference and forwards stable receipt IDs while preserving PDF evidence', async () => {
  const generate = jest.spyOn(llm, 'generateQuestionStreaming').mockResolvedValue({ success: true, questionData: { type: 'memory-game', difficulty: 'easy',
    questionText: 'Match energy and motion cards.', explanation: 'The course grounds the pair descriptions.', content: { nativeActivityVersionId: versionId }, correctAnswer: null,
    generationMetadata: { nativeTemplateVersionId: versionId } } });
  const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() { await this.validate(); return this; });
  const saved = await streaming.generateQuestionWithStreaming(args());
  expect(generate).toHaveBeenCalledTimes(1); expect(generate).toHaveBeenCalledWith(expect.objectContaining({ quizId, userId: owner, questionId: 'question-1',
    requestId: 'stable-request-123456', nativeTemplateVersionId: versionId, relevantContent: evidence }), expect.any(Function));
  expect(save).toHaveBeenCalledTimes(1); expect(String(saved._id)).toBe(savedId); expect(saved.toJSON().content).toEqual({ nativeActivityVersionId: versionId });
  expect(saved.toJSON().generationMetadata.sourceReferences[0]).toMatchObject({ materialId: expect.anything(), materialName: 'Course.pdf', sourceFile: 'Course.pdf',
    chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Energy drives motion.', section: 'Energy', sectionId: 'energy' });
  expect(sse.notifyQuestionComplete).toHaveBeenCalledWith('memory-synthetic-session', 'question-1', expect.objectContaining({ content: { nativeActivityVersionId: versionId }, correctAnswer: null, staged: true }));
});
test('an unchecked Memory failure never silently buys another draft or saves a question', async () => {
  const generate = jest.spyOn(llm, 'generateQuestionStreaming').mockResolvedValue({ success: false, error: 'Draft rejected', errorCode: 'QUESTION_INVALID_RESPONSE' });
  const save = jest.spyOn(Question.prototype, 'save');
  await expect(streaming.generateQuestionWithStreaming(args())).rejects.toMatchObject({ code: 'QUESTION_INVALID_RESPONSE' });
  expect(generate).toHaveBeenCalledTimes(1); expect(save).not.toHaveBeenCalled();
});
test('novelty rejection keeps the paid result scoped and never invokes automatic Memory re-generation', async () => {
  const generate = jest.spyOn(llm, 'generateQuestionStreaming').mockResolvedValue({ success: true, questionData: { type: 'memory-game', questionText: 'Repeated task', content: { nativeActivityVersionId: versionId } } });
  memory.reserveIfNovel.mockResolvedValue({ novel: false, similarity: 0.99, threshold: 0.9, mostSimilarQuestionText: 'Repeated task' });
  const save = jest.spyOn(Question.prototype, 'save');
  await expect(streaming.generateQuestionWithStreaming(args())).rejects.toMatchObject({ code: 'QUESTION_DUPLICATE_DETECTED' });
  expect(generate).toHaveBeenCalledTimes(1); expect(save).not.toHaveBeenCalled();
});
