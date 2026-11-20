import { ImageHotspotQuestionOwnedTemplatePolicy, IMAGE_HOTSPOT_QUESTION_LIBRARY } from './ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { IMAGE_HOTSPOT_QUESTION_DEFINITION, imageHotspotQuestionDraftSchema, normalizeImageHotspotQuestionDraft,
  imageHotspotQuestionRequestChangesProtectedFields } from './imageHotspotQuestionActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => ImageHotspotQuestionOwnedTemplatePolicy.extractSlots(parameters,
  { idFactory: () => 'hotspot-question-task-description-slot' });
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child => copyPaths(child, media))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && media.has(child) ? media.get(child).path : copyPaths(child, media)])) : value;

export const imageHotspotQuestionAuthoringStrategy = Object.freeze({
  id: 'find-the-hotspot-owned-task-template-v1', guidance: IMAGE_HOTSPOT_QUESTION_DEFINITION.review,
  validateRequest({ instructions }) {
    if (imageHotspotQuestionRequestChangesProtectedFields(instructions)) invalid(
      'This Find the Hotspot AI path changes task instructions only. Use the official editor for the background, hotspot geometry, correct flags, feedback or settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Find the Hotspot activity with an existing teacher-defined task, background image and valid hotspot regions before requesting AI task instructions.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { ImageHotspotQuestionOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = imageHotspotQuestionDraftSchema({ slots }).properties.content;
    const textSlots = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { textSlots },
      outputSchema: { name: 'studio_find_the_hotspot_task_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [IMAGE_HOTSPOT_QUESTION_DEFINITION.review,
        `Return compact params.textPatches for this exact existing task text slot: ${JSON.stringify(textSlots)}`,
        'Use 1–255 characters of single-line plain task text without changing the visual target. Do not output native hotspot groups, images, coordinates, correct flags, feedback, paths, settings or translations. '
          + 'Instructions can ask learners to locate the existing teacher-defined target without claiming AI has inspected or verified their visual content.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved hotspot-question template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeImageHotspotQuestionDraft({ questionText: title,
        explanation: 'Task revision of the saved owned hotspot-question template.', content: parameters }, { slots });
      return ImageHotspotQuestionOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== IMAGE_HOTSPOT_QUESTION_LIBRARY) invalid('The saved hotspot-question library changed.');
    try {
      const slots = slotsFor(original), revised = slotsFor(parameters);
      // Native validation may normalize entities/defaults. Restore every
      // teacher field and only apply the validated task text and copied paths.
      return copyPaths(ImageHotspotQuestionOwnedTemplatePolicy.mergeExactPatches(original, slots,
        [{ slotId: slots[0].id, text: revised[0].text }]), trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
