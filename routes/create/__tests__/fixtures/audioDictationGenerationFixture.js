import { jest } from '@jest/globals';
import { imagePairStoreFixture, operationModel, verdict, owner, quizId, questionId, clone } from './imagePairGenerationFixture.js';
import { audioDictationOwnedFixture } from './audioDictationOwnedFixture.js';
export { owner, quizId, questionId, clone, verdict };

// Persistence transport is simulated; the private file store, typed policy,
// native parameters, audio sniffing, receipts and semantic reviewer are real.
export async function audioDictationGenerationFixture() {
  const base = await imagePairStoreFixture(), owned = audioDictationOwnedFixture();
  const source = clone(owned.source), teacherFiles = new Map([...owned.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  base.sources.set('teacher-audio-dictation', source);
  for (const [name, bytes] of teacherFiles) base.files.set(name, bytes);
  try {
    const { createMemoryGameGenerator } = await import('../../services/memoryGameGenerationService.js');
    const { audioDictationGenerationContract } = await import('../../services/audioDictationActivityContracts.js');
    const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
    const template = await base.privateStore.pinMediaTemplate({ owner, quizId, type: 'audio-dictation',
      contentId: 'teacher-audio-dictation', requestId: 'pin-audio-dictation-fixture' });
    const receipts = operationModel();
    const evidence = [{ content: 'SOURCEONLY15: Colors inspire artists. Rain fills rivers.', metadata: {
      materialId: '777777777777777777777777', materialName: 'Listening.pdf', sourceFile: 'Listening.pdf',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, section: 'Vocabulary', sectionId: 'vocabulary', relevanceScore: 0.9 } }];
    const draft = { questionText: 'Review the source vocabulary while transcribing the same teacher recordings.',
      explanation: 'The source states that colors inspire artists and rain fills rivers. The teacher recordings and transcription answers remain unchanged.',
      content: { textPatches: [{ slotId: template.slots[0].id,
        text: 'Listen to the same teacher recordings and write the words.\nRecall that colors inspire artists and rain fills rivers.' }] } };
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
    const review = jest.fn(context => questionAuthoringStrategies.resolve('audio-dictation').review(context));
    const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity,
      review, pending: new Map(), contract: audioDictationGenerationContract });
    const config = { userId: owner, quizId, questionId, questionType: 'audio-dictation', nativeTemplateVersionId: template.id,
      requestId: 'stable-audio-dictation-request-123456', learningObjective: 'Recall source vocabulary.',
      customPrompt: 'Revise only the existing listening task instructions using selected source facts. Preserve recordings, teacher transcription answers and settings.',
      relevantContent: evidence, difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_LISTENING_TASK' }] };
    return { ...base, owned, source, teacherFiles, template, receipts, evidence, draft, llm, resolveTemplate, resolveActivity, createActivity,
      review, config, generator, run: (change = {}, options = {}) => generator({ questionConfig: { ...config, ...change }, llmService: llm, ...options }) };
  } catch (error) { await base.dispose(); throw error; }
}
