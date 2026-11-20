import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { DATA_ACTIVITY_DEFINITIONS, DATA_ACTIVITY_TYPES, normalizeDataActivityContent, deriveDataActivityAnswer,
  dataActivityContentSchema, normalizeTimelineDate, isNonGradedDataActivity } from '../../services/dataActivityContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { buildNativeH5PDocument, convertQuestionToH5P, createH5PPackage } from '../../services/h5pExportService.js';
import { projectNativeDataActivity } from '../../services/h5pTypeAdapters/dataActivityAdapters.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { normalizeStudioParameters, studioMediaPaths } from '../../services/h5pStudioSemantics.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';

const fixture = type => ({ _id: '507f1f77bcf86cd799439014', type, questionText: 'Explore the source-grounded learning activity.', content: structuredClone(DATA_ACTIVITY_DEFINITIONS[type].sample), explanation: 'This activity uses selected course evidence.' });
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;
describe('bounded text and data activities', () => {
  test.each(DATA_ACTIVITY_TYPES)('%s AI parsing, persistence and native projection retain the full contract', async type => {
    const input = fixture(type), definition = DATA_ACTIVITY_DEFINITIONS[type];
    const { type: _type, _id, ...response } = input;
    const strategy = questionAuthoringStrategies.resolve(type);
    expect(strategy.prompt()).toContain(definition.review);
    const draft = strategy.validateNormalize({ responseContent: JSON.stringify(response), questionType: type });
    const model = new Question({ ...draft, type, correctAnswer: 'stale', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy',
      generationMetadata: { sourceReferences: [{ materialId: '507f1f77bcf86cd799439013', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
        chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Source-reported milestone and quantity.', relevanceScore: 0.9, section: 'Milestones', sectionId: 'milestones' }] } });
    await model.validate();
    const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(input.content);
    expect(restored.correctAnswer).toEqual(deriveDataActivityAnswer(type, input.content));
    expect(restored.toJSON().generationMetadata.sourceReferences[0]).toMatchObject({ materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf', chunkIndex: 2,
      pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Source-reported milestone and quantity.', relevanceScore: 0.9, section: 'Milestones', sectionId: 'milestones' });
    const native = convertQuestionToH5P(restored);
    expect(native.library).toBe(definition.library);
    expect(studioMediaPaths(native.params)).toEqual([]);
    expect(normalizeDataActivityContent(type, projectNativeDataActivity(type, native.params))).toEqual(input.content);
    expect(normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries)).toEqual(expect.any(Object));
    expect(getH5PTypeAdapter(type).containers).toEqual(['column', 'interactive-book', 'standalone', 'mixed-activity']);
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach: definition.purpose }).types).toContain(type);
    expect(blueprintTypeConstraints({ targetFormat: 'question-set', approach: definition.purpose }).types).not.toContain(type);
    expect(isNonGradedDataActivity(type)).toBe(type !== 'h5p-summary');
  });
  test.each(DATA_ACTIVITY_TYPES)('%s compact native AI produces official parameters and preserves saved text templates', async type => {
    const input = fixture(type), definition = DATA_ACTIVITY_DEFINITIONS[type];
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Grounded activity', params: input.content }), model: 'fixture' }));
    const generated = await generateStudioActivity({ library: definition.library, instructions: 'Use the selected course evidence.', complete });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(generated.provenance.strategyId).toBe(`${type}-native-data-v1`);
    const saved = generated.document.parameters;
    if (type === 'h5p-summary') { expect(typeof saved.summaries[0].tip).toBe('string'); saved.labelCorrect = 'Well supported.'; }
    if (type === 'questionnaire') saved.questionnaireElements[0].library.params.placeholderText = 'Write your reflection.';
    if (type === 'timeline') { saved.timeline.language = 'zh-cn'; saved.timeline.height = 650; expect(saved.timeline.date.every(event => event.asset && typeof event.asset === 'object')).toBe(true); }
    if (type === 'chart') saved.listOfTypes[0].color = '#abcdef';
    const template = { library: definition.library, params: { params: structuredClone(saved) } }, original = structuredClone(template);
    const edited = await generateStudioActivity({ library: definition.library, instructions: 'Preserve unrequested content and layout.', template, templateContentId: 'owned-data-template',
      complete: async () => ({ content: JSON.stringify({ title: 'Preserved activity', params: saved }), model: 'fixture' }) });
    expect(template).toEqual(original);
    expect(withoutIds(edited.document.parameters)).toEqual(withoutIds(saved));
  });
  test.each(DATA_ACTIVITY_TYPES)('%s packages honor compatible Column/Book formats and reject Question Set', async type => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-data-'));
    try {
      for (const format of ['standalone', 'column', 'interactive-book']) {
        const quiz = { name: 'Data QA', questions: [fixture(type)], settings: { targetFormat: format } }, document = await buildNativeH5PDocument(quiz);
        expect(document.library).toBe(format === 'standalone' ? DATA_ACTIVITY_DEFINITIONS[type].library : format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11');
        const target = path.join(directory, `${format}.h5p`); await createH5PPackage(quiz, target, { document });
        const archive = new AdmZip(target);
        expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
        for (const dependency of document.metadata.preloadedDependencies) {
          const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
          const descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
          for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
        }
      }
      await expect(buildNativeH5PDocument({ questions: [fixture(type)], settings: { targetFormat: 'question-set' } })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  test('H5P Summary preserves each statement group and its first-statement answer independently of legacy Summary', () => {
    const content = { intro: 'Choose source-supported statements.', statementGroups: [{ statements: ['A', 'B'], tip: '' }, { statements: ['C', 'D'], tip: '' }] };
    expect(deriveDataActivityAnswer('h5p-summary', normalizeDataActivityContent('h5p-summary', content))).toEqual([['A'], ['C']]);
    expect(getH5PTypeAdapter('summary').mainLibrary).toBe('H5P.Accordion 1.0');
    expect(getH5PTypeAdapter('h5p-summary').mainLibrary).toBe('H5P.Summary 1.10');
    const native = convertQuestionToH5P({ type: 'h5p-summary', content });
    expect(native.params.summaries.map(group => group.summary[0])).toEqual(['<p>A</p>', '<p>C</p>']);
    expect(() => normalizeDataActivityContent('h5p-summary', { ...content, statementGroups: [{ statements: ['Café', 'CAFE\u0301'], tip: '' }] })).toThrow();
  });
  test('Questionnaire makes real ungraded radio/checkbox/open children without correctness flags', () => {
    const content = { questionnaireItems: [
      { kind: 'open-ended', question: 'Reflect.', choices: [], required: false },
      { kind: 'single-choice', question: 'Select one preference.', choices: ['A', 'B'], required: true },
      { kind: 'multiple-choice', question: 'Select preferences.', choices: ['A', 'B'], required: false }] };
    const params = convertQuestionToH5P({ type: 'questionnaire', content }).params;
    expect(params.questionnaireElements.map(item => item.library.library)).toEqual(['H5P.OpenEndedQuestion 1.0', 'H5P.SimpleMultiChoice 1.1', 'H5P.SimpleMultiChoice 1.1']);
    expect(params.questionnaireElements.slice(1).map(item => item.library.params.inputType)).toEqual(['radio', 'checkbox']);
    expect(params.questionnaireElements.slice(1).every(item => item.library.params.alternatives.every(answer => answer.feedback && typeof answer.feedback === 'object'))).toBe(true);
    expect(JSON.stringify(params)).not.toContain('isCorrect');
    expect(deriveDataActivityAnswer('questionnaire', content)).toBeNull();
  });
  test.each(['2023-02-29', '1900-02-29', '2020-04-31', '0000', '2020-00', '2020-13', '20', '-100', '2020-2', '2020-01-01T00:00:00Z', '2020 '])('rejects invalid/imprecise Gregorian date %s', date => expect(() => normalizeTimelineDate(date)).toThrow());
  test.each(['0001', '0099-02-28', '2000-02-29', '2024-02-29', '2020-02', '9999-12-31'])('retains exact source precision for %s', date => expect(normalizeTimelineDate(date)).toBe(date));
  test('timeline rejects inverted ranges and out-of-order events without silently sorting', () => {
    const sample = structuredClone(DATA_ACTIVITY_DEFINITIONS.timeline.sample);
    sample.events[0].endDate = '2019'; expect(() => normalizeDataActivityContent('timeline', sample)).toThrow();
    delete sample.events[0].endDate; sample.events.reverse(); expect(() => normalizeDataActivityContent('timeline', sample)).toThrow();
  });
  test('native Timeline comma encoding preserves source date precision for semantic review', () => {
    const content = { title: 'Source milestones', introduction: '', events: [
      { startDate: '2022', endDate: '', title: 'Year event', description: 'Year precision.' },
      { startDate: '2022-03', endDate: '2022-03-07', title: 'Month event', description: 'Month and day precision from source.' },
      { startDate: '2022-03-07', endDate: '', title: 'Day event', description: 'Day precision.' }] };
    const native = convertQuestionToH5P({ type: 'timeline', content });
    expect(native.params.timeline.date.map(event => event.startDate)).toEqual(['2022', '2022,3', '2022,3,7']);
    expect(projectNativeDataActivity('timeline', native.params)).toEqual(content);
    expect(getH5PTypeAdapter('timeline').semanticReviewGuidance).toContain('2022,3 has month precision');
    expect(getH5PTypeAdapter('timeline').semanticReviewGuidance).toContain('project comma-separated dates back to source precision');
  });
  test.each([0, -1, 0.00001, 1000000001, Infinity, NaN, '3', 0.12345])('rejects unsupported chart value %s instead of inventing fallback data', value => {
    expect(() => normalizeDataActivityContent('chart', { chartType: 'pie', description: 'Source counts.', data: [{ label: 'A', value }] })).toThrow();
  });
  test.each([0.0001, 0.0003, 1.2345, 999999999.9999, 1000000000])('preserves native positive four-decimal value %s', value => {
    expect(normalizeDataActivityContent('chart', { chartType: 'bar', description: 'Source counts.', data: [{ label: 'A', value }] }).data[0].value).toBe(value);
  });
  test.each(DATA_ACTIVITY_TYPES)('%s rejects media, untrusted compact fields and stale independent answer keys', async type => {
    const definition = DATA_ACTIVITY_DEFINITIONS[type], content = structuredClone(definition.sample);
    expect(() => normalizeDataActivityContent(type, { ...content, image: { path: 'invented.png' } })).toThrow();
    expect(() => studioAuthoringStrategies.resolve(definition.library).prepareParameters({ parameters: { ...content, library: 'Invented 1.0' } })).toThrow();
    expect(() => questionAuthoringStrategies.resolve(type).validateNormalize({ responseContent: JSON.stringify({ questionText: 'Task', content, explanation: 'Source', correctAnswer: 'stale' }) })).toThrow();
    const saved = convertQuestionToH5P(fixture(type));
    expect(() => studioAuthoringStrategies.resolve(definition.library).buildContract({ library: definition.library, libraries: getStudioCatalog().libraries,
      template: { library: definition.library }, templateParameters: saved.params, trustedMedia: new Map([['image.png', { path: 'image.png' }]]) })).toThrow();
  });
  test('native Timeline rejects URL media that is not a file object and restores required inert assets', () => {
    const strategy = studioAuthoringStrategies.resolve('H5P.Timeline 1.1'), saved = convertQuestionToH5P(fixture('timeline'));
    saved.params.timeline.date[0].asset.media = 'https://example.test/image.png';
    expect(() => strategy.postValidate({ parameters: saved.params })).toThrow();
    delete saved.params.timeline.date[0].asset;
    const normalized = normalizeStudioParameters(saved.library, saved.params, getStudioCatalog().libraries);
    expect(normalized.timeline.date[0].asset).toEqual({});
  });
  test('native saved Timeline eras preserve valid mixed date precision and reject inverted ranges', async () => {
    const saved = convertQuestionToH5P(fixture('timeline'));
    saved.params.timeline.era = [{ startDate: '2020,1', endDate: '2020', headline: 'Course era', text: 'Source-derived era.' }];
    const template = { library: saved.library, params: { params: saved.params } };
    const edited = await generateStudioActivity({ library: saved.library, instructions: 'Preserve the accepted source dates.', template, templateContentId: 'owned-template',
      complete: async () => ({ content: JSON.stringify({ title: 'Timeline', params: saved.params }) }) });
    expect(edited.document.parameters.timeline.era).toEqual(saved.params.timeline.era);
    saved.params.timeline.era[0].startDate = '2020,2';
    expect(() => studioAuthoringStrategies.resolve(saved.library).postValidate({ parameters: saved.params })).toThrow('cannot end');
  });
  test('saved native Summary keeps six groups and does not inherit the fresh generic five-item limit', async () => {
    const input = fixture('h5p-summary');
    input.content.statementGroups = Array.from({ length: 6 }, (_, index) => ({ statements: [`Supported statement ${index + 1}`, `Distractor ${index + 1}`], tip: '' }));
    const saved = convertQuestionToH5P(input);
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Preserved summary', params: saved.params }) }));
    const edited = await generateStudioActivity({ library: saved.library, instructions: 'Rename the activity and preserve all statement groups.',
      template: { library: saved.library, params: { params: saved.params } }, templateContentId: 'owned-template', complete });
    expect(edited.document.parameters.summaries).toEqual(saved.params.summaries);
    expect(complete.mock.calls[0][0].prompt).toContain('do not truncate a saved activity to a five-item default');
    expect(complete.mock.calls[0][0].prompt).not.toContain('at most 5 questions/slides/cards');
  });
  test('portable date regex covers every positive four-digit year at each supported precision', () => {
    const schema = dataActivityContentSchema('timeline').properties.events.items.properties;
    const pattern = new RegExp(schema.startDate.pattern), optional = new RegExp(schema.endDate.pattern);
    expect(optional.test('')).toBe(true);
    for (let year = 0; year <= 9999; year++) {
      const source = String(year).padStart(4, '0');
      for (const suffix of ['', '-01', '-01-01']) {
        if (pattern.test(source + suffix) !== (year > 0) || optional.test(source + suffix) !== (year > 0)) throw new Error(`Invalid year grammar: ${source}${suffix}`);
      }
    }
  });
  test('compact schemas reflect actual count/number/date bounds', () => {
    expect(dataActivityContentSchema('h5p-summary').properties.statementGroups).toMatchObject({ minItems: 1, maxItems: 8 });
    expect(dataActivityContentSchema('questionnaire').properties.questionnaireItems.items.anyOf[0].properties.choices.maxItems).toBe(0);
    expect(dataActivityContentSchema('timeline').properties.events).toMatchObject({ maxItems: 12 });
    expect(dataActivityContentSchema('chart').properties.data.items.properties.value).toMatchObject({ minimum: 0.0001, maximum: 1000000000, multipleOf: 0.0001 });
    expect(dataActivityContentSchema('timeline').properties.events.items.properties.startDate.pattern).not.toMatch(/\(\?[!=<]/);
    expect(questionAuthoringStrategies.resolve('chart').prompt()).toContain('Explain how it supports learning rather than calling it an assessment');
  });
});
