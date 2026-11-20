import { createHash } from 'node:crypto';
import { normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';

const fail = () => { throw Object.assign(new Error('Save the exact reviewed narration with its owned generated audio. Regenerate them together to change the script.'),
  { code: 'AUDIO_NARRATION_CONTENT', status: 400 }); };
const plain = (value, maximum, optional = false) => typeof value === 'string' && value.length <= maximum
  && (optional || Boolean(value.trim())) && Buffer.from(value).toString('utf8') === value
  && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) && !/<\/?[a-z!][^>]*>/iu.test(value);

/** All normal Question save paths must re-establish the immutable private
 * file's owner, learning-object scope and exact spoken-script binding. This
 * reads a completed receipt; it never creates a replacement audio file. */
export function createAudioNarrationQuestionValidator({ readAudio = readSynthesizedAudio } = {}) {
  return async function validate({ content, questionText, explanation = '', owner, quizId } = {}) {
    const scope = { owner: String(owner || ''), scopeKind: 'quiz', scopeId: String(quizId || '') };
    if (!/^[a-f0-9]{24}$/u.test(scope.owner) || !/^[a-f0-9]{24}$/u.test(scope.scopeId)
      || !plain(questionText, 2000) || !plain(explanation, 5000, true)) fail();
    const normalized = normalizeAudioNarrationContent(content, { strict: false });
    if (normalized.narrationText !== content.narrationText) fail();
    const scriptSHA256 = createHash('sha256').update(normalized.narrationText).digest('hex');
    const saved = await readAudio({ ...scope, receiptId: normalized.audioSynthesisReceiptId, scriptSHA256 });
    if (saved?.receiptId !== normalized.audioSynthesisReceiptId || saved.asset?.metadata?.scriptSHA256 !== scriptSHA256) fail();
    return normalized;
  };
}
export const audioNarrationQuestionGuards = { validate: createAudioNarrationQuestionValidator() };
