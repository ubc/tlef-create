import { describe, test, expect } from '@jest/globals';
import { structuredExportQuestions, speechExportQuestions, dataTextExportQuestions, practicePresentationExportQuestions, audioRecorderExportQuestions, textDragDropExportQuestions, memoryGameExportQuestions, ownedImageDescriptionExportQuestions } from './structuredTextExportFixtures.js';
import {
  renderMarkdownQuestion,
  renderMarkdownQuestionContent,
  renderMarkdownAnswerContent
} from '../../services/markdownExportService.js';

describe('markdownExportService', () => {
  test.each(['questions', 'answers', 'combined'])('prints owned Collage and Image Slider outer text in %s without private descriptions or keys', mode => {
    const output = ownedImageDescriptionExportQuestions.map((question, index) => renderMarkdownQuestion({ ...question, correctAnswer: 'STALE_DESCRIPTION_KEY' }, index, mode)).join('\n');
    expect(output).toContain('Collage'); expect(output).toContain('Image Slider');
    expect(output).toContain('Review the saved image descriptions'); expect(output).toContain('检查已保存的图片说明。');
    expect(output).not.toMatch(/PRIVATE_NATIVE_|STALE_DESCRIPTION_KEY|nativeActivityVersionId|bbbbbbbbbbbbbbbbbbbbbbbb|### Answer\n/);
    if (mode === 'questions') { expect(output).toContain('Use the interactive activity for the images and saved descriptions'); expect(output).not.toContain('### Activity Notes'); }
    else { expect(output.match(/### Activity Notes/g)).toHaveLength(2); expect(output).toContain('no written answer key or automatic score'); }
  });

  test.each(['questions', 'answers', 'combined'])('prints Memory task and activity notes in %s without exposing refs or inventing visual answers', mode => {
    const output = renderMarkdownQuestion({ ...memoryGameExportQuestions[0], correctAnswer: 'STALE_VISUAL_KEY' }, 0, mode);
    expect(output).toContain('Memory Game'); expect(output).toContain('Match the saved coastal species cards'); expect(output).toContain('配对已保存的物种图片。');
    expect(output).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|aaaaaaaaaaaaaaaaaaaaaaaa|### Answer\n/);
    if (mode === 'questions') expect(output).toContain('does not reproduce the media matching game');
    else { expect(output).toContain('### Activity Notes'); expect(output).toContain('Template\\-based pair matching'); expect(output).toContain('completion as 1/1'); }
  });
  test.each(['questions', 'answers', 'combined'])('prints complete text drag choices and labelled pair solutions in %s without leaking a stale answer key', mode => {
    const output = renderMarkdownQuestion({ ...textDragDropExportQuestions[0], correctAnswer: 'STALE_PRIVATE_KEY' }, 0, mode);
    expect(output).toContain('Text Drag and Drop'); expect(output).toContain('温度计'); expect(output).toContain('测量温度');
    expect(output).toContain('Recall the wind observation'); expect(output).not.toContain('STALE_PRIVATE_KEY');
    expect(output).not.toContain('Activity Notes');
    if (mode === 'questions') {
      expect(output).toContain('A\\. 温度计'); expect(output).toContain('B\\. Talva');
      expect(output).toContain('1\\. Measures wind direction'); expect(output).toContain('2\\. 测量温度');
      expect(output).not.toMatch(/PAIRKEY|Correct match|### Answer\n/);
    } else {
      expect(output).toContain('### Answer'); expect(output).toContain('Correct match: B\\. Talva \\-\\> 1\\. Measures wind direction');
      expect(output).toContain('Correct match: A\\. 温度计 \\-\\> 2\\. 测量温度'); expect(output.match(/PAIRKEY/g)).toHaveLength(2);
    }
  });
  test.each(['questions', 'answers', 'combined'])('prints the source recording prompt and honest local audio guidance in %s without fabricating an answer key', mode => {
    const output = renderMarkdownQuestion({ ...audioRecorderExportQuestions[0], correctAnswer: 'LEGACY_PRIVATE_KEY' }, 0, mode);
    expect(output).toContain('Audio Recorder');
    expect(output).toContain('Record how Auralux supplies the energy that Auraleaf stores as Aurasap');
    expect(output).toContain('请根据材料解释能源与储存物的关系。');
    expect(output).toContain('local PCM16 WAV file');
    expect(output).toContain('Retry asks for confirmation and clears the current recording');
    expect(output).toContain('does not transcribe speech');
    expect(output).toContain('Download before retrying or leaving the page');
    expect(output).not.toMatch(/LEGACY_PRIVATE_KEY|Correct Answer|### Answer\n|Accepted spoken answers|Recognition language/);
    if (mode === 'questions') expect(output).not.toContain('### Activity Notes');
    else {
      expect(output).toContain('### Activity Notes');
      expect(output).toContain('no right/wrong answer key');
      expect(output).toContain('no automated assessment or speech recognition');
    }
  });
  test('prints complete reading slides and runtime practice settings without fabricating mathematical keys', () => {
    for (const mode of ['questions', 'answers', 'combined']) {
      const output = practicePresentationExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, mode)).join('\n');
      expect(output).toContain('Talva measures wind direction at sunrise');
      expect(output).toContain('Slide 3: 雨量');
      if (mode !== 'answers') {
        expect(output).toContain('Arithmetic operation: addition');
        expect(output).toContain('Linear equation level: advanced');
        expect(output).toContain('Maximum runtime questions: 6');
        expect(output).toContain('does not reproduce a fixed worksheet or answer key');
      }
      if (mode !== 'questions') {
        expect(output.match(/### Answer\n/g)).toHaveLength(2);
        expect(output.match(/### Activity Notes/g)).toHaveLength(1);
        expect(output).toContain('No fixed problems or authored answer key are stored');
        expect(output).toContain('81\\-problem native pool');
      }
    }
    const historical = renderMarkdownQuestion({ type: 'arithmetic-quiz', questionText: 'Old practice', content: { quizType: 'subtraction', numQuestions: 5, maxNumber: 20 } }, 0, 'questions');
    expect(historical).toContain('Arithmetic operation: subtraction');
    expect(historical).toContain('Maximum runtime questions: 5');
    expect(historical).not.toContain('20');
  });
  test('exports native Summary statements and source dates/data without fabricated survey answers', () => {
    const handout = dataTextExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, 'questions')).join('\n');
    for (const expected of ['Talva measures direction', 'Talva measures temperature', 'Recall the instrument function', 'Survey question 3', 'Select all responses that apply', '2021: Station established', '2022\\-03: 雨量观测', '2024\\-02\\-29', '2024\\-03\\-02', 'Bar chart data', 'Temperature: 7\\.125']) expect(handout).toContain(expected);
    expect(handout).not.toMatch(/Correct statement|### Answer|Activity Notes/);
    for (const mode of ['answers', 'combined']) {
      const result = dataTextExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, mode)).join('\n');
      expect(result.match(/### Answer\n/g)).toHaveLength(1);
      expect(result.match(/### Activity Notes/g)).toHaveLength(3);
      expect(result.match(/Correct statement:/g)).toHaveLength(2);
      expect(result).toContain('Required responses control submission, not correctness');
      expect(result).toContain('2022\\-03: 雨量观测');
      expect(result).toContain('Temperature: 7\\.125');
      // Match printed option labels against their corresponding answer keys.
      const learner = renderMarkdownQuestion(dataTextExportQuestions[0], 0, 'questions');
      for (const statement of ['Talva measures direction', 'Faren means ready']) {
        const label = learner.match(new RegExp(`([A-F])\\\\\\. ${statement}`))?.[1];
        expect(label).toBeDefined();
        expect(result).toContain(`Correct statement: ${label}\\. ${statement}`);
      }
    }
  });
  test('exports all speech tasks and languages without disclosing alternatives in a learner handout', () => {
    const questions = speechExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, 'questions')).join('\n');
    expect(questions).toContain('Name the organelle containing DNA');
    expect(questions).toContain('Name the organelle converting energy');
    expect(questions).toContain('说出植物细胞进行光合作用的结构');
    expect(questions).toContain('English \\(Canada\\) \\(en\\-CA\\)');
    expect(questions).toContain('Mandarin Chinese \\(zh\\-CN\\)');
    expect(questions).toContain('does not listen to or score audio');
    expect(questions).not.toMatch(/Nucleus|Cell nucleus|Mitochondrion|Mitochondria|叶绿体|Accepted alternatives|### Answer/);
    for (const mode of ['answers', 'combined']) {
      const answers = speechExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, mode)).join('\n');
      expect(answers.match(/### Answer\n/g)).toHaveLength(2);
      expect(answers).not.toContain('Activity Notes');
      expect(answers).toContain('Accepted spoken answers');
      expect(answers).toContain('Cell nucleus');
      expect(answers).toContain('Speech question 1: Name the organelle converting energy');
      expect(answers).toContain('Mitochondrion\nMitochondria');
      expect(answers).toContain('Speech question 2: 说出植物细胞进行光合作用的结构');
      expect(answers).toContain('叶绿体');
    }
  });
  test('exports all structured text without inventing answer keys or leaking outcome associations to learners', () => {
    const outputs = Object.fromEntries(['questions', 'answers', 'combined'].map(mode => [mode,
      structuredExportQuestions.map((question, index) => renderMarkdownQuestion(question, index, mode)).join('\n')]));
    const handout = outputs.questions;
    for (const text of ['Connect two observations', 'Aster plants store energy', 'Record the starch observation', 'Definition: An energy storage molecule', 'Example: Potato storage tissue', 'How do you begin studying', 'Door 24: Evidence day 24', 'Day 24 source reflection', 'Slide 2: Energy storage', 'Compare the energy source and storage molecule']) expect(handout).toContain(text);
    expect(handout).toContain('Relative length weight: 1\\.5');
    expect(handout).toContain('A\\. Sunlight');
    expect(handout).not.toMatch(/GAMEKEY|Correct answer|Preparation-oriented|Discovery-oriented|outcome associations|### Answer|### Activity Notes/);
    expect(handout).not.toContain('A) Sunlight');
    for (const mode of ['answers', 'combined']) {
      expect(outputs[mode].match(/### Activity Notes/g)).toHaveLength(7);
      expect(outputs[mode].match(/### Answer\n/g)).toHaveLength(1);
      expect(outputs[mode]).toContain('This activity has no right/wrong answer key');
      expect(outputs[mode]).toContain('Outcome: Planner');
      expect(outputs[mode]).toContain('Outline an approach\\. \\-\\> Planner');
      expect(outputs[mode]).toContain('Correct answer: B\\. Starch');
      expect(outputs[mode]).toContain('GAMEKEY: starch stores energy');
      expect(outputs[mode]).not.toContain('Correct answer: A\\. A');
    }
  });
  test('exports text-only Studio types with complete answer keys and no flashcard answers in a handout', () => {
    const questions = [
      { type: 'find-the-words', questionText: 'Find the biology terms.', content: { wordList: ['MITOSIS', 'MEIOSIS'] } },
      { type: 'advanced-blanks', questionText: 'Complete the sentence.', content: {
        textWithBlanks: 'The ___ divides by ___.', blankOptions: [['cell', 'tissue'], ['mitosis', 'meiosis']], correctAnswers: ['cell', 'mitosis']
      } },
      { type: 'flashcards', questionText: 'Review these concepts.', content: { cards: [
        { question: 'What is mitosis?', answer: 'Division into two identical cells.', tip: 'Think *two*.' },
        { question: 'What is meiosis?', answer: 'Division producing gametes.' }
      ] } }
    ];
    const handout = questions.map((question, index) => renderMarkdownQuestion(question, index, 'questions')).join('\n');
    expect(handout).toContain('- MITOSIS');
    expect(handout).toContain('word-search grid is generated in the interactive H5P activity');
    expect(handout).toContain('The [Blank 1] divides by [Blank 2].');
    expect(handout).toContain('- Blank 2: mitosis, meiosis');
    expect(handout).toContain('2. What is meiosis?');
    expect(handout).toContain('Hint: Think \\*two\\*\\.');
    expect(handout).not.toContain('Division producing gametes.');
    expect(handout).not.toContain('### Answer');

    const answers = questions.map((question, index) => renderMarkdownQuestion(question, index, 'answers')).join('\n');
    expect(answers).toContain('- Target Words: MITOSIS, MEIOSIS');
    expect(answers).toContain('- Blank 1: cell');
    expect(answers).toContain('- Blank 2: mitosis');
    expect(answers).toContain('- Card 1: What is mitosis? — Division into two identical cells\\.');
    expect(answers).toContain('- Card 2: What is meiosis? — Division producing gametes\\.');
    expect(answers).not.toContain('### Blank Options');
    expect(answers).not.toContain('### Words to Find');
  });

  test('uses one option label in questions and answers while retaining unlabelled initials', () => {
    const question = { type: 'multiple-choice', content: { options: [
      { text: 'A) Alpha', isCorrect: true }, { text: 'B) Beta' }
    ] } };
    expect(renderMarkdownQuestionContent(question)).toContain('- A. Alpha');
    expect(renderMarkdownAnswerContent(question)).toContain('- Correct Answer: A\\. Alpha');
    question.content.options = [{ text: 'A. Einstein', isCorrect: true }, { text: 'Newton' }];
    expect(renderMarkdownQuestionContent(question)).toContain('- A. A\\. Einstein');
  });
  test('renders multiple-choice question content with options', () => {
    const output = renderMarkdownQuestionContent({
      type: 'multiple-choice',
      content: {
        options: [
          { text: 'Alpha', isCorrect: false },
          { text: 'Beta', isCorrect: true }
        ]
      }
    });

    expect(output).toContain('### Options');
    expect(output).toContain('- A. Alpha');
    expect(output).toContain('- B. Beta');
  });

  test('renders answer content with explanation', () => {
    const output = renderMarkdownAnswerContent({
      type: 'multiple-choice',
      content: {
        options: [
          { text: 'Wrong', isCorrect: false },
          { text: 'Right', isCorrect: true }
        ]
      },
      explanation: 'Because Right is supported by the material.'
    });

    expect(output).toContain('- Correct Answer: B\\. Right');
    expect(output).toContain('- Explanation:');
    expect(output).toContain('Because Right is supported by the material.');
  });

  test('renders combined markdown question with metadata and answer section', () => {
    const output = renderMarkdownQuestion({
      type: 'true-false',
      questionText: 'The Earth orbits the Sun.',
      difficulty: 'easy',
      correctAnswer: 'true',
      explanation: 'This is a basic astronomy fact.',
      learningObjective: { text: 'Identify basic astronomy facts' }
    }, 0, 'combined');

    expect(output).toContain('## Question 1');
    expect(output).toContain('The Earth orbits the Sun.');
    expect(output).toContain('- Type: True False');
    expect(output).toContain('- Learning Objective: Identify basic astronomy facts');
    expect(output).toContain('### Answer');
    expect(output).toContain('- Correct Answer: True');
  });
});
