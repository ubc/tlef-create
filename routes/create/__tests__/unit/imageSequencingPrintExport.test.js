import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from '@jest/globals';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import {
  isNonGradedStructuredActivity, usesStructuredActivityNotes,
  structuredActivityQuestionBlocks, structuredActivityAnswerBlocks
} from '../../services/structuredTextExport.js';
import { imageSequencingOwnedFixture } from '../fixtures/imageSequencingOwnedFixture.js';

const teacher = imageSequencingOwnedFixture({ multiAudio: true });
const privateId = 'c7'.repeat(12);
const task = 'Arrange the existing teacher images in their original target order. 按教师原任务排列已有图片。';
const question = {
  _id: 'image-sequencing-question', type: 'image-sequencing', questionText: task,
  // Poisoned legacy/populated fields must not leak even though canonical content is reference-only.
  content: { nativeActivityVersionId: privateId, ...structuredClone(teacher.source.parameters),
    sequenceImages: [...structuredClone(teacher.source.parameters.sequenceImages), {
      image: { path: 'private/secret-order.png' }, imageDescription: '保密图注与排序答案',
      audio: [{ path: 'private/secret-sequence.wav' }], seqNo: 99
    }] },
  correctAnswer: ['PRIVATE_FIRST_IMAGE', 'PRIVATE_SECOND_IMAGE'],
  explanation: 'Check the saved native images and their teacher-defined order. 请在互动预览中核对图片顺序。',
  generationMetadata: { nativeTemplateVersionId: 'e8'.repeat(12), sourceReferences: [{ excerpt: 'PRIVATE_COURSE_EXCERPT' }] }
};
const directories = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true })));
});
function expectNoPrivateOrderingData(text) {
  for (const value of [privateId, 'e8'.repeat(12), 'nativeActivityVersionId', 'nativeTemplateVersionId',
    teacher.source.parameters.taskDescription, teacher.source.parameters.altTaskDescription,
    ...teacher.source.parameters.sequenceImages.map(item => item.imageDescription),
    ...teacher.files.keys(), 'private/secret-order.png', 'private/secret-sequence.wav', '保密图注与排序答案',
    'PRIVATE_FIRST_IMAGE', 'PRIVATE_SECOND_IMAGE', 'PRIVATE_COURSE_EXCERPT']) {
    if (typeof value === 'string' && value) expect(text).not.toContain(value);
  }
  expect(text).not.toMatch(/(?:images|audios)\/|\.(?:png|wav)\b|(?:Score|Maximum score|Correct answer):|\b3\s*\/\s*3\b|ungraded/i);
}

test('Image Sequencing has runtime grading and activity notes without exposing the positional answer key', () => {
  expect(isNonGradedStructuredActivity(question.type)).toBe(false);
  expect(usesStructuredActivityNotes(question.type)).toBe(true);
  const text = structuredActivityAnswerBlocks(question).flatMap(block => [block.title, ...block.lines]).join('\n');
  expect(text).toContain(task);
  expect(text).toContain('native player scores each image in its teacher-defined source position');
  expect(text).toContain('Retry, Resume and Show Solution follow the saved settings');
  expect(text).toContain('AI revises only the existing task instructions');
  expect(text).toContain('Check the visual answer in Preview');
  expectNoPrivateOrderingData(text);
});

test('question blocks direct learners to the actual image ordering interaction and optional audio', () => {
  const text = structuredActivityQuestionBlocks(question).flatMap(block => [block.title, ...block.lines]).join('\n');
  expect(text).toContain('Arrange the teacher images');
  expect(text).toContain('then use Check');
  expect(text).toContain('Open the interactive activity');
  expect(text).toContain('optional recordings');
  expectNoPrivateOrderingData(text);
});

test.each(['questions', 'answers', 'combined'])('%s Markdown keeps bilingual outer text without private captions, media or a fabricated positional key', mode => {
  const text = renderMarkdownQuestion(question, 0, mode);
  expect(text).toContain(task);
  expect(text).toContain('Type: Image Sequencing');
  expect(text).not.toContain('### Answer\n');
  expectNoPrivateOrderingData(text);
  if (mode !== 'answers') expect(text).toContain(String.raw`Saved image\-ordering activity`);
  if (mode !== 'questions') {
    expect(text).toContain('### Activity Notes');
    expect(text).toContain(String.raw`teacher\-defined source position`);
    expect(text).toContain('Retry, Resume and Show Solution');
    expect(text).toContain('请在互动预览中核对图片顺序。');
  }
});

test.each(['questions', 'answers', 'combined'])('actual %s PDF extracts English and CJK while withholding native media, captions and ordering answers', async mode => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-image-sequencing-print-'));
  directories.push(directory);
  const filename = path.join(directory, `${mode}.pdf`);
  await createPDFExport({ name: 'Image ordering handout 图片排序活动', questions: [question] }, filename, mode);
  const document = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try {
    for (let page = 1; page <= document.numPages; page++) {
      text += `${(await (await document.getPage(page)).getTextContent()).items.map(item => item.str).join(' ')}\n`;
    }
  } finally { await document.destroy(); }
  text = text.replace(/\s+/g, ' ');
  expect(text).toContain('Arrange the existing teacher images in their original target order.');
  expect(text).toContain('按教师原任务排列已有图片。');
  expect(text).not.toContain('\u0000');
  expect(text).not.toContain('Answer:');
  expectNoPrivateOrderingData(text);
  if (mode !== 'answers') expect(text).toContain('Saved image-ordering activity');
  if (mode !== 'questions') {
    expect(text).toContain('Activity notes:');
    expect(text).toContain('teacher-defined source position');
    expect(text).toContain('Retry, Resume and Show Solution');
    expect(text).toContain('请在互动预览中核对图片顺序。');
  }
});
