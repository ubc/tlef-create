import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { audioNarrationQuestionFingerprint as actualFingerprint } from '../../services/audioNarrationRegenerationService.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const materialId = '507f1f77bcf86cd799439014', objectiveId = '507f1f77bcf86cd799439015';
const content = { narrationText: 'This audio uses an AI-generated voice.\n\nEnergy flows through ecosystems. 中文🧠', audioSynthesisReceiptId: 'a'.repeat(32) };
const chunks = [{ content: 'Energy flows through ecosystems.', metadata: { materialId, materialName: 'Course.pdf', sourceFile: 'Course.pdf',
  chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 4, relevanceScore: 0.9, section: 'Energy', sectionId: 'energy' } }];
const clone = value => JSON.parse(JSON.stringify(value));
let dependencies, stored, published, beforeSave;
const regenerate = jest.fn(), generate = jest.fn(), finalize = jest.fn(), capture = jest.fn(), retrieve = jest.fn(), guard = jest.fn();
const planned = jest.fn(), novel = jest.fn(), clearSession = jest.fn();
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
jest.unstable_mockModule('../../utils/questionTypeAvailability.js', () => ({ getQuestionTypeAvailability: () => ({ available: true }) }));
jest.unstable_mockModule('../../services/audioNarrationRegenerationService.js', () => ({
  createAudioNarrationRegenerator: options => { dependencies = options; return regenerate; },
  audioNarrationQuestionFingerprint: actualFingerprint
}));
jest.unstable_mockModule('../../services/audioNarrationGenerationService.js', () => ({ generateAudioNarrationQuestion: generate, finalizeReviewedNarration: finalize }));
jest.unstable_mockModule('../../services/audioNarrationSourceGuard.js', () => ({ captureAudioNarrationSourceGuard: capture }));
jest.unstable_mockModule('../../services/ragService.js', () => ({ default: { retrieveRelevantContent: retrieve } }));
jest.unstable_mockModule('../../services/questionMemoryService.js', () => ({ default: { reserveIfNovel: novel, clearSession },
  buildQuestionMemory: items => ({ previousQuestions: items.slice(-12) }) }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { questionMatchesPlannedTask: planned } }));
jest.unstable_mockModule('../../services/questionStreamingService.js', () => ({ default: {
  buildSourceReferences: (items, maximum) => items.slice(0, maximum).map(item => ({ ...item.metadata, excerpt: item.content })),
  buildPlannedTaskPrompt: task => task ? `Stay within ${task.sliceLabel}.` : ''
} }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: LearningObjective } = await import('../../models/LearningObjective.js');
const { default: router } = await import('../../controllers/questionController.js');
const app = express(); app.use(express.json()); app.use(router);
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }));
const find = jest.spyOn(Question, 'findOne'), many = jest.spyOn(Question, 'find');
const findQuiz = jest.spyOn(Quiz, 'findOne'), exists = jest.spyOn(Quiz, 'exists');
const objectives = jest.spyOn(LearningObjective, 'find');
const reopen = jest.spyOn(Quiz, 'updateOne').mockResolvedValue({});
const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() {
  beforeSave?.();
  const filter = this.$where;
  const revisionMatches = key => filter[key]?.$exists === false ? stored[key] === undefined
    : String(stored[key]) === String(filter[key]);
  if (filter && (!revisionMatches('__v') || !revisionMatches('updatedAt'))) {
    throw Object.assign(new Error('Changed revision'), { name: 'DocumentNotFoundError' });
  }
  stored = this.toObject(); return this;
});
const body = { requestId: 'audio-regeneration-123456', customPrompt: 'Explain energy from the source.' };

