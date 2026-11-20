import fs from 'node:fs';
import { expect, test } from '@jest/globals';
import { decodeHTML } from 'entities';
import { TEXT_DRAG_DROP_DEFINITION as definition } from '../../services/textDragDropContracts.js';
import { buildTextDragDropNativeParameters, projectNativeTextDragDrop } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';

const paragraphs = html => [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(match => decodeHTML(match[1].replace(/<br\s*\/?\s*>/gi, '\n')));
const bounds = (item, size) => ({ top: item.y * size.height / 100, bottom: item.y * size.height / 100 + item.height * 16 });
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };

test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s portable paragraph encoding retains authored spaces/newlines/Unicode and prevents label nowrap clipping', library => {
  const taskText = '在课程中进行配对。  Preserve two spaces & a literal comparison a < b.\nThen explain each source association. 🧠👨‍👩‍👧‍👦';
  const content = { dropPairs: [
    { draggableText: '长长的中文字符  合成 Cafe\u0301 和 🧠🧠\n第二行。', dropZoneLabel: 'Source category one: a long shared prefix  preserve every space & char.\n这是独特的第一目标。', tip: '', explanation: 'The first source association.' },
    { draggableText: '第二个对象  与原来的字符完全相同。', dropZoneLabel: 'Source category two: a long shared prefix  preserve every space & char.\n这是独特的第二目标。', tip: '', explanation: 'The second source association.' }
  ] };
  const parameters = buildTextDragDropNativeParameters(content, { library, taskText }), projected = projectNativeTextDragDrop(parameters);
  expect(projected.question).toBe(taskText.normalize('NFC'));
  expect(projected.content.dropPairs).toEqual(content.dropPairs.map(pair => Object.fromEntries(Object.entries(pair).map(([key, value]) => [key, value.normalize('NFC')]))));
  expect(paragraphs(parameters.question.task.elements[0].type.params.text).join('')).toBe(projected.question);
  for (const [index, zone] of parameters.question.task.dropZones.entries()) {
    const chunks = paragraphs(zone.label); expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(projected.content.dropPairs[index].dropZoneLabel);
    for (const chunk of chunks) expect([...chunk.replace(/\n/g, '')].length).toBeLessThanOrEqual(18);
  }
  for (const element of parameters.question.task.elements.slice(1)) {
    expect(paragraphs(element.type.params.text).join('')).toBe(projected.content.dropPairs.find(pair => pair.draggableText === paragraphs(element.type.params.text).join('')).draggableText);
  }
  expect(JSON.stringify(parameters)).not.toMatch(/style=|"path":|"image":/);
});

test.each([2, 6].flatMap(count => ['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'].map(library => [count, library])))('%i maximum-length pairs in %s allocate caption and label space independently of rotated bank length', (count, library) => {
  const taskText = '请阅读所有文字之后再进行配对。'.repeat(200).slice(0, 2000);
  const content = { dropPairs: Array.from({ length: count }, (_unused, index) => ({ draggableText: `${index} ${'甲'.repeat(index === 0 ? 118 : 6)}`,
    dropZoneLabel: `${index} ${'W'.repeat(158)}`, tip: '', explanation: 'Source-grounded association.' })) };
  const parameters = buildTextDragDropNativeParameters(content, { library, taskText }), { size } = parameters.question.settings, task = parameters.question.task;
  expect(projectNativeTextDragDrop(parameters)).toEqual({ question: taskText, content });
  const caption = bounds(task.elements[0], size), captionLines = paragraphs(task.elements[0].type.params.text).length;
  expect(task.elements[0].height * 16).toBeGreaterThanOrEqual(captionLines * 24 + 24);
  expect(captionLines).toBeGreaterThanOrEqual(Math.ceil(taskText.length / 38));
  const largestDrag = Math.max(...task.elements.slice(1).map(element => element.height * 16));
  for (const [index, zone] of task.dropZones.entries()) {
    const box = bounds(zone, size), labelBudget = paragraphs(zone.label).length * 48 + 16;
    expect(box.top - labelBudget - caption.bottom).toBeGreaterThanOrEqual(16 - 0.001);
    expect(zone.height * 16).toBeGreaterThanOrEqual(largestDrag + 16); expect(zone.width).toBe(23);
    expect(box.bottom).toBeLessThanOrEqual(size.height);
    if (index > 0) expect(box.top - labelBudget - bounds(task.dropZones[index - 1], size).bottom).toBeGreaterThanOrEqual(24 - 0.001);
    const bank = bounds(task.elements[index + 1], size); expect(bank.top).toBeCloseTo(box.top);
    expect(box.bottom - bank.bottom).toBeCloseTo(16);
  }
});

test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s immutable old layout remains recognizable only as native review encoding', async library => {
  const parameters = buildTextDragDropNativeParameters(definition.sample, { library, layoutVersion: 1 }), before = JSON.stringify(parameters);
  expect(parameters.question.task.elements[0].type.metadata.title).toBe('Task instructions');
  expect(parameters.question.task.dropZones[0].height).toBe(8);
  let qualified = false;
  const checked = await reviewQuestionSemantics({ questionText: 'Saved native draft', content: parameters }, { questionType: library, scope: 'activity',
    complete: async ({ prompt }) => { qualified = prompt.includes('VERIFIED NATIVE TEXT DRAG REPRESENTATION:'); return { content: JSON.stringify(passed) }; } });
  expect(qualified).toBe(true); expect(JSON.stringify(parameters)).toBe(before); expect(checked.content).toBe(parameters);
  const fresh = buildTextDragDropNativeParameters(definition.sample, { library }); expect(fresh.question.task.elements[0].type.metadata.title).toBe('Task instructions — wrapped text');
  expect(fresh.question.settings.size.height).toBeGreaterThan(parameters.question.settings.size.height);
});

test('legacy saved native paragraphs retain genuine paragraph breaks rather than being mistaken for generated wrapping', () => {
  const parameters = buildTextDragDropNativeParameters(definition.sample, { layoutVersion: 1 });
  parameters.question.task.dropZones[0].label = '<p>First authored paragraph</p><p>Second authored paragraph</p>';
  expect(projectNativeTextDragDrop(parameters).content.dropPairs[0].dropZoneLabel).toBe('First authored paragraph\nSecond authored paragraph');
});

test('compiled native CSS establishes why portable paragraphs need reserved label and flex-item height', () => {
  const css = fs.readFileSync(new URL('../../h5p-libs/H5P.DragQuestion-1.14/css/dragquestion.css', import.meta.url), 'utf8');
  expect(css).toMatch(/\.h5p-label\s*\{[^}]*white-space:\s*nowrap/s);
  expect(css).toMatch(/\.h5p-draggable\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/s);
  expect(css).toMatch(/\.h5p-static > p\s*\{[^}]*margin:\s*0/s);
});
