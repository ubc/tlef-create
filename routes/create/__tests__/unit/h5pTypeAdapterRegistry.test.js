import { COLLAGE_TYPE } from '../../services/collageActivityContracts.js';
import { IMAGE_SLIDER_TYPE } from '../../services/imageSliderActivityContracts.js';
import { IFRAME_TEXT_TYPE, IFRAME_TEXT_DEFINITION } from '../../services/iframeTextContracts.js';
import { AR_SCAVENGER_TYPE } from '../../services/arScavengerActivityContracts.js';
import { INTERACTIVE_VIDEO_TYPE } from '../../services/interactiveVideoActivityContracts.js';
import { VIRTUAL_TOUR_TYPE } from '../../services/virtualTourActivityContracts.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE } from '../../services/imageMultipleHotspotQuestionActivityContracts.js';
import { MEMORY_GAME_TYPE } from '../../services/memoryGameContracts.js';
import { AGAMOTTO_TYPE } from '../../services/agamottoActivityContracts.js';
import { IMAGE_HOTSPOTS_TYPE } from '../../services/imageHotspotsActivityContracts.js';
import { IMAGE_JUXTAPOSITION_TYPE } from '../../services/imageJuxtapositionActivityContracts.js';
import { IMAGE_PAIR_TYPE } from '../../services/imagePairActivityContracts.js';
import { IMAGE_HOTSPOT_QUESTION_TYPE } from '../../services/imageHotspotQuestionActivityContracts.js';
import { MULTIMEDIA_CHOICE_TYPE } from '../../services/multimediaChoiceActivityContracts.js';
import { AUDIO_DICTATION_TYPE } from '../../services/audioDictationActivityContracts.js';
import { IMAGE_SEQUENCING_TYPE } from '../../services/imageSequencingActivityContracts.js';
import { describe, expect, test } from '@jest/globals';
import { AUDIO_RECORDER_TYPE, AUDIO_RECORDER_DEFINITION } from '../../services/audioRecorderContracts.js';
import { TEXT_DRAG_DROP_TYPE, TEXT_DRAG_DROP_DEFINITION } from '../../services/textDragDropContracts.js';
import LIBRARY_REGISTRY, { getNeededLibraries } from '../../config/h5pLibraryRegistry.js';
import { TEXT_LESSON_TYPES, TEXT_LESSON_DEFINITIONS } from '../../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_TYPES, SPEECH_ACTIVITY_DEFINITIONS } from '../../services/speechActivityContracts.js';
import { PRACTICE_PRESENTATION_TYPES, PRACTICE_PRESENTATION_DEFINITIONS } from '../../services/practicePresentationContracts.js';
import { DATA_ACTIVITY_TYPES, DATA_ACTIVITY_DEFINITIONS } from '../../services/dataActivityContracts.js';
import {
  getDirectStandaloneQuestionTypes,
  getH5PTypesForContainer,
  getH5PTypeAdapter,
  listH5PTypeAdapters
} from '../../config/h5pTypeAdapterRegistry.js';
import {
  convertQuestionToH5P,
  H5P_QUESTION_ADAPTERS
} from '../../services/h5pExportService.js';

const AI_TYPES = [
  'multiple-choice',
  'true-false',
  'flashcard',
  'guess-the-answer',
  'summary',
  'discussion',
  'matching',
  'ordering',
  'cloze',
  'mark-the-words',
  'single-choice-set',
  'essay',
  'sort-paragraphs',
  'crossword',
  'branching-scenario',
  'documentation-tool',
  'find-the-words',
  'advanced-blanks',
  'flashcards',
  ...TEXT_LESSON_TYPES,
  ...SPEECH_ACTIVITY_TYPES,
  ...DATA_ACTIVITY_TYPES,
  ...PRACTICE_PRESENTATION_TYPES,
  AUDIO_RECORDER_TYPE,
  TEXT_DRAG_DROP_TYPE,
  MEMORY_GAME_TYPE,
  AGAMOTTO_TYPE,
  IMAGE_HOTSPOTS_TYPE,
  IMAGE_JUXTAPOSITION_TYPE,
  IMAGE_PAIR_TYPE,
  IMAGE_HOTSPOT_QUESTION_TYPE,
  MULTIMEDIA_CHOICE_TYPE,
  AUDIO_DICTATION_TYPE,
      IMAGE_SEQUENCING_TYPE,
      IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE,
      VIRTUAL_TOUR_TYPE,
      INTERACTIVE_VIDEO_TYPE,
      COLLAGE_TYPE,
      IMAGE_SLIDER_TYPE,
      'audio',
      IFRAME_TEXT_TYPE,
      AR_SCAVENGER_TYPE
];

