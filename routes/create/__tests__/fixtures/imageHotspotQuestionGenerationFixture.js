import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, secondQuizId, questionId, clone } from './imagePairGenerationFixture.js';
import { imageHotspotQuestionOwnedFixture } from './imageHotspotQuestionOwnedFixture.js';
export { owner, quizId, secondQuizId, questionId, clone, verdict };

// Reuse the actual private-store/Mongoose transport fixture; replace only its
// authoritative owned content and listed teacher files with this exact type.
export async function imageHotspotQuestionStoreFixture({ popup = false } = {}) {
  const base = await imagePairStoreFixture(), owned = imageHotspotQuestionOwnedFixture({ popup });
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-hotspot-question', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  return { ...base, owned, source, teacherFiles,
    pin: (change = {}) => base.privateStore.pinMediaTemplate({ owner, quizId, type: 'find-the-hotspot',
      contentId: 'teacher-hotspot-question', requestId: 'pin-hotspot-question-isolated', ...change }) };
}

export async function imageHotspotQuestionGenerationFixture(options) {
  const f = await imageHotspotQuestionStoreFixture(options);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { imageHotspotQuestionGenerationContract } = await import('../../services/imageHotspotQuestionActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await f.pin(), receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY: Energy drives motion. Sugar stores energy.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'source-energy', relevanceScore: 0.93
    } }];
    const draft = { questionText: 'Recall source energy facts while locating the original teacher-defined visual target.',
      explanation: 'The source states that energy drives motion and sugar stores energy; the teacher visual target and correct regions remain unchanged.',
      content: { textPatches: [{ slotId: template.slots[0].id,
        text: 'Recall that energy drives motion and sugar stores energy. Locate the original teacher-defined target in the diagram.' }] } };
    const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'configured-model' })),
      streamCompletion: jest.fn(async (options, onChunk) => {
        const review = options.jsonSchema?.name === 'question_semantic_review', content = JSON.stringify(review ? verdict : draft);
        onChunk?.(content, { partial: true, totalLength: content.length });
        return { content, model: review ? 'review-model' : 'draft-model',
          usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } };
      }) };
    const resolveTemplate = jest.fn((id, scope) => f.privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => f.privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => f.privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('find-the-hotspot').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity, review,
      pending: new Map(), contract: imageHotspotQuestionGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'find-the-hotspot', nativeTemplateVersionId: template.id,
      requestId: 'stable-hotspot-question-request-123456', learningObjective: 'Explain source energy and sugar.',
      customPrompt: 'Revise only the existing task instructions using selected source facts. Preserve the background, correct regions, geometry, order, feedback and licenses.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_SOURCE_TASK', explanation: 'PRIOR_SOURCE_NOTE' }] };
    return { ...f, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity, review, generator, config,
      run: (change = {}, extra = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...extra }) };
  } catch (error) { await f.dispose(); throw error; }
}
