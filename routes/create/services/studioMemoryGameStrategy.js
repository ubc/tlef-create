import { mergeMemoryCardDescriptions, validateMemoryMediaDocument } from './h5pMediaVersionService.js';
import { memoryGameDraftSchema, normalizeMemoryGameDraft, MEMORY_GAME_DEFINITION } from './memoryGameContracts.js';
import { memoryRequestChangesProtectedFields } from './memoryGameRequest.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => { throw Object.assign(new Error(message), { code, status }); };
const cardsFor = parameters => parameters.cards.map((card, index) => ({ id: `card-${index + 1}`, description: card.description || '', imageAlt: card.imageAlt || '' }));
export const memoryGameAuthoringStrategy = Object.freeze({
  id: 'memory-game-owned-description-template-v1', guidance: MEMORY_GAME_DEFINITION.review,
  validateRequest({ instructions }) {
    if (memoryRequestChangesProtectedFields(instructions)) invalid('This Memory Game AI path revises descriptions only. Change media, pairs or settings in the official editor first.', 'H5P_AI_INPUT', 400);
  },
  buildContract({ library, libraries, template, templateParameters }) {
    if (!template) invalid('Save a real Memory Game media template before requesting AI descriptions.', 'H5P_AI_TEMPLATE_REQUIRED', 400);
    try { validateMemoryMediaDocument({ library, parameters: templateParameters }, libraries); }
    catch (error) { invalid(error.message, 'H5P_AI_INPUT', 400); }
    const cards = cardsFor(templateParameters);
    const paramsSchema = memoryGameDraftSchema({ cards }).properties.content;
    return { paramsSchema, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      outputSchema: { name: 'studio_memory_game_card_text', schema: { type: 'object', additionalProperties: false,
        required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [MEMORY_GAME_DEFINITION.review,
        `Return compact params.cardDescriptions for EXACTLY these native pair entries, retaining every cardId: ${JSON.stringify(cards.map(card => ({ cardId: card.id, description: card.description, imageAlt: card.imageAlt })))}. One native entry makes a matching pair in the game.`,
        'The server merges only descriptions; do not output native cards, images, matching, alt text, media paths, settings or translation fields. Existing licenses and metadata are retained. Title may describe the text revision; it does not replace an image.'] };
  },
  prepareParameters({ parameters, template, title }) {
    if (!template?.params?.params) invalid('A saved media template is required.');
    try {
      const original = template.params.params, draft = normalizeMemoryGameDraft({ questionText: title,
        explanation: 'Description revision of the saved owned template.', content: parameters }, { cards: cardsFor(original) });
      const prepared = mergeMemoryCardDescriptions(original, cardsFor(original), draft.content.cardDescriptions);
      // Native editor defaults use empty optional audio arrays. The generic
      // media validator expects an absent field; postValidate restores them.
      for (const card of prepared.cards) for (const name of ['audio', 'matchAudio']) {
        if (Array.isArray(card[name]) && !card[name].length) delete card[name];
      }
      return prepared;
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, template, trustedMedia }) {
    if (!template?.params?.params || !Array.isArray(parameters.cards) || parameters.cards.length !== template.params.params.cards.length) invalid('The saved pair count changed.');
    // Restore all teacher-owned fields after the generic descriptor's defaults.
    // Only already validated descriptions and trusted copy-from-content paths
    // may differ from the saved native template.
    const original = template.params.params, cards = cardsFor(original);
    const revised = mergeMemoryCardDescriptions(original, cards, parameters.cards.map((card, index) => ({ cardId: cards[index].id, description: card.description })));
    const copyPaths = value => Array.isArray(value) ? value.map(copyPaths) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
        key === 'path' && trustedMedia.has(child) ? trustedMedia.get(child).path : copyPaths(child)])) : value;
    return copyPaths(revised);
  }
});
