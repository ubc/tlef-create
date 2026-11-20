import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { afterEach, describe, expect, test } from '@jest/globals';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import { structuredActivityQuestionBlocks, structuredActivityAnswerBlocks, isNonGradedStructuredActivity,
  usesStructuredActivityNotes } from '../../services/structuredTextExport.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
const question = { _id: 'synthetic-audio-print', type: 'audio', questionText: 'Listen to the course recap.',
  content: { narrationText: normalizeAudioNarrationText('Glideleaf uses Glidelux as its energy input.\n中文讲稿应保持完整。'),
    audioSynthesisReceiptId: 'a'.repeat(32) }, correctAnswer: 'DO_NOT_PRINT_A_FAKE_SCORE', explanation: 'A source-grounded recap.',
  generationMetadata: { audioNarrationGenerationReceiptId: 'b'.repeat(32), sourceReferences: [{ excerpt: 'PRIVATE_SOURCE' }] } };
const directories = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true }))); });
function verifyText(text) {
  for (const privateValue of ['a'.repeat(32), 'b'.repeat(32), 'DO_NOT_PRINT_A_FAKE_SCORE', 'PRIVATE_SOURCE',
    'audioSynthesisReceiptId', 'audio/generated-', '.wav', '### Answer']) expect(text).not.toContain(privateValue);
  expect(text).toContain('This audio uses an AI-generated voice.');
  expect(text).toContain('Glideleaf uses Glidelux as its energy input.'); expect(text).toContain('中文讲稿应保持完整。');
  expect(text).toContain('ungraded');
}
describe('generated Audio paper exports before type exposure', () => {
  test('question and notes blocks preserve the complete transcript and an honest ungraded playback explanation', () => {
    expect(isNonGradedStructuredActivity('audio')).toBe(true); expect(usesStructuredActivityNotes('audio')).toBe(true);
    for (const blocks of [structuredActivityQuestionBlocks(question), structuredActivityAnswerBlocks(question)]) {
      verifyText(blocks.flatMap(block => [block.title, ...block.lines]).join('\n'));
    }
  });
  test.each(['questions', 'answers', 'combined'])('%s Markdown contains the complete canonical transcript and no private audio reference/key', mode => {
    verifyText(renderMarkdownQuestion(question, 0, mode).replace(/\\/gu, ''));
  });
  test('actual combined PDF contains English and CJK narration with no fabricated answer or private storage reference', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-audio-narration-print-')); directories.push(directory);
    const filename = path.join(directory, 'narration.pdf');
    await createPDFExport({ name: 'Generated listening recap', questions: [question] }, filename, 'combined');
    const document = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
    let text = '';
    try { for (let page = 1; page <= document.numPages; page++) text += (await (await document.getPage(page)).getTextContent()).items.map(item => item.str).join(' ') + '\n'; }
    finally { await document.destroy(); }
    verifyText(text.replace(/\s+/gu, ' ')); expect(text).toContain('Activity notes:'); expect(text).not.toContain('Answer:');
  });
  test('paper export refuses a changed/noncanonical transcript instead of silently adding new spoken text', () => {
    expect(() => structuredActivityQuestionBlocks({ ...question, content: { ...question.content, narrationText: 'Changed without disclosure.' } }))
      .toThrow('not canonical');
  });
});
