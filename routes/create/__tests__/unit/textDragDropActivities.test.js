import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { TEXT_DRAG_DROP_TYPE as type, TEXT_DRAG_DROP_DEFINITION as definition, deriveTextDragDropAnswer, textDragDropQuestionSchema } from '../../services/textDragDropContracts.js';
import { TEXT_LESSON_DEFINITIONS } from '../../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_DEFINITIONS } from '../../services/speechActivityContracts.js';
import { DATA_ACTIVITY_DEFINITIONS } from '../../services/dataActivityContracts.js';
import { PRACTICE_PRESENTATION_DEFINITIONS } from '../../services/practicePresentationContracts.js';
import { AUDIO_RECORDER_TYPE, AUDIO_RECORDER_DEFINITION } from '../../services/audioRecorderContracts.js';
import { TEXT_ACTIVITY_QUESTION_TYPES, normalizeTextActivityContent, deriveTextActivityCorrectAnswer } from '../../services/textActivityQuestionStrategy.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { buildNativeH5PDocument, buildIBChapter, convertQuestionToH5P, createH5PPackage, generateH5PQuestionSet } from '../../services/h5pExportService.js';
import { projectNativeTextDragDrop } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { generateStudioActivity, validateStudioQuestionPlan } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters, studioMediaPaths, validateStudioMediaTemplate } from '../../services/h5pStudioSemantics.js';
import { authoringActivityCapabilities } from '../../services/authoring/authoringActivityCapabilities.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import llmService from '../../services/llmService.js';

const fixture = () => ({ _id: '507f1f77bcf86cd799439014', type, questionText: 'Match each instrument to its course-reported function.',
  content: structuredClone(definition.sample), explanation: 'The source identifies each instrument and its measured quantity.' });
