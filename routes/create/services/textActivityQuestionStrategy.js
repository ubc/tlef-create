import { extractBalancedJson } from '../utils/openAIRequestUtils.js';
import { wordSearchTaskProblem } from '../utils/wordSearchTask.js';
import { TEXT_LESSON_TYPES, isTextLessonType, normalizeTextLessonContent, deriveTextLessonAnswer, createTextLessonQuestionStrategy } from './textLessonContracts.js';
import { SPEECH_ACTIVITY_TYPES, isSpeechActivityType, normalizeSpeechActivityContent, deriveSpeechActivityAnswer, createSpeechActivityQuestionStrategy } from './speechActivityContracts.js';
import { DATA_ACTIVITY_TYPES, isDataActivityType, normalizeDataActivityContent, deriveDataActivityAnswer, createDataActivityQuestionStrategy } from './dataActivityContracts.js';
import { PRACTICE_PRESENTATION_TYPES, isPracticePresentationType, normalizePracticePresentationContent, normalizePracticePresentationReadContent, derivePracticePresentationAnswer, createPracticePresentationQuestionStrategy } from './practicePresentationContracts.js';
import { AUDIO_RECORDER_TYPE, isAudioRecorderType, normalizeAudioRecorderContent, deriveAudioRecorderAnswer, createAudioRecorderQuestionStrategy } from './audioRecorderContracts.js';
import { TEXT_DRAG_DROP_TYPE, isTextDragDropType, normalizeTextDragDropContent, deriveTextDragDropAnswer, createTextDragDropQuestionStrategy } from './textDragDropContracts.js';
import { IFRAME_TEXT_TYPE, normalizeIFrameTextContent, createIFrameTextQuestionStrategy } from './iframeTextContracts.js';

export const TEXT_ACTIVITY_QUESTION_TYPES = Object.freeze(['find-the-words', 'advanced-blanks', 'flashcards', ...TEXT_LESSON_TYPES, ...SPEECH_ACTIVITY_TYPES, ...DATA_ACTIVITY_TYPES, ...PRACTICE_PRESENTATION_TYPES, AUDIO_RECORDER_TYPE, TEXT_DRAG_DROP_TYPE, IFRAME_TEXT_TYPE]);
const supported = new Set(TEXT_ACTIVITY_QUESTION_TYPES);
export const isTextActivityQuestionType = type => supported.has(type);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const mediaKeys = /^(image|images|imageUrl|imageAltText|audio|video|media|file|files|path|url|library)$/i;
const schemaArrayDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder',
  'blankOptions', 'correctAnswers', 'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages',
  'sections', 'properties', 'panels', 'personalities', 'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);

function rejectMedia(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (mediaKeys.test(key)) fail('These activities currently support text only. Remove media fields.');
    rejectMedia(child);
  }
}

function keys(value, allowed, label) {
  if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) fail(`Invalid ${label} fields.`);
}

function contentKeys(value, allowed, label) {
  // Hydrated Questions expose unrelated empty schema defaults. Accept exactly
  // these harmless defaults so a GET -> edit -> PUT roundtrip remains valid.
  const filtered = Object.fromEntries(Object.entries(value).filter(([key, child]) => allowed.includes(key)
    || !(schemaArrayDefaults.has(key) && Array.isArray(child) && !child.length)
      && !(key === 'selectionMode' && child === 'single')));
  keys(filtered, allowed, label);
}

function text(value, label, max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /<\/?[a-z!][^>]*>/i.test(value)) {
    fail(`${label} must be nonempty plain text, at most ${max} characters.`);
  }
  return value.trim().normalize('NFC');
}

function list(value, label, max = 30) {
  if (!Array.isArray(value) || !value.length || value.length > max) fail(`${label} requires 1–${max} items.`);
  return value;
}

/** The same compact, text-only contract applies to AI, manual edits and export.
 * Persisted Mongoose content has unrelated empty defaults, so schema/export
 * callers disable unknown-key checks after the raw authoring boundary.
 */
