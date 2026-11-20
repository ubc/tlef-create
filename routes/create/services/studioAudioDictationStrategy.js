import { AudioDictationOwnedTemplatePolicy, AUDIO_DICTATION_LIBRARY,
  audioDictationValidationLibraries } from './ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import { AUDIO_DICTATION_DEFINITION, audioDictationDraftSchema, normalizeAudioDictationDraft,
  audioDictationRequestChangesProtectedFields } from './audioDictationActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => AudioDictationOwnedTemplatePolicy.extractSlots(parameters,
  { idFactory: () => 'audio-dictation-task-description-slot' });
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child => copyPaths(child, media))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && media.has(child) ? media.get(child).path : copyPaths(child, media)])) : value;
function draftFor(original, parameters, title = 'Revise the existing listening task instructions.') {
  return normalizeAudioDictationDraft({ questionText: title,
    explanation: 'Task-instruction revision of the existing teacher listening activity.', content: parameters },
  { slots: slotsFor(original) });
}

export const audioDictationAuthoringStrategy = Object.freeze({
  id: 'audio-dictation-owned-task-template-v1', guidance: AUDIO_DICTATION_DEFINITION.review,
  validateRequest({ instructions }) {
    if (audioDictationRequestChangesProtectedFields(instructions)) invalid(
      'This Dictation AI path revises the existing listening task instructions only. Use the official editor for recordings, transcripts, sentence descriptions, feedback or scoring settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Dictation activity with its recordings and teacher transcription answers before requesting AI task revisions.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { AudioDictationOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters,
      metadata: template.params?.metadata }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = audioDictationDraftSchema({ slots }).properties.content;
    const textSlots = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { textSlots }, normalizationLibraries: audioDictationValidationLibraries(templateParameters, libraries),
      outputSchema: { name: 'studio_audio_dictation_task_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [AUDIO_DICTATION_DEFINITION.review,
        `Return compact params.textPatches for this exact existing listening task slot: ${JSON.stringify(textSlots)}`,
        'Return 1–2000 plain text characters. Line breaks are allowed; the application escapes native paragraphs and breaks. '
          + 'Do not output recordings, transcripts, sentence descriptions, answers, feedback, media paths, settings or translations. '
          + 'Preserve the original transcription task; a wording revision neither listens to the audio nor certifies its teacher answer key.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved Dictation template is required.');
    try {
      const projected = AudioDictationOwnedTemplatePolicy.mergeExactPatches(original, slotsFor(original),
        draftFor(original, parameters, title).content.textPatches);
      // Only the generic structural-validation copy omits an unused audio list.
      // postValidate restores the independently checked teacher representation.
      for (const sentence of projected.sentences) {
        if (Array.isArray(sentence.sampleAlternative) && !sentence.sampleAlternative.length) delete sentence.sampleAlternative;
      }
      return projected;
    }
    catch (error) { invalid(error.message); }
  },
  postValidate({ rawParameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== AUDIO_DICTATION_LIBRARY) invalid('The saved Dictation library changed.');
    try {
      // Restore the independently checked teacher text and original rich HTML.
      // The generic structural normalizer is not an authority to rewrite keys.
      const draft = draftFor(original, rawParameters);
      return copyPaths(AudioDictationOwnedTemplatePolicy.mergeExactPatches(original, slotsFor(original),
        draft.content.textPatches), trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
