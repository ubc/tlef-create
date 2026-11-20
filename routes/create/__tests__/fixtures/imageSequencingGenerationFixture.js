import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, questionId, clone } from './imagePairGenerationFixture.js';
import { imageSequencingOwnedFixture } from './imageSequencingOwnedFixture.js';
export { owner, quizId, questionId, clone, verdict };

// Persistence transport is simulated; the private file store, typed policy,
// native parameters, image/audio sniffing, receipts and semantic reviewer are real.
export async function imageSequencingGenerationFixture() {
  const base = await imagePairStoreFixture(), owned = imageSequencingOwnedFixture();
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-image-sequencing', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { imageSequencingGenerationContract } = await import('../../services/imageSequencingActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await base.privateStore.pinMediaTemplate({ owner, quizId, type: 'image-sequencing',
      contentId: 'teacher-image-sequencing', requestId: 'pin-image-sequencing-fixture' });
    const receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY16: Colors inspire artists. Rain fills rivers.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Listening.pdf', sourceFile: 'Listening.pdf',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, section: 'Vocabulary', sectionId: 'vocabulary', relevanceScore: 0.9 } }];
    const draft = { questionText: 'Arrange the same teacher images using the original target and source context.',
      explanation: 'The source states that colors inspire artists and rain fills rivers. The teacher image order and optional audio remain unchanged.',
      content: { textPatches: [{ slotId: template.slots[0].id,
        text: 'Arrange the same teacher images using the original target. Recall that colors inspire artists and rain fills rivers.' }] } };
    const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'configured-model' })),
      streamCompletion: jest.fn(async (input, onChunk) => {
        const reviewing = input.jsonSchema?.name === 'question_semantic_review';
        const content = JSON.stringify(reviewing ? verdict : draft);
        onChunk?.(content, { partial: true, totalLength: content.length });
        return { content, model: reviewing ? 'review-model' : 'draft-model',
          usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } };
      }) };
    const resolveTemplate = jest.fn((id, scope) => base.privateStore.resolveMediaTemplate(id, scope));
    const resolveActivity = jest.fn((id, scope) => base.privateStore.resolveMediaActivityVersion(id, scope));
    const createActivity = jest.fn(input => base.privateStore.createMediaActivityVersion(input));
    const review = jest.fn(context => questionAuthoringStrategies.resolve('image-sequencing').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity,
      review, pending: new Map(), contract: imageSequencingGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'image-sequencing', nativeTemplateVersionId: template.id,
      requestId: 'stable-image-sequencing-request-123456', learningObjective: 'Recall source vocabulary.',
      customPrompt: 'Revise only the existing image-ordering task instructions using selected source facts. Preserve images, source order and settings.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_SEQUENCING_TASK' }] };
    return { ...base, owned, source, teacherFiles, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity,
      review, config, generator, run: (change = {}, options = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...options }) };
  } catch (error) { await base.dispose(); throw error; }
}
