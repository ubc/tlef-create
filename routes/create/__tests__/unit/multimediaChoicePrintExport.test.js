import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from '@jest/globals';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import { isNonGradedStructuredActivity, usesStructuredActivityNotes, structuredActivityAnswerBlocks } from '../../services/structuredTextExport.js';

const privateId = 'a'.repeat(24);
const question = { _id: 'question1', type: 'multimedia-choice', questionText: 'Read the course notes and choose the teacher images. 根据材料选择教师图片。',
  content: { nativeActivityVersionId: privateId }, correctAnswer: 'STALE_VISUAL_KEY',
  explanation: 'Use source facts while retaining the original teacher-defined target. 保持教师目标。' };
const directories = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true }))); });

test('uses scored activity notes despite its null authored key and keeps image choices outside the paper answer key', () => {
  expect(isNonGradedStructuredActivity(question.type)).toBe(false);
  expect(usesStructuredActivityNotes(question.type)).toBe(true);
  expect(structuredActivityAnswerBlocks(question).flatMap(block => block.lines).join(' ')).toContain('radio and single-point questions have a maximum of 1');
});

test.each(['questions', 'answers', 'combined'])('%s Markdown preserves the task, conditional native scoring and no invented visual key or private reference', mode => {
  const text = renderMarkdownQuestion(question, 0, mode);
  expect(text).toContain('Multimedia Choice'); expect(text).toContain('根据材料选择教师图片。');
  expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|aaaaaaaaaaaaaaaaaaaaaaaa|### Answer\n|ungraded/);
  if (mode !== 'answers') expect(text).toContain('Saved image\\-choice question');
  if (mode !== 'questions') {
    expect(text).toContain('### Activity Notes'); expect(text).toContain('Checkbox questions may award partial credit');
    expect(text).toContain('Retry appears when enabled by the teacher'); expect(text).toContain('does not inspect images or certify the visual key');
    expect(text).toContain('保持教师目标。');
  }
});

test.each(['questions', 'answers', 'combined'])('actual %s PDF retains bilingual task and honest native notes without reproducing media or a visual key', async mode => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-mmc-print-')); directories.push(directory);
  const filename = path.join(directory, `${mode}.pdf`);
  await createPDFExport({ name: 'Source image-choice activity', questions: [question] }, filename, mode);
  const document = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try { for (let page = 1; page <= document.numPages; page++) text += (await (await document.getPage(page)).getTextContent()).items.map(item => item.str).join(' '); }
  finally { await document.destroy(); }
  expect(text).toContain('根据材料选择教师图片。');
  if (mode !== 'answers') expect(text).toContain('Multimedia Choice');
  expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|aaaaaaaaaaaaaaaaaaaaaaaa|Answer:|ungraded|\u0000/);
  if (mode !== 'questions') {
    expect(text).toContain('Activity notes:'); expect(text).toContain('partial credit');
    expect(text).toContain('maximum of 1'); expect(text).toContain('保持教师目标。');
  }
});
