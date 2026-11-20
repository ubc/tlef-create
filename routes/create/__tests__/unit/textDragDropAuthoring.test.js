import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { TEXT_DRAG_DROP_DEFINITION as definition, normalizeTextDragDropContent, deriveTextDragDropAnswer,
  createTextDragDropQuestionStrategy, textDragDropQuestionSchema, textDragDropContentSchema, textDragDropNativeContentSchema } from '../../services/textDragDropContracts.js';
import { buildTextDragDropNativeParameters, projectNativeTextDragDrop } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { textDragDropAuthoringStrategy } from '../../services/studioTextDragDropStrategy.js';
import { QuestionAIStrategyRegistry } from '../../services/questionAuthoringStrategies.js';
import { createStudioAuthoringStrategyRegistry } from '../../services/studioAuthoringStrategies.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { normalizeStudioParameters, studioMediaPaths } from '../../services/h5pStudioSemantics.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const question = 'Match each course instrument to its source-reported function.';
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;
const freshCatalog = library => { const installed = getStudioCatalog(); return { ...installed, types: [{
  ...installed.types.find(type => type.machineName === 'H5P.DragQuestion'), library, mode: 'generate', category: 'Questions & text activities'
}] }; };
const strategies = () => createStudioAuthoringStrategyRegistry();