const fixtures = {
  [IFRAME_TEXT_TYPE]: { questionText: 'Read the source-grounded explanation.', content: IFRAME_TEXT_DEFINITION.sample },
  [TEXT_DRAG_DROP_TYPE]: { questionText: 'Match the source associations.', content: TEXT_DRAG_DROP_DEFINITION.sample },
  [AUDIO_RECORDER_TYPE]: { questionText: 'Record an explanation.', content: AUDIO_RECORDER_DEFINITION.sample },
  ...Object.fromEntries(TEXT_LESSON_TYPES.map(type => [type, { questionText: 'Text activity.', content: TEXT_LESSON_DEFINITIONS[type].sample }])),
  ...Object.fromEntries(SPEECH_ACTIVITY_TYPES.map(type => [type, { questionText: 'Which process stores light energy?', content: SPEECH_ACTIVITY_DEFINITIONS[type].sample }])),
  ...Object.fromEntries(DATA_ACTIVITY_TYPES.map(type => [type, { questionText: 'Explore the course evidence.', content: DATA_ACTIVITY_DEFINITIONS[type].sample }])),
  ...Object.fromEntries(PRACTICE_PRESENTATION_TYPES.map(type => [type, { questionText: 'Use the source-grounded activity.', content: PRACTICE_PRESENTATION_DEFINITIONS[type].sample }])),
  'multiple-choice': {
    questionText: 'Choose one.',
    content: { options: [{ text: 'Answer', isCorrect: true }] }
  },
  'true-false': { questionText: 'True or false?', correctAnswer: 'true' },
  flashcard: { questionText: 'Front', content: { front: 'Front', back: 'Back' } },
  'guess-the-answer': {
    questionText: 'What concept is being described?',
    content: { solutionLabel: 'Reveal answer', solutionText: 'The adapter pattern' }
  },
  summary: {
    questionText: 'Summarize.',
    content: { keyPoints: [{ title: 'Point', explanation: 'Explanation' }] }
  },
  discussion: { questionText: 'Discuss this topic.' },
  matching: {
    questionText: 'Match the pairs.',
    content: { leftItems: ['A'], rightItems: ['B'], matchingPairs: [['A', 'B']] }
  },
  ordering: {
    questionText: 'Order the steps.',
    content: { items: ['First', 'Second'], correctOrder: ['First', 'Second'] }
  },
  cloze: {
    questionText: 'Complete $$',
    content: { textWithBlanks: 'Complete $$', correctAnswers: ['this'], blankOptions: [] }
  },
  'mark-the-words': {
    questionText: 'Mark the word.',
    content: { text: 'Mark *this* word.' }
  },
  'single-choice-set': {
    questionText: 'Choose one.',
    content: { questions: [{ question: 'Question', answers: ['Correct', 'Wrong'] }] }
  },
  essay: {
    questionText: 'Explain.',
    content: { sampleAnswer: 'Example', keywords: [] }
  },
  'sort-paragraphs': {
    questionText: 'Sort these paragraphs.',
    content: { paragraphs: ['First', 'Second'] }
  },
  crossword: {
    questionText: 'Complete the crossword.',
    content: { words: [{ answer: 'TEST', clue: 'A trial' }, { answer: 'SET', clue: 'A collection' }] }
  },
  'branching-scenario': {
    questionText: 'Choose a path.',
    content: {
      introText: 'Start',
      nodes: [{
        index: 1,
        question: 'Which path will you take?',
        alternatives: [
          { text: 'First path', nextContentId: -1 },
          { text: 'Second path', nextContentId: -1 }
        ]
      }]
    }
  },
  'find-the-words': { questionText: 'Find the words.', content: { wordList: ['force', 'motion'] } },
  'advanced-blanks': { questionText: 'Fill the blank.', content: { textWithBlanks: 'Water freezes at ___ Celsius.', correctAnswers: ['0'], blankOptions: [['0', '100']] } },
  flashcards: { questionText: 'Type the answers.', content: { cards: [{ question: 'Closest star to Earth?', answer: 'Sun' }] } },
  'documentation-tool': {
    questionText: 'Document your work.',
    content: { title: 'Project reflection', pages: [] }
  }
};

