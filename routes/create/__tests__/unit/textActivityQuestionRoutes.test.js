import { AUDIO_RECORDER_TYPE, AUDIO_RECORDER_DEFINITION } from '../../services/audioRecorderContracts.js';
import { IFRAME_TEXT_TYPE, IFRAME_TEXT_DEFINITION } from '../../services/iframeTextContracts.js';
import { TEXT_DRAG_DROP_TYPE, TEXT_DRAG_DROP_DEFINITION } from '../../services/textDragDropContracts.js';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import Question from '../../models/Question.js';
import { TEXT_LESSON_DEFINITIONS } from '../../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_DEFINITIONS } from '../../services/speechActivityContracts.js';
import { PRACTICE_PRESENTATION_DEFINITIONS, PRACTICE_PRESENTATION_TYPES } from '../../services/practicePresentationContracts.js';
import { DATA_ACTIVITY_DEFINITIONS } from '../../services/dataActivityContracts.js';
import { deriveTextActivityCorrectAnswer, normalizeTextActivityContent } from '../../services/textActivityQuestionStrategy.js';

const owner = '507f1f77bcf86cd799439011';
const quizId = '507f1f77bcf86cd799439012';
const questionId = '507f1f77bcf86cd799439013';
const quiz = { _id: quizId, createdBy: owner, learningObjectives: [], questions: [], addQuestion: jest.fn(), settings: { targetFormat: 'standalone' } };
const findQuiz = jest.fn();
const quizExists = jest.fn();
const updateQuiz = jest.fn();
let current;
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: findQuiz, exists: quizExists, updateOne: updateQuiz } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
const { default: router } = await import('../../controllers/questionController.js');
const app = express();
app.use(express.json());
app.use(router);
app.use((error, _req, res, _next) => res.status(error.status || 400).json({ code: error.code, message: error.message }));
const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() { await this.validate(); current = this; return this; });
const findQuestion = jest.spyOn(Question, 'findOne');
const fixtures = {
  [IFRAME_TEXT_TYPE]: IFRAME_TEXT_DEFINITION.sample,
  [TEXT_DRAG_DROP_TYPE]: TEXT_DRAG_DROP_DEFINITION.sample,
  [AUDIO_RECORDER_TYPE]: AUDIO_RECORDER_DEFINITION.sample,
  ...Object.fromEntries(Object.entries(TEXT_LESSON_DEFINITIONS).map(([type, definition]) => [type, definition.sample])),
  ...Object.fromEntries(Object.entries(SPEECH_ACTIVITY_DEFINITIONS).map(([type, definition]) => [type, definition.sample])),
  ...Object.fromEntries(Object.entries(DATA_ACTIVITY_DEFINITIONS).map(([type, definition]) => [type, definition.sample])),
  ...Object.fromEntries(Object.entries(PRACTICE_PRESENTATION_DEFINITIONS).map(([type, definition]) => [type, definition.sample])),
  'find-the-words': { wordList: ['force', 'motion'] },
  'advanced-blanks': { textWithBlanks: 'Water freezes at ___ Celsius.', correctAnswers: ['0'], blankOptions: [['0', '100']] },
  flashcards: { cards: [{ question: 'Closest star to Earth?', answer: 'Sun' }] }
};

