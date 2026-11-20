import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import Question from '../../models/Question.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { formatContentForDatabase } from '../../services/questionContentService.js';
import { normalizeTextActivityContent } from '../../services/textActivityQuestionStrategy.js';
import { convertQuestionToH5P, buildNativeH5PDocument, createH5PPackage,
  generateH5PColumn, generateH5PQuestionSet, buildIBChapter } from '../../services/h5pExportService.js';
import { readStudioLibraries } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { getH5PTypeAdapter, isH5PTypeAllowedInContainer } from '../../config/h5pTypeAdapterRegistry.js';
import llmService from '../../services/llmService.js';

const fixtures = {
  'find-the-words': {
    questionText: 'Find the physics terms.',
    content: { wordList: ['force', 'motion', 'energy'] },
    explanation: 'These terms describe forces, movement and the capacity to do work.'
  },
  'advanced-blanks': {
    questionText: 'Complete the statement.',
    content: { textWithBlanks: 'Water freezes at ___ and boils at ___ degrees Celsius at standard pressure.',
      blankOptions: [['0', '100'], ['0', '100']], correctAnswers: ['0', '100'] },
    explanation: 'At standard pressure, water freezes at 0 and boils at 100 degrees Celsius.'
  },
  flashcards: {
    questionText: 'Type the answer to each card.',
    content: { cards: [{ question: 'Closest star to Earth?', answer: 'Sun', tip: 'Our solar system.' },
      { question: 'Unit of speed?', answer: 'm/s' }] },
    explanation: 'The Sun is our closest star. Speed measures distance per unit time.'
  }
};
const types = Object.keys(fixtures);
const libraries = readStudioLibraries();
const doc = (type, draft = fixtures[type]) => new Question({
  ...structuredClone(draft), type, difficulty: 'easy',
  quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012'
});

