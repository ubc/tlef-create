import { createHash } from 'node:crypto';
import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationPublicationGuard } from '../../services/audioNarrationPublication.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import { createAudioNarrationSourceGuard } from '../../services/audioNarrationSourceGuard.js';
const owner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439011';
const materialId = '507f1f77bcf86cd799439010', objectiveId = '507f1f77bcf86cd799439009';
const signature = 'a'.repeat(64), receiptId = 'b'.repeat(32);
function fixture() {
  const question = { type: 'audio', createdBy: owner, quiz: quizId, correctAnswer: null, learningObjective: objectiveId,
    content: { narrationText: normalizeAudioNarrationText('A grounded source recap.'), audioSynthesisReceiptId: receiptId },
    generationMetadata: { sourceContractSignature64: signature, sourceReferences: [{ materialId, excerpt: 'Grounded source' }] } };
  const guard = jest.fn(async () => true), captureSources = jest.fn(async () => ({ sourceContractSignature64: signature, guard }));
  const readAudio = jest.fn(async () => ({ receiptId })), assertActive = jest.fn(async () => {});
  return { question, guard, captureSources, readAudio, assertActive,
    verify: createAudioNarrationPublicationGuard({ captureSources, readAudio }), options: { owner, quizId, assertActive } };
}
describe('saved Audio checks immediately before fenced batch publication', () => {
  test('reconstructs current guards from persisted identifiers and verifies the exact owned saved file', async () => {
    const f = fixture(); await expect(f.verify(f.question, f.options)).resolves.toBe(true);
    expect(f.captureSources).toHaveBeenCalledWith(expect.objectContaining({ owner, quizId, materialIds: [materialId], objectiveIds: [objectiveId], assertActive: f.assertActive }));
    expect(f.readAudio).toHaveBeenCalledWith(expect.objectContaining({ owner, scopeKind: 'quiz', scopeId: quizId, receiptId,
      scriptSHA256: createHash('sha256').update(f.question.content.narrationText).digest('hex') }));
    expect(f.guard).toHaveBeenCalledTimes(1);
  });
  test('ready items from an earlier attempt cannot publish after their source signature changed', async () => {
    const f = fixture(); f.captureSources.mockResolvedValue({ sourceContractSignature64: 'c'.repeat(64), guard: f.guard });
    await expect(f.verify(f.question, f.options)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.readAudio).not.toHaveBeenCalled(); expect(f.guard).not.toHaveBeenCalled();
  });
  test('a ready item is reusable after a prior partial publication increments the quiz revision, with no synthesis adapter', async () => {
    const f = fixture(), courseId = '507f1f77bcf86cd799439008';
    const snapshot = { quiz: { _id: quizId, createdBy: owner, folder: courseId, materials: [materialId],
      learningObjectives: [objectiveId], questionRevision: 0, settings: {} }, context: {
      course: { _id: courseId, instructor: owner }, materials: [{ _id: materialId, uploadedBy: owner, folder: courseId,
        processingStatus: 'completed', content: 'A grounded source recap.' }],
      objectives: [{ _id: objectiveId, quiz: quizId, createdBy: owner, text: 'Explain the source.' }] } };
    const captureSources = createAudioNarrationSourceGuard({ readSnapshot: async () => structuredClone(snapshot) });
    const original = await captureSources({ owner, quizId, materialIds: [materialId], objectiveIds: [objectiveId], assertActive: f.assertActive });
    f.question.generationMetadata.sourceContractSignature64 = original.sourceContractSignature64;
    snapshot.quiz.questionRevision = 2;
    await expect(original.guard()).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    const verify = createAudioNarrationPublicationGuard({ captureSources, readAudio: f.readAudio });
    await expect(verify(f.question, f.options)).resolves.toBe(true);
    expect(f.readAudio).toHaveBeenCalledTimes(1);
    snapshot.context.materials[0].content += ' Changed evidence.';
    await expect(verify(f.question, f.options)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
  test.each(['owner', 'quiz', 'answer', 'reference', 'script'])('changed %s refuses publication without reading private audio', async change => {
    const f = fixture();
    if (change === 'owner') f.question.createdBy = '507f1f77bcf86cd799439008';
    else if (change === 'quiz') f.question.quiz = '507f1f77bcf86cd799439008';
    else if (change === 'answer') f.question.correctAnswer = 'A fake key';
    else if (change === 'reference') f.question.generationMetadata.sourceReferences[0].materialId = 'invalid';
    else f.question.content.narrationText = 'Changed unreviewed narration.';
    await expect(f.verify(f.question, f.options)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('missing private audio or a source change during its read prevents publication without synthesis', async () => {
    const f = fixture(); f.readAudio.mockRejectedValueOnce(Object.assign(new Error('Saved file missing'), { code: 'AUDIO_SYNTHESIS_STORAGE' }));
    await expect(f.verify(f.question, f.options)).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    f.guard.mockRejectedValue(new Error('Source changed during private file check'));
    await expect(f.verify(f.question, f.options)).rejects.toThrow('Source changed');
  });
});