export function normalizeTextActivityContent(type, content, { strict = true } = {}) {
  if (!supported.has(type)) fail('Unsupported text activity type.');
  if (type === IFRAME_TEXT_TYPE) return normalizeIFrameTextContent(content);
  if (isTextDragDropType(type)) return normalizeTextDragDropContent(content);
  if (isAudioRecorderType(type)) return normalizeAudioRecorderContent(content);
  if (isPracticePresentationType(type)) return strict ? normalizePracticePresentationContent(type, content) : normalizePracticePresentationReadContent(type, content);
  if (isTextLessonType(type)) return normalizeTextLessonContent(type, content, { strict });
  if (isSpeechActivityType(type)) return normalizeSpeechActivityContent(type, content);
  if (isDataActivityType(type)) return normalizeDataActivityContent(type, content);
  if (!object(content)) fail('Activity content must be an object.');
  rejectMedia(content);
  if (type === 'find-the-words') {
    if (strict) contentKeys(content, ['wordList'], 'word search');
    const wordList = list(content.wordList, 'Word list').map(word => text(word, 'Word', 30));
    if (wordList.some(word => !/^\p{L}+$/u.test(word)) || new Set(wordList.map(word => word.toLowerCase())).size !== wordList.length) {
      fail('Use unique words containing letters only, without spaces, numbers or punctuation.');
    }
    return { wordList };
  }
  if (type === 'flashcards') {
    if (strict) contentKeys(content, ['cards'], 'flashcards');
    const cards = list(content.cards, 'Cards').map(card => {
      keys(card, ['question', 'answer', 'tip'], 'card');
      return {
        question: text(card.question, 'Card question'),
        answer: text(card.answer, 'Card answer', 500),
        ...(typeof card.tip === 'string' && !card.tip.trim() ? {} : card.tip === undefined ? {} : { tip: text(card.tip, 'Card tip') })
      };
    });
    return { cards };
  }
  if (strict) contentKeys(content, ['textWithBlanks', 'blankOptions', 'correctAnswers'], 'advanced blanks');
  const textWithBlanks = text(content.textWithBlanks, 'Text with blanks', 16000);
  const count = (textWithBlanks.match(/_{3,}/g) || []).length;
  if (!count || count > 30 || textWithBlanks.includes('!!')) fail('Use 1–30 blanks marked with ___, without highlight markup.');
  const correctAnswers = list(content.correctAnswers, 'Correct answers').map(answer => text(answer, 'Correct answer', 500));
  if (correctAnswers.length !== count || correctAnswers.some(answer => answer.includes('/'))) {
    fail('Provide exactly one correct answer per ___ blank. Slash answer syntax is not supported yet.');
  }
  const options = content.blankOptions ?? [];
  if (!Array.isArray(options) || (options.length !== 0 && options.length !== count)) fail('Blank option rows must match the number of blanks.');
  const blankOptions = options.map((row, index) => {
    const choices = list(row, 'Blank choices', 10).map(choice => text(choice, 'Blank choice', 500));
    if (new Set(choices.map(choice => choice.toLowerCase())).size !== choices.length || choices.some(choice => choice.includes('/')) || !choices.includes(correctAnswers[index])) {
      fail('Each option row must have unique choices and contain its exact correct answer, without slash syntax.');
    }
    return choices;
  });
  return { textWithBlanks, blankOptions, correctAnswers };
}

export function deriveTextActivityCorrectAnswer(type, content) {
  if (type === IFRAME_TEXT_TYPE) return null;
  if (isTextDragDropType(type)) return deriveTextDragDropAnswer(content);
  if (isAudioRecorderType(type)) return deriveAudioRecorderAnswer(content);
  if (isPracticePresentationType(type)) return derivePracticePresentationAnswer(type, content);
  if (isDataActivityType(type)) return deriveDataActivityAnswer(type, content);
  if (isSpeechActivityType(type)) return deriveSpeechActivityAnswer(type, content);
  if (isTextLessonType(type)) return deriveTextLessonAnswer(type, content);
  if (type === 'find-the-words') return [...content.wordList];
  if (type === 'advanced-blanks') return [...content.correctAnswers];
  if (type === 'flashcards') return content.cards.map(card => card.answer);
  fail('Unsupported text activity type.');
}

