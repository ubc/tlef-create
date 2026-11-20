import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const owner = '507f1f77bcf86cd799439011', otherOwner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439013';
const otherQuiz = '507f1f77bcf86cd799439014', secondQuiz = '507f1f77bcf86cd799439015', questionId = '507f1f77bcf86cd799439016';
const versionId = '507f1f77bcf86cd799439017', foreignOwnerVersion = '507f1f77bcf86cd799439018', foreignQuizVersion = '507f1f77bcf86cd799439019';
const missingVersion = '507f1f77bcf86cd79943901a', invalidVersion = '507f1f77bcf86cd79943901b';
const secret = 'PRIVATE TEACHER, images/private-course-content.png';
const versions = new Map([[versionId, { owner, quiz: quizId }], [foreignOwnerVersion, { owner: otherOwner, quiz: otherQuiz }],
  [foreignQuizVersion, { owner, quiz: secondQuiz }], [invalidVersion, { owner, quiz: quizId, invalid: true }]]);
const resolveActivity = jest.fn(async (id, scope) => {
  const version = versions.get(id);
  if (!version || version.owner !== String(scope.owner) || version.quiz !== String(scope.quizId))
    throw Object.assign(new Error(`Unavailable private version: ${secret}`), { status: 404, code: 'H5P_MEDIA_NOT_FOUND' });
  if (version.invalid) throw Object.assign(new Error(`Bad private bytes: ${secret}`), { status: 422, code: 'H5P_MEDIA_INTEGRITY' });
  return { id };
});
const resolveTemplate = jest.fn(async id => ({ id }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: req.headers['x-test-user'] || owner }; next(); } }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: Intent } = await import('../../models/MemoryGameRegenerationIntent.js');
jest.spyOn(Intent, 'init').mockResolvedValue(Intent);
jest.spyOn(Intent, 'findOne').mockResolvedValue(null);
const { default: router } = await import('../../controllers/questionController.js');
const { default: llmService } = await import('../../services/llmService.js');
const findQuiz = jest.spyOn(Quiz, 'findOne'), exists = jest.spyOn(Quiz, 'exists');
const findQuestion = jest.spyOn(Question, 'findOne');
const save = jest.spyOn(Question.prototype, 'save');
const generate = jest.spyOn(llmService, 'generateQuestion');
let current, quiz;
const fallback = jest.fn((_error, _req, res, _next) => res.status(500).json({ error: { code: 'DATABASE_ERROR', message: 'Internal server error' } }));
const app = express(); app.use(express.json()); app.use(router); app.use(fallback);
const input = id => ({ quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the existing cards.', content: { nativeActivityVersionId: id }, correctAnswer: null });

describe('raw question private-media errors under the production-style 500 fallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    quiz = { _id: quizId, createdBy: owner, learningObjectives: [], questions: [questionId], settings: { targetFormat: 'column' }, materials: [], addQuestion: jest.fn() };
    findQuiz.mockImplementation(filter => {
      const found = String(filter._id) === quizId && String(filter.createdBy) === owner ? quiz
        : String(filter._id) === otherQuiz && String(filter.createdBy) === otherOwner ? { ...quiz, _id: otherQuiz, createdBy: otherOwner } : null;
      const result = Promise.resolve(found); result.populate = async () => found; return result;
    });
    current = new Question({ ...input(versionId), _id: questionId, quiz: quizId, createdBy: owner });
    findQuestion.mockImplementation(filter => {
      if (typeof filter._id !== 'string') return { sort: async () => null };
      const result = Promise.resolve(String(current.createdBy) === String(filter.createdBy) && String(current._id) === filter._id ? current : null);
      result.populate = async () => result; return result;
    });
    exists.mockResolvedValue(true); save.mockImplementation(async function() { await this.validate(); return this; });
  });
  test.each([
    ['foreign owner', foreignOwnerVersion, 404, 'H5P_MEDIA_NOT_FOUND'],
    ['same owner other quiz', foreignQuizVersion, 404, 'H5P_MEDIA_NOT_FOUND'],
    ['missing version', missingVersion, 404, 'H5P_MEDIA_NOT_FOUND'],
    ['invalid private bytes', invalidVersion, 422, 'H5P_MEDIA_INTEGRITY'],
    ['invalid reference shape', 'invalid', 400, 'INVALID_MEMORY_GAME_CONTENT']
  ])('%s POST and PUT preserve denial status without creating/replacing questions or revealing private content', async (_label, id, status, code) => {
    const before = current.toObject();
    for (const response of [await request(app).post('/').send(input(id)), await request(app).put(`/${questionId}`).send({ content: { nativeActivityVersionId: id } })]) {
      expect(response.status).toBe(status); expect(response.body).toMatchObject({ success: false, error: { code } });
      expect(JSON.stringify(response.body)).not.toContain(secret); expect(JSON.stringify(response.body)).not.toContain(id);
    }
    expect(current.toObject()).toEqual(before); expect(save).not.toHaveBeenCalled(); expect(quiz.addQuestion).not.toHaveBeenCalled(); expect(fallback).not.toHaveBeenCalled();
  });
  test('the other teacher can use their owned quiz but cannot POST this teacher\'s private version', async () => {
    const response = await request(app).post('/').set('x-test-user', otherOwner).send({ ...input(versionId), quizId: otherQuiz });
    expect(response.status).toBe(404); expect(response.body).toMatchObject({ success: false, error: { code: 'H5P_MEDIA_NOT_FOUND' } });
    expect(resolveActivity).toHaveBeenCalledWith(versionId, { owner: otherOwner, quizId: otherQuiz });
    expect(save).not.toHaveBeenCalled(); expect(quiz.addQuestion).not.toHaveBeenCalled(); expect(fallback).not.toHaveBeenCalled();
  });
  test('regeneration rejects an unavailable existing private version before context or model calls, with a neutral 404', async () => {
    current.content.nativeActivityVersionId = missingVersion;
    const response = await request(app).post(`/${questionId}/regenerate`).send({ requestId: 'boundary-regenerate-123456', customPrompt: 'Use the evidence.' });
    expect(response.status).toBe(404); expect(response.body).toMatchObject({ success: false, error: { code: 'H5P_MEDIA_NOT_FOUND' } });
    expect(JSON.stringify(response.body)).not.toContain(secret); expect(generate).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled(); expect(fallback).not.toHaveBeenCalled();
  });
  test('unrelated failures retain the existing outer 500 handler rather than being mislabeled as private-media denials', async () => {
    findQuiz.mockRejectedValueOnce(Object.assign(new Error('Unexpected failure'), { status: 404, code: 'UNRELATED_DATABASE_ERROR' }));
    const response = await request(app).post('/').send(input(versionId));
    expect(response.status).toBe(500); expect(response.body.error.code).toBe('DATABASE_ERROR'); expect(fallback).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled(); expect(resolveActivity).not.toHaveBeenCalled();
  });
});
