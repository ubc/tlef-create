import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { readFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { addQuestionContent, addAnswerContent, createPDFExport } from '../../services/pdfExportService.js';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { structuredExportQuestions, speechExportQuestions, dataTextExportQuestions, practicePresentationExportQuestions, audioRecorderExportQuestions, textDragDropExportQuestions, memoryGameExportQuestions, ownedImageDescriptionExportQuestions } from './structuredTextExportFixtures.js';

async function readPdfPages(filename) {
  const pdf = await getDocument({ data: new Uint8Array(await readFile(filename)), useSystemFonts: false }).promise;
  try {
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      pages.push((await page.getTextContent()).items.map(item => item.str).join(' '));
    }
    return pages;
  } finally { await pdf.destroy(); }
}

// Create a mock PDFDocument that tracks method calls
function createMockDoc() {
  const calls = [];

  const doc = {
    calls,
    fontSize(size) { calls.push({ method: 'fontSize', args: [size] }); return doc; },
    font(name) { calls.push({ method: 'font', args: [name] }); return doc; },
    text(str, opts) { calls.push({ method: 'text', args: [str, opts] }); return doc; },
    fillColor(color) { calls.push({ method: 'fillColor', args: [color] }); return doc; },
    moveDown(n) { calls.push({ method: 'moveDown', args: [n] }); return doc; },
    strokeColor() { return doc; },
    moveTo() { return doc; },
    lineTo() { return doc; },
    stroke() { return doc; }
  };

  return doc;
}

// Helper to extract all text() call strings from mock doc
function getTextCalls(doc) {
  return doc.calls.filter(c => c.method === 'text').map(c => c.args[0]);
}

