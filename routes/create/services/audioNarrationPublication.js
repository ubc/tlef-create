import { createHash } from 'node:crypto';
import { captureAudioNarrationSourceGuard } from './audioNarrationSourceGuard.js';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';
import { normalizeAudioNarrationContent } from './audioNarrationContracts.js';
const failure = () => Object.assign(new Error('The generated Audio no longer matches the current owned source or saved file. Review the sources before publishing.'),
  { code: 'AUDIO_NARRATION_SOURCE_CHANGED', status: 409 });

/** Re-establish guards from saved IDs at the batch publication boundary, even
 * for ready items recovered from an earlier attempt. A function closure alone
 * cannot prove that staged speech is still current when a long batch ends. */
export function createAudioNarrationPublicationGuard({ captureSources = captureAudioNarrationSourceGuard, readAudio = readSynthesizedAudio } = {}) {
  return async function assertAudioNarrationPublication(question, { owner, quizId, assertActive, signal } = {}) {
    if (question?.type !== 'audio' || String(question.createdBy) !== owner || String(question.quiz) !== quizId
      || question.correctAnswer !== null || !/^[a-f0-9]{64}$/u.test(question.generationMetadata?.sourceContractSignature64 || '')) throw failure();
    const content = normalizeAudioNarrationContent(question.content, { strict: false });
    if (content.narrationText !== question.content.narrationText) throw failure();
    const references = question.generationMetadata.sourceReferences || [];
    if (!Array.isArray(references) || references.some(reference => !/^[a-f0-9]{24}$/u.test(String(reference.materialId || '')))) throw failure();
    const current = await captureSources({ owner, quizId,
      materialIds: [...new Set(references.map(reference => String(reference.materialId)))],
      objectiveIds: [...new Set([question.learningObjective, ...(question.generationMetadata.supportingLearningObjectives || [])].filter(Boolean).map(String))],
      assertActive, signal });
    if (current.sourceContractSignature64 !== question.generationMetadata.sourceContractSignature64) throw failure();
    const scriptSHA256 = createHash('sha256').update(content.narrationText).digest('hex');
    await readAudio({ owner, scopeKind: 'quiz', scopeId: quizId, receiptId: content.audioSynthesisReceiptId, scriptSHA256, signal });
    await current.guard();
    return true;
  };
}
export const assertAudioNarrationPublication = createAudioNarrationPublicationGuard();
