import sanitizeHtml from 'sanitize-html';
import { buildStudioJSONContract, normalizeStudioParameters } from './h5pStudioSemantics.js';
import { wordSearchTaskProblem } from '../utils/wordSearchTask.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
const visible = value => typeof value === 'string' ? sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }).trim() : '';
const key = value => value.normalize('NFC').toLocaleLowerCase('en');
const contract = (context, guidance) => ({
  paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia),
  outputSchema: null, guidance: [guidance], contractVersion: 1
});

export const findTheWordsAuthoringStrategy = Object.freeze({
  id: 'text-word-search',
  guidance: 'Create a text-only word search with a unique, letter-only vocabulary.',
  buildContract(context) {
    return contract(context, 'Find the Words: supply taskDescription and wordList. wordList must contain 1–30 unique words separated by commas, with only letters in each word (at most 30 characters). Do not use spaces, punctuation, numbers, empty entries or duplicate words. Supply behaviour:{orientations:{}} to retain the official direction defaults. Keep the official grid and interface defaults. taskDescription must only describe the task: do not draw letter grids, give coordinates, or claim fixed word positions/directions. H5P generates and places the words independently at playback.');
  },
  postValidate({ parameters, rawParameters = parameters, library, libraries }) {
    const problem = wordSearchTaskProblem(parameters.taskDescription);
    if (problem) invalid(problem);
    const words = typeof parameters.wordList === 'string' ? parameters.wordList.split(',') : [];
    if (typeof rawParameters.wordList !== 'string' || !visible(parameters.taskDescription) || !words.length || words.length > 30
      || words.some(word => !/^\p{L}+$/u.test(word) || [...word].length > 30)
      || new Set(words.map(key)).size !== words.length) {
      invalid('Find the Words needs a task and 1–30 unique letter-only words, separated by commas without spaces.');
    }
    // The library reads orientations unconditionally despite the optional
    // behaviour group. Apply the installed defaults while preserving settings.
    parameters.behaviour = normalizeStudioParameters(library, { ...parameters,
      behaviour: { ...parameters.behaviour, orientations: parameters.behaviour?.orientations || {} } }, libraries).behaviour;
    if (!Object.values(parameters.behaviour.orientations).some(Boolean)) invalid('Find the Words needs at least one enabled word direction.');
    return parameters;
  }
});

export const advancedBlanksAuthoringStrategy = Object.freeze({
  id: 'text-advanced-blanks',
  guidance: 'Create text blanks with one matching answer list for every underscore marker.',
  buildContract(context) {
    return contract(context, 'Advanced Fill in the Blanks uses params.content.task, params.content.blanksText and params.content.blanksList. Mark each blank in blanksText with three or more underscores (___), never *answer* notation. blanksList is an array of arrays: each blank has [{text:"correct answer",isCorrect:true}, {text:"plausible incorrect answer",isCorrect:false}]. There must be exactly one answer array per marker in reading order and at least one correct alternative in each array. No empty or duplicate alternatives. Use behaviour.mode:"typing" for a new text-only draft. Omit media unless preserving the supplied trusted template.');
  },
  postValidate({ parameters }) {
    // The native Check handler expects an array even when the optional
    // overall-feedback editor list has no authored ranges.
    parameters.overallFeedback ??= [{ from: 0, to: 100, feedback: '' }];
    const content = parameters.content || {};
    const blanks = visible(content.blanksText).match(/_{3,}/g) || [];
    if (!visible(content.task) || !blanks.length || blanks.length > 30 || !Array.isArray(content.blanksList)
      || blanks.length !== content.blanksList.length) {
      invalid('Advanced Fill in the Blanks needs exactly one answer list for each ___ blank in its text.');
    }
    for (const alternatives of content.blanksList) {
      if (!Array.isArray(alternatives) || !alternatives.length || !alternatives.some(answer => answer.isCorrect === true)) {
        invalid('Every advanced blank needs at least one correct answer.');
      }
      const answers = alternatives.flatMap(answer => visible(answer.text).split('/').map(value => value.trim()));
      if (answers.some(answer => !answer) || new Set(answers.map(key)).size !== answers.length) {
        invalid('Advanced blank alternatives must be nonempty and must not repeat or contradict one another.');
      }
      if (parameters.behaviour?.mode === 'selection' && parameters.behaviour?.selectAlternatives === 'alternatives'
        && !alternatives.some(answer => answer.isCorrect !== true)) {
        invalid('Selection mode needs an incorrect alternative for every advanced blank.');
      }
    }
    return parameters;
  }
});

export const flashcardsAuthoringStrategy = Object.freeze({
  id: 'text-answer-flashcards',
  guidance: 'Create answer-entry Flashcards with a visible question and a nonempty answer on every card.',
  buildContract(context) {
    const result = contract(context, 'Flashcards are answer-entry cards, different from Dialog Cards. Supply a nonempty description and cards:[{text:"question",answer:"correct answer"}]. Every new card needs visible text and a nonempty answer. Separate acceptable answer variants with /. Escape a literal slash as \\/. Do not generate images or imageAltText for a new draft. Preserve an existing trusted template image when editing; an image-only prompt still needs a correct answer.');
    if (!context.template && context.templateParameters == null) {
      const card = result.paramsSchema.$defs[context.library].properties.cards.items;
      card.required = [...new Set([...(card.required || []), 'text', 'answer'])];
    }
    return result;
  },
  postValidate({ parameters }) {
    if (!visible(parameters.description) || !Array.isArray(parameters.cards) || !parameters.cards.length) {
      invalid('Flashcards need a task description and at least one complete card.');
    }
    for (const card of parameters.cards) {
      const answers = visible(card.answer).split(/(?<!\\)\//).map(answer => answer.trim());
      if ((!visible(card.text) && !card.image?.path) || answers.some(answer => !answer)) {
        invalid('Every Flashcard needs a visible question or trusted image and a nonempty answer.');
      }
      if (!card.image && visible(card.imageAltText)) invalid('Image descriptions require an existing trusted card image.');
    }
    return parameters;
  }
});
