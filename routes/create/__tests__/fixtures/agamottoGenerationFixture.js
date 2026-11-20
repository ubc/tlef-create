import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { createMediaVersionStore } from '../../services/h5pMediaVersionService.js';
import { createMemoryGameGenerator } from '../../services/memoryGameGenerationService.js';
import { agamottoGenerationContract } from '../../services/agamottoActivityContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

export const owner = '111111111111111111111111';
export const quizId = '333333333333333333333333';
export const questionId = '666666666666666666666666';
export const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
export const matches = (record, filter) => Object.entries(filter).every(([key, value]) => String(record[key]) === String(value));
export const verdict = Object.freeze({ contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
  feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] });

// Only operation-state persistence is simulated. Native documents are cast and
// validated by the real schema; actual listed PNG bytes use the private store.
export function operationModel() {
  const rows = [];
  const Model = {
    init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => clone(rows.find(row => matches(row, filter)) || null)),
    create: jest.fn(async value => {
      if (rows.some(row => value.operation ? matches(row, { owner: value.owner, quiz: value.quiz, operation: value.operation })
        : matches(row, { owner: value.owner, quiz: value.quiz, question: value.question, requestId: value.requestId }))) {
        throw Object.assign(new Error('Duplicate isolated operation'), { code: 11000 });
      }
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

export async function ownedGenerationFixture() {
  const teacher = agamottoOwnedFixture('alpha', 2);
  const source = { library: teacher.library, parameters: clone(teacher.params), metadata: { ...clone(teacher.metadata), title: teacher.title } };
  const files = new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'agamotto-durable-test-'));
  const versions = [];
  const Version = {
    init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => {
      const row = versions.find(record => matches(record, filter)); return row ? H5PMediaVersion.hydrate(row) : null;
    }),
    create: jest.fn(async value => {
      if (versions.some(row => matches(row, { owner: value.owner, quiz: value.quiz, operation: value.operation })))
        throw Object.assign(new Error('Duplicate private version'), { code: 11000 });
      const document = new H5PMediaVersion(value); await document.validate();
      document.createdAt = new Date('2026-10-14T00:00:00.000Z'); document.updatedAt = document.createdAt;
      const row = document.toObject(); versions.push(row); return H5PMediaVersion.hydrate(row);
    })
  };
  const readContent = jest.fn(async (id, actor) => {
    if (actor !== owner || id !== 'teacher-agamotto') throw Object.assign(new Error('Not owned'), { status: 404, code: 'H5P_MEDIA_NOT_FOUND' });
    return clone(source);
  });
  const readAsset = jest.fn(async (_id, name, actor) => {
    if (actor !== owner || !files.has(name)) throw new Error('Only listed synthetic PNG files may be read.');
    return Buffer.from(files.get(name));
  });
  const privateStore = createMediaVersionStore({ Version, storageRoot, readContent, readAsset,
    ownedQuiz: async (actor, id) => actor === owner && id === quizId });
  try {
    const template = await privateStore.pinMediaTemplate({ owner, quizId, type: 'agamotto', contentId: 'teacher-agamotto', requestId: 'pin-agamotto-durable' });
    const receipts = operationModel();
    const sources = [{ content: 'SOURCEONLY: Energy drives motion. Sugar stores energy.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'source-energy', relevanceScore: 0.93
    } }];
    const draft = { questionText: 'Read the selected course energy notes alongside the teacher images.',
      explanation: 'The reading notes follow the selected source facts without interpreting the images.',
      content: { textPatches: template.slots.map(slot => ({ slotId: slot.id, text: slot.kind === 'title' ? 'Energy reading notes'
        : slot.kind === 'label' ? (slot.path[1] === 0 ? 'Energy' : 'Sugar')
          : (slot.path[1] === 0 ? 'Energy drives motion.' : 'Sugar stores energy.') })) } };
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
    const resolveTemplate = jest.fn((id, scope) => privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('agamotto').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity, review,
      pending: new Map(), contract: agamottoGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'agamotto', nativeTemplateVersionId: template.id,
      requestId: 'stable-agamotto-request-123456', learningObjective: 'Explain energy and sugar using the selected evidence.',
      customPrompt: 'Update existing reading descriptions and labels. Do not replace images or reorder items.', relevantContent: sources,
      difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_SOURCE_TASK', explanation: 'PRIOR_SOURCE_NOTE' }] };
    return { teacher, source, files, storageRoot, versions, Version, readContent, readAsset, privateStore, template, receipts,
      sources, draft, draftUsage, reviewUsage, llm, resolveTemplate, resolveActivity, createActivity, review, generator, config,
      run: (change = {}, extra = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...extra }),
      dispose: () => fs.rm(storageRoot, { recursive: true, force: true }) };
  } catch (error) { await fs.rm(storageRoot, { recursive: true, force: true }); throw error; }
}
