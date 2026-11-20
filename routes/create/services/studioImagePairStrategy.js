import { ImagePairOwnedTemplatePolicy, IMAGE_PAIR_LIBRARY } from './ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';
import { IMAGE_PAIR_DEFINITION, imagePairDraftSchema, normalizeImagePairDraft,
  imagePairRequestChangesProtectedFields } from './imagePairActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => ImagePairOwnedTemplatePolicy.extractSlots(parameters,
  { idFactory: () => 'pair-task-description-slot' });
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child => copyPaths(child, media))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && media.has(child) ? media.get(child).path : copyPaths(child, media)])) : value;

export const imagePairAuthoringStrategy = Object.freeze({
  id: 'image-pair-owned-task-template-v1', guidance: IMAGE_PAIR_DEFINITION.review,
  validateRequest({ instructions }) {
    if (imagePairRequestChangesProtectedFields(instructions)) invalid(
      'This Image Pair AI path changes task instructions only. Use the official editor for images, matching answers or retry settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Image Pair activity with existing teacher-defined image pairs before requesting AI task instructions.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { ImagePairOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = imagePairDraftSchema({ slots }).properties.content;
    const textSlots = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { textSlots },
      outputSchema: { name: 'studio_image_pair_task_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [IMAGE_PAIR_DEFINITION.review,
        `Return compact params.textPatches for this exact existing task text slot: ${JSON.stringify(textSlots)}`,
        'Use 1–2000 characters of single-line plain task text. Do not output native cards, images, matching answers, alternative text, paths, settings or translations. '
          + 'Instructions can ask learners to match teacher-selected images without claiming AI has inspected or verified their visual content.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved image-pairing template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeImagePairDraft({ questionText: title,
        explanation: 'Task revision of the saved owned image-pairing template.', content: parameters }, { slots });
      return ImagePairOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== IMAGE_PAIR_LIBRARY) invalid('The saved image-pairing library changed.');
    try {
      const slots = slotsFor(original), revised = slotsFor(parameters);
      // Native validation may normalize entities/defaults. Restore every
      // teacher field and only apply the validated task text and copied paths.
      return copyPaths(ImagePairOwnedTemplatePolicy.mergeExactPatches(original, slots,
        [{ slotId: slots[0].id, text: revised[0].text }]), trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
