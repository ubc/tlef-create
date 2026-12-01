import { describe, test, expect } from '@jest/globals';
import {
  buildIBChapter,
  buildNativeH5PDocument,
  convertQuestionToH5P,
  generateH5PColumn,
  generateH5PDialogCards,
  generateH5PQuestionSet
} from '../../services/h5pExportService.js';

// Helper: assert subContentId is a 32-char hex string
function expectValidSubContentId(obj) {
  expect(obj.subContentId).toMatch(/^[0-9a-f]{32}$/);
}

describe('h5pExportService', () => {
  test('Interactive Book defaults to objective chapters and renders manual chapter order', async () => {
    const discussion = (id, text, objective) => ({ _id: id, type: 'discussion', questionText: text, learningObjective: objective });
    const quiz = { name: 'Chapter test', settings: { targetFormat: 'interactive-book' },
      learningObjectives: [{ _id: 'b', order: 1, text: 'Apply the method' },
        { _id: 'a', order: 0, text: 'Describe the method', generationMetadata: { title: 'Method overview' } }],
      questions: [discussion('first', 'First prompt', 'a'), discussion('second', 'Second prompt', { _id: 'b' }),
        discussion('third', 'Third prompt', 'a')] };
    const chapters = (await buildNativeH5PDocument(quiz)).parameters.chapters;
    expect(chapters.map(chapter => [chapter.metadata.title, chapter.params.content.length]))
      .toEqual([['Method overview', 2], ['Apply the method', 1]]);
    const updated = await buildNativeH5PDocument({ ...quiz, chapters: [
      { title: 'Practice', questionIds: ['third', 'second', 'first'], containerType: 'column' }
    ] });
    const [practice] = updated.parameters.chapters;
    expect(practice.metadata.title).toBe('Practice');
    const texts = practice.params.content.map(item => JSON.stringify(item.content.params));
    expect(texts[0]).toContain('Third prompt');
    expect(texts[1]).toContain('Second prompt');
    expect(texts[2]).toContain('First prompt');
  });

  describe('multiple-choice answer presentation', () => {
    test.each(['single', 'multiple'])('%s-choice answers randomize in Column, Question Set and Book without changing saved answer or feedback identity', selectionMode => {
      const question = {
        _id: 'mc-randomized', type: 'multiple-choice', questionText: 'Choose the supported claim.',
        correctAnswer: 'Supported claim',
        content: { selectionMode, options: [
          { id: 'supported', text: 'Supported claim', isCorrect: true, tip: 'Hint A',
            chosenFeedback: 'Chosen A', notChosenFeedback: 'Not chosen A' },
          { id: 'unsupported', text: 'Unsupported claim', isCorrect: false, tip: 'Hint B',
            chosenFeedback: 'Chosen B', notChosenFeedback: 'Not chosen B' },
          { id: 'alternative', text: 'Alternative claim', isCorrect: selectionMode === 'multiple', tip: 'Hint C',
            chosenFeedback: 'Chosen C', notChosenFeedback: 'Not chosen C' }
        ] }
      };
      const savedQuestion = structuredClone(question);
      const quiz = { name: 'Randomized answers' };
      const outputs = [
        convertQuestionToH5P(question, quiz).params,
        generateH5PColumn(quiz, [], [question]).content[0].content.params,
        generateH5PQuestionSet([question]).questions[0].params,
        buildIBChapter({ title: 'Practice', questionIds: [question._id], containerType: 'column' }, [question], quiz)
          .params.content[0].content.params
      ];

      for (const params of outputs) {
        expect(params.behaviour).toMatchObject({ randomAnswers: true,
          type: selectionMode === 'multiple' ? 'multi' : 'single' });
        // The native runtime shuffles whole answer objects. Correctness, tips
        // and both learner-action feedback fields must stay on that object.
        expect(params.answers.map(answer => ({ ...answer, text: answer.text.trim() }))).toEqual([
          { text: '<div>Supported claim</div>', correct: true,
            tipsAndFeedback: { tip: '<p>Hint A</p>', chosenFeedback: '<div>Chosen A</div>', notChosenFeedback: '<div>Not chosen A</div>' } },
          { text: '<div>Unsupported claim</div>', correct: false,
            tipsAndFeedback: { tip: '<p>Hint B</p>', chosenFeedback: '<div>Chosen B</div>', notChosenFeedback: '<div>Not chosen B</div>' } },
          { text: '<div>Alternative claim</div>', correct: selectionMode === 'multiple',
            tipsAndFeedback: { tip: '<p>Hint C</p>', chosenFeedback: '<div>Chosen C</div>', notChosenFeedback: '<div>Not chosen C</div>' } }
        ]);
      }
      expect(question).toEqual(savedQuestion);
    });
  });

  describe('convertQuestionToH5P', () => {
    test('multiple-choice: returns H5P.MultiChoice 1.16 with correct option mapping', () => {
      const question = {
        type: 'multiple-choice',
        questionText: 'What is 2+2?',
        content: {
          options: [
            { text: '3', isCorrect: false },
            { text: '4', isCorrect: true },
            { text: '5', isCorrect: false }
          ]
        }
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.MultiChoice 1.16');
      expect(result.params.question).toContain('What is 2+2?');
      expect(result.params.answers).toHaveLength(3);
      expect(result.params.answers[0].correct).toBe(false);
      expect(result.params.answers[1].correct).toBe(true);
      expect(result.params.answers[1].text).toContain('4');
      expectValidSubContentId(result);
    });

    test('true-false: returns H5P.TrueFalse 1.8 with correct answer mapping', () => {
      const questionTrue = {
        type: 'true-false',
        questionText: 'The sky is blue.',
        correctAnswer: 'true'
      };

      const result = convertQuestionToH5P(questionTrue);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.TrueFalse 1.8');
      expect(result.params.correct).toBe('true');
      expect(result.params.question).toContain('The sky is blue.');
      expectValidSubContentId(result);
    });

    test('true-false: case-insensitive answer handling', () => {
      const question = {
        type: 'true-false',
        questionText: 'Test',
        correctAnswer: 'True'
      };
      expect(convertQuestionToH5P(question).params.correct).toBe('true');

      question.correctAnswer = 'FALSE';
      expect(convertQuestionToH5P(question).params.correct).toBe('false');
    });

    test('mark-the-words: normalizes legacy multi-word markers for H5P', () => {
      const result = convertQuestionToH5P({
        type: 'mark-the-words',
        questionText: 'Select the forces.',
        content: { text: 'The *normal force* balances *weight*.' }
      });

      expect(result.library).toBe('H5P.MarkTheWords 1.11');
      expect(result.params.textField).toBe('The *normal* *force* balances *weight*.');
      expect(result.params.textField).not.toContain('*normal force*');
    });

    test('matching: returns H5P.DragText 1.10 with textField containing asterisk markers', () => {
      const question = {
        type: 'matching',
        questionText: 'Match the capitals',
        content: {
          leftItems: ['France', 'Germany'],
          rightItems: ['Paris', 'Berlin'],
          matchingPairs: [['France', 'Paris'], ['Germany', 'Berlin']]
        }
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.DragText 1.10');
      expect(result.params.textField).toContain('*Paris*');
      expect(result.params.textField).toContain('*Berlin*');
      expect(result.params.textField).toContain('France');
      expectValidSubContentId(result);
    });

    test('ordering: returns H5P.DragText 1.10 with position markers', () => {
      const question = {
        type: 'ordering',
        questionText: 'Order these steps',
        content: {
          items: ['Step A', 'Step B', 'Step C'],
          correctOrder: ['Step A', 'Step B', 'Step C']
        }
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.DragText 1.10');
      expect(result.params.textField).toBeDefined();
      // Each item should have a position marker like *1*, *2*, *3*
      expect(result.params.textField).toMatch(/\*\d+\*/);
      expect(result.params.behaviour.disableDraggablesRandomization).toBe(true);
      expectValidSubContentId(result);
    });

    test('cloze: returns H5P.Blanks 1.14 with $$ replaced by *answer*', () => {
      const question = {
        type: 'cloze',
        questionText: 'The capital of France is $$',
        content: {
          textWithBlanks: 'The capital of France is $$',
          correctAnswers: ['Paris'],
          blankOptions: [['Paris', 'London', 'Berlin']]
        }
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.Blanks 1.14');
      expect(result.params.questions[0]).toContain('*Paris*');
      expect(result.params.questions[0]).not.toContain('$$');
      expectValidSubContentId(result);
    });

    test('discussion: returns H5P.AdvancedText 1.1', () => {
      const question = {
        type: 'discussion',
        questionText: 'Discuss the implications of climate change.'
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.AdvancedText 1.1');
      expect(result.params.text).toContain('Discuss the implications');
      expectValidSubContentId(result);
    });

    test('summary with keyPoints: returns H5P.Accordion 1.0', () => {
      const question = {
        type: 'summary',
        questionText: 'Summary of chapter 1',
        content: {
          keyPoints: [
            { title: 'Point 1', explanation: 'First key concept' },
            { title: 'Point 2', explanation: 'Second key concept' }
          ]
        }
      };

      const result = convertQuestionToH5P(question);
      expect(result).not.toBeNull();
      expect(result.library).toBe('H5P.Accordion 1.0');
      expect(result.params.panels).toHaveLength(2);
      expect(result.params.panels[0].title).toBe('Point 1');
      expect(result.params.panels[0].content.library).toBe('H5P.AdvancedText 1.1');
      expectValidSubContentId(result);
    });

    test('summary with learning objectives fallback: returns Accordion with objectives', () => {
      const question = {
        type: 'summary',
        questionText: 'Summary',
        content: {}
      };
      const quiz = {
        learningObjectives: [
          { text: 'Understand arrays' },
          { text: 'Understand loops' }
        ]
      };

      const result = convertQuestionToH5P(question, quiz);
      expect(result.library).toBe('H5P.Accordion 1.0');
      expect(result.params.panels).toHaveLength(2);
      expect(result.params.panels[0].title).toBe('Learning Objective 1');
    });

    test('unknown type: returns null', () => {
      const question = { type: 'unknown-type', questionText: 'test' };
      expect(convertQuestionToH5P(question)).toBeNull();
    });
  });

  describe('generateH5PColumn', () => {
    test('flashcard-only: includes Dialog Cards', () => {
      const quiz = { name: 'Test Quiz' };
      const flashcards = [
        { type: 'flashcard', content: { front: 'Q1', back: 'A1' }, questionText: 'Q1', correctAnswer: 'A1' }
      ];
      const result = generateH5PColumn(quiz, flashcards, []);

      expect(result.content).toHaveLength(1);
      expect(result.content[0].content.library).toBe('H5P.Dialogcards 1.9');
      expect(result.content[0].content.params.dialogs).toHaveLength(1);
    });

    test('non-flashcard only: includes individual questions', () => {
      const quiz = { name: 'Test Quiz' };
      const nonFlashcards = [
        { type: 'multiple-choice', questionText: 'Q1', content: { options: [{ text: 'A', isCorrect: true }] } },
        { type: 'true-false', questionText: 'Q2', correctAnswer: 'true' }
      ];
      const result = generateH5PColumn(quiz, [], nonFlashcards);

      expect(result.content).toHaveLength(2);
      expect(result.content[0].content.library).toBe('H5P.MultiChoice 1.16');
      expect(result.content[1].content.library).toBe('H5P.TrueFalse 1.8');
    });

    test('mixed: includes Dialog Cards + individual questions', () => {
      const quiz = { name: 'Mixed Quiz' };
      const flashcards = [
        { type: 'flashcard', content: { front: 'F1', back: 'B1' }, questionText: 'F1', correctAnswer: 'B1' }
      ];
      const nonFlashcards = [
        { type: 'true-false', questionText: 'TF1', correctAnswer: 'false' }
      ];

      const result = generateH5PColumn(quiz, flashcards, nonFlashcards);
      expect(result.content).toHaveLength(2);
      expect(result.content[0].content.library).toBe('H5P.Dialogcards 1.9');
      expect(result.content[1].content.library).toBe('H5P.TrueFalse 1.8');
    });

    test('empty: returns empty content array', () => {
      const result = generateH5PColumn({ name: 'Empty' }, [], []);
      expect(result.content).toHaveLength(0);
    });
  });

  describe('generateH5PDialogCards', () => {
    test('should generate dialog cards from flashcard questions', () => {
      const flashcards = [
        { content: { front: 'Capital of France?', back: 'Paris' }, questionText: 'Q', correctAnswer: 'A' },
        { content: { front: 'Capital of Japan?', back: 'Tokyo' }, questionText: 'Q', correctAnswer: 'A' }
      ];

      const result = generateH5PDialogCards(flashcards);
      expect(result.dialogs).toHaveLength(2);
      expect(result.dialogs[0].text).toContain('Capital of France?');
      expect(result.dialogs[0].answer).toContain('Paris');
      expect(result.dialogs[1].text).toContain('Capital of Japan?');
      expect(result.behaviour.enableRetry).toBe(true);
    });

    test('should escape HTML in card content', () => {
      const flashcards = [
        { content: { front: '<b>Bold</b>', back: '5 > 3' }, questionText: 'Q', correctAnswer: 'A' }
      ];
      const result = generateH5PDialogCards(flashcards);
      expect(result.dialogs[0].text).not.toContain('<b>');
      expect(result.dialogs[0].answer).toContain('&gt;');
    });
  });

  describe('generateH5PQuestionSet', () => {
    test('should generate question set for mixed question types', () => {
      const questions = [
        {
          type: 'multiple-choice',
          questionText: 'MC Question',
          content: { options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }] }
        },
        {
          type: 'true-false',
          questionText: 'TF Question',
          correctAnswer: 'true'
        }
      ];

      const result = generateH5PQuestionSet(questions);
      expect(result.questions).toHaveLength(2);
      expect(result.questions[0].library).toBe('H5P.MultiChoice 1.16');
      expect(result.questions[1].library).toBe('H5P.TrueFalse 1.8');
      expect(result.progressType).toBe('dots');
      expect(result.passPercentage).toBe(50);
    });

    test('should filter out unsupported types', () => {
      const questions = [
        { type: 'unknown', questionText: 'Unknown' },
        { type: 'multiple-choice', questionText: 'MC', content: { options: [{ text: 'A', isCorrect: true }] } }
      ];
      const result = generateH5PQuestionSet(questions);
      expect(result.questions).toHaveLength(1);
    });

    test('should include Mark the Words and Essay question set children', () => {
      const questions = [
        {
          type: 'mark-the-words',
          questionText: 'Click the macroeconomic indicators.',
          content: {
            text: 'Click *GDP* and *inflation*.'
          }
        },
        {
          type: 'essay',
          questionText: 'Explain long-run economic growth.',
          content: {
            taskDescription: 'Explain long-run economic growth.',
            sampleAnswer: 'Growth depends on productivity, capital, and labor.'
          }
        }
      ];

      const result = generateH5PQuestionSet(questions);

      expect(result.questions).toHaveLength(2);
      expect(result.questions[0].library).toBe('H5P.MarkTheWords 1.11');
      expect(result.questions[0].params.textField).toContain('*GDP*');
      expect(result.questions[1].library).toBe('H5P.Essay 1.5');
      expect(result.questions[1].params.taskDescription).toContain('Explain long-run economic growth');
    });

    test('should return empty questions for empty input', () => {
      const result = generateH5PQuestionSet([]);
      expect(result.questions).toHaveLength(0);
    });
  });

  describe('buildIBChapter', () => {
    test('embeds Documentation Tool but skips Branching Scenario in Interactive Book columns', () => {
      const documentationQuestion = {
        _id: 'doc-1',
        type: 'documentation-tool',
        questionText: 'Document your learning process',
        content: {
          title: 'Learning Documentation',
          description: 'Document your work.',
          pages: [
            {
              title: 'Reflection',
              fields: [{ label: 'What did you learn?' }]
            }
          ]
        }
      };
      const branchingQuestion = {
        _id: 'branch-1',
        type: 'branching-scenario',
        questionText: 'Choose your path',
        content: {}
      };

      const result = buildIBChapter(
        {
          title: 'Chapter',
          questionIds: ['doc-1', 'branch-1'],
          containerType: 'column'
        },
        [documentationQuestion, branchingQuestion],
        {}
      );

      expect(result.library).toBe('H5P.Column 1.18');
      expect(result.params.content).toHaveLength(1);
      expect(result.params.content[0].content.library).toBe('H5P.DocumentationTool 1.8');
    });
  });
});