test('isolated normal strategy emits a full outer schema and refuses flattening, fabricated keys and missing task/explanation', async () => {
  const registry = new QuestionAIStrategyRegistry({ adapters: () => [{ type: definition.type, mainLibrary: definition.library }] });
  registry.register(definition.type, createTextDragDropQuestionStrategy()); const strategy = registry.resolve(definition.type);
  const prompt = await strategy.buildPrompt({ learningObjective: 'Relate each instrument to its function.', contentText: 'EXACT COURSE EVIDENCE',
    previousQuestionsText: 'PRIOR STEM AND EXPLANATION', customPrompt: 'EXACT USER REQUIREMENT', instructorPrompt: 'COURSE OVERRIDE' });
  for (const marker of ['EXACT COURSE EVIDENCE', 'PRIOR STEM AND EXPLANATION', 'EXACT USER REQUIREMENT', 'COURSE OVERRIDE']) expect(prompt).toContain(marker);
  expect(JSON.parse(prompt.split('FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):\n')[1].split('\n')[0])).toEqual(textDragDropQuestionSchema());
  expect(textDragDropQuestionSchema().required).toEqual(['questionText', 'content', 'explanation']);
  expect(textDragDropContentSchema().properties.dropPairs).toMatchObject({ minItems: 2, maxItems: 6 });
  const parsed = strategy.validateNormalize({ questionType: definition.type, responseContent: JSON.stringify({ questionText: question, content: definition.sample, explanation: 'The selected evidence identifies each instrument function.' }) });
  expect(parsed.correctAnswer).toEqual(deriveTextDragDropAnswer(definition.sample));
  for (const invalid of [definition.sample, { params: definition.sample }, { content: definition.sample }, { questionText: question, content: definition.sample },
    { questionText: question, content: definition.sample, explanation: 'Grounded.', correctAnswer: [['Talva', 'Measures temperature']] },
    { questionText: question, content: definition.sample, explanation: 'Grounded.', generationMetadata: { sourceReferences: [{ materialId: 'invented' }] } }])
    expect(() => strategy.validateNormalize({ responseContent: JSON.stringify(invalid), questionType: definition.type })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
});
test('existing real Mongoose content defaults are accepted while nonempty unsupported authored fields remain rejected', () => {
  const defaults = new Question({ type: 'multiple-choice', content: {} }).toObject().content;
  expect(normalizeTextDragDropContent({ ...defaults, ...definition.sample })).toEqual(definition.sample);
  expect(() => normalizeTextDragDropContent({ ...defaults, ...definition.sample, images: [] })).toThrow();
  expect(() => normalizeTextDragDropContent({ ...defaults, ...definition.sample, options: [{ text: 'Invented media setting' }] })).toThrow();
});
test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s fresh compact strategy produces exact native parameters without authored geometry/media', async library => {
  const content = structuredClone(definition.sample); content.dropPairs[0].tip = 'Recall the source-reported measurement.';
  const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Instrument associations', params: { question, ...content } }) }));
  const generated = await generateStudioActivity({ library, instructions: 'Use the source-grounded associations and task.', complete, catalog: freshCatalog(library), strategies: strategies() });
  expect(generated.document.library).toBe(library); expect(generated.provenance.strategyId).toBe('drag-and-drop-native-text-v1');
  expect(complete.mock.calls[0][0].jsonSchema.schema.properties.params).toEqual(textDragDropNativeContentSchema());
  expect(projectNativeTextDragDrop(generated.document.parameters)).toEqual({ question, content });
  expect(studioMediaPaths(generated.document.parameters)).toEqual([]);
  expect(generated.document.parameters.question.task.dropZones[0].tipsAndFeedback.tip).toContain(content.dropPairs[0].tip);
});
test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s saved text template uses native schema and preserves exact minor, layout, hints and feedback', async sourceLibrary => {
  const source = buildTextDragDropNativeParameters(definition.sample, { library: sourceLibrary, taskText: question });
  source.question.task.elements[1].x = 5; source.question.task.dropZones[0].tipsAndFeedback.tip = '<p>Keep this source hint.</p>';
  source.localize.fullscreen = 'Expand the task';
  const template = { library: sourceLibrary, params: { params: structuredClone(source) } }, before = structuredClone(template);
  const generated = await generateStudioActivity({ library: 'H5P.DragQuestion 1.15', instructions: 'Preserve all unrequested associations and settings.', template,
    templateContentId: 'owned-text-task', catalog: freshCatalog('H5P.DragQuestion 1.15'), strategies: strategies(),
    complete: async () => ({ content: JSON.stringify({ title: 'Preserved associations', params: source }) }) });
  expect(template).toEqual(before); expect(generated.document.library).toBe(sourceLibrary);
  expect(withoutIds(generated.document.parameters)).toEqual(withoutIds(normalizeStudioParameters(sourceLibrary, source, getStudioCatalog().libraries)));
});
test('saved media templates keep the separate installed-semantics/trusted-copy path rather than being passed through compact text conversion', async () => {
  const library = 'H5P.DragQuestion 1.15', source = buildTextDragDropNativeParameters(definition.sample, { library, taskText: question });
  source.question.settings.background = { path: 'images/synthetic-diagram.png', mime: 'image/png', width: 840, height: 376 };
  const template = { library, params: { params: source } }, before = structuredClone(template);
  const generated = await generateStudioActivity({ library, instructions: 'Preserve the saved source diagram and valid associations.', template,
    templateContentId: 'owned-media-template', strategies: strategies(), complete: async () => ({ content: JSON.stringify({ title: 'Preserved media template', params: source }) }) });
  expect(template).toEqual(before); expect(generated.document.parameters.question.settings.background.path).toBe('../content/owned-media-template/images/synthetic-diagram.png');
  expect(() => projectNativeTextDragDrop(generated.document.parameters)).toThrow('media');
  expect(() => textDragDropAuthoringStrategy.buildContract({ library, libraries: getStudioCatalog().libraries, template, templateParameters: source, trustedMedia: new Map() })).toThrow('verified files');
});
test.each(['foreign-path', 'removed-media'])('saved media templates reject %s instead of bypassing the owned file boundary', async kind => {
  const library = 'H5P.DragQuestion 1.15', source = buildTextDragDropNativeParameters(definition.sample, { library, taskText: question });
  source.question.settings.background = { path: 'images/synthetic-diagram.png', mime: 'image/png', width: 840, height: 400 };
  const candidate = structuredClone(source);
  if (kind === 'foreign-path') candidate.question.settings.background.path = '../other-owner/private.png';
  else delete candidate.question.settings.background;
  await expect(generateStudioActivity({ library, instructions: 'Preserve the source template media and associations.', template: { library, params: { params: source } },
    templateContentId: 'owned-media-template', complete: async () => ({ content: JSON.stringify({ title: 'Invalid template edit', params: candidate }) }) }))
    .rejects.toMatchObject({ code: 'H5P_AI_INVALID' });
});
test.each([
  { background: { path: 'invented.png' } }, { elements: [] }, { question, dropPairs: [{ draggableText: 'A', dropZoneLabel: 'B', explanation: 'Source.', image: { path: 'invented.png' } }] }
])('fresh compact conversion refuses authored media/native layout shape %j', params => {
  expect(() => textDragDropAuthoringStrategy.prepareParameters({ library: 'H5P.DragQuestion 1.15', parameters: { question, ...definition.sample, ...params } }))
    .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID' }));
});
test.each(['duplicate-key', 'partial-acceptance', 'clones', 'single-point', 'no-penalty', 'media-tag', 'outside-layout'])('native text post-validation rejects %s', kind => {
  const parameters = buildTextDragDropNativeParameters(definition.sample, { library: 'H5P.DragQuestion 1.15', taskText: question });
  if (kind === 'duplicate-key') parameters.question.task.dropZones[1].correctElements = parameters.question.task.dropZones[0].correctElements;
  if (kind === 'partial-acceptance') parameters.question.task.elements[1].dropZones = ['0'];
  if (kind === 'clones') parameters.question.task.elements[1].multiple = true;
  if (kind === 'single-point') parameters.behaviour.singlePoint = true;
  if (kind === 'no-penalty') parameters.behaviour.applyPenalties = false;
  if (kind === 'media-tag') parameters.question.task.elements[0].type.params.text = '<p>Task<img src="invented.png"></p>';
  if (kind === 'outside-layout') parameters.question.task.elements[1].width = 200;
  expect(() => textDragDropAuthoringStrategy.postValidate({ parameters, trustedMedia: new Map() })).toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID' }));
});
test.each([2, 6])('maximum-length %i-pair content preserves text and deterministic in-bounds non-overlapping natural geometry', count => {
  const content = { dropPairs: Array.from({ length: count }, (_unused, index) => ({ draggableText: `${index} ${'D'.repeat(118)}`, dropZoneLabel: `${index} ${'L'.repeat(158)}`,
    explanation: 'E'.repeat(1000), tip: 'H'.repeat(500) })) }, taskText = 'T'.repeat(2000);
  const parameters = buildTextDragDropNativeParameters(content, { library: 'H5P.DragQuestion 1.15', taskText });
  const again = buildTextDragDropNativeParameters(content, { library: 'H5P.DragQuestion 1.15', taskText });
  expect(withoutIds(parameters)).toEqual(withoutIds(again));
  expect(projectNativeTextDragDrop(parameters)).toEqual({ question: taskText, content });
  const size = parameters.question.settings.size, task = parameters.question.task;
  const bounds = item => ({ left: item.x * size.width / 100, top: item.y * size.height / 100,
    right: item.x * size.width / 100 + item.width * 16, bottom: item.y * size.height / 100 + item.height * 16 });
  const caption = bounds(task.elements[0]);
  for (const item of [...task.elements.slice(1), ...task.dropZones]) {
    const box = bounds(item); expect(box.top - caption.bottom).toBeGreaterThanOrEqual(16 - 0.001);
    expect(box.right).toBeLessThanOrEqual(size.width); expect(box.bottom).toBeLessThanOrEqual(size.height);
    expect(item.width).toBeGreaterThanOrEqual(22); expect(item.width).toBeLessThanOrEqual(23); expect(item.height).toBeGreaterThanOrEqual(8);
  }
  const runtime = JSON.parse(execFileSync(process.execPath, [path.join(root, '__tests__/fixtures/runTextDragDropRuntime.mjs'), 'H5P.DragQuestion 1.15', 'geometry'], {
    input: JSON.stringify({ content, taskText }), encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 10000 }));
  expect(runtime.errors).toEqual([]); expect(runtime.taskText).toBe(taskText);
  expect(runtime.captionStyle).toMatch(/width:\s*48em/); expect(runtime.nativeGeometry).toHaveLength(count);
  for (const item of runtime.nativeGeometry) { expect(item.styleWidth).toBe('22em'); expect(item.styleHeight).toBe(`${task.elements[1].height}em`); }
});
