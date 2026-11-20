import crypto from 'node:crypto';
import { escapeHtml } from '../exportUtils.js';
import { readStudioLibraries } from '../h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { normalizeTextActivityContent } from '../textActivityQuestionStrategy.js';

let libraries;
const native = (library, params, title) => ({
  library,
  params: normalizeStudioParameters(library, params, libraries ||= readStudioLibraries()),
  subContentId: crypto.randomBytes(16).toString('hex'),
  metadata: { contentType: title, title, license: 'U' }
});
const contentOf = question => normalizeTextActivityContent(question.type,
  typeof question.toObject === 'function' ? question.toObject().content : question.content, { strict: false });

export function convertFindTheWordsToH5P(question) {
  const content = contentOf(question);
  return native('H5P.FindTheWords 1.4', {
    taskDescription: question.questionText,
    wordList: content.wordList.join(','),
    // The runtime reads behaviour unconditionally despite its optional schema.
    behaviour: { orientations: {} }
  }, 'Find The Words');
}

export function convertAdvancedBlanksToH5P(question) {
  const content = contentOf(question);
  return native('H5P.AdvancedBlanks 1.4', {
    content: {
      task: `<p>${escapeHtml(question.questionText)}</p>`,
      blanksText: `<p>${escapeHtml(content.textWithBlanks)}</p>`,
      blanksList: content.correctAnswers.map((answer, index) => (content.blankOptions[index] || [answer]).map(option => ({
        text: option,
        isCorrect: option === answer,
        ...(option !== answer ? { optionsIncorrect: { incorrectAnswerFeedback: '' } } : {})
      })))
    },
    behaviour: { mode: 'typing', autoCheck: false },
    // The native Check handler always passes this list to H5P.Question.
    overallFeedback: [{ from: 0, to: 100, feedback: '' }]
  }, 'Advanced Fill in the Blanks');
}

export function convertFlashcardsToH5P(question) {
  const content = contentOf(question);
  return native('H5P.Flashcards 1.7', {
    description: question.questionText,
    cards: content.cards.map(card => ({
      text: card.question,
      // H5P reserves / for alternative answers; preserve literal typed slashes.
      answer: card.answer.replace(/\//g, '\\/'),
      ...(card.tip ? { tip: `<p>${escapeHtml(card.tip)}</p>` } : {})
    })),
    caseSensitive: false
  }, 'Flashcards');
}
