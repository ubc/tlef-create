import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from '@jest/globals';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import {
  isNonGradedStructuredActivity,
  usesStructuredActivityNotes,
  structuredActivityQuestionBlocks,
  structuredActivityAnswerBlocks
} from '../../services/structuredTextExport.js';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';

const privateId = 'd4'.repeat(12);
const teacher = audioDictationOwnedFixture();
const task = 'Listen to the existing teacher recordings and type what you hear. 聆听教师录音并写下听到的内容。';
const question = {
  _id: 'listening-question',
  type: 'audio-dictation',
  questionText: task,
  // A stale populated object must not become a printable transcription key.
  // Canonical persisted questions contain only the version reference.
  content: {
    nativeActivityVersionId: privateId,
    ...structuredClone(teacher.source.parameters),
    sentences: [
      ...structuredClone(teacher.source.parameters.sentences),
      { text: '教师保留答案不得打印', description: '隐藏原始听写提示', sample: [{ path: 'private/hidden-answer.wav' }] }
    ]
  },
  correctAnswer: 'DO_NOT_PRINT_SCORE_6_OF_6',
  explanation: 'Retain the listening task and review its recordings in the interactive activity. 保持原听写任务。',
  generationMetadata: { nativeTemplateVersionId: 'e5'.repeat(12), sourceReferences: [{ excerpt: 'PRIVATE_SOURCE_EXCERPT' }] }
};
const directories = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true })));
});

function expectNoPrivateListeningData(text) {
  for (const value of [
    privateId, 'e5'.repeat(12), 'nativeActivityVersionId', 'nativeTemplateVersionId',
    'Colors|Colours inspire artists.', 'Colours', 'Rain fills rivers.',
    'Teacher sentence 1', '教师保留答案不得打印', '隐藏原始听写提示',
    'DO_NOT_PRINT_SCORE_6_OF_6', 'PRIVATE_SOURCE_EXCERPT',
    ...teacher.files.keys(), 'private/hidden-answer.wav'
  ]) expect(text).not.toContain(value);
  expect(text).not.toMatch(/audios\/|\.wav\b|(?:Score|Maximum score|Correct answer):|\b6\s*\/\s*6\b|ungraded/i);
}

test('Dictation remains runtime graded while paper exports use listening notes rather than an authored answer key', () => {
  expect(isNonGradedStructuredActivity(question.type)).toBe(false);
  expect(usesStructuredActivityNotes(question.type)).toBe(true);
  const blocks = structuredActivityAnswerBlocks(question);
  const text = blocks.flatMap(block => [block.title, ...block.lines]).join('\n');
  expect(text).toContain(task);
  expect(text).toContain('native player scores typed words against the fixed teacher transcripts');
  expect(text).toContain('Partial credit, typo and punctuation rules, Retry and Show Solution follow the saved settings');
  expect(text).toContain('AI does not listen to or generate audio');
  expect(text).toContain('does not include recordings, teacher transcripts or a fabricated answer key');
  expectNoPrivateListeningData(text);
});

test('question blocks explain the genuine listening interaction without inventing microphone or recognition requirements', () => {
  const text = structuredActivityQuestionBlocks(question).flatMap(block => [block.title, ...block.lines]).join('\n');
  expect(text).toContain('Listen to the teacher recordings, type the words and use Check');
  expect(text).toContain('Open the interactive activity');
  expect(text).toContain('No microphone or speech recognition is required');
  expectNoPrivateListeningData(text);
});

test.each(['questions', 'answers', 'combined'])('%s Markdown keeps the bilingual outer task and no private audio, transcripts, aliases or fabricated grade', mode => {
  const text = renderMarkdownQuestion(question, 0, mode);
  expect(text).toContain(task);
  expect(text).toContain('Type: Dictation');
  expect(text).not.toContain('### Answer\n');
  expectNoPrivateListeningData(text);
  if (mode !== 'answers') {
    expect(text).toContain('Saved listening activity');
    expect(text).toContain('No microphone or speech recognition is required');
  }
  if (mode !== 'questions') {
    expect(text).toContain('### Activity Notes');
    expect(text).toContain('Listening activity notes');
    expect(text).toContain('Partial credit');
    expect(text).toContain('Retry and Show Solution follow the saved settings');
    expect(text).toContain('AI does not listen to or generate audio');
    expect(text).toContain('保持原听写任务。');
  }
});

test.each(['questions', 'answers', 'combined'])('actual %s PDF renders English and CJK with listening notes while withholding every private answer and audio reference', async mode => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-dictation-print-'));
  directories.push(directory);
  const filename = path.join(directory, `${mode}.pdf`);
  await createPDFExport({ name: 'Listening activity handout 听写活动', questions: [question] }, filename, mode);
  const document = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try {
    for (let page = 1; page <= document.numPages; page++) {
      text += `${(await (await document.getPage(page)).getTextContent()).items.map(item => item.str).join(' ')}\n`;
    }
  } finally { await document.destroy(); }
  // PDF.js emits an item boundary for wrapped lines and adjacent text runs.
  text = text.replace(/\s+/g, ' ');
  expect(text).toContain('Listen to the existing teacher recordings and type what you hear.');
  expect(text).toContain('聆听教师录音并写下听到的内容。');
  expect(text).not.toContain('\u0000');
  expect(text).not.toContain('Answer:');
  expectNoPrivateListeningData(text);
  if (mode !== 'answers') {
    expect(text).toContain('Saved listening activity');
    expect(text).toContain('No microphone or speech recognition is required');
  }
  if (mode !== 'questions') {
    expect(text).toContain('Activity notes:');
    expect(text).toContain('Listening activity notes');
    expect(text).toContain('Partial credit');
    expect(text).toContain('Retry and Show Solution');
    expect(text).toContain('AI does not listen to or generate audio');
    expect(text).toContain('保持原听写任务。');
  }
});
