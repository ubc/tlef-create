import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013', versionId = '507f1f77bcf86cd799439014';
const resolveActivity = jest.fn(async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' })),
  resolveTemplate = jest.fn(async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: RegenerationIntent } = await import('../../models/MemoryGameRegenerationIntent.js');
let regenerationIntent;
jest.spyOn(RegenerationIntent, 'init').mockResolvedValue(RegenerationIntent);
jest.spyOn(RegenerationIntent, 'findOne').mockImplementation(async filter => regenerationIntent && Object.entries(filter).every(([key, value]) => String(regenerationIntent[key]) === String(value)) ? regenerationIntent : null);
jest.spyOn(RegenerationIntent, 'create').mockImplementation(async value => (regenerationIntent = { ...value, _id: 'intent' }));
jest.spyOn(RegenerationIntent, 'findOneAndUpdate').mockImplementation(async (filter, update) => {
  if (!regenerationIntent || !Object.entries(filter).every(([key, value]) => String(regenerationIntent[key]) === String(value))) return null;
  Object.assign(regenerationIntent, update.$set); return regenerationIntent;
});
const findQuiz = jest.spyOn(Quiz, 'findOne'), quizExists = jest.spyOn(Quiz, 'exists').mockResolvedValue(true);
const quizUpdate = jest.spyOn(Quiz, 'updateOne').mockResolvedValue({});
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
const { default: router } = await import('../../controllers/questionController.js');
const { default: llmService } = await import('../../services/llmService.js');
const app = express(); app.use(express.json()); app.use(router);
app.use((error, _req, res, _next) => res.status(error.status || 400).json({ code: error.code, message: error.message }));
let current;
const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() { await this.validate(); current = this; return this; });
const findQuestion = jest.spyOn(Question, 'findOne');
const quiz = { _id: quizId, createdBy: owner, learningObjectives: [], questions: [], settings: { targetFormat: 'column' }, addQuestion: jest.fn() };
const input = () => ({ quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the existing source cards.',
  content: { nativeActivityVersionId: versionId }, explanation: 'Read the grounded explanations after each pair.', correctAnswer: 'stale' });