describe('manual text activity authoring REST boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    findQuiz.mockResolvedValue(quiz);
    quizExists.mockResolvedValue(true);
    updateQuiz.mockResolvedValue({});
    findQuestion.mockImplementation(filter => typeof filter._id === 'string' ? Promise.resolve(current) : { sort: async () => null });
    current = undefined;
  });

  test.each(Object.keys(fixtures))('%s POST derives answers and PUT accepts serialized/defaulted content', async type => {
    const response = await request(app).post('/').send({ quizId, type, difficulty: 'easy', questionText: 'Complete this activity.',
      content: fixtures[type], correctAnswer: 'stale UI answer' });
    expect(response.status).toBe(201);
    expect(response.body.data.question.content).toEqual(fixtures[type]);
    const answer = deriveTextActivityCorrectAnswer(type, normalizeTextActivityContent(type, fixtures[type]));
    expect(response.body.data.question.correctAnswer).toEqual(answer);
    expect(save).toHaveBeenCalledTimes(1);
    current._id = questionId;
    // Rehydration adds default content arrays just as a database GET does.
    current = Question.hydrate(current.toObject());
    const update = await request(app).put(`/${questionId}`).send({ content: current.toObject().content, correctAnswer: 'another stale key' });
    expect(update.status).toBe(200);
    expect(update.body.data.question.content).toEqual(fixtures[type]);
    expect(update.body.data.question.correctAnswer).toEqual(answer);
    expect(findQuestion).toHaveBeenLastCalledWith({ _id: questionId, createdBy: owner });
  });

  test.each(Object.keys(fixtures))('%s rejects raw media before Mongoose can discard it', async type => {
    const content = { ...fixtures[type], image: { path: 'invented.png' } };
    const response = await request(app).post('/').send({ quizId, type, difficulty: 'easy', questionText: 'Complete.', content });
    expect(response.status).toBe(400);
    expect(type === IFRAME_TEXT_TYPE ? response.body.error.code : response.body.code).toBe(type === IFRAME_TEXT_TYPE ? 'INVALID_IFRAME_TEXT_CONTENT' : 'INVALID_TEXT_ACTIVITY_CONTENT');
    expect(save).not.toHaveBeenCalled();
    expect(quiz.addQuestion).not.toHaveBeenCalled();
    current = new Question({ _id: questionId, quiz: quizId, type, createdBy: owner, difficulty: 'easy', questionText: 'Complete.', content: fixtures[type] });
    const before = current.toObject();
    expect((await request(app).put(`/${questionId}`).send({ content })).status).toBe(400);
    expect(current.toObject()).toEqual(before);
    expect(save).not.toHaveBeenCalled();
  });

  test('a non-owned learning object is rejected before validation or persistence', async () => {
    findQuiz.mockResolvedValueOnce(null);
    const response = await request(app).post('/').send({ quizId, type: 'flashcards', difficulty: 'easy', questionText: 'Complete.', content: fixtures.flashcards });
    expect(response.status).toBe(404);
    expect(findQuiz).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
    expect(save).not.toHaveBeenCalled();
  });

  test('IFrame raw invalid UTF-16, control characters and oversized text are rejected before editing the saved Question', async () => {
    for (const patch of [{ content: { readingText: '\uD800' } }, { content: { readingText: 'x'.repeat(6001) } },
      { content: { readingText: 'hidden\u0000control' } }, { explanation: '\uD800' }, { questionText: 'task\uFEFFhidden' }]) {
      current = new Question({ _id: questionId, quiz: quizId, type: IFRAME_TEXT_TYPE, createdBy: owner,
        difficulty: 'easy', questionText: 'Read.', content: fixtures[IFRAME_TEXT_TYPE] });
      const before = current.toObject();
      const response = await request(app).put(`/${questionId}`).send(patch);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_IFRAME_TEXT_CONTENT');
      expect(current.toObject()).toEqual(before);
      expect(save).not.toHaveBeenCalled();
    }
  });
  test.each([...PRACTICE_PRESENTATION_TYPES, AUDIO_RECORDER_TYPE, TEXT_DRAG_DROP_TYPE].flatMap(type => ['<img src="invented.png">', 'Read https://example.test', '\uD800'].map(task => [type, task])))('%s rejects non-plain authored task text before any POST/PUT mutation (%s)', async (type, questionText) => {
    const response = await request(app).post('/').send({ quizId, type, difficulty: 'easy', questionText, content: fixtures[type] });
    expect(response.status).toBe(400); expect(response.body.code).toBe('INVALID_TEXT_ACTIVITY_CONTENT'); expect(save).not.toHaveBeenCalled();
    current = new Question({ _id: questionId, quiz: quizId, type, createdBy: owner, difficulty: 'easy', questionText: 'Read or practise.', content: fixtures[type] });
    const before = current.toObject();
    const update = await request(app).put(`/${questionId}`).send({ questionText });
    expect(update.status).toBe(400); expect(update.body.code).toBe('INVALID_TEXT_ACTIVITY_CONTENT'); expect(current.toObject()).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  test.each([...PRACTICE_PRESENTATION_TYPES, AUDIO_RECORDER_TYPE, TEXT_DRAG_DROP_TYPE])('%s validates optional manual explanation and permits clearing it', async type => {
    for (const explanation of ['<video src="invented.mp4">', 'Read https://example.test', '\uD800', 'a'.repeat(5001)]) {
      const response = await request(app).post('/').send({ quizId, type, difficulty: 'easy', questionText: 'Read or practise.', content: fixtures[type], explanation });
      expect(response.status).toBe(400); expect(save).not.toHaveBeenCalled();
      current = new Question({ _id: questionId, quiz: quizId, type, createdBy: owner, difficulty: 'easy', questionText: 'Read or practise.', content: fixtures[type] });
      const before = current.toObject();
      expect((await request(app).put(`/${questionId}`).send({ explanation })).status).toBe(400);
      expect(current.toObject()).toEqual(before); expect(save).not.toHaveBeenCalled();
    }
    expect((await request(app).put(`/${questionId}`).send({ explanation: '' })).status).toBe(200);
    expect(current.explanation).toBe('');
  });
  test.each([
    ['drag-and-drop', { ...TEXT_DRAG_DROP_DEFINITION.sample, dropPairs: [{ ...TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[0], draggableText: 42 }, TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[1]] }],
    ['drag-and-drop', { ...TEXT_DRAG_DROP_DEFINITION.sample, dropPairs: [{ ...TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[0], library: 'H5P.Image 1.1' }, TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[1]] }],
    ['drag-and-drop', { ...TEXT_DRAG_DROP_DEFINITION.sample, dropPairs: [{ ...TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[0], explanation: '' }, TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[1]] }],
    ['drag-and-drop', { ...TEXT_DRAG_DROP_DEFINITION.sample, dropPairs: [{ ...TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[0], x: 20 }, TEXT_DRAG_DROP_DEFINITION.sample.dropPairs[1]] }],
    ['audio-recorder', { ...AUDIO_RECORDER_DEFINITION.sample, timeLimit: 60 }],
    ['audio-recorder', { ...AUDIO_RECORDER_DEFINITION.sample, inputLanguage: 'en-US' }],
    ['audio-recorder', { ...AUDIO_RECORDER_DEFINITION.sample, acceptedAnswers: ['expected'] }],
    ['audio-recorder', { ...AUDIO_RECORDER_DEFINITION.sample, autoGrade: true }],
    ['audio-recorder', { ...AUDIO_RECORDER_DEFINITION.sample, fileFormat: 'mp3' }],
    ['arithmetic-quiz', { ...PRACTICE_PRESENTATION_DEFINITIONS['arithmetic-quiz'].sample, maxQuestions: '2' }],
    ['arithmetic-quiz', { quizType: 'addition', numQuestions: 2, maxNumber: 50 }],
    ['arithmetic-quiz', { ...PRACTICE_PRESENTATION_DEFINITIONS['arithmetic-quiz'].sample, questions: [{ equation: '1+1', answer: 2 }] }],
    ['course-presentation', { slides: [{ title: 'Task', text: 'Read.', library: 'H5P.MultiChoice 1.16' }] }],
    ['course-presentation', { slides: [{ title: 'Task', text: 'Read.' }, { title: 'task', text: 'Read again.' }] }],
    ['chart', { chartType: 'bar', description: 'Source counts', data: [{ label: 'A', value: '3' }] }],
    ['chart', { chartType: 'pie', description: 'Source counts', data: [{ label: 'A', value: 0 }] }],
    ['timeline', { title: 'Course dates', introduction: '', events: [{ startDate: '2023-02-29', endDate: '', title: 'Invalid event', description: 'Source.' }] }],
    ['questionnaire', { questionnaireItems: [{ kind: 'single-choice', question: 'Choose a preference.', choices: ['A', 'B'], required: 'true' }] }],
    ['questionnaire', { questionnaireItems: [{ kind: 'single-choice', question: 'Choose a preference.', choices: ['A', 'B'], required: true, isCorrect: true }] }],
    ['h5p-summary', { intro: 'Choose a statement.', statementGroups: [{ statements: ['A', 'a'], tip: '' }] }],
    ['speak-the-words', { acceptedAnswers: ['energy', 'Energy.'], inputLanguage: 'en-US' }],
    ['speak-the-words', { acceptedAnswers: [42], inputLanguage: 'en-US' }],
    ['speak-the-words-set', { speechQuestions: [{ question: 'Name the resource.', acceptedAnswers: ['energy'], inputLanguage: 'invented-LANG' }] }],
    ['speak-the-words-set', { speechQuestions: [{ question: 'Name the resource.', acceptedAnswers: ['energy'], inputLanguage: 'en-US', library: 'InventedExecutable 1.0' }] }]
  ])('%s rejects invalid raw speech content before coercion and leaves existing data intact', async (type, content) => {
    const response = await request(app).post('/').send({ quizId, type, difficulty: 'easy', questionText: 'Answer aloud.', content });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_TEXT_ACTIVITY_CONTENT');
    expect(save).not.toHaveBeenCalled();
    current = new Question({ _id: questionId, quiz: quizId, type, createdBy: owner, difficulty: 'easy', questionText: 'Answer aloud.', content: fixtures[type] });
    const before = current.toObject();
    expect((await request(app).put(`/${questionId}`).send({ content })).status).toBe(400);
    expect(current.toObject()).toEqual(before);
    expect(save).not.toHaveBeenCalled();
  });
});
