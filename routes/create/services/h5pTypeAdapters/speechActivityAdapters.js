import crypto from 'node:crypto';
import { decodeHTML } from 'entities';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { SPEECH_ACTIVITY_DEFINITIONS, normalizeSpeechActivityContent, normalizeSpeechTask } from '../speechActivityContracts.js';

let libraries;
export function buildSpeechActivityNativeParameters(type, content, questionText) {
  if (type === 'speak-the-words') return { question: normalizeSpeechTask(questionText), acceptedAnswers: content.acceptedAnswers, inputLanguage: content.inputLanguage };
  if (type === 'speak-the-words-set') return {
    introduction: { showIntroPage: false },
    questions: content.speechQuestions.map((item, index) => ({ library: 'H5P.SpeakTheWords 1.5',
      params: { question: item.question, acceptedAnswers: item.acceptedAnswers, inputLanguage: item.inputLanguage },
      metadata: { title: `Spoken task ${index + 1}`, license: 'U' } })),
    // The native result screen reads this optional flattened list unconditionally.
    overallFeedback: [{ from: 0, to: 100, feedback: '' }]
  };
  throw new Error('Unknown speech activity converter.');
}
export function convertSpeechActivityToH5P(question) {
  const definition = SPEECH_ACTIVITY_DEFINITIONS[question.type];
  const raw = typeof question.toObject === 'function' ? question.toObject().content : question.content;
  const content = normalizeSpeechActivityContent(question.type, raw);
  return { library: definition.library,
    params: normalizeStudioParameters(definition.library, buildSpeechActivityNativeParameters(question.type, content, question.questionText), libraries ||= readStudioLibraries()),
    subContentId: crypto.randomUUID(), metadata: { title: definition.label, contentType: definition.label, license: 'U' } };
}
const plain = value => {
  if (typeof value !== 'string') throw new Error('Speech parameters require text.');
  return decodeHTML(value);
};
export function projectNativeSpeechActivity(type, params) {
  if (type === 'speak-the-words') {
    normalizeSpeechTask(plain(params.question));
    return { acceptedAnswers: params.acceptedAnswers.map(plain), inputLanguage: params.inputLanguage };
  }
  if (type === 'speak-the-words-set') return { speechQuestions: params.questions.map(child => {
    if (child.library !== 'H5P.SpeakTheWords 1.5') throw new Error('The Set requires installed native Speak the Words children.');
    return { question: normalizeSpeechTask(plain(child.params.question)), ...projectNativeSpeechActivity('speak-the-words', child.params) };
  }) };
  throw new Error('Unknown native speech activity.');
}