beforeEach(() => {
  jest.clearAllMocks(); dependencies = undefined; published = true; beforeSave = undefined;
  stored = new Question({ _id: questionId, quiz: quizId, createdBy: owner, type: 'audio', learningObjective: objectiveId,
    difficulty: 'moderate', questionText: 'Listen to the energy explanation.', content, correctAnswer: null, explanation: 'Source notes.',
    generationMetadata: { plannedSlice: 'CO2 sources', plannedIntent: 'Explain the component.', instructorPrompt: 'Use course evidence.' } }).toObject();
  find.mockImplementation(() => {
    const read = () => { const doc = Question.hydrate(stored); doc._doc.learningObjective = { _id: objectiveId, text: 'Explain ecosystem energy.' }; return doc; };
    return { populate: async () => read(), then: (resolve, reject) => Promise.resolve(read()).then(resolve, reject) };
  });
  const ownedQuiz = { _id: quizId, createdBy: owner, folder: materialId, questions: [questionId], materials: [{ _id: materialId, processingStatus: 'completed' }], settings: {} };
  findQuiz.mockImplementation(() => ({ populate: async () => clone({ ...ownedQuiz, questions: published ? [questionId] : [] }) }));
  exists.mockImplementation(async filter => published && String(filter._id) === quizId && String(filter.createdBy) === owner && String(filter.questions) === questionId);
  many.mockReturnValue({ select: () => ({ lean: async () => [clone(stored)] }) });
  objectives.mockReturnValue({ lean: async () => [{ _id: objectiveId, text: 'Explain ecosystem energy.' }] });
  capture.mockResolvedValue({ sourceContractSignature64: 'd'.repeat(64), baseQuestionRevision: 0, guard }); guard.mockResolvedValue(true);
  retrieve.mockResolvedValue({ chunks }); planned.mockReturnValue({ valid: true }); novel.mockResolvedValue({ novel: true, noveltyScore: 0.9 });
  regenerate.mockImplementation(async () => Question.hydrate(stored));
});

