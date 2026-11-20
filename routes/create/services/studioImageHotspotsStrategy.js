import { ImageHotspotsOwnedTemplatePolicy, IMAGE_HOTSPOTS_LIBRARY } from './ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { IMAGE_HOTSPOTS_DEFINITION, imageHotspotsDraftSchema, normalizeImageHotspotsDraft,
  imageHotspotsRequestChangesProtectedFields } from './imageHotspotsActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => {
  let index = 0;
  return ImageHotspotsOwnedTemplatePolicy.extractSlots(parameters, { idFactory: () => `popup-slot-${++index}` });
};
const copyPaths = (value, trustedMedia) => Array.isArray(value) ? value.map(child => copyPaths(child, trustedMedia))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && trustedMedia.has(child) ? trustedMedia.get(child).path : copyPaths(child, trustedMedia)])) : value;

export const imageHotspotsAuthoringStrategy = Object.freeze({
  id: 'image-hotspots-owned-reading-template-v1', guidance: IMAGE_HOTSPOTS_DEFINITION.review,
  validateRequest({ instructions }) {
    if (imageHotspotsRequestChangesProtectedFields(instructions)) invalid(
      'This Image Hotspots AI path changes existing popup reading text only. Use the official editor for images, regions or settings.',
      'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Image Hotspots template with existing Text popups before requesting AI reading text.',
      'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { ImageHotspotsOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = imageHotspotsDraftSchema({ slots }).properties.content;
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { textSlots: slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text })) },
      outputSchema: { name: 'studio_image_hotspots_reading_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [IMAGE_HOTSPOTS_DEFINITION.review,
        `Return compact params.textPatches for exactly these existing text slots: ${JSON.stringify(slots.map(slot => ({ slotId: slot.id,
          kind: slot.kind, existingText: slot.text })))}`,
        'Do not output native hotspots, coordinates, child content, media paths, alternative text, identities, settings or translations. '
          + 'The application retains the saved source. Reading text does not establish what the unchanged image region depicts.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved popup template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeImageHotspotsDraft({ questionText: title,
        explanation: 'Reading revision of the saved owned popup template.', content: parameters }, { slots });
      return ImageHotspotsOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== IMAGE_HOTSPOTS_LIBRARY || parameters.hotspots?.length !== original.hotspots.length) {
      invalid('The saved Image Hotspots count or library changed.');
    }
    try {
      const slots = slotsFor(original), revisedSlots = slotsFor(parameters);
      const revised = ImageHotspotsOwnedTemplatePolicy.mergeExactPatches(original, slots,
        revisedSlots.map((slot, index) => ({ slotId: slots[index]?.id, text: slot.text })));
      // Generic native validation may assign defaults and fresh child IDs.
      // Restore the source except its validated text and copied media paths.
      return copyPaths(revised, trustedMedia);
    } catch (error) { invalid(error.message); }
  }
});
