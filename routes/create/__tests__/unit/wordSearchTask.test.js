import { describe, expect, test } from '@jest/globals';
import { wordSearchTaskProblem } from '../../utils/wordSearchTask.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { findTheWordsAuthoringStrategy } from '../../services/studioTextQuestionStrategies.js';

describe('AI word-search instructions match the runtime puzzle', () => {
  test.each(['Find the words.\nS U N\nD A Y', 'Words run left to right.', 'The words appear in row 2.'])('rejects a fabricated layout in both generation paths: %s', questionText => {
    expect(wordSearchTaskProblem(questionText)).toBeTruthy();
    expect(() => questionAuthoringStrategies.resolve('find-the-words').validateNormalize({ responseContent: JSON.stringify({
      questionText, content: { wordList: ['sun', 'day'] }, explanation: 'Find the supplied vocabulary.'
    }) })).toThrow();
    expect(() => findTheWordsAuthoringStrategy.postValidate({ parameters: { taskDescription: questionText } })).toThrow();
  });
  test('accepts a task description and ordinary vocabulary context', () => {
    expect(wordSearchTaskProblem('Find the photosynthesis terms in the grid.')).toBeNull();
    expect(wordSearchTaskProblem('Review these terms:\nsun\nglucose\noxygen')).toBeNull();
  });
});
