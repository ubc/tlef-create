import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, questionId, clone } from './imagePairGenerationFixture.js';
import { imageMultipleHotspotQuestionOwnedFixture } from './imageMultipleHotspotQuestionOwnedFixture.js';
export { owner, quizId, questionId, clone, verdict };

// Persistence transport is simulated; the private file store, typed policy,
// native parameters, image/region sniffing, receipts and semantic reviewer are real.
export async function imageMultipleHotspotQuestionGenerationFixture() {
  const base = await imagePairStoreFixture(), owned = imageMultipleHotspotQuestionOwnedFixture();
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-find-multiple-hotspots', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { imageMultipleHotspotQuestionGenerationContract } = await import('../../services/imageMultipleHotspotQuestionActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await base.privateStore.pinMediaTemplate({ owner, quizId, type: 'find-multiple-hotspots',
      contentId: 'teacher-find-multiple-hotspots', requestId: 'pin-find-multiple-hotspots-fixture' });
    const receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY17: Safety inspections identify hazards before work starts.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Safety.pdf', sourceFile: 'Safety.pdf',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, section: 'Safety', sectionId: 'safety', relevanceScore: 0.9 } }];
    const draft = { questionText: 'Use the original teacher hazard diagram with the selected safety guidance.',
      explanation: 'The selected source explains that safety inspections identify hazards before work starts. The teacher image, target regions and completion threshold remain unchanged.',
      content: { textPatches: [{ slotId: template.slots[0].id,
        text: 'Find the two original teacher-defined hazard regions. Recall that safety inspections identify hazards before work starts.' }] } };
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
    const review = jest.fn(context => questionAuthoringStrategies.resolve('find-multiple-hotspots').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity,
      review, pending: new Map(), contract: imageMultipleHotspotQuestionGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'find-multiple-hotspots', nativeTemplateVersionId: template.id,
      requestId: 'stable-find-multiple-hotspots-request-123456', learningObjective: 'Recall source safety.',
      customPrompt: 'Revise only the existing multiple-hotspot task instructions using selected source facts. Preserve the teacher image, regions, correct flags, threshold and feedback.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_MULTIPLE_HOTSPOT_TASK' }] };
    return { ...base, owned, source, teacherFiles, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity,
      review, config, generator, run: (change = {}, options = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...options }) };
  } catch (error) { await base.dispose(); throw error; }
}
