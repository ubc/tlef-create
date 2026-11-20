import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const MEMORY_GAME_TYPE = 'memory-game';
export const MEMORY_GAME_DEFINITION = Object.freeze({
  library: 'H5P.MemoryGame 1.3', label: 'Memory Game', purpose: 'gamify',
  containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
  dependencies: ['H5P.MemoryGame'],
  review: 'This normal-workflow activity reuses an instructor-owned immutable Memory Game media template. The draft contains only plain cardDescriptions patches, keyed by the exact existing opaque cardId set. Each authored template entry defines one matching pair and has one description. The native player presents two tiles per pair. Compare patches with the supplied pair IDs and never require two patches for a pair. The application preserves every image/audio asset, alt text, pairing relation, card count and runtime setting; a model must not create or replace any media, path, URL, layout or behavior. The descriptions are reading text displayed after a matching pair is found. Ground them and the task/explanation in the selected course evidence. Template metadata or imageAlt text is not verified image inspection: do not claim that an unseen image depicts a source fact or that its visual pairing was independently verified. The stored correctAnswer is null because the answer mapping is already in the template, not because this game is ungraded. The native runtime awards a completed-game maximum score of 1, not one point per pair. Do not fabricate answer keys or grading rules. Requests to replace media, alter pairing, add/remove cards or change settings are unsupported in this normal text-patch path. Check the exact instructor request, evidence, IDs, descriptions and counts without penalizing the absent authored answer key.'
});
export const isMemoryGameType = type => type === MEMORY_GAME_TYPE;
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data', 'dropPairs']);
function fields(value, allowed, readDefaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(readDefaults && (emptyDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))))
    fail('Memory Game accepts only the owned fixed version reference or the bounded card-description draft.');
}
export function normalizeMemoryGameText(value, { label = 'Memory Game text', max = 2000, empty = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim() || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:|www\.|javascript:|data:|vbscript:|file:)/i.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value)
    fail(`${label} requires well-formed plain text (maximum ${max} characters), without HTML or URLs.`);
  return value.trim().normalize('NFC');
}
export const normalizeMemoryGameTask = value => normalizeMemoryGameText(value, { label: 'Task' });
export const normalizeMemoryGameExplanation = value => value === undefined ? undefined : normalizeMemoryGameText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeMemoryGameVersionId(value, label = 'Memory Game version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(`${label} must identify an owned immutable version.`);
  return value.toLowerCase();
}
export function normalizeMemoryGameContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeMemoryGameVersionId(content.nativeActivityVersionId) };
}
export const deriveMemoryGameAnswer = () => null;
function templateCards(cards) {
  if (!Array.isArray(cards) || cards.length < 2 || cards.length > 100 || cards.some(card => !object(card)
    || typeof card.id !== 'string' || !card.id || card.id.length > 150) || new Set(cards.map(card => card.id)).size !== cards.length)
    fail('The fixed Memory Game template must contain 2–100 cards with unique opaque IDs.');
  return cards;
}
export function normalizeMemoryGameDraft(input, { cards } = {}) {
  const value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input;
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Memory Game uses the fixed template pairing, without a model-authored answer key.');
  fields(value.content, ['cardDescriptions']);
  const trusted = templateCards(cards), patches = value.content.cardDescriptions;
  if (!Array.isArray(patches) || patches.length !== trusted.length) fail('Describe every existing card exactly once; do not add or remove cards.');
  const ids = new Set(trusted.map(card => card.id)), seen = new Set();
  for (const patch of patches) {
    fields(patch, ['cardId', 'description']);
    if (typeof patch.cardId !== 'string' || !ids.has(patch.cardId) || seen.has(patch.cardId)) fail('Card descriptions must preserve the exact fixed template card IDs.');
    if (typeof patch.description === 'string' && /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(patch.description)) fail('Card descriptions must be plain text without markup delimiters or control characters.');
    seen.add(patch.cardId);
  }
  const byId = new Map(patches.map(patch => [patch.cardId, normalizeMemoryGameText(patch.description, { label: 'Card description', max: 150 })]));
  return { questionText: normalizeMemoryGameTask(value.questionText),
    content: { cardDescriptions: trusted.map(card => ({ cardId: card.id, description: byId.get(card.id) })) },
    correctAnswer: null, explanation: normalizeMemoryGameText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = maxLength => ({ type: 'string', minLength: 1, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function memoryGameDraftSchema({ cards } = {}) {
  const trusted = templateCards(cards);
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ cardDescriptions: {
    type: 'array', minItems: trusted.length, maxItems: trusted.length, items: schema({
      cardId: { type: 'string', enum: trusted.map(card => card.id) }, description: string(150)
    })
  } }) });
}
export function buildMemoryGameGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const cards = templateCards(template?.cards);
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    `${index + 1}. [${question.type || 'question'}] ${question.questionText || ''}${question.explanation ? `\nExplanation: ${question.explanation}` : ''}`).join('\n');
  return `You author source-grounded plain text for a fixed instructor-owned Memory Game template. Images/audio and matching relations are already authored and immutable.

QUESTION TYPE: memory-game
LEARNING OBJECTIVE: ${questionConfig.learningObjective || ''}
COURSE CONTEXT: ${questionConfig.courseContext || ''}
DIFFICULTY LEVEL: ${questionConfig.difficulty || 'medium'}
RELEVANT COURSE MATERIALS:\n${contentText ?? (questionConfig.relevantContent?.chunks || questionConfig.relevantContent || []).map((chunk, index) => `[Content ${index + 1}]\n${chunk.content || chunk.text || ''}`).join('\n\n')}
PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n${history || 'None'}
INSTRUCTOR REQUIREMENTS:\n${questionConfig.customPrompt || ''}\n${questionConfig.instructorPrompt || ''}

FIXED TEMPLATE CARD INVENTORY (text metadata only; no image inspection):
${JSON.stringify(cards.map(card => ({ cardId: card.id, description: card.description || '', imageAlt: card.imageAlt || '' })))}

${MEMORY_GAME_DEFINITION.review}

FULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(memoryGameDraftSchema({ cards }))}
Return exactly one JSON object with all three outer fields questionText, content, explanation. content must contain only cardDescriptions. Return every exact cardId once, with a nonempty plain description of at most 150 characters. Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, files, media paths, alt-text patches, a separate answer key or a bare content object. Never infer unseen visual details. If the instructor request requires unsupported media/pairing/count/settings changes, do not pretend those changes were made.`;
}
export function createMemoryGameQuestionStrategy() {
  return { id: 'memory-game-owned-template-v1',
    prompt({ cards } = {}) { return `${MEMORY_GAME_DEFINITION.review}\nFULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(memoryGameDraftSchema({ cards }))}`; },
    validateNormalize({ responseContent, cards, template } = {}) { return normalizeMemoryGameDraft(responseContent, { cards: cards || template?.cards }); },
    async generate(context) { const { generateMemoryGameQuestion } = await import('./memoryGameGenerationService.js'); return generateMemoryGameQuestion(context); }
  };
}
