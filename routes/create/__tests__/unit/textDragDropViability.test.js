import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@jest/globals';
import { TEXT_DRAG_DROP_DEFINITION, normalizeTextDragDropContent, deriveTextDragDropAnswer } from '../../services/textDragDropContracts.js';
import { buildTextDragDropNativeParameters } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { readStudioLibraries } from '../../services/h5pStudioCatalog.js';
import { studioMediaPaths } from '../../services/h5pStudioSemantics.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s accepts no-image text-only parameters and runs native wrong/check/retry/correct scoring', library => {
  const parameters = buildTextDragDropNativeParameters(TEXT_DRAG_DROP_DEFINITION.sample, { library });
  expect(parameters.question.settings).not.toHaveProperty('background');
  expect(studioMediaPaths(parameters)).toEqual([]);
  expect(parameters.question.task.elements.every(element => element.type.library === 'H5P.AdvancedText 1.1')).toBe(true);
  expect(parameters.question.task.dropZones.every(zone => zone.single && zone.correctElements.length === 1 && zone.tipsAndFeedback)).toBe(true);
  const result = JSON.parse(execFileSync(process.execPath, [path.join(root, '__tests__/fixtures/runTextDragDropRuntime.mjs'), library], {
    encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 10000 }));
  expect(result.errors).toEqual([]); expect(result.scores).toEqual([0, 0, 1, 0, 2]); expect(result.maxScore).toBe(2);
  expect(result.afterReset).toBe(true); expect(result.mediaElements).toBe(0); expect(result.background).toBeNull();
  expect(result.wrongText).toContain('does not match the requested association'); expect(result.correctText).toContain('Correct match.');
});
test('the prototype contract has one-to-one source-grounded associations and rejects ambiguous or media-authored content', () => {
  const content = normalizeTextDragDropContent(TEXT_DRAG_DROP_DEFINITION.sample);
  expect(deriveTextDragDropAnswer(content)).toEqual([['Talva', 'Measures wind direction'], ['Merin', 'Measures temperature']]);
  expect(() => normalizeTextDragDropContent({ dropPairs: [...content.dropPairs, content.dropPairs[0]] })).toThrow('unique');
  expect(() => normalizeTextDragDropContent({ ...content, image: { path: 'fake.png' } })).toThrow();
});
test('container allowlists pin DragQuestion 1.14 in older containers and 1.15 in newer ones', () => {
  const libraries = readStudioLibraries(), options = fields => fields.flatMap(field => [
    ...(field.type === 'library' ? field.options || [] : []), ...(field.fields ? options(field.fields) : []), ...(field.field ? options([field.field]) : [])]);
  for (const [parent, child] of [['H5P.Column 1.18', 'H5P.DragQuestion 1.14'], ['H5P.Column 1.20', 'H5P.DragQuestion 1.15'],
    ['H5P.QuestionSet 1.20', 'H5P.DragQuestion 1.14'], ['H5P.QuestionSet 1.21', 'H5P.DragQuestion 1.15'],
    ['H5P.CoursePresentation 1.26', 'H5P.DragQuestion 1.14'], ['H5P.CoursePresentation 1.27', 'H5P.DragQuestion 1.15']])
    expect(options(libraries.get(parent).semantics)).toContain(child);
  expect(options(libraries.get('H5P.InteractiveBook 1.11').semantics)).toContain('H5P.Column 1.18');
  expect(options(libraries.get('H5P.InteractiveBook 1.13').semantics)).toContain('H5P.Column 1.20');
});
test('Memory Game and MultiMediaChoice require media in their core playable choices', () => {
  const libraries = readStudioLibraries();
  const cardFields = libraries.get('H5P.MemoryGame 1.3').semantics.find(field => field.name === 'cards').field.fields;
  expect(cardFields.find(field => field.name === 'image')).toMatchObject({ type: 'image' });
  expect(cardFields.find(field => field.name === 'image').optional).not.toBe(true);
  const optionFields = libraries.get('H5P.MultiMediaChoice 0.3').semantics.find(field => field.name === 'options').field.fields;
  expect(optionFields.find(field => field.name === 'media')).toMatchObject({ type: 'library', optional: false });
  expect(optionFields.find(field => field.name === 'media').options).toEqual(['H5P.Image 1.1', 'H5P.Video 1.6', 'H5P.Audio 1.5']);
});
