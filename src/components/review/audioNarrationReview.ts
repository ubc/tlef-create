import type { AudioNarrationContent } from './AudioNarrationFields';

export const isAudioNarrationActivity = (type: string) => type === 'audio';
const disclosure = 'This audio uses an AI-generated voice.\n\n';
const plain = (value: string, maximum: number, optional = false) => value.length <= maximum
  && (optional || Boolean(value.trim()))
  // This boundary deliberately rejects ASCII controls while retaining tab, LF and CR.
  // eslint-disable-next-line no-control-regex
  && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
  && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)
  && !/<\/?[a-z!][^>]*>/iu.test(value);

// This is a UI check only. The server resolves ownership and the exact
// script-to-audio binding; a well-formed receipt alone cannot prove either.
export function audioNarrationEditError(content: AudioNarrationContent, task: string, explanation = ''): string | null {
  if (!plain(task, 2000)) return 'Use a complete plain-text listening task of up to 2,000 characters.';
  if (!plain(explanation, 5000, true)) return 'Use plain-text activity notes of up to 5,000 characters, or leave them empty.';
  const script = content.narrationText;
  if (typeof script !== 'string' || !script.startsWith(disclosure)
    || !plain(script.slice(disclosure.length), 3800)) {
    return 'Regenerate the complete narration and audio, including the opening AI voice disclosure.';
  }
  if (!/^[a-f0-9]{32}$/u.test(content.audioSynthesisReceiptId || '')) {
    return 'Generate and save audio for this narration before saving the activity.';
  }
  return null;
}

export function audioNarrationRegenerationRecovery(error: unknown): string {
  const code = error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
  if (['AUDIO_NARRATION_SOURCE_CHANGED', 'AUDIO_NARRATION_REGENERATION_CONFLICT', 'AUDIO_NARRATION_CONTENT_CHANGED',
    'AUDIO_NARRATION_REGENERATION_ASSET', 'AUDIO_NARRATION_REGENERATION_SCOPE', 'QUESTION_LIST_CHANGED',
    'QUESTION_EDIT_BUSY', 'QUESTION_EDIT_EXPIRED'].includes(code)) {
    return 'This request cannot replace the current question. The saved question is kept. Refresh Review and check the question and assigned materials before deciding whether to request another regeneration. No new operation is started automatically.';
  }
  if (['AUDIO_NARRATION_REGENERATION_REJECTED', 'AUDIO_NARRATION_REVIEW', 'AUDIO_NARRATION_FAILED'].includes(code)) {
    return 'The narration was not accepted by its required checks. The saved question is kept. Review the instructions and current sources before explicitly requesting another regeneration. Retrying the same instructions checks the same saved operation.';
  }
  return 'The saved question is kept. The result of this audio request is not confirmed. Use Regenerate with the same instructions to check the same request. Do not start another operation while its result is unknown.';
}
