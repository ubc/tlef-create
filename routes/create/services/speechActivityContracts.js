import fs from 'node:fs';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

// Match the installed native select, including its legacy language tags.
const readLanguages = () => {
  try {
    const semantics = JSON.parse(fs.readFileSync(new URL('../h5p-libs/H5P.SpeakTheWords-1.5/semantics.json', import.meta.url), 'utf8'));
    return semantics.find(field => field.name === 'inputLanguage').options.map(({ value, label }) => Object.freeze({ value, label }));
  } catch { return []; } // Availability rejects an incomplete installed library.
};
export const SPEECH_LANGUAGE_OPTIONS = Object.freeze(readLanguages());
export const SPEECH_INPUT_LANGUAGES = Object.freeze(SPEECH_LANGUAGE_OPTIONS.map(option => option.value));
export const SPEECH_DEFAULT_LANGUAGE = 'en-US';
export const SPEECH_ACTIVITY_DEFINITIONS = Object.freeze({
  'speak-the-words': {
    library: 'H5P.SpeakTheWords 1.5', label: 'Speak the Words', purpose: 'assess', dependencies: ['H5P.Question'],
    sample: { acceptedAnswers: ['photosynthesis'], inputLanguage: 'en-US' }
  },
  'speak-the-words-set': {
    library: 'H5P.SpeakTheWordsSet 1.3', label: 'Speak the Words Set', purpose: 'assess', dependencies: ['H5P.SpeakTheWords', 'H5P.Question'],
    sample: { speechQuestions: [{ question: 'Which process converts light energy into stored chemical energy?', acceptedAnswers: ['photosynthesis'], inputLanguage: 'en-US' }] }
  }
});
export const SPEECH_ACTIVITY_TYPES = Object.freeze(Object.keys(SPEECH_ACTIVITY_DEFINITIONS));
export const isSpeechActivityType = type => Object.hasOwn(SPEECH_ACTIVITY_DEFINITIONS, type);
export const speechAnswerMatchKey = answer => answer.replace(/\./g, '').trim().toLowerCase();
export const SPEECH_REVIEW_GUIDANCE = 'This is a scored spoken-response task using the learner browser Web Speech API, not generated audio or a pronunciation/fluency diagnosis. Check each question and every accepted alternative against the course evidence and instructor request. All accepted alternatives must answer the same task correctly; they are not distractors. The installed matcher removes periods, trims and compares case-insensitively; alternatives that differ only by those transformations are duplicates. Learner speech is transcribed by the browser, which requires a supported browser, microphone permission and a secure context. Structural/source validation does not prove microphone access or transcription accuracy. Do not invent authored audio/image assets or claim guaranteed recognition. An inert native media group containing only disableImageZooming:false has no selected library/file and is not authored media. Single task score is 0 or 1; the Set sums its genuine native child tasks and reports the full result on its root completion.';
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, root = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(root && (emptyDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single')))) fail('Unexpected speech activity fields; authored media is not supported.');
}
function text(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:\/\/|javascript:|data:|vbscript:|file:\/\/)/i.test(value)) fail(`${label} requires nonempty plain text (maximum ${max} characters), without HTML or URLs.`);
  const result = value.trim().normalize('NFC');
  if (Buffer.from(result, 'utf8').toString('utf8') !== result) fail(`${label} requires well-formed Unicode.`);
  return result;
}
export const normalizeSpeechTask = value => text(value, 'Spoken task', 2000);
function acceptedAnswers(value) {
  if (!Array.isArray(value) || !value.length || value.length > 6) fail('Use 1–6 accepted spoken answers.');
  const answers = value.map(answer => text(answer, 'Accepted spoken answer', 160));
  const keys = answers.map(speechAnswerMatchKey);
  if (keys.some(key => !key) || new Set(keys).size !== keys.length || answers.some(answer => /[\r\n]/.test(answer) || !/[\p{L}\p{N}]/u.test(answer))) fail('Accepted spoken answers must be single-line, distinct words or phrases after case/period normalization.');
  return answers;
}
function language(value) {
  const normalized = value == null || value === '' ? SPEECH_DEFAULT_LANGUAGE : typeof value === 'string' ? value.trim() : value;
  if (!SPEECH_INPUT_LANGUAGES.includes(normalized)) fail('Choose an installed speech input language.');
  return normalized;
}
export function normalizeSpeechActivityContent(type, content) {
  if (!isSpeechActivityType(type)) fail('Unsupported speech activity.');
  if (type === 'speak-the-words') {
    fields(content, ['acceptedAnswers', 'inputLanguage'], true);
    return { acceptedAnswers: acceptedAnswers(content.acceptedAnswers), inputLanguage: language(content.inputLanguage) };
  }
  fields(content, ['speechQuestions'], true);
  if (!Array.isArray(content.speechQuestions) || !content.speechQuestions.length || content.speechQuestions.length > 8) fail('Use 1–8 spoken-response tasks in the Set.');
  return { speechQuestions: content.speechQuestions.map(item => {
    fields(item, ['question', 'acceptedAnswers', 'inputLanguage']);
    return { question: normalizeSpeechTask(item.question), acceptedAnswers: acceptedAnswers(item.acceptedAnswers), inputLanguage: language(item.inputLanguage) };
  }) };
}
export function deriveSpeechActivityAnswer(type, content) {
  if (type === 'speak-the-words') return [...content.acceptedAnswers];
  if (type === 'speak-the-words-set') return content.speechQuestions.map(item => [...item.acceptedAnswers]);
  fail('Unsupported speech activity.');
}
const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function speechActivityContentSchema(type, { native = false } = {}) {
  const task = { type: 'string', minLength: 1, maxLength: 2000 };
  const answerFields = { acceptedAnswers: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'string', minLength: 1, maxLength: 160 } },
    inputLanguage: { type: 'string', enum: [...SPEECH_INPUT_LANGUAGES], description: 'Exact installed Web Speech language tag; default en-US unless instructed otherwise.' } };
  if (type === 'speak-the-words') return objectSchema(native ? { question: task, ...answerFields } : answerFields);
  if (type === 'speak-the-words-set') return objectSchema({ speechQuestions: { type: 'array', minItems: 1, maxItems: 8, items: objectSchema({ question: task, ...answerFields }) } });
  fail('Unsupported speech activity schema.');
}
export function createSpeechActivityQuestionStrategy(type) {
  const definition = SPEECH_ACTIVITY_DEFINITIONS[type];
  return { id: `${type}-speech-v1`,
    prompt() { return `Return JSON {"questionText":"${type === 'speak-the-words' ? 'A genuine question to answer aloud, without revealing its answer' : 'A concise instruction for the spoken-response Set'}","content":${JSON.stringify(definition.sample)},"explanation":"Explain the accepted answers using selected source evidence."}. Exact bounded schema: ${JSON.stringify(speechActivityContentSchema(type))}. ${SPEECH_REVIEW_GUIDANCE} Each accepted answer is a concise pronounceable word or short phrase, at most 160 characters; include only factually correct alternatives, not distractors. Do not duplicate alternatives under the runtime matcher. Use en-US unless a different installed language is requested; never fabricate language tags. ${type === 'speak-the-words-set' ? 'Use 1–8 distinct source-grounded spoken tasks, with alternatives grouped separately for each task.' : 'questionText is the actual spoken question; do not add content.question.'} Generate no audio, images, recording files, HTML or URLs. Do not return an independent correctAnswer; the app derives the accepted alternatives.`; },
    validateNormalize({ responseContent }) {
      const parsed = JSON.parse(extractBalancedJson(responseContent));
      fields(parsed, ['questionText', 'content', 'explanation', 'correctAnswer']);
      const content = normalizeSpeechActivityContent(type, parsed.content), correctAnswer = deriveSpeechActivityAnswer(type, content);
      if (parsed.correctAnswer !== undefined && JSON.stringify(parsed.correctAnswer) !== JSON.stringify(correctAnswer)) fail('The answer key does not match the accepted spoken alternatives.');
      return { questionText: normalizeSpeechTask(parsed.questionText), content, correctAnswer, explanation: text(parsed.explanation, 'Explanation', 5000) };
    }
  };
}
