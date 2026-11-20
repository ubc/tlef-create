import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const baseId = '507f1f77bcf86cd799439014', templateId = '507f1f77bcf86cd799439015', resultId = '507f1f77bcf86cd799439016', objectiveId = '507f1f77bcf86cd799439017';
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const same = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));
const resolveActivity = jest.fn(async id => ({ id, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' }));
const resolveTemplate = jest.fn(async () => ({ id: templateId, library: 'H5P.MemoryGame 1.3' }));
const sources = [{ content: 'Energy drives motion.', metadata: { materialId: baseId, materialName: 'Course.pdf', sourceFile: 'Course.pdf',
  chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'energy' } }];
const retrieve = jest.fn(async () => ({ chunks: sources }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
jest.unstable_mockModule('../../services/ragService.js', () => ({ default: { retrieveRelevantContent: retrieve } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: Intent } = await import('../../models/MemoryGameRegenerationIntent.js');
const { default: llmService } = await import('../../services/llmService.js');
const { default: router } = await import('../../controllers/questionController.js');
const app = express(); app.use(express.json()); app.use(router);
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }));
let stored, rows, published, beforeSave, failFinalize;
const findQuiz = jest.spyOn(Quiz, 'findOne');
const exists = jest.spyOn(Quiz, 'exists');
const reopen = jest.spyOn(Quiz, 'updateOne').mockResolvedValue({});
const findQuestion = jest.spyOn(Question, 'findOne');
const generate = jest.spyOn(llmService, 'generateQuestion');
const init = jest.spyOn(Intent, 'init').mockResolvedValue(Intent);
const findIntent = jest.spyOn(Intent, 'findOne');
const createIntent = jest.spyOn(Intent, 'create');
const updateIntent = jest.spyOn(Intent, 'findOneAndUpdate');
const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() {
  await this.validate(); beforeSave?.();
  const guard = this.$where;
  if (guard && (String(stored.createdBy) !== String(guard.createdBy) || String(stored.quiz) !== String(guard.quiz) || stored.type !== guard.type
    || stored.__v !== guard.__v || new Date(stored.updatedAt).getTime() !== new Date(guard.updatedAt).getTime()))
    throw Object.assign(new Error('Save revision no longer matches'), { name: 'DocumentNotFoundError' });
  this.__v = (stored.__v || 0) + 1; this.updatedAt = new Date('2026-10-14T01:00:00.000Z'); stored = this.toObject(); return this;
});
const body = { requestId: 'manual-regenerate-123456', customPrompt: 'Revise the grounded descriptions.' };
const url = `/${questionId}/regenerate`;

describe('Memory Game HTTP manual regeneration replay', () => {
  beforeEach(() => {
    jest.clearAllMocks(); rows = []; published = true; beforeSave = undefined; failFinalize = false;
    const model = new Question({ _id: questionId, quiz: quizId, createdBy: owner, learningObjective: objectiveId, type: 'memory-game', difficulty: 'easy',
      questionText: 'Match the original cards.', content: { nativeActivityVersionId: baseId }, correctAnswer: null, explanation: 'Original rationale.',
      generationMetadata: { instructorPrompt: 'Use selected evidence.', useCustomPromptOnly: false }, __v: 3, updatedAt: new Date('2026-10-14T00:00:00.000Z') });
    stored = model.toObject();
    findQuestion.mockImplementation(filter => ({ populate: async () => {
      if (!same(stored, filter)) return null;
      const current = Question.hydrate(stored); current._doc.learningObjective = { _id: objectiveId, text: 'Explain energy from the evidence.' }; return current;
    } }));
    findQuiz.mockImplementation(() => ({ populate: async () => ({ _id: quizId, createdBy: owner, questions: published ? [questionId] : [],
      materials: [{ _id: baseId, processingStatus: 'completed' }], settings: { targetFormat: 'column' } }) }));
    exists.mockImplementation(async filter => published && filter.createdBy === owner && String(filter._id) === quizId && String(filter.questions) === questionId);
    resolveActivity.mockImplementation(async (id, scope) => {
      if (![baseId, resultId].includes(id) || scope.owner !== owner || scope.quizId !== quizId) throw Object.assign(new Error('Unavailable version'), { status: 404 });
      return { id, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' };
    });
    resolveTemplate.mockResolvedValue({ id: templateId, library: 'H5P.MemoryGame 1.3' }); retrieve.mockResolvedValue({ chunks: sources });
    findIntent.mockImplementation(async filter => clone(rows.find(row => same(row, filter)) || null));
    createIntent.mockImplementation(async fields => { const row = { ...clone(fields), _id: 'intent' }; rows.push(row); return clone(row); });
    updateIntent.mockImplementation(async (filter, update) => {
      const row = rows.find(row => same(row, filter)); if (!row) return null;
      if (update.$set.phase === 'completed' && failFinalize) { failFinalize = false; throw Object.assign(new Error('Finalize interrupted'), { status: 503 }); }
      Object.assign(row, clone(update.$set)); return clone(row);
    });
    generate.mockResolvedValue({ success: true, questionData: { type: 'memory-game', questionText: 'Match the existing source cards and read the energy notes.',
      content: { nativeActivityVersionId: resultId }, correctAnswer: null, explanation: 'Energy drives motion.',
      generationMetadata: { nativeTemplateVersionId: templateId, usage: { promptTokens: 12, completionTokens: 8, totalTokens: 20 } } } });
  });
  test('identical HTTP request returns the exact successful question without changing timestamps, history, refs or token counts', async () => {
    const first = await request(app).post(url).send(body); expect({ status: first.status, error: first.body.error }).toEqual({ status: 200, error: undefined });
    const saved = first.body.data.question;
    expect(saved.content).toEqual({ nativeActivityVersionId: resultId }); expect(saved.editHistory).toHaveLength(1);
    expect(saved.generationMetadata.usage).toEqual({ promptTokens: 12, completionTokens: 8, totalTokens: 20 });
    expect(saved.generationMetadata.sourceReferences[0]).toMatchObject({ materialId: baseId, pageNumber: 3, chunkIndex: 2, excerpt: sources[0].content, sectionId: 'energy' });
    const replay = await request(app).post(url).send(body); expect(replay.status).toBe(200); expect(replay.body.data.question).toEqual(saved);
    expect(generate).toHaveBeenCalledTimes(1); expect(retrieve).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1); expect(reopen).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ userId: owner, quizId, questionId, nativeTemplateVersionId: templateId, requestId: body.requestId,
      previousQuestions: [{ questionText: 'Match the original cards.' }], customPrompt: `Use selected evidence.\n\n${body.customPrompt}` }));
    expect(rows[0].context.questionConfig).not.toHaveProperty('llmConfig');
  });
  test('regeneration preserves every supplied source excerpt, including the fourth, through save and replay', async () => {
    const chunks = Array.from({ length: 4 }, (_, index) => ({ content: `Energy evidence from page ${index + 1}.`,
      score: 0.9 - index * 0.1, metadata: { ...sources[0].metadata, chunkIndex: index,
        pageNumber: index + 1, pageStart: index + 1, pageEnd: index + 1, sectionId: `energy-${index}` } }));
    retrieve.mockResolvedValue({ chunks });
    const response = await request(app).post(url).send(body);
    expect(response.status).toBe(200);
    const saved = response.body.data.question;
    expect(saved.generationMetadata.sourceReferences).toHaveLength(4);
    for (const [index, ref] of saved.generationMetadata.sourceReferences.entries()) {
      expect(ref).toMatchObject({ materialId: baseId, materialName: 'Course.pdf', sourceFile: 'Course.pdf',
        chunkIndex: index, pageNumber: index + 1, pageStart: index + 1, pageEnd: index + 1,
        excerpt: chunks[index].content, relevanceScore: chunks[index].score, section: 'Energy', sectionId: `energy-${index}` });
    }
    expect(generate.mock.calls[0][0].relevantContent).toEqual(chunks.map(({ content, metadata }) => ({ content, metadata })));
    expect(rows[0].context.sourceReferences).toHaveLength(4);
    const replay = await request(app).post(url).send(body);
    expect(replay.status).toBe(200);
    expect(replay.body.data.question).toEqual(saved);
    expect(generate).toHaveBeenCalledTimes(1); expect(retrieve).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
  });
  test('changed HTTP customPrompt under the same ID returns 409 and leaves the successful version untouched', async () => {
    expect((await request(app).post(url).send(body)).status).toBe(200); const prior = clone(stored);
    const conflict = await request(app).post(url).send({ ...body, customPrompt: 'Use different instructions.' });
    expect(conflict.status).toBe(409); expect(conflict.body.error.code).toBe('H5P_MEDIA_OPERATION_CONFLICT'); expect(clone(stored)).toEqual(prior);
    expect(generate).toHaveBeenCalledTimes(1); expect(retrieve).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
  });
  test('successful Question save survives a finalization failure and replay does not call save or generation again', async () => {
    failFinalize = true; expect((await request(app).post(url).send(body)).status).toBe(503); const saved = clone(stored);
    const replay = await request(app).post(url).send(body); expect(replay.status).toBe(200);
    expect(clone(stored)).toEqual(saved); expect(rows[0].phase).toBe('completed');
    expect(generate).toHaveBeenCalledTimes(1); expect(retrieve).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
  });
  test('subsequent manual edits make the previous completed request conflict instead of restoring old content', async () => {
    expect((await request(app).post(url).send(body)).status).toBe(200);
    stored.questionText = 'A subsequent teacher task.'; stored.editHistory.push({ changes: 'Manual update', editedAt: new Date() }); const later = clone(stored);
    expect((await request(app).post(url).send(body)).status).toBe(409); expect(clone(stored)).toEqual(later); expect(save).toHaveBeenCalledTimes(1);
  });
  test('same request cannot bypass the published-question scope after successful regeneration', async () => {
    expect((await request(app).post(url).send(body)).status).toBe(200); published = false;
    expect((await request(app).post(url).send(body)).status).toBe(404); expect(generate).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
  });
  test('the save condition preserves a teacher edit racing after the final read', async () => {
    beforeSave = () => { stored.questionText = 'Teacher won the concurrent edit.'; stored.__v += 1; stored.updatedAt = new Date('2026-10-14T00:30:00.000Z'); };
    const response = await request(app).post(url).send(body); expect(response.status).toBe(409);
    expect(stored.questionText).toBe('Teacher won the concurrent edit.'); expect(stored.content.nativeActivityVersionId).toBe(baseId);
    expect(save.mock.instances[0].$where).toBeUndefined(); expect(rows[0].phase).toBe('result-ready');
  });
  test('client template switching and malformed request IDs fail before intent admission or generation', async () => {
    expect((await request(app).post(url).send({ ...body, nativeTemplateVersionId: templateId })).status).toBe(400);
    expect((await request(app).post(url).send({ ...body, requestId: 'short' })).status).toBe(400);
    expect(rows).toHaveLength(0); expect(generate).not.toHaveBeenCalled();
  });
});
