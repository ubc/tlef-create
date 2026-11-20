import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IFRAME_TEXT_TYPE = 'iframe-embed';
export const IFRAME_TEXT_LIBRARY = 'H5P.IFrameEmbed 1.0';
export const IFRAME_TEXT_CONTRACT_VERSION = 'grounded-iframe-reading-v1';
export const IFRAME_TEXT_LIMITS = Object.freeze({ readingCharacters: 6000, readingUtf8Bytes: 18000,
  taskCharacters: 2000, taskUtf8Bytes: 6000, notesCharacters: 5000, notesUtf8Bytes: 15000 });
export const IFRAME_TEXT_REVIEW_GUIDANCE = 'This is an ungraded plain-text reading resource inside native H5P IFrame Embed. Review the complete reading, task and learning notes against the evidence and instructor request. Preserve all requested facts, coverage, order, language and exclusions. There is no answer key, learner submission, automatic score, recording, image, remote page or media template. Literal code, angle brackets and URLs in the reading are inert text, never executable HTML or an iframe source URL. The application creates the UTF-8 text file and controls every native source path and layout setting after review. Do not author source, path, URL configuration, dimensions or HTML wrappers. Do not claim browser rendering or external website inspection occurred. The complete reading must be present in content.readingText; a filename, title, summary or placeholder is not the reading. The native learner player displays only readingText: include ALL learner-facing instructions and required reading in readingText itself. questionText is an instructor-facing task label and explanation is instructor-facing learning notes; neither substitutes for instructions in the reading.';
export const IFRAME_TEXT_DEFINITION = Object.freeze({ library: IFRAME_TEXT_LIBRARY, label: 'IFrame Embed',
  purpose: 'support', containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'], dependencies: [],
  sample: { readingText: 'Read this complete course-grounded explanation before continuing.' }, review: IFRAME_TEXT_REVIEW_GUIDANCE });
export const isIFrameTextType = type => type === IFRAME_TEXT_TYPE;
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_IFRAME_TEXT_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const harmlessArrays = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items',
  'correctOrder', 'blankOptions', 'correctAnswers', 'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs',
  'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities', 'personalityQuestions',
  'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, defaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(defaults && (harmlessArrays.has(key) && Array.isArray(child) && child.length === 0
      || key === 'selectionMode' && child === 'single')))) fail('IFrame Embed accepts only the complete plain reading text.');
}
export function normalizeIFrameText(value, { label = 'Reading', characters = 6000, utf8Bytes = 18000, empty = false } = {}) {
  if (typeof value !== 'string' || value.length > characters || Buffer.byteLength(value) > utf8Bytes
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufeff]/u.test(value)
    || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    fail(`${label} must be well-formed plain text within ${characters} characters and ${utf8Bytes} UTF-8 bytes.`);
  }
  const result = value.trim().normalize('NFC');
  if ((!empty && !result) || result.length > characters || Buffer.byteLength(result) > utf8Bytes) {
    fail(`${label} exceeds its normalized text limit or is empty.`);
  }
  return result;
}
export const normalizeIFrameTextTask = value => normalizeIFrameText(value,
  { label: 'Reading task', characters: 2000, utf8Bytes: 6000 });
export const normalizeIFrameTextExplanation = value => normalizeIFrameText(value === undefined ? '' : value,
  { label: 'Learning notes', characters: 5000, utf8Bytes: 15000, empty: true });
export function normalizeIFrameTextContent(content) {
  fields(content, ['readingText'], true);
  return { readingText: normalizeIFrameText(content.readingText) };
}
export const deriveIFrameTextAnswer = () => null;
export function normalizeIFrameTextDraft(value) {
  const raw = typeof value === 'string' ? JSON.parse(extractBalancedJson(value)) : value;
  fields(raw, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (raw.correctAnswer !== undefined && raw.correctAnswer !== null) fail('IFrame Embed reading has no answer key.');
  return { questionText: normalizeIFrameTextTask(raw.questionText), content: normalizeIFrameTextContent(raw.content),
    correctAnswer: null, explanation: normalizeIFrameTextExplanation(raw.explanation) };
}
export function iframeTextQuestionSchema() {
  return { type: 'object', additionalProperties: false, required: ['questionText', 'content', 'explanation'], properties: {
    questionText: { type: 'string', minLength: 1, maxLength: 2000 },
    content: { type: 'object', additionalProperties: false, required: ['readingText'], properties: {
      readingText: { type: 'string', minLength: 1, maxLength: 6000 } } },
    explanation: { type: 'string', maxLength: 5000 }
  } };
}
export const iframeTextDraftSchema = iframeTextQuestionSchema;
export function iframeTextPrompt() {
  return `${IFRAME_TEXT_REVIEW_GUIDANCE}\nReturn exactly one complete JSON object: {"questionText":"A short reading task","content":{"readingText":"The complete plain reading"},"explanation":"Optional learning notes"}. Keep readingText nested in content. Return no correctAnswer, source/path/layout/media settings. Literal code remains plain text.\nFULL RESPONSE JSON SCHEMA:\n${JSON.stringify(iframeTextQuestionSchema())}`;
}
export function iframeTextNoveltyText(question) {
  return [question.questionText, normalizeIFrameTextContent(question.content).readingText].filter(Boolean).join('\n\n');
}
export function createIFrameTextQuestionStrategy() {
  return { id: IFRAME_TEXT_CONTRACT_VERSION, prompt: iframeTextPrompt,
    buildPrompt({ learningObjective, courseContext, difficulty, contentText, relevantContent = [], previousQuestionsText = '', customPrompt, instructorPrompt }) {
      const evidence = typeof contentText === 'string' && contentText.trim() ? contentText
        : relevantContent.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content || chunk.text || ''}`).join('\n\n');
      return `Author one complete source-grounded ungraded reading resource.\n\n${learningObjective ? `LEARNING OBJECTIVE:\n${learningObjective}` : `TASK CONTEXT:\n${customPrompt || ''}`}\n\nCOURSE CONTEXT:\n${courseContext || 'General academic course'}\n\nRELEVANT COURSE MATERIALS:\n${evidence}\n\nDIFFICULTY: ${difficulty}\n${previousQuestionsText}\n\nADDITIONAL INSTRUCTOR REQUIREMENTS:\n${customPrompt || ''}\n${instructorPrompt || ''}\n\n${iframeTextPrompt()}`;
    },
    validateNormalize({ responseContent }) { return normalizeIFrameTextDraft(responseContent); }
  };
}
