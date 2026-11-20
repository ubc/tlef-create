import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { createMediaVersionStore } from '../../services/h5pMediaVersionService.js';
import { imageJuxtapositionOwnedFixture } from './imageJuxtapositionOwnedFixture.js';
import { imageHotspotsOwnedFixture } from './imageHotspotsOwnedFixture.js';

export const owner = '111111111111111111111111';
export const quizId = '333333333333333333333333';
export const secondQuizId = '555555555555555555555555';
export const questionId = '666666666666666666666666';
export const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
export const matches = (record, filter) => Object.entries(filter).every(([key, value]) => String(record[key]) === String(value));
export const verdict = Object.freeze({ contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
  feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] });
export const normalizedUsage = Object.freeze({ promptTokens: 140, completionTokens: 32, totalTokens: 172,
  cachedTokens: 14, cacheWriteTokens: 3, reasoningTokens: 8 });

// Only persistence transport is simulated: private versions use the actual
// Mongoose schema, installed semantics and listed real licensed PNG bytes.
export function operationModel() {
  const rows = [];
  const Model = {
    init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => clone(rows.find(row => matches(row, filter)) || null)),
    create: jest.fn(async value => {
      if (rows.some(row => value.operation ? matches(row, { owner: value.owner, quiz: value.quiz, operation: value.operation })
        : matches(row, { owner: value.owner, quiz: value.quiz, question: value.question, requestId: value.requestId })))
        throw Object.assign(new Error('Duplicate isolated operation'), { code: 11000 });
      const row = { ...clone(value), _id: `operation-${rows.length + 1}` }; rows.push(row); return clone(row);
    }),
    findOneAndUpdate: jest.fn(async (filter, update) => {
      const row = rows.find(record => matches(record, filter)); if (!row) return null;
      Object.assign(row, clone(update.$set)); return clone(row);
    }),
    updateOne: jest.fn(async (filter, update) => {
      const row = rows.find(record => matches(record, filter)); if (!row) return { matchedCount: 0 };
      Object.assign(row, clone(update.$set)); return { matchedCount: 1 };
    })
  };
  return { rows, Model };
}

export async function imageJuxtapositionStoreFixture({ description = 'html', dummy = false } = {}) {
  const owned = imageJuxtapositionOwnedFixture(), source = clone(owned.source);
  if (description === 'missing') delete source.parameters.taskDescription;
  if (description === 'null') source.parameters.taskDescription = null;
  if (description === 'empty') source.parameters.taskDescription = '';
  if (dummy) source.parameters.a11y.Dummy = 'Teacher populated invisible Dummy value';
  const files = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  const agamottoSource = { library: owned.teacher.library, parameters: clone(owned.teacher.params), metadata: clone(owned.teacher.metadata) };
  const memorySource = { library: 'H5P.MemoryGame 1.3', parameters: { cards: [1, 2].map(index => ({
    image: clone(owned.teacher.params.items[index - 1].image.params.file), imageAlt: `Protected teacher alternative ${index}`,
    description: `Teacher card ${index}` })) }, metadata: clone(owned.teacher.metadata) };
  const hotspotsSource = clone(imageHotspotsOwnedFixture().source);
  const sources = new Map([['teacher-juxtaposition', source], ['teacher-agamotto', agamottoSource], ['teacher-memory', memorySource], ['teacher-hotspots', hotspotsSource]]);
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'juxtaposition-private-test-')), versions = [];
  const Version = { init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => { const row = versions.find(record => matches(record, filter)); return row ? H5PMediaVersion.hydrate(row) : null; }),
    create: jest.fn(async value => {
      if (versions.some(row => matches(row, { owner: value.owner, quiz: value.quiz, operation: value.operation })))
        throw Object.assign(new Error('Duplicate private version'), { code: 11000 });
      const document = new H5PMediaVersion(value); await document.validate();
      document.createdAt = new Date('2026-10-14T00:00:00.000Z'); document.updatedAt = document.createdAt;
      const row = document.toObject(); versions.push(row); return H5PMediaVersion.hydrate(row);
    }) };
  const readContent = jest.fn(async (id, actor) => {
    if (actor !== owner || !sources.has(id)) throw Object.assign(new Error('Owned source unavailable'), { status: 404, code: 'H5P_MEDIA_NOT_FOUND' });
    return clone(sources.get(id));
  });
  const readAsset = jest.fn(async (_id, name, actor) => {
    if (actor !== owner || !files.has(name)) throw new Error('Only listed synthetic teacher PNG files may be read.');
    return Buffer.from(files.get(name));
  });
  const privateStore = createMediaVersionStore({ Version, storageRoot, readContent, readAsset,
    ownedQuiz: async (actor, id) => actor === owner && [quizId, secondQuizId].includes(id) });
  return { owned, teacher: owned.teacher, source, files, sources, agamottoSource, memorySource, hotspotsSource, storageRoot, versions, Version,
    readContent, readAsset, privateStore,
    pinOther: type => privateStore.pinMediaTemplate({ owner, quizId, type, contentId: { 'memory-game': 'teacher-memory', agamotto: 'teacher-agamotto', 'image-hotspots': 'teacher-hotspots' }[type], requestId: `other-type-${type}` }),
    pin: (change = {}) => privateStore.pinMediaTemplate({ owner, quizId, type: 'image-juxtaposition', contentId: 'teacher-juxtaposition',
      requestId: 'pin-juxtaposition-isolated', ...change }),
    dispose: () => fs.rm(storageRoot, { recursive: true, force: true }) };
}

