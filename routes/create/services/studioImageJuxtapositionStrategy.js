import { ImageJuxtapositionOwnedTemplatePolicy, IMAGE_JUXTAPOSITION_LIBRARY,
  imageJuxtapositionValidationLibraries } from './ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { IMAGE_JUXTAPOSITION_DEFINITION, imageJuxtapositionDraftSchema, normalizeImageJuxtapositionDraft,
  imageJuxtapositionRequestChangesProtectedFields } from './imageJuxtapositionActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => ImageJuxtapositionOwnedTemplatePolicy.extractSlots(parameters,
  { idFactory: () => 'comparison-description-slot' });
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child => copyPaths(child, media))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && media.has(child) ? media.get(child).path : copyPaths(child, media)])) : value;

// Full workflow acceptance remains separate from this bounded strategy.
export const imageJuxtapositionAuthoringStrategy = Object.freeze({
  id: 'image-juxtaposition-owned-description-template-v1', guidance: IMAGE_JUXTAPOSITION_DEFINITION.review,
  validateRequest({ instructions }) {
    if (imageJuxtapositionRequestChangesProtectedFields(instructions)) invalid(
      'This Image Juxtaposition AI path changes comparison reading instructions only. Use the official editor for images, labels or slider settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Image Juxtaposition activity with both images before requesting AI reading instructions.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { ImageJuxtapositionOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = imageJuxtapositionDraftSchema({ slots }).properties.content;
    const textSlots = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { textSlots },
      normalizationLibraries: imageJuxtapositionValidationLibraries(templateParameters, libraries),
      outputSchema: { name: 'studio_image_juxtaposition_reading_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [IMAGE_JUXTAPOSITION_DEFINITION.review,
        `Return compact params.textPatches for this exact existing comparison text slot: ${JSON.stringify(textSlots)}`,
        'Do not output native images, labels, alternative text, identities, paths, slider settings or translations. '
          + 'A learner comparison instruction does not establish visual differences or verified before/after changes.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved comparison template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeImageJuxtapositionDraft({ questionText: title,
        explanation: 'Reading revision of the saved owned comparison template.', content: parameters }, { slots });
      const prepared = ImageJuxtapositionOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
      // Optional HTML may be saved as null; native normalization treats that as
      // absence. Post-validation restores exact original presence for no-ops.
      if (prepared.taskDescription === null) delete prepared.taskDescription;
      return prepared;
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== IMAGE_JUXTAPOSITION_LIBRARY) invalid('The saved comparison library changed.');
    try {
      const slots = slotsFor(original), revised = slotsFor(parameters);
      return copyPaths(ImageJuxtapositionOwnedTemplatePolicy.mergeExactPatches(original, slots,
        [{ slotId: slots[0].id, text: revised[0].text }]), trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
