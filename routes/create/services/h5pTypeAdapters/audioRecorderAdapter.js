import crypto from 'node:crypto';
import { decodeHTML } from 'entities';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { AUDIO_RECORDER_DEFINITION, normalizeAudioRecorderContent, normalizeAudioRecorderText } from '../audioRecorderContracts.js';

let libraries;
/** Recorder renders its title and several localization labels with innerHTML.
 * Validate decoded literals before this type may use device-enabled playback. */
export function assertAudioRecorderNativeParameters(params, { allowEmptyPrompt = false, libraries: installed } = {}) {
  if (!params || typeof params !== 'object' || Array.isArray(params) || Object.keys(params).some(key => !['title', 'l10n'].includes(key)))
    throw new Error('Audio Recorder accepts only its native title and localization labels.');
  if (params.title !== undefined || !allowEmptyPrompt) normalizeAudioRecorderText(decodeHTML(params.title ?? ''), { label: 'Recording prompt', empty: allowEmptyPrompt });
  if (params.l10n !== undefined) {
    if (!params.l10n || typeof params.l10n !== 'object' || Array.isArray(params.l10n)) throw new Error('Recorder localization requires an object.');
    const entry = (installed || (libraries ||= readStudioLibraries())).get(AUDIO_RECORDER_DEFINITION.library);
    const allowed = entry?.semantics.find(field => field.name === 'l10n')?.fields.map(field => field.name);
    if (!allowed || Object.keys(params.l10n).some(key => !allowed.includes(key))) throw new Error('Recorder localization contains unsupported settings.');
    for (const value of Object.values(params.l10n)) normalizeAudioRecorderText(typeof value === 'string' ? decodeHTML(value) : value, { label: 'Recorder interface label', empty: true });
  }
  return params;
}
export const buildAudioRecorderNativeParameters = content => ({ title: normalizeAudioRecorderContent(content).recordingPrompt });
export function convertAudioRecorderToH5P(question) {
  const content = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  const params = normalizeStudioParameters(AUDIO_RECORDER_DEFINITION.library, buildAudioRecorderNativeParameters(content), libraries ||= readStudioLibraries());
  assertAudioRecorderNativeParameters(params);
  return { library: AUDIO_RECORDER_DEFINITION.library, params, subContentId: crypto.randomUUID(),
    metadata: { title: AUDIO_RECORDER_DEFINITION.label, contentType: AUDIO_RECORDER_DEFINITION.label, license: 'U' } };
}
export function projectNativeAudioRecorder(params) {
  assertAudioRecorderNativeParameters(params);
  return { recordingPrompt: normalizeAudioRecorderText(decodeHTML(params.title), { label: 'Recording prompt' }) };
}