describe('pdfExportService', () => {
  test.each(['questions', 'answers', 'combined'])('prints owned Collage and Image Slider outer text in a real %s PDF without private descriptions or keys', async exportType => {
    const outputPath = join(tmpdir(), `tlef-create-image-descriptions-${randomUUID()}.pdf`);
    try {
      await createPDFExport({ name: 'Owned image description print regression', questions: ownedImageDescriptionExportQuestions.map(question => ({ ...question, correctAnswer: 'STALE_DESCRIPTION_KEY' })) }, outputPath, exportType);
      const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('Collage'); expect(text).toContain('Image Slider');
      expect(text).toContain('Review the saved image descriptions'); expect(text).toContain('检查已保存的图片说明。');
      expect(text).not.toMatch(/PRIVATE_NATIVE_|STALE_DESCRIPTION_KEY|nativeActivityVersionId|bbbbbbbbbbbbbbbbbbbbbbbb|\u0000|Answer:/);
      if (exportType === 'questions') expect(text).toContain('Use the interactive activity for the images and saved descriptions');
      else { expect(text.match(/Activity notes:/g)).toHaveLength(2); expect(text).toContain('no written answer key or automatic score'); }
    } finally { await unlink(outputPath).catch(() => undefined); }
  });

  let doc;

  beforeEach(() => {
    doc = createMockDoc();
  });
  test.each(['questions', 'answers', 'combined'])('prints bilingual Memory task and native matching notes in a real %s PDF without a fabricated visual answer key', async exportType => {
    const outputPath = join(tmpdir(), `tlef-create-memory-${randomUUID()}.pdf`);
    try {
      await createPDFExport({ name: 'Memory media activity print regression', questions: [{ ...memoryGameExportQuestions[0], correctAnswer: 'STALE_VISUAL_KEY' }] }, outputPath, exportType);
      const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('Match the saved coastal species cards'); expect(text).toContain('配对已保存的物种图片。');
      expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|aaaaaaaaaaaaaaaaaaaaaaaa|\u0000|Answer:/);
      if (exportType === 'questions') expect(text).toContain('does not reproduce the media matching game');
      else { expect(text).toContain('Activity notes:'); expect(text).toContain('completion as 1/1'); }
    } finally { await unlink(outputPath).catch(() => undefined); }
  });
  test.each(['questions', 'answers', 'combined'])('preserves bilingual text drag pairs and the matching printed labels in a real %s PDF', async exportType => {
    const outputPath = join(tmpdir(), `tlef-create-text-drag-${randomUUID()}.pdf`);
    try {
      await createPDFExport({ name: 'Text drag print regression', questions: [{ ...textDragDropExportQuestions[0], correctAnswer: 'STALE_PRIVATE_KEY' }] }, outputPath, exportType);
      const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('温度计'); expect(text).toContain('测量温度'); expect(text).toContain('Recall the wind observation');
      expect(text).not.toMatch(/STALE_PRIVATE_KEY|Activity notes:|\u0000/);
      if (exportType === 'questions') {
        for (const label of ['A. 温度计', 'B. Talva', '1. Measures wind direction', '2. 测量温度']) expect(text).toContain(label);
        expect(text).not.toMatch(/PAIRKEY|Correct match|Answer:/);
      } else {
        expect(text).toContain('Answer:'); expect(text).toContain('Correct match: B. Talva -> 1. Measures wind direction');
        expect(text).toContain('Correct match: A. 温度计 -> 2. 测量温度'); expect(text.match(/PAIRKEY/g)).toHaveLength(2);
      }
    } finally { await unlink(outputPath).catch(() => undefined); }
  });
  test.each(['questions', 'answers', 'combined'])('extracts the complete bilingual recording task and local WAV guidance from a real %s PDF without a fabricated scored key', async exportType => {
    const outputPath = join(tmpdir(), `tlef-create-audio-recorder-${randomUUID()}.pdf`);
    try {
      await createPDFExport({ name: 'Recording activity print regression', questions: [{ ...audioRecorderExportQuestions[0], correctAnswer: 'LEGACY_PRIVATE_KEY' }] }, outputPath, exportType);
      const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('Record how Auralux supplies the energy that Auraleaf stores as Aurasap');
      expect(text).toContain('请根据材料解释能源与储存物的关系。');
      expect(text).toContain('local PCM16 WAV file');
      expect(text).toContain('Retry asks for confirmation and clears the current recording');
      expect(text).toContain('does not transcribe speech');
      expect(text).toContain('Download before retrying or leaving the page');
      expect(text).not.toMatch(/LEGACY_PRIVATE_KEY|Answer:|Accepted spoken answers|Recognition language|\u0000/);
      if (exportType === 'questions') expect(text).not.toContain('Activity notes:');
      else {
        expect(text).toContain('Activity notes:');
        expect(text).toContain('no right/wrong answer key');
        expect(text).toContain('no automated assessment or speech recognition');
      }
    } finally { await unlink(outputPath).catch(() => undefined); }
  });
  test('prints all Course Presentation slides and honest randomized Arithmetic settings in real PDFs', async () => {
    for (const exportType of ['questions', 'answers', 'combined']) {
      const outputPath = join(tmpdir(), `tlef-create-practice-presentation-${randomUUID()}.pdf`);
      try {
        await createPDFExport({ name: 'Practice and reading slides', questions: practicePresentationExportQuestions }, outputPath, exportType);
        const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
        expect(text).toContain('Talva measures wind direction at sunrise');
        expect(text).toContain('Slide 3: 雨量');
        if (exportType !== 'answers') {
          expect(text).toContain('Arithmetic operation: addition');
          expect(text).toContain('Linear equation level: advanced. Fractions: enabled');
          expect(text).toContain('Maximum runtime questions: 6');
        }
        if (exportType !== 'questions') {
          expect(text.match(/Answer:/g)).toHaveLength(2);
          expect(text.match(/Activity notes:/g)).toHaveLength(1);
          expect(text).toContain('No fixed problems or authored answer key are stored');
          expect(text).toContain('81-problem native pool');
        }
        expect(text).not.toContain('\u0000');
      } finally { await unlink(outputPath).catch(() => undefined); }
    }
  });
  test('preserves native Summary groups, survey choices, precise dates and chart values in real PDFs', async () => {
    for (const exportType of ['questions', 'answers', 'combined']) {
      const outputPath = join(tmpdir(), `tlef-create-data-text-${randomUUID()}.pdf`);
      try {
        await createPDFExport({ name: 'Native text and data activity regression', questions: dataTextExportQuestions }, outputPath, exportType);
        const text = (await readPdfPages(outputPath)).join(' ').replace(/\s+/g, ' ');
        for (const expected of ['2021: Station established', '2022-03: 雨量观测', '2024-02-29', '2024-03-02', 'Temperature: 7.125', 'Direction: 12', 'Rainfall: 3']) expect(text).toContain(expected);
        if (exportType !== 'answers') {
          for (const expected of ['Talva measures temperature.', 'Faren means stop.', 'Recall the instrument function', 'Survey question 3', 'Select all responses that apply']) expect(text).toContain(expected);
        }
        if (exportType === 'questions') expect(text).not.toMatch(/Correct statement|Answer:|Activity notes:/);
        else {
          expect(text.match(/Answer:/g)).toHaveLength(1);
          expect(text.match(/Activity notes:/g)).toHaveLength(3);
          expect(text.match(/Correct statement:/g)).toHaveLength(2);
          expect(text).toContain('Required responses control submission, not correctness');
        }
        expect(text).not.toContain('\u0000');
      } finally { await unlink(outputPath).catch(() => undefined); }
    }
  });
  test('creates complete speech PDF questions and grouped accepted-answer keys without authored audio', async () => {
    for (const exportType of ['questions', 'answers', 'combined']) {
      const outputPath = join(tmpdir(), `tlef-create-speech-${randomUUID()}.pdf`);
      try {
        await createPDFExport({ name: 'Spoken response export regression', questions: speechExportQuestions }, outputPath, exportType);
        const text = (await readPdfPages(outputPath)).join(' ');
        if (exportType !== 'answers') {
          for (const expected of ['Name the organelle containing DNA', 'Name the organelle converting energy', 'English (Canada) (en-CA)', 'Mandarin Chinese (zh-CN)', 'does not listen to or score audio']) expect(text).toContain(expected);
        }
        if (exportType === 'questions') expect(text).not.toMatch(/Nucleus|Cell nucleus|Mitochondrion|Mitochondria|Accepted alternatives|Answer:/);
        else {
          expect(text.match(/Answer:/g)).toHaveLength(2);
          expect(text).toContain('Nucleus'); expect(text).toContain('Cell nucleus');
          expect(text).toContain('Speech question 1: Name the organelle converting energy');
          expect(text.replace(/\s+/g, ' ')).toContain('Mitochondrion Mitochondria');
          expect(text).toContain('叶绿体');
          expect(text).toContain('Speech question 2:');
          expect(text).not.toContain('Activity notes:');
        }
        if (exportType !== 'answers') expect(text).toContain('说出植物细胞进行光合作用的结构。');
        expect(text).not.toContain('\u0000');
      } finally { await unlink(outputPath).catch(() => undefined); }
    }
  });
  test('retains existing DejaVu fonts in a Latin-only PDF without embedding the CJK fallback', async () => {
    const outputPath = join(tmpdir(), `tlef-create-latin-font-${randomUUID()}.pdf`);
    try {
      await createPDFExport({ name: 'Latin font regression', questions: [speechExportQuestions[0]] }, outputPath, 'combined');
      const bytes = await readFile(outputPath);
      expect(bytes.toString('latin1')).toContain('DejaVuSans');
      expect(bytes.toString('latin1')).not.toContain('NotoSansSC');
      expect((await readPdfPages(outputPath)).join(' ')).toContain('Cell nucleus');
    } finally { await unlink(outputPath).catch(() => undefined); }
  });

  test('creates complete learner and facilitator PDFs for all eight structured text activities', async () => {
    for (const exportType of ['questions', 'combined', 'answers']) {
      const outputPath = join(tmpdir(), `tlef-create-structured-${randomUUID()}.pdf`);
      try {
        await createPDFExport({ name: 'Structured text activity regression', questions: structuredExportQuestions }, outputPath, exportType);
        const pages = await readPdfPages(outputPath);
        const text = pages.join(' ');
        if (exportType !== 'answers') {
          for (const expected of ['Relative length weight: 1.5', 'Aster plants store energy as starch', 'What distinguishes stored energy', 'Definition: An energy storage molecule', 'Example: Potato storage tissue', 'How do you begin studying', 'Slide 2: Energy storage', 'Compare the energy source and storage molecule']) expect(text).toContain(expected);
          for (let door = 1; door <= 24; door++) {
            expect(text).toContain(`Door ${door}: Evidence day ${door}`);
            expect(text).toContain(`Day ${door} source reflection`);
          }
        }
        if (exportType === 'questions') {
          expect(text).not.toMatch(/GAMEKEY|Correct answer|outcome associations|Preparation-oriented|Activity notes:|Answer:/);
        } else {
          expect(text.match(/Activity notes:/g)).toHaveLength(7);
          expect(text.match(/Answer:/g)).toHaveLength(1);
          expect(text).toContain('no right/wrong answer key');
          expect(text).toContain('Outcome: Planner');
          expect(text).toContain('Outline an approach. -> Planner');
          expect(text).toContain('Correct answer: B. Starch');
          expect(text).toContain('GAMEKEY: starch stores energy');
        }
        expect(text).not.toMatch(/A\. A\)|B\. B\)/);
        for (const page of pages) expect(page.replace(/\d+ \/ \d+\s*$/, '').trim().length).toBeGreaterThan(30);
      } finally { await unlink(outputPath).catch(() => undefined); }
    }
  });

  describe('addQuestionContent', () => {
    test('labels options and answers once when stored text already has sequential labels', () => {
      const question = { type: 'multiple-choice', content: { options: [
        { text: 'A) Evaporation', isCorrect: true }, { text: 'B) Condensation' }
      ] } };
      addQuestionContent(doc, question);
      addAnswerContent(doc, question);
      expect(getTextCalls(doc)).toContain('A. Evaporation');
      expect(getTextCalls(doc).join(' ')).not.toMatch(/A\. A\)|B\. B\)/);
    });
    test('multiple-choice: renders options with letters', () => {
      const question = {
        type: 'multiple-choice',
        content: {
          options: [
            { text: 'Alpha', isCorrect: false },
            { text: 'Beta', isCorrect: true },
            { text: 'Gamma', isCorrect: false }
          ]
        }
      };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Options:');
      expect(texts.some(t => t.includes('A. Alpha'))).toBe(true);
      expect(texts.some(t => t.includes('B. Beta'))).toBe(true);
      expect(texts.some(t => t.includes('C. Gamma'))).toBe(true);
    });

    test('true-false: renders True and False options', () => {
      const question = { type: 'true-false', correctAnswer: 'true' };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Options:');
      expect(texts).toContain('A. True');
      expect(texts).toContain('B. False');
    });

    test('cloze: renders fill-in-the-blanks text and options', () => {
      const question = {
        type: 'cloze',
        questionText: 'The $$ is blue',
        content: {
          textWithBlanks: 'The $$ is blue',
          blankOptions: [['sky', 'sea']]
        }
      };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Fill in the blanks:');
      expect(texts.some(t => t.includes('The ________ is blue'))).toBe(true);
      expect(texts.some(t => t.includes('The $$ is blue'))).toBe(false);
      expect(texts.some(t => t.includes('sky, sea'))).toBe(true);
    });

    test('ordering: renders items to order', () => {
      const question = {
        type: 'ordering',
        content: {
          items: ['First', 'Second', 'Third']
        }
      };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Items to order:');
      expect(texts.some(t => t.includes('1. First'))).toBe(true);
      expect(texts.some(t => t.includes('2. Second'))).toBe(true);
    });

    test('matching: renders two columns', () => {
      const question = {
        type: 'matching',
        content: {
          leftItems: ['Cat', 'Dog'],
          rightItems: ['Meow', 'Bark']
        }
      };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Match the following:');
      expect(texts).toContain('Column A:');
      expect(texts).toContain('Column B:');
      expect(texts.some(t => t.includes('Cat'))).toBe(true);
      expect(texts.some(t => t.includes('Meow'))).toBe(true);
    });

    test('flashcard: renders front text', () => {
      const question = {
        type: 'flashcard',
        questionText: 'Default front',
        content: { front: 'What is H2O?' }
      };

      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Front:');
      expect(texts.some(t => t.includes('What is H2O?'))).toBe(true);
    });

    test('mark-the-words: renders the statement without revealing answer markers', () => {
      const question = {
        type: 'mark-the-words',
        content: { text: 'Plants use *sunlight* to make *glucose*.' }
      };
      addQuestionContent(doc, question);
      const texts = getTextCalls(doc);
      expect(texts).toContain('Statement:');
      expect(texts).toContain('Plants use sunlight to make glucose.');
      expect(texts.join(' ')).not.toContain('*sunlight*');
    });

    test('single-choice-set: renders every sub-question and option', () => {
      addQuestionContent(doc, {
        type: 'single-choice-set',
        content: { questions: [
          { question: 'Capital of France?', answers: ['Paris', 'Rome'] },
          { question: 'Capital of Japan?', answers: ['Tokyo', 'Seoul'] }
        ] }
      });
      const texts = getTextCalls(doc);
      expect(texts).toContain('1. Capital of France?');
      expect(texts).toContain('A. Paris');
      expect(texts).toContain('2. Capital of Japan?');
      expect(texts).toContain('B. Seoul');
    });

    test('documentation-tool: renders generated page content and fields', () => {
      addQuestionContent(doc, {
        type: 'documentation-tool',
        content: {
          title: 'Lab Reflection',
          pages: [
            { type: 'intro', introText: 'Document your investigation.', fields: [{ label: 'What did you observe?' }] },
            { type: 'task', title: 'Analysis', fields: [{ label: 'Explain the result' }] },
            { type: 'goals' }
          ]
        }
      });
      const texts = getTextCalls(doc);
      expect(texts).toContain('Lab Reflection');
      expect(texts).toContain('1. Introduction');
      expect(texts).toContain('Document your investigation.');
      expect(texts.some(text => text.includes('What did you observe?'))).toBe(true);
      expect(texts).toContain('2. Analysis');
      expect(texts).toContain('3. Goals');
    });

    test('summary: renders all knowledge points', () => {
      addQuestionContent(doc, {
        type: 'summary',
        content: { keyPoints: [
          { title: 'Force', explanation: 'A push or pull.' },
          { title: 'Net force', explanation: 'The vector sum.' }
        ] }
      });
      const texts = getTextCalls(doc);
      expect(texts).toContain('Knowledge points:');
      expect(texts).toContain('1. Force — A push or pull.');
      expect(texts).toContain('2. Net force — The vector sum.');
    });

    test('essay: renders the actual essay topic', () => {
      addQuestionContent(doc, {
        type: 'essay',
        questionText: 'Write an essay about the topic below',
        content: { taskDescription: 'Compare positive and negative feedback loops.' }
      });
      const texts = getTextCalls(doc);
      expect(texts).toContain('Essay topic:');
      expect(texts).toContain('Compare positive and negative feedback loops.');
    });
  });

  describe('addAnswerContent', () => {
    test('multiple-choice: shows correct option letter and text', () => {
      const question = {
        type: 'multiple-choice',
        content: {
          options: [
            { text: 'Wrong', isCorrect: false },
            { text: 'Right', isCorrect: true }
          ]
        }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts.some(t => t.includes('B. Right'))).toBe(true);
    });

    test('multiple-choice: includes option feedback and explanation', () => {
      const question = {
        type: 'multiple-choice',
        explanation: 'Because this aligns with the learning objective.',
        content: {
          options: [
            { text: 'Wrong', isCorrect: false, chosenFeedback: 'This reflects a common misconception.' },
            { text: 'Right', isCorrect: true, notChosenFeedback: 'You should have selected this option.' }
          ]
        }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Option Feedback:');
      expect(texts.some(t => t.includes('A. If selected: This reflects a common misconception.'))).toBe(true);
      expect(texts.some(t => t.includes('B. If not selected: You should have selected this option.'))).toBe(true);
      expect(texts).toContain('Explanation:');
      expect(texts).toContain('Because this aligns with the learning objective.');
    });

    test('multiple-choice: supports multiple correct answers', () => {
      const question = {
        type: 'multiple-choice',
        content: {
          selectionMode: 'multiple',
          options: [
            { text: 'Alpha', isCorrect: true },
            { text: 'Beta', isCorrect: false },
            { text: 'Gamma', isCorrect: true }
          ]
        }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts.some(t => t.includes('A. Alpha'))).toBe(true);
      expect(texts.some(t => t.includes('C. Gamma'))).toBe(true);
    });

    test('multiple-choice: falls back to correctAnswer when no isCorrect', () => {
      const question = {
        type: 'multiple-choice',
        correctAnswer: 'Fallback answer',
        content: { options: [{ text: 'A', isCorrect: false }] }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts.some(t => t.includes('Fallback answer'))).toBe(true);
    });

    test('true-false: shows True for true answer', () => {
      addAnswerContent(doc, { type: 'true-false', correctAnswer: 'true' });
      expect(getTextCalls(doc).some(t => t === 'True')).toBe(true);
    });

    test('true-false: shows False for false answer', () => {
      addAnswerContent(doc, { type: 'true-false', correctAnswer: 'false' });
      expect(getTextCalls(doc).some(t => t === 'False')).toBe(true);
    });

    test('cloze: shows correct answers per blank', () => {
      const question = {
        type: 'cloze',
        content: { correctAnswers: ['Paris', 'France'] }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts.some(t => t.includes('Blank 1: Paris'))).toBe(true);
      expect(texts.some(t => t.includes('Blank 2: France'))).toBe(true);
    });

    test('ordering: shows correct order', () => {
      const question = {
        type: 'ordering',
        content: { correctOrder: ['First', 'Second', 'Third'] }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Correct order:');
      expect(texts.some(t => t.includes('1. First'))).toBe(true);
    });

    test('matching: shows correct matches', () => {
      const question = {
        type: 'matching',
        content: { matchingPairs: [['France', 'Paris'], ['Japan', 'Tokyo']] }
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Correct matches:');
      expect(texts.some(t => t.includes('France → Paris'))).toBe(true);
    });

    test('flashcard: shows back text', () => {
      const question = {
        type: 'flashcard',
        content: { back: 'Water' },
        correctAnswer: 'fallback'
      };

      addAnswerContent(doc, question);
      const texts = getTextCalls(doc);

      expect(texts).toContain('Back:');
      expect(texts.some(t => t === 'Water')).toBe(true);
    });

    test('single-choice-set: uses the first option as each correct answer', () => {
      addAnswerContent(doc, {
        type: 'single-choice-set',
        content: { questions: [
          { question: 'One?', answers: ['Correct one', 'Wrong one'] },
          { question: 'Two?', answers: ['Correct two', 'Wrong two'] }
        ] }
      });
      expect(getTextCalls(doc)).toEqual(expect.arrayContaining(['1. Correct one', '2. Correct two']));
    });

    test('essay: renders sample answer and scoring keywords', () => {
      addAnswerContent(doc, {
        type: 'essay',
        content: {
          sampleAnswer: 'A model essay response.',
          keywords: [{ keyword: 'homeostasis', points: 2 }]
        }
      });
      const texts = getTextCalls(doc);
      expect(texts).toContain('A model essay response.');
      expect(texts).toContain('Suggested criteria:');
      expect(texts).toContain('homeostasis (2 points)');
    });

    test('unknown type: falls back to correctAnswer', () => {
      addAnswerContent(doc, { type: 'unknown', correctAnswer: 'Fallback answer' });
      expect(getTextCalls(doc).some(t => t.includes('Fallback answer'))).toBe(true);
    });

    test('unknown type with no answer: shows N/A', () => {
      addAnswerContent(doc, { type: 'unknown' });
      expect(getTextCalls(doc).some(t => t === 'N/A')).toBe(true);
    });
  });

  test('creates a multi-page PDF without adding footer-only pages', async () => {
    const outputPath = join(tmpdir(), `tlef-create-pdf-${randomUUID()}.pdf`);
    const blankMarker = String.fromCharCode(36, 36);
    const questions = [
      { type: 'mark-the-words', questionText: 'Mark correct words', content: { text: 'Plants use *sunlight*.' }, correctAnswer: 'sunlight' },
      { type: 'cloze', questionText: `The ${blankMarker} is blue`, content: { textWithBlanks: `The ${blankMarker} is blue`, correctAnswers: ['sky'] } },
      { type: 'single-choice-set', questionText: 'Choose answers', content: { questions: [{ question: 'Capital of France?', answers: ['Paris', 'Rome'] }] } },
      { type: 'documentation-tool', questionText: 'Document the lab', content: { title: 'Lab Reflection', pages: [{ type: 'intro', introText: 'Record evidence.', fields: [{ label: 'Observation' }] }] } },
      { type: 'summary', questionText: 'Summarize', content: { keyPoints: [{ title: 'Force', explanation: 'A push or pull.' }] } },
      { type: 'essay', questionText: 'Write an essay', content: { taskDescription: 'Compare feedback loops.', sampleAnswer: 'Sample.' } }
    ];

    try {
      await createPDFExport({ name: 'PDF regression check', questions }, outputPath, 'combined');
      const pages = await readPdfPages(outputPath);
      expect(pages.length).toBeGreaterThanOrEqual(2);
      for (const page of pages) expect(page).toMatch(/Question \d/);
    } finally {
      await unlink(outputPath).catch(() => undefined);
    }
  });

  test('creates printable text-only Studio activities and keeps card answers out of questions-only PDFs', async () => {
    const quiz = { name: 'Text-only Studio activities', questions: [
      { type: 'find-the-words', questionText: 'Find the biology terms.', content: { wordList: ['MITOSIS', 'MEIOSIS'] } },
      { type: 'advanced-blanks', questionText: 'Complete the sentence.', content: {
        textWithBlanks: 'The ___ divides by ___.', blankOptions: [['cell', 'tissue'], ['mitosis', 'meiosis']], correctAnswers: ['cell', 'mitosis']
      } },
      { type: 'flashcards', questionText: 'Review these concepts.', content: { cards: [
        { question: 'What is mitosis?', answer: 'Division into two identical cells.', tip: 'Think two.' },
        { question: 'What is meiosis?', answer: 'Division producing gametes.' }
      ] } }
    ] };
    for (const exportType of ['questions', 'combined', 'answers']) {
      const outputPath = join(tmpdir(), `tlef-create-text-activities-${randomUUID()}.pdf`);
      try {
        await createPDFExport(quiz, outputPath, exportType);
        const text = (await readPdfPages(outputPath)).join(' ');
        expect(text).toContain('MITOSIS');
        expect(text).toContain('MEIOSIS');
        if (exportType !== 'answers') {
          expect(text).toContain('The ________ divides by ________.');
          expect(text).toContain('Blank 2: mitosis, meiosis');
          expect(text).toContain('Think two.');
          expect(text).toContain('2. What is meiosis?');
          expect(text).toContain('word-search grid is generated in the interactive H5P activity');
        }
        if (exportType === 'questions') {
          expect(text).not.toContain('Division producing gametes.');
          expect(text).not.toContain('Answer:');
          expect(text).not.toContain('Target words:');
        } else {
          expect(text).toContain('Blank 1: cell');
          expect(text).toContain('Blank 2: mitosis');
          expect(text).toContain('Card 2: What is meiosis? — Division producing gametes.');
          expect(text).toContain('Target words: MITOSIS, MEIOSIS');
        }
      } finally { await unlink(outputPath).catch(() => undefined); }
    }
  });

  test('embeds mathematical glyphs and keeps normal question options with their stems', async () => {
    const outputPath = join(tmpdir(), `tlef-create-layout-${randomUUID()}.pdf`);
    const questionText = 'Calculate 120 − (25 + 35) = 60; also check 2 × 3 ÷ 2 = 3, x², H₂O and A → B.';
    const questions = Array.from({ length: 7 }, (_, index) => ({
      type: 'multiple-choice', questionText: `${questionText} Item ${index + 1}.`,
      content: { options: [
        { text: `A) First option for item ${index + 1}`, isCorrect: true },
        { text: 'B) Second option' }, { text: 'C) Third option' }, { text: 'D) Fourth option' }
      ] }
    }));
    try {
      await createPDFExport({ name: 'Layout and formula check', questions }, outputPath, 'questions');
      const pages = await readPdfPages(outputPath);
      const text = pages.join(' ');
      expect(text).toContain('120 − (25 + 35) = 60');
      expect(text).toContain('2 × 3 ÷ 2 = 3, x², H₂O and A → B.');
      expect(text).not.toContain('A. A)');
      for (let number = 1; number <= questions.length; number++) {
        const page = pages.find(candidate => candidate.includes(`Question ${number}`));
        expect(page).toContain(`First option for item ${number}`);
      }
    } finally { await unlink(outputPath).catch(() => undefined); }
  });
});
