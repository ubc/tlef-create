import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { QuestionStreamingService } from '../../services/questionStreamingService.js';
import llm from '../../services/llmService.js';
import memory from '../../services/questionMemoryService.js';
import Question from '../../models/Question.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import sse from '../../services/sseService.js';

const owner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439011';
const signature = 'c'.repeat(64), narrationId = 'a'.repeat(32), audioId = 'b'.repeat(32);
afterEach(() => jest.restoreAllMocks());
function fixture() {
  const events = [], data = { type: 'audio', difficulty: 'moderate', questionText: 'Listen to the course recap.',
    content: { narrationText: normalizeAudioNarrationText('Glideleaf uses Glidelux as its energy input.') }, correctAnswer: null,
    explanation: 'A grounded listening recap.', sourceReferences: [], generationMetadata: {
      audioNarrationGenerationReceiptId: narrationId, sourceContractSignature64: signature } };
  jest.spyOn(llm, 'resolveUserLLMConfig').mockResolvedValue({ provider: 'fixture', model: 'synthetic-narration' });
  const draft = jest.spyOn(llm, 'generateQuestionStreaming').mockImplementation(async () => { events.push('draft'); return { success: true, questionData: structuredClone(data) }; });
  const planned = jest.spyOn(llm, 'questionMatchesPlannedTask').mockImplementation(() => { events.push('planned'); return { valid: true }; });
  const novelty = jest.spyOn(memory, 'reserveIfNovel').mockImplementation(async () => { events.push('novelty'); return { novel: true, noveltyScore: 1 }; });
  const saved = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() { events.push('saved'); return this; });
  const guard = jest.fn(async () => { events.push('source-guard'); return true; });
  const capture = jest.fn(async () => { events.push('capture'); return { sourceContractSignature64: signature, guard }; });
  const finalize = jest.fn(async options => {
    events.push('finalize'); expect(await options.guard({ questionData: structuredClone(data) })).toBe(true);
    events.push('synthetic-speech'); expect(await options.guard({ questionData: structuredClone(data) })).toBe(true);
    return { success: true, questionData: { ...structuredClone(data), content: { ...data.content, audioSynthesisReceiptId: audioId } } };
  });
  const active = jest.fn(async () => {});
  const args = { quizId, userId: owner, questionId: 'question-1', sessionId: 'synthetic-audio-streaming',
    questionConfig: { questionType: 'audio', customPrompt: 'A listening recap' }, relevantContent: [], learningObjective: null,
    generationContext: { jobId: '507f1f77bcf86cd799439010', savedQuestionId: '507f1f77bcf86cd799439009',
      requestId: 'synthetic-audio-request-01', order: 0, assertActive: active } };
  return { events, data, draft, planned, novelty, saved, guard, capture, finalize, active, args,
    service: new QuestionStreamingService({ captureAudioSources: capture, finalizeAudio: finalize }) };
}
describe('normal Audio streaming integration', () => {
  test.each(['chunks', 'buffered'])('Audio %s delivery preserves the text without logging the transcript or learning objective', async mode => {
    const f = fixture(), marker = 'PRIVATE_AUDIO_NARRATION_LOG_MARKER_9182';
    const logs = ['log', 'warn', 'error'].map(method => jest.spyOn(console, method).mockImplementation(() => {}));
    const sent = jest.spyOn(sse, 'streamTextChunk').mockReturnValue(true);
    f.draft.mockImplementation(async (_options, onChunk) => {
      if (mode === 'chunks') onChunk(marker, { partial: true, totalLength: marker.length });
      return { success: true, questionData: structuredClone(f.data), rawContent: mode === 'buffered' ? marker : undefined };
    });
    await f.service.generateQuestionWithStreaming({ ...f.args, learningObjective: { text: marker } });
    expect(sent).toHaveBeenCalledWith(f.args.sessionId, f.args.questionId, marker, expect.any(Object));
    expect(JSON.stringify(logs.flatMap(spy => spy.mock.calls))).not.toContain(marker);
  });
  test('speech follows review/slice/novelty and two current-source guards; only finalized content reaches staged persistence', async () => {
    const f = fixture(), saved = await f.service.generateQuestionWithStreaming(f.args);
    expect(f.events).toEqual(['capture', 'draft', 'planned', 'novelty', 'finalize', 'source-guard', 'synthetic-speech', 'source-guard', 'source-guard', 'saved']);
    expect(f.capture).toHaveBeenCalledWith(expect.objectContaining({ owner, quizId, materialIds: [], objectiveIds: [], assertActive: f.active }));
    expect(f.draft).toHaveBeenCalledWith(expect.objectContaining({ quizId, userId: owner,
      sourceContractSignature64: signature, sourceReferences: [], requestId: f.args.generationContext.requestId }), expect.any(Function));
    expect(f.finalize).toHaveBeenCalledWith(expect.objectContaining({ owner, scopeKind: 'quiz', scopeId: quizId,
      receiptId: narrationId, sourceContractSignature64: signature }));
    expect(f.novelty.mock.calls[0][0].candidate).toContain('Glideleaf uses Glidelux');
    expect(f.novelty.mock.calls[0][0].candidate).not.toContain('This audio uses an AI-generated voice.');
    expect(saved.content.narrationText).toBe(f.data.content.narrationText); expect(saved.content.audioSynthesisReceiptId).toBe(audioId);
    expect(saved.generationMetadata.audioNarrationGenerationReceiptId).toBe(narrationId);
    expect(saved.generationMetadata.sourceContractSignature64).toBe(signature);
    // save is intentionally mocked above: this proves sequencing and schema
    // fields, not Mongo publication or public availability of the new type.
    expect(Question.schema.path('type').enumValues).toContain('audio');
  });
  test.each(['slice', 'duplicate'])('%s rejection spends no speech and performs no automatic draft retry', async reason => {
    const f = fixture();
    if (reason === 'slice') f.planned.mockReturnValue({ valid: false, reason: 'Wrong planned slice' });
    else f.novelty.mockResolvedValue({ novel: false, similarity: 0.99 });
    await expect(f.service.generateQuestionWithStreaming(f.args)).rejects.toMatchObject({ code: reason === 'slice' ? 'QUESTION_PLANNED_SLICE_MISMATCH' : 'QUESTION_DUPLICATE_DETECTED' });
    expect(f.finalize).not.toHaveBeenCalled(); expect(f.saved).not.toHaveBeenCalled(); expect(f.draft).toHaveBeenCalledTimes(1);
  });
  test('a pending receipt from a different source contract cannot reach speech', async () => {
    const f = fixture(); f.draft.mockResolvedValue({ success: true, questionData: { ...f.data,
      generationMetadata: { ...f.data.generationMetadata, sourceContractSignature64: 'd'.repeat(64) } } });
    await expect(f.service.generateQuestionWithStreaming(f.args)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.finalize).not.toHaveBeenCalled(); expect(f.saved).not.toHaveBeenCalled();
  });
  test('a source change or uncertain speech result never falls back into another generation attempt', async () => {
    const f = fixture(); f.finalize.mockRejectedValue(Object.assign(new Error('Synthetic unknown speech outcome'), { code: 'AUDIO_SYNTHESIS_RECOVERY_REQUIRED' }));
    await expect(f.service.generateQuestionWithStreaming(f.args)).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECOVERY_REQUIRED' });
    expect(f.draft).toHaveBeenCalledTimes(1); expect(f.finalize).toHaveBeenCalledTimes(1); expect(f.saved).not.toHaveBeenCalled();
  });
  test('finalization guards reject a receipt whose saved narration differs from the accepted candidate', async () => {
    const f = fixture(); f.finalize.mockImplementation(async ({ guard }) => {
      const changed = structuredClone(f.data); changed.content.narrationText = normalizeAudioNarrationText('A different claim.');
      expect(await guard({ questionData: changed })).toBe(false);
      throw Object.assign(new Error('Changed saved candidate'), { code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    });
    await expect(f.service.generateQuestionWithStreaming(f.args)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.guard).not.toHaveBeenCalled(); expect(f.saved).not.toHaveBeenCalled();
  });
  test('an unowned or ephemeral workflow cannot buy a draft or audio', async () => {
    const f = fixture(); await expect(f.service.generateQuestionWithStreaming({ ...f.args, generationContext: undefined }))
      .rejects.toMatchObject({ code: 'AUDIO_NARRATION_INPUT' });
    expect(f.capture).not.toHaveBeenCalled(); expect(f.draft).not.toHaveBeenCalled(); expect(f.finalize).not.toHaveBeenCalled();
  });
  test('unidentified evidence is refused before drafting; complete citation fields survive the accepted context', async () => {
    const f = fixture(); await expect(f.service.generateQuestionWithStreaming({ ...f.args, relevantContent: [{ content: 'Unknown material' }] }))
      .rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.draft).not.toHaveBeenCalled();
    const source = { content: 'Glideleaf uses Glidelux.', score: 0.9, metadata: { materialId: '507f1f77bcf86cd799439008',
      materialName: 'Synthetic source', sourceFile: 'source.pdf', chunkIndex: 3, pageNumber: 2, pageStart: 2, pageEnd: 2,
      sectionTitle: 'Energy', sectionId: 'energy' } };
    await f.service.generateQuestionWithStreaming({ ...f.args, relevantContent: [source] });
    expect(f.draft.mock.calls[0][0].sourceReferences).toEqual([{ materialId: source.metadata.materialId,
      materialName: 'Synthetic source', sourceFile: 'source.pdf', chunkIndex: 3, pageNumber: 2, pageStart: 2, pageEnd: 2,
      excerpt: source.content, relevanceScore: 0.9, section: 'Energy', sectionId: 'energy' }]);
  });
});