describe('H5P type adapter registry', () => {
  test('enables Branching Scenario for its compatible delivery formats', () => {
    expect(getH5PTypeAdapter('branching-scenario')).toMatchObject({ aiEnabled: true, containers: ['standalone', 'mixed-activity'] });
    expect(convertQuestionToH5P({ type: 'branching-scenario', ...fixtures['branching-scenario'] }).library)
      .toBe('H5P.BranchingScenario 1.10');
  });
  test('registers every AI-enabled CREATE question type once', () => {
    expect(listH5PTypeAdapters({ aiEnabled: true }).map(adapter => adapter.type))
      .toEqual(AI_TYPES);
    expect(new Set(AI_TYPES).size).toBe(AI_TYPES.length);
  });

  test.each(AI_TYPES)('%s has a converter that emits its declared native library', type => {
    const metadata = getH5PTypeAdapter(type);
    const adapter = H5P_QUESTION_ADAPTERS[type];
    const question = { type, ...fixtures[type] };
    if (type === 'audio') {
      expect(() => adapter.toH5P(question)).toThrow(expect.objectContaining({ code: 'AUDIO_NARRATION_NOT_MATERIALIZED' }));
      return;
    }
    if (metadata.requiresNativeTemplate) {
      expect(() => adapter.toH5P({ type, content: { nativeActivityVersionId: '507f1f77bcf86cd799439014' } })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
      return;
    }
    const result = adapter.toH5P(question, { learningObjectives: [] });

    expect(metadata.aiEnabled).toBe(true);
    expect(adapter.toH5P).toEqual(expect.any(Function));
    expect(result.library).toBe(metadata.mainLibrary);
    expect(convertQuestionToH5P(question, { learningObjectives: [] }).library)
      .toBe(metadata.mainLibrary);
  });

  test('keeps dependency declarations resolvable by the vendored library registry', () => {
    for (const adapter of listH5PTypeAdapters()) {
      for (const dependency of adapter.dependencies) {
        expect(LIBRARY_REGISTRY[dependency]).toBeDefined();
      }
    }
  });

  test('derives package dependencies from adapter metadata', () => {
    const dependencies = getNeededLibraries(new Set(['matching', 'summary']));

    expect(dependencies).toBeInstanceOf(Set);
    expect([...dependencies]).toEqual(expect.arrayContaining([
      'H5P.DragText',
      'H5P.Question',
      'jQuery.ui',
      'H5P.TextUtilities',
      'H5P.Accordion',
      'H5P.AdvancedText'
    ]));
  });

  test('keeps backend container capabilities aligned with the CREATE matrix', () => {
    expect(getH5PTypesForContainer('question-set')).toEqual([
      'multiple-choice',
      'true-false',
      'cloze',
      'mark-the-words',
      'essay',
      TEXT_DRAG_DROP_TYPE,
      MULTIMEDIA_CHOICE_TYPE
    ]);
    expect(getH5PTypesForContainer('standalone')).toEqual([
      'sort-paragraphs',
      'crossword',
      'branching-scenario',
      'find-the-words',
      'advanced-blanks',
      'flashcards',
      ...TEXT_LESSON_TYPES,
      ...SPEECH_ACTIVITY_TYPES,
      ...DATA_ACTIVITY_TYPES,
      ...PRACTICE_PRESENTATION_TYPES,
      AUDIO_RECORDER_TYPE,
      TEXT_DRAG_DROP_TYPE,
      MEMORY_GAME_TYPE,
      AGAMOTTO_TYPE,
      IMAGE_HOTSPOTS_TYPE,
      IMAGE_JUXTAPOSITION_TYPE,
      IMAGE_PAIR_TYPE,
      IMAGE_HOTSPOT_QUESTION_TYPE,
      MULTIMEDIA_CHOICE_TYPE,
      AUDIO_DICTATION_TYPE,
      IMAGE_SEQUENCING_TYPE,
      IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE,
      VIRTUAL_TOUR_TYPE,
      INTERACTIVE_VIDEO_TYPE,
      COLLAGE_TYPE,
      IMAGE_SLIDER_TYPE,
      'audio',
      IFRAME_TEXT_TYPE,
      AR_SCAVENGER_TYPE
    ]);
  });

  test('converts Guess the Answer with parameters accepted by its official semantics', () => {
    const result = convertQuestionToH5P({
      type: 'guess-the-answer',
      questionText: 'Which pattern separates a type from its H5P converter?',
      content: {
        solutionLabel: 'Reveal the pattern',
        solutionText: 'The adapter pattern'
      }
    });

    expect(result).toMatchObject({
      library: 'H5P.GuessTheAnswer 1.5',
      params: {
        solutionLabel: 'Reveal the pattern',
        solutionText: 'The adapter pattern'
      }
    });
    expect(result.params).not.toHaveProperty('media');
  });

  test('retains the established direct standalone order and appends supported resources', () => {
    expect([...getDirectStandaloneQuestionTypes()]).toEqual([
      'mark-the-words',
      'essay',
      'sort-paragraphs',
      'crossword',
      'branching-scenario',
      'documentation-tool',
      'find-the-words',
      'advanced-blanks',
      'flashcards',
      ...TEXT_LESSON_TYPES,
      ...SPEECH_ACTIVITY_TYPES,
      ...DATA_ACTIVITY_TYPES,
      ...PRACTICE_PRESENTATION_TYPES,
      AUDIO_RECORDER_TYPE,
      TEXT_DRAG_DROP_TYPE,
      MEMORY_GAME_TYPE,
      AGAMOTTO_TYPE,
      IMAGE_HOTSPOTS_TYPE,
      IMAGE_JUXTAPOSITION_TYPE,
      IMAGE_PAIR_TYPE,
      IMAGE_HOTSPOT_QUESTION_TYPE,
      MULTIMEDIA_CHOICE_TYPE,
      AUDIO_DICTATION_TYPE,
      IMAGE_SEQUENCING_TYPE,
      IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE,
      VIRTUAL_TOUR_TYPE,
      INTERACTIVE_VIDEO_TYPE,
      COLLAGE_TYPE,
      IMAGE_SLIDER_TYPE,
      'audio',
      IFRAME_TEXT_TYPE,
      AR_SCAVENGER_TYPE
    ]);
  });

  test('returns null for unknown and container-only types', () => {
    expect(convertQuestionToH5P({ type: 'unknown' })).toBeNull();
    expect(convertQuestionToH5P({ type: 'question-set' })).toBeNull();
  });
});
