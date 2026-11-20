import { AgamottoOwnedTemplatePolicy, AGAMOTTO_LIBRARY } from './ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';
import { AGAMOTTO_DEFINITION, agamottoDraftSchema, normalizeAgamottoDraft,
  agamottoRequestChangesProtectedFields } from './agamottoActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => {
  throw Object.assign(new Error(message), { code, status });
};
const slotsFor = parameters => {
  let index = 0;
  return AgamottoOwnedTemplatePolicy.extractSlots(parameters, { idFactory: () => `reading-slot-${++index}` });
};
const copyPaths = (value, trustedMedia) => Array.isArray(value) ? value.map(child => copyPaths(child, trustedMedia))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && trustedMedia.has(child) ? trustedMedia.get(child).path : copyPaths(child, trustedMedia)])) : value;

export const agamottoAuthoringStrategy = Object.freeze({
  id: 'agamotto-owned-reading-template-v1', guidance: AGAMOTTO_DEFINITION.review,
  validateRequest({ instructions }) {
    if (agamottoRequestChangesProtectedFields(instructions)) invalid(
      'This Agamotto AI path changes reading text only. Use the official editor for media, order or settings.', 'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save an owned Agamotto image template before requesting AI reading text.', 'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { AgamottoOwnedTemplatePolicy.validateSource({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const slots = slotsFor(templateParameters), paramsSchema = agamottoDraftSchema({ slots }).properties.content;
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      outputSchema: { name: 'studio_agamotto_reading_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [AGAMOTTO_DEFINITION.review,
        `Return compact params.textPatches for exactly these existing text slots: ${JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text })))}`,
        'Do not output native items, images, media paths, alternatives, child identities, settings or translations. The application retains them.'] };
  },
  prepareParameters({ parameters, template, title }) {
    const original = template?.params?.params;
    if (!original) invalid('An owned saved image template is required.');
    try {
      const slots = slotsFor(original), draft = normalizeAgamottoDraft({ questionText: title,
        explanation: 'Reading revision of the saved owned template.', content: parameters }, { slots });
      const prepared = AgamottoOwnedTemplatePolicy.mergeExactPatches(original, slots, draft.content.textPatches);
      for (const item of prepared.items) if (item.audio === null || Array.isArray(item.audio) && !item.audio.length) delete item.audio;
      return prepared;
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    const original = template?.params?.params;
    if (!original || template.library !== AGAMOTTO_LIBRARY || parameters.items?.length !== original.items.length) {
      invalid('The saved Agamotto item count or library changed.');
    }
    const slots = slotsFor(original), revisedSlots = slotsFor(parameters);
    const revised = AgamottoOwnedTemplatePolicy.mergeExactPatches(original, slots,
      revisedSlots.map((slot, index) => ({ slotId: slots[index].id, text: slot.text })));
    // Validation may assign new defaults/child IDs. Keep only the validated
    // text changes and trusted copied paths; restore every other source field.
    return copyPaths(revised, trustedMedia);
  }
});
