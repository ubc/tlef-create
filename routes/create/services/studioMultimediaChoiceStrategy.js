import { MultimediaChoiceOwnedTemplatePolicy, MULTIMEDIA_CHOICE_LIBRARY } from './ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { MULTIMEDIA_CHOICE_DEFINITION, multimediaChoiceDraftSchema, normalizeMultimediaChoiceDraft,
  multimediaChoiceRequestChangesProtectedFields } from './multimediaChoiceActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => MultimediaChoiceOwnedTemplatePolicy.extractSlots(parameters,
  { idFactory: () => 'multimedia-choice-question-body-slot' });
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child => copyPaths(child, media))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && media.has(child) ? media.get(child).path : copyPaths(child, media)])) : value;

export const multimediaChoiceAuthoringStrategy = Object.freeze({
  id: 'multimedia-choice-owned-question-template-v2', guidance: MULTIMEDIA_CHOICE_DEFINITION.review,
  validateRequest({ instructions }) {
    if (multimediaChoiceRequestChangesProtectedFields(instructions)) invalid(
      'This Multimedia Choice AI path revises the existing question wording only. Use the official editor for image choices, correct flags, feedback or settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Multimedia Choice activity with its existing teacher question and image options before requesting AI wording revisions.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { MultimediaChoiceOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters,
      metadata: template.params?.metadata }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = multimediaChoiceDraftSchema({ slots }).properties.content;
    const textSlots = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 2,
      templatePromptData: { textSlots },
      outputSchema: { name: 'studio_multimedia_choice_question_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [MULTIMEDIA_CHOICE_DEFINITION.review,
        `Return compact params.textPatches for this exact existing question-body slot: ${JSON.stringify(textSlots)}`,
        'Return 1–2000 characters of plain question text. Line breaks are allowed; the application escapes the result into native paragraphs and line breaks. '
          + 'Retain the original teacher question target and which image choices are correct. Do not output native options, images, alternative text, child IDs, correct flags, feedback, paths, settings or translations. '
          + 'Existing teacher question text supplies wording context; it does not mean AI inspected the images or certified the visual answer.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved Multimedia Choice template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeMultimediaChoiceDraft({ questionText: title,
        explanation: 'Question wording revision of the saved teacher image-choice template.', content: parameters }, { slots });
      return MultimediaChoiceOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== MULTIMEDIA_CHOICE_LIBRARY) invalid('The saved Multimedia Choice library changed.');
    try {
      const slots = slotsFor(original), revised = slotsFor(parameters);
      // Retain all original teacher choices, child metadata and settings after
      // native validation; only apply the checked wording and copied file paths.
      return copyPaths(MultimediaChoiceOwnedTemplatePolicy.mergeExactPatches(original, slots,
        [{ slotId: slots[0].id, text: revised[0].text }]), trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