const model = data => new Question({ ...data, quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy' });
const otherSamples = {
  'find-the-words': { wordList: ['force', 'motion'] },
  'advanced-blanks': { textWithBlanks: 'Water freezes at ___ Celsius.', correctAnswers: ['0'], blankOptions: [['0', '100']] },
  flashcards: { cards: [{ question: 'Closest star to Earth?', answer: 'Sun' }] },
  ...Object.fromEntries([TEXT_LESSON_DEFINITIONS, SPEECH_ACTIVITY_DEFINITIONS, DATA_ACTIVITY_DEFINITIONS, PRACTICE_PRESENTATION_DEFINITIONS]
    .flatMap(definitions => Object.entries(definitions).map(([name, spec]) => [name, spec.sample]))),
  [AUDIO_RECORDER_TYPE]: AUDIO_RECORDER_DEFINITION.sample
};
const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;

describe('Text Drag and Drop shared workflow integration', () => {
  test('the actual normal prompt includes the full response envelope, selected evidence, prior task and explicit constraints', async () => {
    const prompt = await llmService.buildExpertPrompt('Associate instruments and functions.', type,
      [{ content: 'EXACT COURSE EVIDENCE', source: 'Evidence.pdf', score: 0.9 }], 'easy', 'Course',
      [{ type: 'discussion', questionText: 'PRIOR TASK', explanation: 'PRIOR EXPLANATION' }], 'USER MARKER', 'single', 2, 2, 'OVERRIDE MARKER');
    for (const marker of ['EXACT COURSE EVIDENCE', 'Evidence.pdf', '[discussion] PRIOR TASK', 'PRIOR EXPLANATION', 'USER MARKER', 'OVERRIDE MARKER']) expect(prompt).toContain(marker);
    expect(JSON.parse(prompt.split('FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):\n')[1].split('\n')[0])).toEqual(textDragDropQuestionSchema());
    expect(prompt).toContain('Keep dropPairs nested inside content');
    const { _id, type: ignoredType, ...draft } = fixture();
    expect(questionAuthoringStrategies.resolve(type).validateNormalize({ questionType: type, responseContent: JSON.stringify(draft) }).correctAnswer).toEqual(deriveTextDragDropAnswer(draft.content));
  });
  test('streaming and fallback normal generation use the strict shared strategy and semantic review without inventing a key', async () => {
    const createLLM = llmService.createLLMForConfig, stream = llmService.streamCompletion;
    const { _id, type: ignoredType, ...draft } = fixture();
    llmService.createLLMForConfig = () => ({ sendMessage: async () => ({ content: JSON.stringify(draft), model: 'offline-test', usage: {} }) });
    const complete = jest.fn(async options => ({ content: JSON.stringify(options.jsonSchema?.name === 'question_semantic_review' ? verdict : draft), model: 'offline-test' }));
    llmService.streamCompletion = complete;
    try {
      for (const method of ['generateQuestionStreaming', 'generateQuestion']) {
        const result = await llmService[method]({ learningObjective: null, questionType: type, customPrompt: 'Use exactly the selected source associations.', relevantContent: [{ content: 'Talva measures wind direction. Merin measures temperature.' }],
          llmConfig: { provider: 'ollama', model: 'offline-test', endpoint: 'http://invalid.test' } });
        expect(result.success).toBe(true); expect(result.questionData.content).toEqual(draft.content);
        expect(result.questionData.correctAnswer).toEqual(deriveTextDragDropAnswer(draft.content));
        expect(result.questionData.qualityReview || result.questionData.generationMetadata.qualityReview).toBe('ai-semantic-reviewed');
      }
      expect(complete.mock.calls.some(([options]) => options.jsonSchema?.name === 'question_semantic_review')).toBe(true);
    } finally { llmService.createLLMForConfig = createLLM; llmService.streamCompletion = stream; }
  });
  test('real schema save/hydrate/JSON/conversion derives grouped keys and preserves all app-owned evidence metadata', async () => {
    const input = fixture(), item = model({ ...input, correctAnswer: 'stale UI answer', generationMetadata: { sourceReferences: [{
      materialId: '507f1f77bcf86cd799439013', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf', chunkIndex: 2,
      pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Talva measures wind direction. Merin measures temperature.', relevanceScore: 0.91, section: 'Instruments', sectionId: 'instruments' }] } });
    await item.validate(); const saved = item.toObject(), restored = Question.hydrate(saved); await restored.validate();
    const json = restored.toJSON(); expect(json.content).toEqual(input.content); expect(json.correctAnswer).toEqual(deriveTextDragDropAnswer(input.content));
    expect(json.generationMetadata.sourceReferences[0]).toMatchObject({ materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf', chunkIndex: 2,
      pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Talva measures wind direction. Merin measures temperature.', relevanceScore: 0.91, section: 'Instruments', sectionId: 'instruments' });
    const native = convertQuestionToH5P(restored); expect(native.library).toBe(definition.library);
    expect(projectNativeTextDragDrop(native.params)).toEqual({ question: input.questionText, content: input.content }); expect(studioMediaPaths(native.params)).toEqual([]);
    expect(withoutIds(normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries))).toEqual(withoutIds(native.params));
  });
  test.each(Object.keys(otherSamples))('%s remains compatible after the new schema field is added with default undefined', async otherType => {
    expect(TEXT_ACTIVITY_QUESTION_TYPES).toContain(otherType);
    const item = model({ type: otherType, questionText: 'Use the course-grounded activity.', content: structuredClone(otherSamples[otherType]), correctAnswer: 'stale' });
    expect(item.toObject().content).not.toHaveProperty('dropPairs'); await item.validate();
    const restored = Question.hydrate(item.toObject()); expect(restored.toObject().content).not.toHaveProperty('dropPairs');
    await restored.validate(); const normalized = normalizeTextActivityContent(otherType, otherSamples[otherType]);
    expect(restored.toJSON().content).toEqual(normalized); expect(restored.toJSON().correctAnswer).toEqual(deriveTextActivityCorrectAnswer(otherType, normalized));
  });
  test.each([{ questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
    { explanation: '<audio src=x>' }, { explanation: '\uD800' }, { explanation: 'E'.repeat(5001) },
    { content: { dropPairs: [{ ...definition.sample.dropPairs[0], x: 4 }, definition.sample.dropPairs[1]] } }])('the model independently rejects invalid task/explanation/pair fields %j', async update => {
    await expect(model({ ...fixture(), ...update }).validate()).rejects.toThrow('content');
  });
  test('capabilities expose the new direct strategy and all exact parent allowlist versions', () => {
    const catalog = getStudioCatalog(); expect(catalog.types.find(item => item.machineName === 'H5P.DragQuestion')).toMatchObject({ library: 'H5P.DragQuestion 1.15', mode: 'generate', category: 'Questions & text activities' });
    expect(catalog.types.filter(item => item.mode === 'generate')).toHaveLength(38);
    expect(catalog.types.filter(item => item.mode === 'template')).toHaveLength(13);
    expect(getH5PTypeAdapter(type)).toMatchObject({ mainLibrary: definition.library, nativeLibraryAliases: ['H5P.DragQuestion 1.15'], aiEnabled: true, containers: definition.containers });
    expect(authoringActivityCapabilities.resolve({ library: 'H5P.DragQuestion 1.15' })).toMatchObject({ available: true, mode: 'generate', needsTemplate: false, strategyId: 'drag-and-drop-native-text-v1' });
    for (const format of definition.containers) { expect(authoringActivityCapabilities.resolve({ questionType: type, container: format }).available).toBe(true);
      expect(blueprintTypeConstraints({ targetFormat: format, approach: 'gamify' }).types).toContain(type); }
    for (const [parent, child] of [['H5P.Column 1.18', 'H5P.DragQuestion 1.14'], ['H5P.Column 1.20', 'H5P.DragQuestion 1.15'],
      ['H5P.QuestionSet 1.20', 'H5P.DragQuestion 1.14'], ['H5P.QuestionSet 1.21', 'H5P.DragQuestion 1.15'], ['H5P.InteractiveBook 1.11', 'H5P.DragQuestion 1.14']])
      expect(validateStudioQuestionPlan(parent, [{ questionType: type, count: 1 }])[0].library).toBe(child);
  });
  test('a saved native text template may retain absent optional feedback and empty background without fabricated explanation or media', async () => {
    const library = 'H5P.DragQuestion 1.15', native = convertQuestionToH5P(fixture()).params;
    native.question.settings.background = {};
    for (const zone of native.question.task.dropZones) { delete zone.tipsAndFeedback.feedbackOnCorrect; delete zone.tipsAndFeedback.feedbackOnIncorrect; }
    const template = { library, params: { params: structuredClone(native) } }, before = structuredClone(template);
    const result = await generateStudioActivity({ library, template, instructions: 'Preserve the existing task and only change its title.',
      complete: async () => ({ content: JSON.stringify({ title: 'Preserved source task', params: native }) }) });
    expect(template).toEqual(before); expect(result.document.parameters.question.settings).not.toHaveProperty('background');
    expect(projectNativeTextDragDrop(result.document.parameters, { allowMissingExplanation: true }).content.dropPairs.map(pair => pair.explanation)).toEqual(['', '']);
    expect(JSON.stringify(result.document.parameters)).not.toContain('Unconfigured feedback');
    expect(validateStudioMediaTemplate(library, native, getStudioCatalog())).toEqual(native);
  });
  test('the editor still validates actual Drag media file settings and the AI still rejects unowned media on the fresh lane', async () => {
    const library = 'H5P.DragQuestion 1.15', params = convertQuestionToH5P(fixture()).params;
    params.question.settings.background = { path: 'images/synthetic-owned.png', mime: 'image/png', width: 840, height: 400 };
    expect(validateStudioMediaTemplate(library, params, getStudioCatalog())).toEqual(params);
    expect(() => validateStudioMediaTemplate(library, { ...params, question: { ...params.question, settings: { ...params.question.settings, background: { mime: 'image/png' } } } }, getStudioCatalog())).toThrow('saved template');
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid fresh media', params }) }));
    await expect(generateStudioActivity({ library, instructions: 'Create a text-only task from the source.', complete })).rejects.toMatchObject({ code: 'H5P_AI_INVALID' });
  });
  test.each([type, 'H5P.DragQuestion 1.15'])('%s semantic review enforces source-grounded associations and action-relative feedback', async questionType => {
    const complete = jest.fn(async () => ({ content: JSON.stringify(verdict) }));
    await reviewQuestionSemantics(fixture(), { questionType, relevantContent: [{ content: 'Talva measures wind direction. Merin measures temperature.' }], complete });
    const prompt = complete.mock.calls[0][0].prompt; expect(prompt).toContain(definition.review);
    expect(prompt).toContain('separate media-template lane');
    await expect(reviewQuestionSemantics(fixture(), { questionType, complete: async () => ({ content: JSON.stringify({ ...verdict, answerIsCorrect: false, issues: ['The association contradicts the selected source.'] }) }) })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
  });
  test('standalone, Column, Book and Question Set export exact native text associations and complete runtime assets', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-text-drag-drop-'));
    try {
      for (const format of ['standalone', 'column', 'interactive-book', 'question-set']) {
        const quiz = { name: 'Text association QA', questions: [fixture()], settings: { targetFormat: format } }, document = await buildNativeH5PDocument(quiz);
        expect(document.library).toBe({ standalone: definition.library, column: 'H5P.Column 1.18', 'interactive-book': 'H5P.InteractiveBook 1.11', 'question-set': 'H5P.QuestionSet 1.20' }[format]);
        const filename = path.join(directory, `${format}.h5p`); await createH5PPackage(quiz, filename, { document }); const archive = new AdmZip(filename);
        expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
        const nested = format === 'standalone' ? document.parameters : format === 'column' ? document.parameters.content[0].content.params
          : format === 'question-set' ? document.parameters.questions[0].params : document.parameters.chapters[0].params.content[0].content.params;
        expect(projectNativeTextDragDrop(nested)).toEqual({ question: fixture().questionText, content: definition.sample });
        expect(studioMediaPaths(document.parameters)).toEqual([]);
        for (const dependency of document.metadata.preloadedDependencies) {
          const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`, descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
          for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
        }
        expect(archive.getEntry('H5P.DragQuestion-1.14/h5p-drag-question.js')).not.toBeNull();
        expect(archive.getEntry('H5P.AdvancedText-1.1/text.js')).not.toBeNull();
        expect(archive.getEntries().filter(entry => entry.entryName.startsWith('content/') && /\.(?:png|jpg|wav|mp3|webm)$/i.test(entry.entryName))).toEqual([]);
      }
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  test('Question Set preserves multiple Drag tasks and nested Book quiz chapters rather than dropping them', () => {
    const first = fixture(), second = { ...fixture(), _id: '507f1f77bcf86cd799439015', questionText: 'Repeat the course association challenge.' };
    const set = generateH5PQuestionSet([first, second]); expect(set.questions).toHaveLength(2);
    set.questions.forEach((item, index) => { expect(item.library).toBe(definition.library);
      expect(projectNativeTextDragDrop(item.params)).toEqual({ question: [first, second][index].questionText, content: definition.sample }); });
    const chapter = buildIBChapter({ title: 'Association check', questionIds: [first._id, second._id], containerType: 'question-set' }, [first, second], {});
    expect(chapter.library).toBe('H5P.Column 1.18'); expect(chapter.params.content[0].content.library).toBe('H5P.QuestionSet 1.20');
    expect(chapter.params.content[0].content.params.questions.map(item => item.library)).toEqual([definition.library, definition.library]);
  });
});
