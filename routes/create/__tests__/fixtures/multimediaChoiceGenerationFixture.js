import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, secondQuizId, questionId, clone } from './imagePairGenerationFixture.js';
import { multimediaChoiceOwnedFixture } from './multimediaChoiceOwnedFixture.js';
export { owner, quizId, secondQuizId, questionId, clone, verdict };

// Only persistence transport is simulated. The actual private store validates
// native parameters, Mongoose records and the teacher's licensed PNG bytes.
export async function multimediaChoiceStoreFixture(options = {}) {
  const base = await imagePairStoreFixture(), owned = multimediaChoiceOwnedFixture({ header: true, ...options });
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-multimedia-choice', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  return { ...base, owned, source, teacherFiles,
    pin: (change = {}) => base.privateStore.pinMediaTemplate({ owner, quizId, type: 'multimedia-choice',
      contentId: 'teacher-multimedia-choice', requestId: 'pin-multimedia-choice-isolated', ...change }) };
}

export async function multimediaChoiceGenerationFixture(options) {
  const f = await multimediaChoiceStoreFixture(options);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { multimediaChoiceGenerationContract } = await import('../../services/multimediaChoiceActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await f.pin(), receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY: Energy drives motion. Sugar stores energy.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'source-energy', relevanceScore: 0.93
    } }];
    const draft = { questionText: 'Recall source energy facts while selecting the original teacher-designated image choices.',
      explanation: 'The source states that energy drives motion and sugar stores energy; the teacher image choices and correct flags remain unchanged.',
      content: { textPatches: [{ slotId: template.slots[0].id,
        text: 'Recall that energy drives motion and sugar stores energy.\nSelect the original teacher-designated images.' }] } };
    const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'configured-model' })),
      streamCompletion: jest.fn(async (input, onChunk) => {
        const review = input.jsonSchema?.name === 'question_semantic_review', content = JSON.stringify(review ? verdict : draft);
        onChunk?.(content, { partial: true, totalLength: content.length });
        return { content, model: review ? 'review-model' : 'draft-model',
          usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } };
      }) };
    const resolveTemplate = jest.fn((id, scope) => f.privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => f.privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => f.privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('multimedia-choice').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity, review,
      pending: new Map(), contract: multimediaChoiceGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'multimedia-choice', nativeTemplateVersionId: template.id,
      requestId: 'stable-multimedia-choice-request-123456', learningObjective: 'Explain source energy and sugar.',
      customPrompt: 'Revise only the existing question wording using selected source facts. Preserve all teacher images, correct flags, option order, feedback, settings and licenses.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_SOURCE_TASK', explanation: 'PRIOR_SOURCE_NOTE' }] };
    return { ...f, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity, review, generator, config,
      run: (change = {}, extra = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...extra }) };
  } catch (error) { await f.dispose(); throw error; }
}