describe('Memory Game model and raw authoring boundaries', () => {
  beforeEach(() => {
    regenerationIntent = undefined;
    jest.clearAllMocks(); resolveActivity.mockResolvedValue({ id: versionId, library: 'H5P.MemoryGame 1.3' });
    resolveTemplate.mockResolvedValue({ id: versionId, library: 'H5P.MemoryGame 1.3' });
    findQuiz.mockResolvedValue(quiz); quizExists.mockResolvedValue(true); quizUpdate.mockResolvedValue({});
    findQuestion.mockImplementation(filter => typeof filter._id === 'string' ? Promise.resolve(current) : { sort: async () => null }); current = undefined;
  });
  test('new and hydrated Questions preserve only the immutable reference, null key and complete source metadata', async () => {
    const source = { materialId: versionId, materialName: 'Course.pdf', sourceFile: 'Course.pdf', chunkIndex: 2, pageNumber: 3,
      pageStart: 3, pageEnd: 3, excerpt: 'Energy drives motion.', relevanceScore: 0.92, section: 'Energy', sectionId: 'energy' };
    const model = new Question({ ...input(), quiz: quizId, createdBy: owner, generationMetadata: { nativeTemplateVersionId: versionId, sourceReferences: [source] } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(input().content); expect(restored.toJSON().correctAnswer).toBeNull();
    expect(restored.toJSON().generationMetadata).toMatchObject({ nativeTemplateVersionId: versionId, sourceReferences: [{ ...source, materialId: expect.anything() }] });
    expect(resolveActivity).toHaveBeenCalledWith(versionId, { owner, quizId });
    const old = new Question({ quiz: quizId, createdBy: owner, type: 'audio-recorder', difficulty: 'easy', questionText: 'Record.', content: { recordingPrompt: 'Explain the source.' } });
    await old.validate(); expect(old.toObject().content).not.toHaveProperty('nativeActivityVersionId');
  });
  test.each([{ questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
    { explanation: '<audio src=x>' }, { explanation: 'a'.repeat(5001) }, { content: { nativeActivityVersionId: 'missing' } }])('model independently rejects invalid task/reference %j', async change => {
    const model = new Question({ ...input(), ...change, quiz: quizId, createdBy: owner });
    await expect(model.validate()).rejects.toThrow('content');
  });
  test('model rejects a well-shaped foreign/private version without saving', async () => {
    resolveActivity.mockRejectedValue(Object.assign(new Error('Fixed media version unavailable'), { code: 'H5P_MEDIA_NOT_FOUND' }));
    await expect(new Question({ ...input(), quiz: quizId, createdBy: owner }).validate()).rejects.toThrow('unavailable');
  });
  test('Quiz plan persistence keeps the pin and independently checks its owner, quiz and target format', async () => {
    const model = new Quiz({ name: 'Memory QA', folder: versionId, createdBy: owner, settings: { targetFormat: 'column', planItems: [{ type: 'memory-game',
      nativeTemplateVersionId: versionId, count: 1, learningObjective: null, customPrompt: 'Use source descriptions.', useCustomPromptOnly: true }] } });
    await model.validate(); const restored = Quiz.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().settings.planItems[0].nativeTemplateVersionId).toBe(versionId);
    expect(resolveTemplate).toHaveBeenCalledWith(versionId, { owner, quizId: String(model._id) });
    model.settings.targetFormat = 'question-set'; await expect(model.validate()).rejects.toThrow('delivery format');
  });
  test('POST and serialized GET→PUT retain the reference and derive null before persistence', async () => {
    const response = await request(app).post('/').send(input()); expect(response.body).toMatchObject({ success: true }); expect(response.status).toBe(201);
    expect(response.body.data.question.content).toEqual(input().content); expect(response.body.data.question.correctAnswer).toBeNull();
    current._id = questionId; current = Question.hydrate(current.toObject());
    const update = await request(app).put(`/${questionId}`).send({ content: current.toJSON().content, correctAnswer: 'stale' });
    expect(update.status).toBe(200); expect(update.body.data.question.correctAnswer).toBeNull(); expect(save).toHaveBeenCalledTimes(2);
  });
  test.each([{ nativeActivityVersionId: versionId, params: {} }, { nativeActivityVersionId: versionId, image: { path: 'invented.png' } },
    { nativeActivityVersionId: versionId, cardDescriptions: [{ cardId: 'opaque', description: 'Unreviewed patch' }] }, { nativeActivityVersionId: 123 },
    { nativeActivityVersionId: versionId, cards: [] }])('raw POST/PUT reject authored native fields before Mongoose strips them %j', async content => {
    expect((await request(app).post('/').send({ ...input(), content })).status).toBe(400); expect(save).not.toHaveBeenCalled();
    current = new Question({ ...input(), _id: questionId, quiz: quizId, createdBy: owner }); const before = current.toObject();
    expect((await request(app).put(`/${questionId}`).send({ content })).status).toBe(400);
    expect(current.toObject()).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  test('foreign reference is rejected before mutating a published question', async () => {
    current = new Question({ ...input(), _id: questionId, quiz: quizId, createdBy: owner }); const before = current.toObject();
    resolveActivity.mockRejectedValue(Object.assign(new Error('Unavailable'), { status: 404, code: 'H5P_MEDIA_NOT_FOUND' }));
    expect((await request(app).put(`/${questionId}`).send({ content: input().content })).status).toBe(404);
    expect(current.toObject()).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  test('manual POST/PUT cannot save Memory Game into Question Set', async () => {
    const unsupported = { ...quiz, settings: { targetFormat: 'question-set' } }; findQuiz.mockResolvedValue(unsupported);
    expect((await request(app).post('/').send(input())).status).toBe(400);
    current = new Question({ ...input(), _id: questionId, quiz: quizId, createdBy: owner }); const before = current.toObject();
    expect((await request(app).put(`/${questionId}`).send({ content: input().content })).status).toBe(400);
    expect(current.toObject()).toEqual(before); expect(resolveActivity).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  });
  test('regeneration requires stable request ID, rejects client template changes and derives the owned origin before a model call', async () => {
    current = new Question({ ...input(), _id: questionId, quiz: quizId, createdBy: owner });
    findQuestion.mockImplementation(() => ({ populate: async () => current }));
    findQuiz.mockImplementation(() => ({ populate: async () => ({ ...quiz, questions: [questionId], materials: [] }) }));
    const generate = jest.spyOn(llmService, 'generateQuestion');
    expect((await request(app).post(`/${questionId}/regenerate`).send({ customPrompt: 'Revise grounded descriptions.' })).status).toBe(400);
    expect((await request(app).post(`/${questionId}/regenerate`).send({ requestId: 'stable-request-123456', nativeTemplateVersionId: versionId })).status).toBe(400);
    expect(generate).not.toHaveBeenCalled();
    const templateId = '507f1f77bcf86cd799439015';
    resolveActivity.mockResolvedValue({ id: versionId, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' });
    generate.mockResolvedValue({ success: true, questionData: { questionText: 'Match the grounded existing cards.', content: input().content,
      correctAnswer: null, explanation: 'Grounded explanation.', generationMetadata: { nativeTemplateVersionId: templateId } } });
    const response = await request(app).post(`/${questionId}/regenerate`).send({ requestId: 'stable-request-123456', customPrompt: 'Revise grounded descriptions.' });
    expect(response.status).toBe(200);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ quizId, userId: owner, questionId, requestId: 'stable-request-123456', nativeTemplateVersionId: templateId }));
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    generate.mockRestore();
  });
});