export async function imageJuxtapositionGenerationFixture(options) {
  const f = await imageJuxtapositionStoreFixture(options);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { imageJuxtapositionGenerationContract } = await import('../../services/imageJuxtapositionActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await f.pin(), receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY: Energy drives motion. Sugar stores energy.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'source-energy', relevanceScore: 0.93
    } }];
    const draft = { questionText: 'Read the selected energy relationship alongside the teacher comparison images.',
      explanation: 'The comparison reading follows selected source facts without inspecting or interpreting teacher images.',
      content: { textPatches: [{ slotId: template.slots[0].id, text: 'Energy drives motion. Sugar stores energy.' }] } };
    const draftUsage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 10, cache_write_tokens: 2 }, completion_tokens_details: { reasoning_tokens: 3 } };
    const reviewUsage = { input_tokens: 40, output_tokens: 12, total_tokens: 52,
      input_tokens_details: { cached_tokens: 4, cache_write_tokens: 1 }, output_tokens_details: { reasoning_tokens: 5 } };
    const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'configured-model' })),
      streamCompletion: jest.fn(async (options, chunks) => {
        const isReview = options.jsonSchema?.name === 'question_semantic_review';
        const content = JSON.stringify(isReview ? verdict : draft); chunks?.(content, { partial: true, totalLength: content.length });
        return { content, model: isReview ? 'review-model' : 'draft-model', usage: clone(isReview ? reviewUsage : draftUsage) };
      }) };
    const resolveTemplate = jest.fn((id, scope) => f.privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => f.privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => f.privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('image-juxtaposition').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity, review,
      pending: new Map(), contract: imageJuxtapositionGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'image-juxtaposition', nativeTemplateVersionId: template.id,
      requestId: 'stable-juxtaposition-request-123456', learningObjective: 'Explain source energy and sugar.',
      customPrompt: 'Revise existing reading text. Do not replace images or change labels or slider settings.', relevantContent: evidence,
      difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_SOURCE_TASK', explanation: 'PRIOR_SOURCE_NOTE' }] };
    return { ...f, template, receipts, evidence, draft, draftUsage, reviewUsage, llm, resolveTemplate, resolveActivity, createActivity, review, generator, config,
      run: (change = {}, extra = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...extra }) };
  } catch (error) { await f.dispose(); throw error; }
}
