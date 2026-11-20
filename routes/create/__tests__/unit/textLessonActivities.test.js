import { describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import Question from '../../models/Question.js';
import { TEXT_LESSON_TYPES, TEXT_LESSON_DEFINITIONS, normalizeTextLessonContent, isNonGradedTextLesson } from '../../services/textLessonContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { deriveTextActivityCorrectAnswer, normalizeTextActivityContent } from '../../services/textActivityQuestionStrategy.js';
import { convertQuestionToH5P, buildNativeH5PDocument, createH5PPackage } from '../../services/h5pExportService.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { StudioAuthoringStrategyRegistry, studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { studioMediaPaths, normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import { renderLegacyH5PPreview } from '../../services/h5pLegacyPreviewService.js';
import { getNeededLibraries } from '../../config/h5pLibraryRegistry.js';
import { textLessonContentSchema } from '../../services/textLessonContracts.js';

const question = type => ({ type, questionText: 'A source-grounded teaching activity.', content: structuredClone(TEXT_LESSON_DEFINITIONS[type].sample), explanation: 'Explain the educational purpose using selected evidence.' });
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;

describe('all text-only Studio additions in the course and native AI pipelines', () => {
  test.each(TEXT_LESSON_TYPES)('%s has a complete strict contract, real native converter and persistent grading policy', async type => {
    const spec = TEXT_LESSON_DEFINITIONS[type], strategy = questionAuthoringStrategies.resolve(type);
    const { type: _type, ...raw } = question(type);
    const draft = strategy.validateNormalize({ responseContent: JSON.stringify(raw), questionType: type });
    expect(strategy.id).toBe(`${type}-text-v1`);
    expect(strategy.prompt({ questionType: type })).toContain(spec.review);
    expect(getH5PTypeAdapter(type).semanticReviewGuidance).toBe(spec.review);
    expect(getH5PTypeAdapter(type).containers).toEqual(['standalone', 'mixed-activity']);
    const model = new Question({ ...draft, type, difficulty: 'easy', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', correctAnswer: 'stale independent key' });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(normalizeTextLessonContent(type, spec.sample));
    expect(restored.correctAnswer).toEqual(deriveTextActivityCorrectAnswer(type, draft.content));
    if (isNonGradedTextLesson(type)) expect(restored.correctAnswer).toBeNull();
    else expect(restored.correctAnswer).toEqual(['Supported claim']);
    const native = convertQuestionToH5P(restored);
    expect(native.library).toBe(spec.library);
    expect(() => normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries)).not.toThrow();
    expect(studioMediaPaths(native.params)).toEqual([]);
    for (const targetFormat of ['column', 'interactive-book', 'question-set']) {
      await expect(buildNativeH5PDocument({ questions: [question(type)], settings: { targetFormat } })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    }
    expect(blueprintTypeConstraints({ targetFormat: 'standalone', approach: spec.purpose }).types).toContain(type);
  });

  test.each(TEXT_LESSON_TYPES)('%s native AI prepares compact output into official, media-free H5P parameters', async type => {
    const spec = TEXT_LESSON_DEFINITIONS[type];
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Teaching activity', params: spec.sample }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: spec.library, instructions: 'Create a source-grounded text activity.', complete });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(result.document.library).toBe(spec.library);
    expect(studioMediaPaths(result.document.parameters)).toEqual([]);
    expect(result.provenance.attempts).toBe(1);
    expect(result.provenance.strategyId).toBe(`${type}-native-text-v1`);
    expect(complete.mock.calls[0][0].prompt).toContain('compact text activity fields');
    expect(() => normalizeStudioParameters(spec.library, result.document.parameters, getStudioCatalog().libraries)).not.toThrow();
  });

  test.each(TEXT_LESSON_TYPES)('%s template edit keeps its accepted source, layout and association fields intact', async type => {
    const spec = TEXT_LESSON_DEFINITIONS[type];
    const saved = convertQuestionToH5P(question(type));
    const template = { library: spec.library, params: { params: structuredClone(saved.params) } };
    const sourceSnapshot = structuredClone(template);
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'New independent copy', params: saved.params }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: spec.library, instructions: 'Keep all existing text and layout in an independent copy.', template, templateContentId: 'owned-text-template', complete });
    expect(template).toEqual(sourceSnapshot);
    expect(withoutIds(result.document.parameters)).toEqual(withoutIds(saved.params));
    expect(complete.mock.calls[0][0].jsonSchema).toBeNull();
  });

  test.each(TEXT_LESSON_TYPES)('%s standalone archive preserves parameters and all declared assets', async type => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'create-text-lesson-'));
    try {
      const quiz = { name: 'Text lesson QA', questions: [question(type)], settings: { targetFormat: 'standalone' } };
      const document = await buildNativeH5PDocument(quiz);
      const output = path.join(temp, 'lesson.h5p'); await createH5PPackage(quiz, output, { document });
      const archive = new AdmZip(output);
      expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
      for (const dependency of document.metadata.preloadedDependencies) {
        const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
        const descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
        for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
      }
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
  });

  test('preparation is optional and old strategy objects retain identity behavior', () => {
    const registry = new StudioAuthoringStrategyRegistry({ id: 'old', buildContract: () => ({}), validateRequest() {}, postValidate() {} });
    const parameters = { oldField: 'preserved' };
    expect(registry.resolve('H5P.Unknown 1.0').prepareParameters({ parameters })).toBe(parameters);
    expect(() => registry.register('H5P.Bad', { id: 'bad', prepareParameters: true })).toThrow();
  });

  test('QR payload remains exact plain text rather than HTML entity text', () => {
    const native = convertQuestionToH5P({ type: 'kewar-code', questionText: 'Scan the reminder.', content: { encodedText: 'Remember energy & matter.' } });
    expect(native.params.text).toBe('Remember energy & matter.');
    expect(native.params.codeType).toBe('text');
  });
  test('normal QR authoring preserves Chinese text and rejects oversize multibyte payloads', async () => {
    const content = { encodedText: '学'.repeat(400) };
    const raw = { questionText: 'Read the course recap.', content, explanation: 'A course-derived recap.' };
    const normalized = questionAuthoringStrategies.resolve('kewar-code').validateNormalize({ responseContent: JSON.stringify(raw) });
    const stored = new Question({ ...normalized, type: 'kewar-code', difficulty: 'easy', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012' });
    await stored.validate();
    expect(stored.toJSON().content).toEqual(content);
    expect(convertQuestionToH5P(stored).params.text).toBe(content.encodedText);
    expect(() => normalizeTextLessonContent('kewar-code', { encodedText: '学'.repeat(401) })).toThrow('UTF-8 bytes');
    expect(() => normalizeTextLessonContent('kewar-code', { encodedText: '🧠'.repeat(301) })).toThrow('UTF-8 bytes');
    expect(() => normalizeTextLessonContent('kewar-code', { encodedText: 'Course recap \ud800' })).toThrow('well-formed Unicode');
  });
  test('native QR authoring and template validation share the UTF-8 byte budget', async () => {
    const spec = TEXT_LESSON_DEFINITIONS['kewar-code'];
    const text = '学'.repeat(400);
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: '课程复习', params: { encodedText: text } }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: spec.library, instructions: 'Preserve the concise Chinese recap.', complete });
    expect(result.document.parameters.text).toBe(text);
    expect(complete.mock.calls[0][0].prompt).toContain('1,200 UTF-8 bytes');
    const strategy = studioAuthoringStrategies.resolve(spec.library);
    expect(() => strategy.prepareParameters({ parameters: { encodedText: '学'.repeat(401) }, title: 'Recap' })).toThrow('UTF-8 bytes');
    expect(() => strategy.prepareParameters({ parameters: { encodedText: 'Course recap \udc00' }, title: 'Recap' })).toThrow('well-formed Unicode');
    const template = { library: spec.library, params: { params: { ...result.document.parameters, text: '学'.repeat(401) } } };
    const rejectedComplete = jest.fn();
    await expect(generateStudioActivity({ library: spec.library, instructions: 'Revise this recap.', template, complete: rejectedComplete })).rejects.toThrow('UTF-8 bytes');
    expect(rejectedComplete).not.toHaveBeenCalled();
  });
  test('optional Cornell prompts cleared by a manual editor use their defaults', () => {
    expect(normalizeTextLessonContent('cornell-notes', { readingText: 'Course reading.', cuePrompt: '', notesPrompt: '  ', summaryPrompt: '' }))
      .toMatchObject({ cuePrompt: 'Write key questions.', notesPrompt: 'Record evidence and definitions.', summaryPrompt: 'Summarize what you learned.' });
  });
  test('Personality rendering keeps its required empty image groups without files', () => {
    const params = convertQuestionToH5P(question('personality-quiz')).params;
    expect(params.titleScreen.image).toEqual({});
    for (const item of [...params.personalities, ...params.questions, ...params.questions.flatMap(item => item.answers)]) expect(item.image).toEqual({});
    expect(studioMediaPaths(params)).toEqual([]);
  });
  test('native Personality associations use its comma-and-space runtime delimiter', () => {
    const input = question('personality-quiz');
    input.content.personalityQuestions[0].answers[0].personalities = ['Planner', 'Explorer'];
    expect(convertQuestionToH5P(input).params.questions[0].answers[0].personality).toBe('Planner, Explorer');
  });
  test('a saved native Personality template canonicalizes edited multi-outcome associations', async () => {
    const input = question('personality-quiz');
    input.content.personalities[0].name = 'First';
    input.content.personalities[1].name = 'Second';
    for (const answer of input.content.personalityQuestions[0].answers) answer.personalities = ['First', 'Second'];
    const saved = convertQuestionToH5P(input);
    const template = { library: saved.library, params: { params: structuredClone(saved.params) } };
    const sourceSnapshot = structuredClone(template);
    const edited = structuredClone(saved.params);
    edited.questions[0].answers[0].personality = 'First,Second';
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Copied outcomes', params: edited }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: saved.library, instructions: 'Preserve both outcome associations.', template, templateContentId: 'owned-personality-template', complete });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(template).toEqual(sourceSnapshot);
    const serialized = JSON.parse(JSON.stringify(result.document.parameters));
    expect(serialized.questions[0].answers[0].personality).toBe('First, Second');
    expect(serialized.questions[0].answers[0].personality.split(', ')).toEqual(['First', 'Second']);
    expect(studioMediaPaths(serialized)).toEqual([]);
  });
  test.each(['cornell-notes', 'advent-calendar', 'impressive-presentation', 'game-map'])('%s shared Mixed preview loads every app-generated nested component', async type => {
    const needed = getNeededLibraries(new Set([type]));
    const expected = type === 'game-map' ? ['H5P.MultiChoice', 'H5P.Question'] : ['H5P.AdvancedText'];
    for (const library of expected) expect(needed.has(library)).toBe(true);
    const html = await renderLegacyH5PPreview({ _id: 'qa', name: 'Text activity' }, [{ _id: 'one', ...question(type) }], 'mixed-activity');
    if (type === 'game-map') {
      expect(html).toContain('H5P.MultiChoice-1.16'); expect(html).toContain('H5P.Question-1.5');
    } else expect(html).toContain('H5P.AdvancedText-1.1');
    expect(html).toContain('H5P.newRunnable');
  });
  test('bounded output schemas publish actual per-type limits', () => {
    expect(textLessonContentSchema('advent-calendar').properties.doors).toMatchObject({ minItems: 24, maxItems: 24 });
    expect(textLessonContentSchema('personality-quiz').properties.personalities).toMatchObject({ minItems: 2, maxItems: 6 });
    expect(textLessonContentSchema('personality-quiz').properties.personalities.items.properties.description.maxLength).toBe(450);
    expect(textLessonContentSchema('game-map').properties.stages.maxItems).toBe(8);
    expect(textLessonContentSchema('impressive-presentation').properties.slides.maxItems).toBe(8);
    expect(textLessonContentSchema('kewar-code').properties.encodedText.maxLength).toBe(1200);
  });
  test('new compact native contracts support requested counts above five', async () => {
    const spec = TEXT_LESSON_DEFINITIONS['impressive-presentation'];
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Eight slides', params: { slides: Array.from({ length: 8 }, (_, index) => ({ title: `Slide ${index+1}`, text: 'Course-grounded reading.' })) } }) }));
    const result = await generateStudioActivity({ library: spec.library, instructions: 'Create exactly eight source-grounded text slides.', complete });
    expect(result.document.parameters.viewsGroup.views).toHaveLength(8);
    expect(complete.mock.calls[0][0].prompt).not.toContain('at most 5 questions/slides/cards');
  });
  test('Game Map cannot lose its aggregate score through a template edit', () => {
    const params = convertQuestionToH5P(question('game-map')).params;
    params.behaviour.finishScore = 0;
    expect(() => studioAuthoringStrategies.resolve('H5P.GameMap 1.5').postValidate({ parameters: params })).toThrow('aggregate');
  });
  test('calendar duplicates are rejected before save and reading is a valid non-graded task', () => {
    const content = structuredClone(TEXT_LESSON_DEFINITIONS['advent-calendar'].sample);
    content.doors[1].title = content.doors[0].title;
    expect(() => normalizeTextLessonContent('advent-calendar', content)).toThrow('unique titles');
    expect(TEXT_LESSON_DEFINITIONS['advent-calendar'].review).toContain('Declarative explanatory READING');
    expect(TEXT_LESSON_DEFINITIONS['game-map'].review).toContain('inert native defaults');
  });
  test('Information Wall generation requests aligned reference panels without assessment instructions', async () => {
    const { default: llmService } = await import('../../services/llmService.js');
    const prompt = await llmService.buildExpertPrompt('Compare valuation inputs.', 'information-wall',
      [{ content: 'Discount rates reflect risk.' }], 'moderate', '', [], 'Use an example for every panel.');
    expect(prompt).toContain('Discount rates reflect risk.');
    expect(prompt).toContain('Use an example for every panel.');
    expect(prompt).toContain('exactly one nonempty entry for each property');
    expect(prompt).not.toContain('MULTIPLE-CHOICE QUALITY REQUIREMENTS');
    expect(prompt).not.toContain('directly assesses');
  });
  test('Game Map produces a stable sequential path of scored native checkpoints', () => {
    const content = { stages: Array.from({ length: 3 }, (_, index) => ({ ...structuredClone(TEXT_LESSON_DEFINITIONS['game-map'].sample.stages[0]), title: `Stage ${index + 1}` })) };
    const params = convertQuestionToH5P({ ...question('game-map'), content }).params;
    expect(params.gamemapSteps.gamemap.elements.map(item => item.neighbors)).toEqual([['1'], ['0', '2'], ['1']]);
    expect(params.gamemapSteps.gamemap.paths.map(item => [item.from, item.to])).toEqual([[0, 1], [1, 2]]);
    expect(params.gamemapSteps.gamemap.elements.map(item => item.canBeStartStage)).toEqual([true, false, false]);
    expect(params.gamemapSteps.gamemap.elements.every(item => item.contentsList[0].contentType.library === 'H5P.MultiChoice 1.16')).toBe(true);
    const answers = params.gamemapSteps.gamemap.elements[0].contentsList[0].contentType.params.answers;
    expect(answers[1].tipsAndFeedback.chosenFeedback).toContain('does not answer the checkpoint');
    expect(answers[1].tipsAndFeedback.chosenFeedback).not.toContain('does not match the course evidence');
    expect(answers[0].tipsAndFeedback.notChosenFeedback).toContain('expected answer to the checkpoint');
  });

  test.each(TEXT_LESSON_TYPES)('%s rejects invented media and incorrect grading contracts', type => {
    const { type: _type, ...raw } = question(type);
    expect(() => normalizeTextActivityContent(type, { ...TEXT_LESSON_DEFINITIONS[type].sample, image: { path: 'invented.png' } })).toThrow();
    expect(() => questionAuthoringStrategies.resolve(type).validateNormalize({ questionType: type, responseContent: JSON.stringify({ ...raw, correctAnswer: 'invented correct answer' }) }))
      .toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
  });
  test.each([
    ['advent-calendar', { doors: [] }], ['advent-calendar', { doors: Array(23).fill({ title: 'Step', text: 'Course fact' }) }],
    ['information-wall', { properties: ['Meaning', 'Example'], panels: [{ title: 'Concept', entries: ['Only one'] }] }],
    ['personality-quiz', { personalities: [{ name: 'A', description: 'A' }, { name: 'B', description: 'B' }], personalityQuestions: [{ question: 'Preference?', answers: [{ text: 'A', personalities: ['Unknown'] }, { text: 'B', personalities: ['B'] }] }] }],
    ['game-map', { stages: [{ title: 'Stage', question: 'Question?', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: true }], explanation: 'Explanation' }] }],
    ['kewar-code', { encodedText: 'https://invented.example' }], ['kewar-code', { encodedText: 'WIFI:S:private-network;' }],
    ['structure-strip', { sections: [{ title: 'Claim', description: 'Write a claim.', weight: 0 }] }]
  ])('rejects malformed %s text content', (type, content) => expect(() => normalizeTextLessonContent(type, content)).toThrow());
  test('native compact validation cannot bypass installed semantics or media rules', () => {
    const strategy = studioAuthoringStrategies.resolve('H5P.KewArCode 1.2');
    expect(() => strategy.prepareParameters({ parameters: { encodedText: 'Course reminder', library: 'ArbitraryExecutable 1.0' }, title: 'Reminder' })).toThrow();
  });
});