describe('Audio individual HTTP boundaries', () => {
  test('raw manual creation rejects any invented or even well-formed saved receipt before validation or database work', async () => {
    const result = await request(app).post('/').send({ type: 'audio', content, correctAnswer: null });
    expect(result.status).toBe(400); expect(result.body.error.code).toBe('AUDIO_NARRATION_AI_REQUIRED');
    expect(result.body.error.message).toBe('Use AI Generate to create a reviewed saved Audio narration.');
    expect(findQuiz).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled(); expect(generate).not.toHaveBeenCalled();
  });
  test('published outer task and notes remain editable with the same script/reference and a null key', async () => {
    const result = await request(app).put('/' + questionId).send({ type: 'audio', questionText: 'Listen again. 中文🧠',
      explanation: '', content, correctAnswer: 'Invented key' });
    expect(result.status).toBe(200); expect(result.body.data.question.questionText).toBe('Listen again. 中文🧠');
    expect(result.body.data.question.content.narrationText).toBe(content.narrationText);
    expect(result.body.data.question.content.audioSynthesisReceiptId).toBe(content.audioSynthesisReceiptId);
    expect(result.body.data.question.correctAnswer).toBeNull(); expect(save).toHaveBeenCalledTimes(1);
  });
  test('an existing non-Audio question cannot be converted by PUT or accept Audio content under its old type', async () => {
    stored.type = 'true-false'; stored.content = {}; stored.correctAnswer = true;
    const before = clone(stored);
    const result = await request(app).put('/' + questionId).send({ type: 'audio', content, correctAnswer: null });
    expect(result.status).toBe(400); expect(result.body.error.code).toBe('AUDIO_NARRATION_AI_REQUIRED');
    expect(save).not.toHaveBeenCalled(); expect(clone(stored)).toEqual(before);
  });
  test.each([{ content: { ...content, narrationText: content.narrationText + ' Changed.' } },
    { content: { ...content, audioSynthesisReceiptId: 'b'.repeat(32) } }, { type: 'true-false' },
    { content: { ...content, audioURL: 'https://invented.test/file.wav' } }, { questionText: '\uD800' }, { explanation: '<b>Invalid</b>' }])('PUT rejects script/reference/type or unsafe outer edits without saving: %j', async changes => {
    const before = clone(stored); const result = await request(app).put('/' + questionId).send(changes);
    expect(result.status).toBe(400); expect(save).not.toHaveBeenCalled(); expect(clone(stored)).toEqual(before);
  });
  test('valid regeneration delegates the exact stable ID, prompt and cancellation signal without generic LLM fallback', async () => {
    const result = await request(app).post('/' + questionId + '/regenerate').send(body);
    expect(result.status).toBe(200);
    expect(regenerate).toHaveBeenCalledWith(expect.objectContaining({ owner, quizId, requestId: body.requestId,
      customPrompt: body.customPrompt, signal: expect.any(AbortSignal) }));
    expect(dependencies.generateQuestion).toBeInstanceOf(Function);
    expect(dependencies.finalizeNarration).toBe(finalize);
    expect(retrieve).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  });
  test.each([{ requestId: 'short' }, { ...body, nativeTemplateVersionId: materialId }])('invalid Audio operation is rejected before the regeneration service: %j', async input => {
    const result = await request(app).post('/' + questionId + '/regenerate').send(input);
    expect(result.status).toBe(400); expect(regenerate).not.toHaveBeenCalled();
  });
  test('actual RAG context keeps all citation fields and guards the owned inventory around retrieval', async () => {
    await request(app).post('/' + questionId + '/regenerate').send(body);
    const original = Question.hydrate(stored); original._doc.learningObjective = { _id: objectiveId, text: 'Explain ecosystem energy.' };
    const context = await dependencies.prepareContext({ question: original, customPrompt: body.customPrompt,
      scope: { owner, quiz: quizId, question: questionId, requestId: body.requestId }, assertActive: async () => {}, signal: new AbortController().signal });
    expect(retrieve).toHaveBeenCalledWith('Explain ecosystem energy.', 'audio', { materialIds: [materialId], topK: 5, minScore: 0.3 });
    expect(context.sourceReferences[0]).toEqual({ ...chunks[0].metadata, excerpt: chunks[0].content });
    expect(context.questionConfig.requiredLearningGoals).toEqual([{ id: objectiveId, text: 'Explain ecosystem energy.' }]);
    expect(context.questionConfig.customPrompt).toContain('Stay within CO2 sources.');
    expect(context.questionConfig.previousQuestions[0].questionText).not.toContain('AI-generated voice');
    expect(capture).toHaveBeenCalledTimes(2); expect(guard.mock.calls.length).toBeGreaterThanOrEqual(3);
  });
  test('validates the actual narration body against the planned slice and excludes fixed disclosure from novelty', async () => {
    await request(app).post('/' + questionId + '/regenerate').send(body);
    const questionData = { type: 'audio', questionText: 'Listen.', content, explanation: 'Source.' };
    const context = { comparisonQuestions: [{ id: 'older', questionText: 'An older resource body.' }],
      questionConfig: { plannedTask: { sliceLabel: 'CO2 sources', sliceKind: 'component' }, previousQuestions: [] } };
    await dependencies.validateDraft({ questionData, context, scope: { question: questionId } });
    expect(planned).toHaveBeenCalledWith(expect.objectContaining({ questionText: 'Listen.\n\nEnergy flows through ecosystems. 中文🧠' }), context.questionConfig.plannedTask);
    expect(novel).toHaveBeenCalledWith(expect.objectContaining({ candidate: 'Listen.\n\nEnergy flows through ecosystems. 中文🧠', existingQuestions: context.comparisonQuestions }));
    expect(clearSession).toHaveBeenCalledTimes(1);
    planned.mockReturnValue({ valid: false }); novel.mockClear();
    const rejected = await dependencies.validateDraft({ questionData, context, scope: { question: questionId } });
    expect(rejected.plannedSliceValidation.valid).toBe(false); expect(novel).not.toHaveBeenCalled();
  });
  test('keeps questionRevision separate from the stable source signature and rejects a sibling edit during the operation', async () => {
    await request(app).post('/' + questionId + '/regenerate').send(body);
    const context = { sourceContractSignature64: 'd'.repeat(64), baseQuestionRevision: 0, materialIds: [materialId], objectiveIds: [objectiveId] };
    const scope = { owner, quiz: quizId, question: questionId };
    expect(await dependencies.validateContext(context, { scope, assertActive: async () => {} })).toBe(true);
    capture.mockResolvedValue({ sourceContractSignature64: 'd'.repeat(64), baseQuestionRevision: 1, guard });
    expect(await dependencies.validateContext(context, { scope, assertActive: async () => {} })).toBe(false);
  });
  test('publication survives actual Mongoose casting with its exact result fingerprint and complete refs', async () => {
    await request(app).post('/' + questionId + '/regenerate').send(body);
    const original = Question.hydrate(stored);
    const validation = jest.spyOn(Question.prototype, 'validate').mockResolvedValueOnce(undefined);
    const publication = await dependencies.preparePublication({ question: original,
      questionData: { questionText: 'Listen to the revised explanation.', content: { ...content, audioSynthesisReceiptId: 'b'.repeat(32) },
        correctAnswer: null, explanation: 'Revised notes.', generationMetadata: { sourceContractSignature64: 'd'.repeat(64),
          audioNarrationGenerationReceiptId: 'c'.repeat(32), usage: { totalTokens: 30 } } },
      context: { sourceReferences: [{ ...chunks[0].metadata, excerpt: chunks[0].content }], generatedFrom: [materialId], teachingInstructions: body.customPrompt, usesCustomPromptOnly: false },
      validation: { plannedSliceValidation: { valid: true }, duplicateCheck: { novel: true, noveltyScore: 0.9 } } });
    const saved = Question.hydrate(stored); saved.set(publication.fields); saved.editHistory.push(publication.edit);
    expect(actualFingerprint(saved)).toBe(publication.fingerprint);
    expect(publication.fields.content).toEqual({ ...content, audioSynthesisReceiptId: 'b'.repeat(32) });
    expect(publication.fields.generationMetadata.sourceReferences[0]).toMatchObject({ materialId: expect.anything(), pageStart: 3, pageEnd: 4, sectionId: 'energy' });
    validation.mockRestore();
  });
  test('publication uses the ordinary save path and a stored-revision CAS to preserve a later teacher edit', async () => {
    await request(app).post('/' + questionId + '/regenerate').send(body);
    const baseFingerprint = actualFingerprint(Question.hydrate(stored));
    beforeSave = () => { stored.questionText = 'Teacher edited immediately before saving.'; stored.updatedAt = new Date('2026-10-16T01:00:00.000Z'); };
    await expect(dependencies.publishQuestion({ scope: { owner, quiz: quizId, question: questionId }, baseFingerprint,
      publication: { fields: { questionText: 'Old generated result.', content, correctAnswer: null }, edit: { editedBy: owner, changes: 'Regenerate' } },
      guard: async () => true, signal: new AbortController().signal })).rejects.toMatchObject({ status: 409, code: 'AUDIO_NARRATION_REGENERATION_CONFLICT' });
    expect(stored.questionText).toBe('Teacher edited immediately before saving.'); expect(save).toHaveBeenCalledTimes(1);
  });
  test('opaque safe errors never expose provider credentials or private paths', async () => {
    regenerate.mockRejectedValue(Object.assign(new Error('secret-key and /private/path'), { status: 409, code: 'AUDIO_NARRATION_SOURCE_CHANGED' }));
    const result = await request(app).post('/' + questionId + '/regenerate').send(body);
    expect(result.status).toBe(409); expect(result.body.error.code).toBe('AUDIO_NARRATION_SOURCE_CHANGED');
    expect(JSON.stringify(result.body)).not.toContain('secret-key'); expect(JSON.stringify(result.body)).not.toContain('/private/path');
    expect(generate).not.toHaveBeenCalled();
  });
  test('an unpublished question cannot be regenerated or edited', async () => {
    published = false;
    const result = await request(app).post('/' + questionId + '/regenerate').send(body);
    expect(result.status).toBe(404); expect(regenerate).not.toHaveBeenCalled();
    expect((await request(app).put('/' + questionId).send({ questionText: 'Later' })).status).toBe(404);
    expect(reopen).not.toHaveBeenCalled();
  });
});