describe('batch-one text activities across course AI, persistence and native export', () => {
  test.each(types)('%s has a dedicated bounded AI contract and roundtrips without losing content', async type => {
    const strategy = questionAuthoringStrategies.resolve(type);
    expect(strategy.id).toBe(`${type}-text-v1`);
    expect(strategy.prompt({ questionType: type })).toContain('plain text');
    const parsed = strategy.validateNormalize({ questionType: type, responseContent: `\`\`\`json\n${JSON.stringify(fixtures[type])}\n\`\`\`` });
    const formatted = formatContentForDatabase(parsed, type);
    const model = doc(type, { ...parsed, content: formatted, correctAnswer: 'stale independent answer' });
    await model.validate();
    const saved = model.toObject();
    expect(saved.content).toEqual(fixtures[type].content);
    const restored = Question.hydrate(saved);
    expect(normalizeTextActivityContent(type, restored.toObject().content)).toEqual(saved.content);
    expect(restored.toJSON().content).toEqual(saved.content);
    await restored.validate();
    expect(restored.toObject().content).toEqual(saved.content);
    expect(saved.correctAnswer).toEqual(type === 'find-the-words' ? saved.content.wordList
      : type === 'advanced-blanks' ? saved.content.correctAnswers : saved.content.cards.map(card => card.answer));
    const result = convertQuestionToH5P(restored);
    expect(result.library).toBe(getH5PTypeAdapter(type).mainLibrary);
    expect(normalizeStudioParameters(result.library, result.params, libraries)).toEqual(result.params);
    expect(JSON.stringify(result.params)).not.toMatch(/"(?:image|audio|video|file|path)":/);
  });

  test.each(types)('%s uses its contract and semantic review in streaming and fallback generation', async type => {
    const createLLM = llmService.createLLMForConfig;
    const stream = llmService.streamCompletion;
    const reviewed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
      feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
    llmService.createLLMForConfig = () => ({ sendMessage: async () => ({ content: JSON.stringify(fixtures[type]), model: 'test-model', usage: {} }) });
    llmService.streamCompletion = async options => ({ content: JSON.stringify(options.jsonSchema?.name === 'question_semantic_review' ? reviewed : fixtures[type]), model: 'test-model' });
    try {
      const request = { learningObjective: null, questionType: type, customPrompt: 'Use the supplied task exactly.', relevantContent: [],
        llmConfig: { provider: 'ollama', model: 'test-model', endpoint: 'http://invalid.test' } };
      for (const method of ['generateQuestionStreaming', 'generateQuestion']) {
        const result = await llmService[method](request);
        expect(result.success).toBe(true);
        expect(result.questionData.content).toEqual(fixtures[type].content);
        expect(result.questionData.qualityReview || result.questionData.generationMetadata.qualityReview).toBe('ai-semantic-reviewed');
      }
    } finally {
      llmService.createLLMForConfig = createLLM;
      llmService.streamCompletion = stream;
    }
  });

  test('Find The Words supplies required runtime behaviour defaults', () => {
    const params = convertQuestionToH5P({ type: 'find-the-words', ...fixtures['find-the-words'] }).params;
    expect(params.wordList).toBe('force,motion,energy');
    expect(params.behaviour).toMatchObject({ orientations: { horizontal: true, vertical: true },
      fillPool: 'abcdefghijklmnopqrstuvwxyz', preferOverlap: true, showVocabulary: true, enableRetry: true });
  });

  test('advanced blanks preserves ordered answer identity and uses simple typing mode', () => {
    const params = convertQuestionToH5P({ type: 'advanced-blanks', ...fixtures['advanced-blanks'] }).params;
    expect(params.content.blanksText.match(/_{3,}/g)).toHaveLength(2);
    expect(params.content.blanksList.map(options => options.filter(option => option.isCorrect).map(option => option.text)))
      .toEqual([['0'], ['100']]);
    expect(params.behaviour).toMatchObject({ mode: 'typing', autoCheck: false, enableCheckButton: true });
    expect(params.overallFeedback).toEqual([{ from: 0, to: 100, feedback: '' }]);
    const simple = convertQuestionToH5P({ type: 'advanced-blanks', questionText: 'Complete.',
      content: { textWithBlanks: 'Water freezes at ___.', correctAnswers: ['0'] } });
    expect(simple.params.content.blanksList[0]).toEqual([{ text: '0', isCorrect: true }]);
  });

  test('native Flashcards stays distinct from flip cards and preserves literal slash answers', () => {
    const params = convertQuestionToH5P({ type: 'flashcards', ...fixtures.flashcards }).params;
    expect(params.cards[1].answer).toBe('m\\/s');
    expect(params.cards[0]).toMatchObject({ text: 'Closest star to Earth?', answer: 'Sun', tip: '<p>Our solar system.</p>' });
    expect(params.caseSensitive).toBe(false);
    expect(getH5PTypeAdapter('flashcard').mainLibrary).toBe('H5P.Dialogcards 1.9');
  });

  test.each(types)('%s allows standalone and Mixed Activity but rejects unsupported native containers', async type => {
    for (const container of ['standalone', 'mixed-activity']) expect(isH5PTypeAllowedInContainer(type, container)).toBe(true);
    const question = { ...fixtures[type], type, _id: 'question-1' };
    for (const containerMode of ['column', 'interactive-book', 'question-set']) {
      expect(isH5PTypeAllowedInContainer(type, containerMode)).toBe(false);
      await expect(buildNativeH5PDocument({ questions: [question], settings: { targetFormat: containerMode } }))
        .rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    }
    expect(() => generateH5PColumn({}, [], [question])).toThrow('Standalone');
    expect(() => generateH5PQuestionSet([question])).toThrow('Standalone');
    expect(() => buildIBChapter({ questionIds: [question._id] }, [question], {})).toThrow('Standalone');
  });

  test.each(types)('%s standalone package retains official main library, params and declared assets', async type => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'create-text-activity-'));
    try {
      const quiz = { name: 'Text activity QA', questions: [{ type, ...fixtures[type] }], settings: { targetFormat: 'standalone' } };
      const native = await buildNativeH5PDocument(quiz);
      const output = path.join(temp, 'activity.h5p');
      await createH5PPackage(quiz, output, { document: native });
      const archive = new AdmZip(output);
      expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(native.parameters);
      expect(JSON.parse(archive.readAsText('h5p.json')).mainLibrary).toBe(getH5PTypeAdapter(type).mainLibrary.split(' ')[0]);
      for (const dependency of native.metadata.preloadedDependencies) {
        const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
        const descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
        for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) {
          expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
        }
      }
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
  });

  test.each([
    ['find-the-words', { wordList: [] }],
    ['find-the-words', { wordList: ['two words'] }],
    ['find-the-words', { wordList: ['H2O'] }],
    ['find-the-words', { wordList: ['Force', 'force'] }],
    ['find-the-words', { wordList: ['force'], image: { path: 'invented.png' } }],
    ['find-the-words', { wordList: ['force'], options: [{ text: 'Unrelated' }] }],
    ['advanced-blanks', { textWithBlanks: 'No markers.', correctAnswers: ['0'] }],
    ['advanced-blanks', { textWithBlanks: '___ and ___', correctAnswers: ['0'] }],
    ['advanced-blanks', { textWithBlanks: '___', correctAnswers: ['0'], blankOptions: [['100']] }],
    ['advanced-blanks', { textWithBlanks: '___', correctAnswers: ['Sun'], blankOptions: [['Sun', 'sun']] }],
    ['advanced-blanks', { textWithBlanks: '___', correctAnswers: ['café'], blankOptions: [['café', 'cafe\u0301']] }],
    ['advanced-blanks', { textWithBlanks: '___', correctAnswers: ['m/s'] }],
    ['advanced-blanks', { textWithBlanks: '!!highlight!! ___', correctAnswers: ['0'] }],
    ['flashcards', { cards: [{ question: 'Question', answer: '' }] }],
    ['flashcards', { cards: [{ question: 'Question', answer: 'Answer', image: 'invented.png' }] }],
    ['flashcards', { cards: [{ question: '<img src=x>', answer: 'Answer' }] }]
  ])('rejects malformed/media-bearing %s content before persistence', (type, content) => {
    expect(() => normalizeTextActivityContent(type, content)).toThrow();
    expect(() => questionAuthoringStrategies.resolve(type).validateNormalize({ questionType: type,
      responseContent: JSON.stringify({ ...fixtures[type], content }) })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
  });

  test('schema save validation rejects marker/key mismatch and derives key after edits', async () => {
    const invalid = doc('advanced-blanks', { ...fixtures['advanced-blanks'], content: { textWithBlanks: '___ and ___', correctAnswers: ['0'] } });
    await expect(invalid.validate()).rejects.toThrow('one correct answer per');
    const model = doc('flashcards');
    await model.validate();
    model.content.cards[0].answer = 'The Sun';
    model.correctAnswer = ['stale'];
    await model.validate();
    expect(model.correctAnswer).toEqual(['The Sun', 'm/s']);
  });
});
