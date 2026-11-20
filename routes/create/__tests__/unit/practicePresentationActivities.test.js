import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import AdmZip from 'adm-zip';
import { describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { PRACTICE_PRESENTATION_DEFINITIONS as definitions, PRACTICE_PRESENTATION_TYPES, normalizePracticePresentationContent,
  practicePresentationContentSchema, practicePresentationQuestionSchema, isNonGradedPracticePresentation } from '../../services/practicePresentationContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { convertQuestionToH5P, buildNativeH5PDocument, createH5PPackage } from '../../services/h5pExportService.js';
import { projectNativePracticePresentation } from '../../services/h5pTypeAdapters/practicePresentationAdapters.js';
import { generateStudioActivity, validateStudioQuestionPlan, proposeStudioQuestionPlan } from '../../services/h5pStudioAIService.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters, studioMediaPaths } from '../../services/h5pStudioSemantics.js';
import { authoringActivityCapabilities } from '../../services/authoring/authoringActivityCapabilities.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import llmService from '../../services/llmService.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';

const fixture = type => ({ _id: '507f1f77bcf86cd799439014', type, questionText: 'Use the course-grounded learning activity.',
  content: structuredClone(definitions[type].sample), explanation: 'Supports the source-taught skill and content.' });
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;

describe('bounded mathematics practice and course presentations', () => {
  test.each(PRACTICE_PRESENTATION_TYPES)('%s preserves AI parsing, storage, source metadata and official native conversion', async type => {
    const { _id, type: ignored, ...input } = fixture(type), strategy = questionAuthoringStrategies.resolve(type);
    expect(strategy.prompt()).toContain(definitions[type].review);
    const parsed = strategy.validateNormalize({ responseContent: JSON.stringify(input), questionType: type });
    const model = new Question({ ...parsed, type, correctAnswer: 'stale', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy',
      generationMetadata: { sourceReferences: [{ materialId: '507f1f77bcf86cd799439013', materialName: 'Synthetic mathematics.txt', sourceFile: 'Synthetic mathematics.txt',
        chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Teach addition, then describe the process.', relevanceScore: 0.91, section: 'Practice', sectionId: 'practice' }] } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(input.content); expect(restored.correctAnswer).toBeNull();
    expect(restored.toJSON().generationMetadata.sourceReferences[0]).toMatchObject({ materialName: 'Synthetic mathematics.txt', sourceFile: 'Synthetic mathematics.txt',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Teach addition, then describe the process.', relevanceScore: 0.91, section: 'Practice', sectionId: 'practice' });
    const native = convertQuestionToH5P(restored);
    expect(native.library).toBe(definitions[type].library); expect(studioMediaPaths(native.params)).toEqual([]);
    expect(normalizePracticePresentationContent(type, projectNativePracticePresentation(type, native.params))).toEqual(input.content);
    expect(normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries)).toEqual(expect.any(Object));
    expect(getH5PTypeAdapter(type).containers).toEqual(definitions[type].containers);
    expect(isNonGradedPracticePresentation(type)).toBe(type === 'course-presentation');
    expect(blueprintTypeConstraints({ targetFormat: 'standalone', approach: definitions[type].purpose }).types).toContain(type);
  });
  test.each(['H5P.ArithmeticQuiz 1.1', 'H5P.CoursePresentation 1.26', 'H5P.CoursePresentation 1.27'])('%s compact native generation preserves its exact library and source template settings', async library => {
    const type = library.startsWith('H5P.Arithmetic') ? 'arithmetic-quiz' : 'course-presentation';
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: definitions[type].label, params: definitions[type].sample }), model: 'fixture' }));
    const installed = getStudioCatalog();
    // Studio normally displays its latest 1.27. The same strategy supports an
    // explicitly supplied installed 1.26 catalog and saved 1.26 templates.
    const catalog = library === 'H5P.CoursePresentation 1.26' ? { ...installed, types: [...installed.types,
      { ...installed.types.find(type => type.machineName === 'H5P.CoursePresentation'), library }] } : installed;
    const generated = await generateStudioActivity({ library, instructions: 'Use only the selected course evidence.', complete, catalog });
    expect(complete).toHaveBeenCalledTimes(1); expect(generated.document.library).toBe(library);
    expect(generated.provenance.strategyId).toBe(`${type}-native-practice-presentation-v1`);
    const saved = generated.document.parameters;
    if (type === 'arithmetic-quiz') { saved.UI.startButton = 'Begin practice'; saved.equationType = 'basic'; }
    else { saved.presentation.slides[0].elements[0].x = 8; saved.l10n.slide = 'Reading slide'; saved.override.enablePrintButton = true; }
    const template = { library, params: { params: structuredClone(saved) } }, before = structuredClone(template);
    // Selecting the latest Studio minor must retain an older saved template minor.
    const edited = await generateStudioActivity({ library: type === 'course-presentation' ? 'H5P.CoursePresentation 1.27' : library,
      instructions: 'Preserve all unrequested text and settings.', template, templateContentId: 'owned-text-template',
      complete: async () => ({ content: JSON.stringify({ title: 'Preserved activity', params: saved }) }) });
    expect(edited.document.library).toBe(library); expect(template).toEqual(before);
    expect(withoutIds(edited.document.parameters)).toEqual(withoutIds(saved));
  });
  test.each(PRACTICE_PRESENTATION_TYPES)('%s packages correct installed versions and rejects unsupported containers', async type => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-practice-presentation-'));
    try {
      const formats = type === 'arithmetic-quiz' ? ['standalone'] : ['standalone', 'column', 'interactive-book'];
      for (const format of formats) {
        const quiz = { name: 'Synthetic QA', questions: [fixture(type)], settings: { targetFormat: format } }, document = await buildNativeH5PDocument(quiz);
        expect(document.library).toBe(format === 'standalone' ? definitions[type].library : format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11');
        const target = path.join(directory, `${format}.h5p`); await createH5PPackage(quiz, target, { document });
        const archive = new AdmZip(target); expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
        for (const dependency of document.metadata.preloadedDependencies) {
          const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`, descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
          for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
        }
        if (type === 'course-presentation') {
          expect(archive.getEntry('H5P.AdvancedText-1.1/library.json')).not.toBeNull();
          expect(archive.getEntry('H5P.CoursePresentation-1.26/library.json')).not.toBeNull();
          expect(archive.getEntry('H5P.CoursePresentation-1.27/library.json')).toBeNull();
        }
      }
      for (const format of ['question-set', ...(type === 'arithmetic-quiz' ? ['column', 'interactive-book'] : [])])
        await expect(buildNativeH5PDocument({ questions: [fixture(type)], settings: { targetFormat: format } })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  test.each(['addition', 'subtraction', 'multiplication', 'division'])('native %s really generates scored examples rather than authored source questions', async operation => {
    const context = vm.createContext({ H5P: { ArithmeticQuiz: { ArithmeticType: { ADDITION: 'addition', SUBTRACTION: 'subtraction', MULTIPLICATION: 'multiplication', DIVISION: 'division' } },
      shuffleArray: values => values } });
    vm.runInContext(await fs.readFile(new URL('../../h5p-libs/H5P.ArithmeticQuiz-1.1/js/qa-generator.js', import.meta.url), 'utf8'), context);
    const questions = new context.H5P.ArithmeticQuiz.ArithmeticGenerator(operation, 100).get();
    expect(questions).toHaveLength(['multiplication', 'division'].includes(operation) ? 81 : 100);
    for (const question of questions) {
      expect(question.correct).toBe(operation === 'addition' ? question.x + question.y : operation === 'subtraction' ? question.x - question.y : operation === 'multiplication' ? question.x * question.y : question.x / question.y);
      expect(question.alternatives).toContain(question.correct); expect(new Set(question.alternatives).size).toBe(6);
    }
  });
  test.each(['basic', 'intermediate', 'advanced'])('linear-equation %s settings preserve active fractions and do not fabricate fixed keys', level => {
    const content = { ...definitions['arithmetic-quiz'].sample, quizType: 'linearEquation', equationType: level, useFractions: true, maxQuestions: 2 };
    const params = convertQuestionToH5P({ type: 'arithmetic-quiz', content }).params;
    expect(projectNativePracticePresentation('arithmetic-quiz', params)).toEqual(content); expect(params).not.toHaveProperty('questions');
  });
  test.each([
    { maxQuestions: 1 }, { maxQuestions: 101 }, { maxQuestions: 2.5 }, { maxQuestions: '2' }, { useFractions: 'false' }, { useFractions: true },
    { quizType: 'addition' }, { arithmeticType: 'mixed' }, { equationType: 'expert' }, { maxNumber: 50 }, { numQuestions: 4 },
    { questions: [{ equation: '1+1', answer: 2 }] }, { intro: '<b>Practice</b>' }, { intro: '\uD800' }
  ])('rejects unsupported/coerced/legacy authoring settings %j', update => {
    expect(() => normalizePracticePresentationContent('arithmetic-quiz', { ...definitions['arithmetic-quiz'].sample, ...update })).toThrow();
  });
  test('legacy read/export preserves the operation/count without pretending maxNumber customized native operands', () => {
    const params = convertQuestionToH5P({ type: 'arithmetic-quiz', content: { quizType: 'division', numQuestions: 7, maxNumber: 50 } }).params;
    expect(params).toMatchObject({ quizType: 'arithmetic', arithmeticType: 'division', maxQuestions: 7, useFractions: false });
    expect(params).not.toHaveProperty('maxNumber');
    expect(() => convertQuestionToH5P({ type: 'arithmetic-quiz', content: { quizType: 'division', numQuestions: 7, maxQuestions: 8 } })).toThrow();
    expect(() => normalizePracticePresentationContent('arithmetic-quiz', { quizType: 'division', numQuestions: 7 })).toThrow();
  });
  test('actual historical Question JSON and subsequent storage canonicalize settings and derive a null fixed key', async () => {
    const saved = Question.hydrate({ type: 'arithmetic-quiz', content: { quizType: 'subtraction', numQuestions: 6, maxNumber: 999 }, correctAnswer: 'old-unused-key',
      questionText: 'Practice subtraction.', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy' });
    expect(saved.toJSON()).toMatchObject({ content: { intro: '', quizType: 'arithmetic', arithmeticType: 'subtraction', equationType: 'intermediate', useFractions: false, maxQuestions: 6 }, correctAnswer: null });
    await saved.validate(); expect(saved.toJSON().correctAnswer).toBeNull(); expect(saved.toJSON().content).not.toHaveProperty('maxNumber');
    expect(convertQuestionToH5P(saved).params).toMatchObject({ arithmeticType: 'subtraction', maxQuestions: 6 });
    const newlyAuthored = new Question({ type: 'arithmetic-quiz', content: { quizType: 'subtraction', numQuestions: 6, maxNumber: 999 },
      questionText: 'Practice.', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy' });
    await expect(newlyAuthored.validate()).rejects.toThrow('content');
  });
  test('pure-text slides preserve escaped titles, newlines, Unicode and distinct titles', () => {
    const content = { slides: [{ title: 'Reading & reflection', text: 'Café\n课程🧠' }] }, params = convertQuestionToH5P({ type: 'course-presentation', content }).params;
    expect(projectNativePracticePresentation('course-presentation', params)).toEqual(content);
    expect(params.presentation.slides[0].elements[0].action.library).toBe('H5P.AdvancedText 1.1');
    expect(params.override).toMatchObject({ activeSurface: false, hideSummarySlide: true });
    expect(() => normalizePracticePresentationContent('course-presentation', { slides: [{ title: 'Café', text: 'A' }, { title: 'CAFE\u0301', text: 'B' }] })).toThrow();
    expect(() => normalizePracticePresentationContent('course-presentation', { slides: [{ title: 'A', text: 'https://example.test' }] })).toThrow();
  });
  test.each(PRACTICE_PRESENTATION_TYPES)('%s Question schema refuses non-plain task/explanation content without relying on its HTTP controller', async type => {
    for (const update of [{ questionText: '<img src="invented.png">' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
      { explanation: '<audio src="invented.mp3">' }, { explanation: 'Read https://example.test' }, { explanation: '\uD800' }, { explanation: 'x'.repeat(5001) }]) {
      const model = new Question({ ...fixture(type), ...update, quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy' });
      await expect(model.validate()).rejects.toThrow('content');
    }
  });
  test('bounded schema and full prompts retain exact source/instructor context with correct grading distinction', async () => {
    expect(practicePresentationContentSchema('arithmetic-quiz').properties.maxQuestions).toEqual({ type: 'integer', minimum: 2, maximum: 100 });
    expect(practicePresentationContentSchema('course-presentation').properties.slides).toMatchObject({ minItems: 1, maxItems: 8 });
    for (const type of PRACTICE_PRESENTATION_TYPES) {
      const strategy = questionAuthoringStrategies.resolve(type), prompt = await strategy.buildPrompt({ learningObjective: 'Source-taught goal', contentText: 'EXACT SOURCE MARKER',
        previousQuestionsText: 'PRIOR HISTORY MARKER', customPrompt: 'EXACT REQUEST MARKER', instructorPrompt: 'COURSE OVERRIDE MARKER' });
      for (const marker of ['Source-taught goal', 'EXACT SOURCE MARKER', 'PRIOR HISTORY MARKER', 'EXACT REQUEST MARKER', 'COURSE OVERRIDE MARKER']) expect(prompt).toContain(marker);
      expect(prompt).not.toContain('effectively assesses');
      expect(() => strategy.validateNormalize({ responseContent: JSON.stringify({ questionText: 'Task', content: definitions[type].sample, explanation: 'Grounded.', correctAnswer: [2] }) })).toThrow();
    }
    expect(isNonGradedPracticePresentation('arithmetic-quiz')).toBe(false); expect(isNonGradedPracticePresentation('chart')).toBe(false);
  });
  test.each(PRACTICE_PRESENTATION_TYPES)('%s actual production expert prompt retains prior stem, type, explanation and source markers', async type => {
    const prompt = await llmService.buildExpertPrompt('Grounded learning goal.', type, [{ content: 'EXACT EVIDENCE MARKER', source: 'Synthetic source.pdf', score: 0.9 }],
      'easy', 'Mathematics course', [{ type: 'multiple-choice', questionText: 'PRIOR STEM MARKER', explanation: 'PRIOR EXPLANATION MARKER' }], 'REQUEST MARKER', 'single', 2, 2, 'OVERRIDE MARKER');
    for (const marker of ['Grounded learning goal.', 'Synthetic source.pdf', 'EXACT EVIDENCE MARKER', '[multiple-choice] PRIOR STEM MARKER', 'PRIOR EXPLANATION MARKER', 'REQUEST MARKER', 'OVERRIDE MARKER']) expect(prompt).toContain(marker);
    expect(prompt).not.toContain('effectively assesses');
  });
  test.each(PRACTICE_PRESENTATION_TYPES)('%s production prompt defines the complete outer response and parser refuses flat or incomplete drafts', async type => {
    const prompt = await llmService.buildExpertPrompt('Grounded learning goal.', type, [{ content: 'Selected source facts.' }], 'easy', 'Course', [], 'Preserve the requested content.');
    const emittedSchema = JSON.parse(prompt.split('FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):\n')[1].split('\n')[0]);
    expect(emittedSchema).toEqual(practicePresentationQuestionSchema(type));
    expect(emittedSchema.required).toEqual(['questionText', 'content', 'explanation']);
    expect(emittedSchema.additionalProperties).toBe(false);
    expect(emittedSchema.properties.content).toEqual(practicePresentationContentSchema(type));
    expect(prompt).toContain('Do not flatten content fields into the response root.');
    expect(prompt).toContain('Do not return a bare content object or a Studio params wrapper.');
    const strategy = questionAuthoringStrategies.resolve(type), content = definitions[type].sample;
    for (const flatOrIncomplete of [content, { params: content }, { content }, { questionText: 'Task', content }, { content, explanation: 'Grounded.' }])
      expect(() => strategy.validateNormalize({ responseContent: JSON.stringify(flatOrIncomplete), questionType: type })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    expect(strategy.validateNormalize({ responseContent: JSON.stringify({ questionText: 'Grounded task', content, explanation: 'Grounded explanation.' }), questionType: type }))
      .toMatchObject({ questionText: 'Grounded task', content, explanation: 'Grounded explanation.', correctAnswer: null });
  });
  test.each(['arithmetic-quiz', 'H5P.ArithmeticQuiz 1.1', 'H5P.CoursePresentation 1.27'])('%s semantic review receives its exact grading contract and still rejects unsupported source claims', async questionType => {
    const type = questionType.includes('CoursePresentation') ? 'course-presentation' : 'arithmetic-quiz';
    const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
      followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
    const complete = jest.fn(async () => ({ content: JSON.stringify(verdict) }));
    await reviewQuestionSemantics({ ...fixture(type), correctAnswer: null }, { questionType, relevantContent: [{ content: 'Teach addition and read the supplied process.' }], complete });
    expect(complete.mock.calls[0][0].prompt).toContain(definitions[type].review);
    await expect(reviewQuestionSemantics(fixture(type), { questionType, complete: async () => ({ content: JSON.stringify({ ...verdict, evidenceIsSufficient: false, issues: ['The selected skill/content is unsupported.'] }) }) }))
      .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
  });
  test('latest Studio alias and pinned normal presentation stay discoverable with actual container minor allowlists', async () => {
    expect(authoringActivityCapabilities.resolve({ questionType: 'course-presentation', container: 'column' })).toMatchObject({ available: true, library: 'H5P.CoursePresentation 1.26' });
    expect(authoringActivityCapabilities.resolve({ library: 'H5P.CoursePresentation 1.27' })).toMatchObject({ available: true,
      questionTypes: [{ questionType: 'course-presentation' }] });
    for (const [parent, child] of [['H5P.Column 1.18', 'H5P.CoursePresentation 1.26'], ['H5P.Column 1.20', 'H5P.CoursePresentation 1.27'], ['H5P.InteractiveBook 1.11', 'H5P.CoursePresentation 1.26']])
      expect(validateStudioQuestionPlan(parent, [{ questionType: 'course-presentation', count: 1 }])[0].library).toBe(child);
    expect(() => validateStudioQuestionPlan('H5P.Column 1.20', [{ questionType: 'arithmetic-quiz', count: 1 }])).toThrow();
    const complete = jest.fn(async () => ({ content: JSON.stringify({ rows: [{ questionType: 'course-presentation', count: 1 }], unsupportedReason: '' }) }));
    const planned = await proposeStudioQuestionPlan({ library: 'H5P.Column 1.20', kind: 'same-type', preferredQuestionType: 'course-presentation', instructions: 'Create one source-grounded presentation.', complete });
    expect(planned[0].questionType).toBe('course-presentation');
  });
  test('latest native presentation cannot conceal a missing pinned normal library or reading dependency', () => {
    const installed = getStudioCatalog(), libraries = new Map(installed.libraries);
    libraries.delete('H5P.CoursePresentation 1.26');
    expect(authoringActivityCapabilities.resolve({ questionType: 'course-presentation', container: 'column', catalog: { ...installed, libraries } }))
      .toMatchObject({ available: false, reason: expect.stringContaining('Missing installed dependency: H5P.CoursePresentation 1.26') });
    expect(() => validateStudioQuestionPlan('H5P.Column 1.18', [{ questionType: 'course-presentation', count: 1 }], { ...installed, libraries })).toThrow();
    libraries.delete('H5P.AdvancedText 1.1');
    expect(() => studioAuthoringStrategies.resolve('H5P.CoursePresentation 1.27').buildContract({ library: 'H5P.CoursePresentation 1.27', libraries }))
      .toThrow('required installed reading component');
  });
  test('native template boundary rejects media and assessment children before invoking a model', async () => {
    const params = convertQuestionToH5P(fixture('course-presentation')).params, strategy = studioAuthoringStrategies.resolve('H5P.CoursePresentation 1.27');
    params.presentation.slides[0].elements[0].action = { library: 'H5P.MultiChoice 1.16', params: { question: 'Choose.' } };
    expect(() => strategy.buildContract({ library: 'H5P.CoursePresentation 1.27', libraries: getStudioCatalog().libraries, template: {}, templateParameters: params, trustedMedia: new Map() })).toThrow('AdvancedText');
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: 'H5P.CoursePresentation 1.27', instructions: 'Preserve source-grounded text.', template: { library: 'H5P.CoursePresentation 1.27', params: { params } }, complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
    expect(complete).not.toHaveBeenCalled();
  });
});
