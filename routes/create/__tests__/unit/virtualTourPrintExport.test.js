import { afterEach, expect, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createPDFExport } from '../../services/pdfExportService.js';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { isNonGradedStructuredActivity, usesStructuredActivityNotes, structuredActivityQuestionBlocks, structuredActivityAnswerBlocks } from '../../services/structuredTextExport.js';
const question = { type: 'virtual-tour', questionText: 'Read the original teacher scene topics. 阅读教师场景。', explanation: 'Use the supplied glossary. 使用课程术语。', correctAnswer: null,
  content: { nativeActivityVersionId: 'ab'.repeat(12), threeImage: { scenes: [{ sceneId: 77, scenename: 'PRIVATE_SCENE_TITLE', scenedescription: 'PRIVATE_SCENE_READING', scenesrc: { path: 'private/panorama.png' }, interactions: [{ action: { library: 'H5P.SingleChoiceSet 1.11', params: { answers: ['PRIVATE_CHILD_KEY'] } } }] }] } } };
const noPrivate = text => { for (const value of ['ab'.repeat(12), 'nativeActivityVersionId', 'PRIVATE_SCENE_TITLE', 'PRIVATE_SCENE_READING', 'PRIVATE_CHILD_KEY', 'private/panorama.png']) expect(text).not.toContain(value); };
test('Virtual Tour prints ungraded Activity Notes without native scene bodies or child answers', () => {
  expect(isNonGradedStructuredActivity('virtual-tour')).toBe(true); expect(usesStructuredActivityNotes('virtual-tour')).toBe(true);
  const text = [...structuredActivityQuestionBlocks(question), ...structuredActivityAnswerBlocks(question)].flatMap(block => [block.title, ...block.lines]).join('\n');
  expect(text).toContain('ungraded reading resource'); expect(text).toContain('No separate root score, answer key or automatic all-scenes-viewed completion'); noPrivate(text);
});
test.each(['questions', 'answers', 'combined'])('%s Markdown retains bilingual outer task with no private tour/key disclosure', mode => {
  const text = renderMarkdownQuestion(question, 0, mode); expect(text).toContain(question.questionText); noPrivate(text);
});

const directories = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true }))); });
test.each(['questions', 'answers', 'combined'])('actual %s PDF retains bilingual outer text and hides all private scene/key data', async mode => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-tour-print-')); directories.push(directory);
  const filename = path.join(directory, mode + '.pdf');
  await createPDFExport({ name: 'Tour handout 虚拟漫游', questions: [question] }, filename, mode);
  const document = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try { for (let page = 1; page <= document.numPages; page++) text += (await (await document.getPage(page)).getTextContent()).items.map(item => item.str).join(' '); }
  finally { await document.destroy(); }
  text = text.replace(/\s+/g, ' ');
  expect(text).toContain('Read the original teacher scene topics.'); expect(text).toContain('阅读教师场景。'); noPrivate(text);
  if (mode !== 'questions') { expect(text).toContain('Activity notes:'); expect(text).toContain('ungraded reading resource'); expect(text).toContain('使用课程术语。'); }
});
