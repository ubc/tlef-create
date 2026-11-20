import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, questionId, clone } from './imagePairGenerationFixture.js';
import { virtualTourOwnedFixture } from './virtualTourOwnedFixture.js';
export { owner, quizId, questionId, clone, verdict };

// Persistence transport is simulated; the private file store, typed policy,
// native parameters, media sniffing, receipts and semantic reviewer are real.
export async function virtualTourGenerationFixture() {
  const base = await imagePairStoreFixture(), owned = virtualTourOwnedFixture({ actions: 'all', audio: true });
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-virtual-tour', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { virtualTourGenerationContract } = await import('../../services/virtualTourActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await base.privateStore.pinMediaTemplate({ owner, quizId, type: 'virtual-tour',
      contentId: 'teacher-virtual-tour', requestId: 'pin-virtual-tour-fixture' });
    const receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY18: Safety inspections identify hazards before work starts.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Safety.pdf', sourceFile: 'Safety.pdf',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, section: 'Safety', sectionId: 'safety', relevanceScore: 0.9 } }];
    const draft = { questionText: 'Read the same teacher scenes with the selected course safety relationships.',
      explanation: 'The selected source explains that safety inspections identify hazards before work starts. The teacher scenes, navigation, child questions, media and metadata remain unchanged.',
      content: { textPatches: template.slots.map((slot, index) => ({ slotId: slot.id,
        text: `Reading ${index + 1}: safety inspections identify hazards before work starts.\nReporting hazards protects workers.` })) } };
    const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'configured-model' })),
      streamCompletion: jest.fn(async (input, onChunk) => {
        const reviewing = input.jsonSchema?.name === 'question_semantic_review';
        const content = JSON.stringify(reviewing ? verdict : draft);
        onChunk?.(content, { partial: true, totalLength: content.length });
        return { content, model: reviewing ? 'review-model' : 'draft-model',
          usage: { promptTokens: 100, completionTokens: 20, totalTokens: 120, cachedTokens: 3, cacheWriteTokens: 1, reasoningTokens: 2 } };
      }) };
    const resolveTemplate = jest.fn((id, scope) => base.privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => base.privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => base.privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('virtual-tour').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity,
      review, pending: new Map(), contract: virtualTourGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'virtual-tour', nativeTemplateVersionId: template.id,
      requestId: 'stable-virtual-tour-request-123456', learningObjective: 'Recall source safety.',
      customPrompt: 'Revise only the existing scene descriptions and AdvancedText reading bodies using selected source facts. Preserve the teacher scenes, navigation, child questions, answers, feedback, media and metadata.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_VIRTUAL_TOUR_TASK' }] };
    return { ...base, owned, source, teacherFiles, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity,
      review, config, generator, run: (change = {}, options = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...options }) };
  } catch (error) { await base.dispose(); throw error; }
}