const prompts = {
  'find-the-words': `Return JSON: {"questionText":"Find the key terms in the grid.","content":{"wordList":["energy","motion","force"]},"explanation":"Explain how these terms connect to the supplied evidence."}
Use 1–30 unique words, each at most 30 letters. Words must contain Unicode letters only: no spaces, numbers or punctuation. Use correctly spelled single words supported by the evidence and instructor request. Never concatenate a multiword term or strip its punctuation to force it into the grid. This is a vocabulary word search, not a test of definitions. questionText is only a short task description: never draw a grid, output letter rows, give coordinates, or claim fixed word positions/directions. H5P creates a random grid and places the words independently at playback.`,
  'advanced-blanks': `Return JSON: {"questionText":"Complete the statements.","content":{"textWithBlanks":"Water freezes at ___ degrees Celsius.","blankOptions":[["0","100"]],"correctAnswers":["0"]},"explanation":"Explain the answers from the supplied evidence."}
Use 1–30 blanks marked ___ (three or more underscores) and exactly one correct answer per blank. The text must be at most 16000 characters. Each blankOptions row has 1–10 unique choices and contains the exact corresponding correctAnswers value. Answers/choices are at most 500 characters and cannot contain slash syntax. This first release uses typing mode; no highlight markup (!!) or dropdown configuration.`,
  flashcards: `Return JSON: {"questionText":"Type the answer to each card.","content":{"cards":[{"question":"Closest star to Earth?","answer":"Sun","tip":"Our solar system's star."}]},"explanation":"Explain the answers using the supplied evidence."}
Use 1–30 cards. Each question is nonempty text at most 2000 characters; each answer is a concise exact typed answer at most 500 characters. Optional tips are at most 2000 characters. This is native H5P Flashcards with typed, checked answers, distinct from the existing flip-card Flashcard type.`
};

export function createTextActivityQuestionStrategy(type) {
  if (type === IFRAME_TEXT_TYPE) return createIFrameTextQuestionStrategy();
  if (isTextDragDropType(type)) return createTextDragDropQuestionStrategy();
  if (isAudioRecorderType(type)) return createAudioRecorderQuestionStrategy();
  if (isPracticePresentationType(type)) return createPracticePresentationQuestionStrategy(type);
  if (isDataActivityType(type)) return createDataActivityQuestionStrategy(type);
  if (isSpeechActivityType(type)) return createSpeechActivityQuestionStrategy(type);
  if (isTextLessonType(type)) return createTextLessonQuestionStrategy(type);
  if (!supported.has(type)) fail('Unsupported text activity type.');
  return {
    id: `${type}-text-v1`,
    prompt() {
      return `${prompts[type]}\nAll fields must be plain text. Do not return image, audio, video, URL, file or library fields. Do not return a separate correctAnswer; it is derived from content.`;
    },
    validateNormalize({ responseContent }) {
      const parsed = JSON.parse(extractBalancedJson(responseContent));
      keys(parsed, ['questionText', 'content', 'correctAnswer', 'explanation'], 'question');
      const content = normalizeTextActivityContent(type, parsed.content);
      const correctAnswer = deriveTextActivityCorrectAnswer(type, content);
      if (type === 'find-the-words') {
        const problem = wordSearchTaskProblem(parsed.questionText);
        if (problem) fail(problem);
      }
      if (parsed.correctAnswer !== undefined && JSON.stringify(parsed.correctAnswer) !== JSON.stringify(correctAnswer)) fail('The answer key must match the activity content.');
      return { questionText: text(parsed.questionText, 'Task', 2000), content, correctAnswer, explanation: text(parsed.explanation, 'Explanation', 5000) };
    }
  };
}
