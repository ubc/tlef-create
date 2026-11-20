import { COLLAGE_TYPE, COLLAGE_DEFINITION } from '../services/collageActivityContracts.js';
import { IMAGE_SLIDER_TYPE, IMAGE_SLIDER_DEFINITION } from '../services/imageSliderActivityContracts.js';
import { INTERACTIVE_VIDEO_TYPE, INTERACTIVE_VIDEO_DEFINITION } from '../services/interactiveVideoActivityContracts.js';
import { VIRTUAL_TOUR_TYPE, VIRTUAL_TOUR_DEFINITION } from '../services/virtualTourActivityContracts.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE, IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION } from '../services/imageMultipleHotspotQuestionActivityContracts.js';
import { IMAGE_SEQUENCING_TYPE, IMAGE_SEQUENCING_DEFINITION } from '../services/imageSequencingActivityContracts.js';
import { TEXT_LESSON_DEFINITIONS } from '../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_DEFINITIONS, SPEECH_REVIEW_GUIDANCE } from '../services/speechActivityContracts.js';
import { DATA_ACTIVITY_DEFINITIONS } from '../services/dataActivityContracts.js';
import { PRACTICE_PRESENTATION_DEFINITIONS } from '../services/practicePresentationContracts.js';
import { AUDIO_RECORDER_TYPE, AUDIO_RECORDER_DEFINITION } from '../services/audioRecorderContracts.js';
import { MEMORY_GAME_TYPE, MEMORY_GAME_DEFINITION } from '../services/memoryGameContracts.js';
import { AGAMOTTO_TYPE, AGAMOTTO_DEFINITION } from '../services/agamottoActivityContracts.js';
import { IMAGE_HOTSPOTS_TYPE, IMAGE_HOTSPOTS_DEFINITION } from '../services/imageHotspotsActivityContracts.js';
import { IMAGE_JUXTAPOSITION_TYPE, IMAGE_JUXTAPOSITION_DEFINITION } from '../services/imageJuxtapositionActivityContracts.js';
import { IMAGE_PAIR_TYPE, IMAGE_PAIR_DEFINITION } from '../services/imagePairActivityContracts.js';
import { IMAGE_HOTSPOT_QUESTION_TYPE, IMAGE_HOTSPOT_QUESTION_DEFINITION } from '../services/imageHotspotQuestionActivityContracts.js';
import { MULTIMEDIA_CHOICE_TYPE, MULTIMEDIA_CHOICE_DEFINITION } from '../services/multimediaChoiceActivityContracts.js';
import { AUDIO_DICTATION_TYPE, AUDIO_DICTATION_DEFINITION } from '../services/audioDictationActivityContracts.js';
import { TEXT_DRAG_DROP_TYPE, TEXT_DRAG_DROP_DEFINITION } from '../services/textDragDropContracts.js';
import { AUDIO_NARRATION_TYPE, AUDIO_NARRATION_LIBRARY, AUDIO_NARRATION_REVIEW_GUIDANCE } from '../services/audioNarrationContracts.js';
import { IFRAME_TEXT_TYPE, IFRAME_TEXT_LIBRARY, IFRAME_TEXT_REVIEW_GUIDANCE } from '../services/iframeTextContracts.js';
import { AR_SCAVENGER_TYPE, AR_SCAVENGER_DEFINITION } from '../services/arScavengerActivityContracts.js';

/**
 * Canonical backend registry for mapping CREATE question types to native H5P
 * libraries. Conversion code consumes this metadata instead of maintaining a
 * second set of dependency and standalone-export switches.
 *
 * `aiEnabled` means the type is exposed in CREATE's AI authoring workflow.
 * Legacy adapters remain registered so existing questions can still export.
 */
const adapterDefinitions = [
  {
    type: 'multiple-choice',
    label: 'Multiple Choice',
    mainLibrary: 'H5P.MultiChoice 1.16',
    dependencies: ['H5P.MultiChoice', 'H5P.Question'],
    containers: ['column', 'interactive-book', 'question-set', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'true-false',
    label: 'True/False',
    mainLibrary: 'H5P.TrueFalse 1.8',
    dependencies: ['H5P.TrueFalse', 'H5P.Question'],
    containers: ['column', 'interactive-book', 'question-set', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'flashcard',
    label: 'Flashcard',
    mainLibrary: 'H5P.Dialogcards 1.9',
    dependencies: ['H5P.Dialogcards', 'H5P.Audio'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'guess-the-answer',
    label: 'Guess the Answer',
    mainLibrary: 'H5P.GuessTheAnswer 1.5',
    dependencies: ['H5P.GuessTheAnswer', 'FontAwesome'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'summary',
    label: 'Summary',
    mainLibrary: 'H5P.Accordion 1.0',
    dependencies: ['H5P.Accordion', 'H5P.AdvancedText'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'discussion',
    label: 'Discussion',
    mainLibrary: 'H5P.AdvancedText 1.1',
    dependencies: ['H5P.AdvancedText'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'matching',
    label: 'Matching',
    mainLibrary: 'H5P.DragText 1.10',
    dependencies: ['H5P.DragText', 'H5P.Question', 'jQuery.ui', 'H5P.TextUtilities'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'ordering',
    label: 'Ordering',
    mainLibrary: 'H5P.DragText 1.10',
    dependencies: ['H5P.DragText', 'H5P.Question', 'jQuery.ui', 'H5P.TextUtilities'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'cloze',
    label: 'Fill in the Blank',
    mainLibrary: 'H5P.Blanks 1.14',
    dependencies: ['H5P.Blanks', 'H5P.Question', 'H5P.TextUtilities'],
    containers: ['column', 'interactive-book', 'question-set', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'mark-the-words',
    label: 'Mark the Words',
    mainLibrary: 'H5P.MarkTheWords 1.11',
    dependencies: ['H5P.MarkTheWords', 'H5P.Question'],
    containers: ['column', 'interactive-book', 'question-set', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'single-choice-set',
    label: 'Single Choice Set',
    mainLibrary: 'H5P.SingleChoiceSet 1.11',
    dependencies: ['H5P.SingleChoiceSet', 'H5P.Question', 'H5P.Transition'],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true
  },
  {
    type: 'essay',
    label: 'Essay',
    mainLibrary: 'H5P.Essay 1.5',
    dependencies: ['H5P.Essay', 'H5P.Question', 'H5P.TextUtilities'],
    containers: ['column', 'interactive-book', 'question-set', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'sort-paragraphs',
    label: 'Sort Paragraphs',
    mainLibrary: 'H5P.SortParagraphs 0.11',
    dependencies: ['H5P.SortParagraphs', 'H5P.Question'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'crossword',
    label: 'Crossword',
    mainLibrary: 'H5P.Crossword 0.5',
    dependencies: ['H5P.Crossword', 'H5P.Question', 'H5P.Image', 'H5P.MaterialDesignIcons', 'jQuery.ui'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'branching-scenario',
    label: 'Branching Scenario',
    mainLibrary: 'H5P.BranchingScenario 1.10',
    dependencies: ['H5P.BranchingScenario', 'H5P.BranchingQuestion', 'H5P.AdvancedText'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'documentation-tool',
    label: 'Documentation Tool',
    mainLibrary: 'H5P.DocumentationTool 1.8',
    dependencies: [
      'H5P.DocumentationTool',
      'H5P.StandardPage',
      'H5P.GoalsPage',
      'H5P.GoalsAssessmentPage',
      'H5P.DocumentExportPage',
      'H5P.TextInputField',
      'H5P.Text'
    ],
    containers: ['column', 'interactive-book', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'find-the-words',
    label: 'Find the Words',
    semanticReviewGuidance: 'Find the Words intentionally stores a task description and a target wordList, rather than an authored letter grid or coordinates. The official H5P runtime creates the playable randomized grid and places the supplied words at playback. The absence of a static grid is required, not invalid content. Check vocabulary relevance, spelling, requested term count and instructional fit; the target vocabulary is the answer key. Reject an authored grid or unsupported fixed-placement claim. Do not pretend this text check inspects the eventual random grid. An explicit instructor request for a fixed grid or exact placement still needs a compatible implementation; do not excuse that unmet requirement.',
    mainLibrary: 'H5P.FindTheWords 1.4',
    dependencies: ['H5P.FindTheWords'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'advanced-blanks',
    label: 'Advanced Fill in the Blanks',
    mainLibrary: 'H5P.AdvancedBlanks 1.4',
    dependencies: ['H5P.AdvancedBlanks', 'H5P.Question'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  {
    type: 'flashcards',
    label: 'Flashcards',
    mainLibrary: 'H5P.Flashcards 1.7',
    dependencies: ['H5P.Flashcards'],
    containers: ['standalone', 'mixed-activity'],
    aiEnabled: true,
    directStandaloneExport: true
  },
  ...Object.entries(TEXT_LESSON_DEFINITIONS).map(([type, definition]) => ({
    type, label: definition.label, mainLibrary: definition.library,
    dependencies: [definition.library.split(' ')[0], ...(definition.dependencies || [])],
    containers: ['standalone', 'mixed-activity'], aiEnabled: true,
    directStandaloneExport: true, semanticReviewGuidance: definition.review
  })),
  ...Object.entries(SPEECH_ACTIVITY_DEFINITIONS).map(([type, definition]) => ({
    type, label: definition.label, mainLibrary: definition.library,
    dependencies: [definition.library.split(' ')[0], ...definition.dependencies],
    containers: ['standalone', 'mixed-activity'], aiEnabled: true,
    directStandaloneExport: true, semanticReviewGuidance: SPEECH_REVIEW_GUIDANCE
  })),
  ...Object.entries(DATA_ACTIVITY_DEFINITIONS).map(([type, definition]) => ({
    type, label: definition.label, mainLibrary: definition.library,
    dependencies: [definition.library.split(' ')[0], ...definition.dependencies],
    containers: definition.containers, aiEnabled: true,
    directStandaloneExport: true, semanticReviewGuidance: definition.review
  })),
  ...Object.entries(PRACTICE_PRESENTATION_DEFINITIONS).map(([type, definition]) => ({
    type, label: definition.label, mainLibrary: definition.library,
    nativeLibraryAliases: definition.nativeLibraryAliases,
    dependencies: [definition.library.split(' ')[0], ...definition.dependencies],
    containers: definition.containers, aiEnabled: true,
    directStandaloneExport: true, semanticReviewGuidance: definition.review
  })),
  {
    type: AUDIO_RECORDER_TYPE, label: AUDIO_RECORDER_DEFINITION.label, mainLibrary: AUDIO_RECORDER_DEFINITION.library,
    dependencies: ['H5P.AudioRecorder'], containers: AUDIO_RECORDER_DEFINITION.containers,
    aiEnabled: true, directStandaloneExport: true, semanticReviewGuidance: AUDIO_RECORDER_DEFINITION.review
  },
  {
    type: TEXT_DRAG_DROP_TYPE, label: TEXT_DRAG_DROP_DEFINITION.label, mainLibrary: TEXT_DRAG_DROP_DEFINITION.library,
    nativeLibraryAliases: TEXT_DRAG_DROP_DEFINITION.nativeLibraryAliases,
    dependencies: ['H5P.DragQuestion', 'H5P.AdvancedText', 'H5P.Question'], containers: TEXT_DRAG_DROP_DEFINITION.containers,
    aiEnabled: true, directStandaloneExport: true, semanticReviewGuidance: TEXT_DRAG_DROP_DEFINITION.review
  },
  {
    type: MEMORY_GAME_TYPE, label: MEMORY_GAME_DEFINITION.label, mainLibrary: MEMORY_GAME_DEFINITION.library,
    dependencies: MEMORY_GAME_DEFINITION.dependencies, containers: MEMORY_GAME_DEFINITION.containers,
    aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true, semanticReviewGuidance: MEMORY_GAME_DEFINITION.review
  },
  {
    type: AGAMOTTO_TYPE, label: AGAMOTTO_DEFINITION.label, mainLibrary: AGAMOTTO_DEFINITION.library,
    dependencies: AGAMOTTO_DEFINITION.dependencies, containers: AGAMOTTO_DEFINITION.containers,
    purpose: AGAMOTTO_DEFINITION.purpose, graded: false, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: AGAMOTTO_DEFINITION.review
  },
  {
    type: IMAGE_HOTSPOTS_TYPE, label: IMAGE_HOTSPOTS_DEFINITION.label, mainLibrary: IMAGE_HOTSPOTS_DEFINITION.library,
    dependencies: IMAGE_HOTSPOTS_DEFINITION.dependencies, containers: IMAGE_HOTSPOTS_DEFINITION.containers,
    purpose: IMAGE_HOTSPOTS_DEFINITION.purpose, graded: false, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: IMAGE_HOTSPOTS_DEFINITION.review
  },
  {
    type: IMAGE_JUXTAPOSITION_TYPE, label: IMAGE_JUXTAPOSITION_DEFINITION.label, mainLibrary: IMAGE_JUXTAPOSITION_DEFINITION.library,
    dependencies: IMAGE_JUXTAPOSITION_DEFINITION.dependencies, containers: IMAGE_JUXTAPOSITION_DEFINITION.containers,
    purpose: IMAGE_JUXTAPOSITION_DEFINITION.purpose, graded: false, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: IMAGE_JUXTAPOSITION_DEFINITION.review
  },
  {
    type: IMAGE_PAIR_TYPE, label: IMAGE_PAIR_DEFINITION.label, mainLibrary: IMAGE_PAIR_DEFINITION.library,
    dependencies: IMAGE_PAIR_DEFINITION.dependencies, containers: IMAGE_PAIR_DEFINITION.containers,
    purpose: IMAGE_PAIR_DEFINITION.purpose, graded: true, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: IMAGE_PAIR_DEFINITION.review
  },
  {
    type: IMAGE_HOTSPOT_QUESTION_TYPE, label: IMAGE_HOTSPOT_QUESTION_DEFINITION.label, mainLibrary: IMAGE_HOTSPOT_QUESTION_DEFINITION.library,
    dependencies: IMAGE_HOTSPOT_QUESTION_DEFINITION.dependencies, containers: IMAGE_HOTSPOT_QUESTION_DEFINITION.containers,
    purpose: IMAGE_HOTSPOT_QUESTION_DEFINITION.purpose, graded: true, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: IMAGE_HOTSPOT_QUESTION_DEFINITION.review
  },
  {
    type: MULTIMEDIA_CHOICE_TYPE, label: MULTIMEDIA_CHOICE_DEFINITION.label, mainLibrary: MULTIMEDIA_CHOICE_DEFINITION.library,
    dependencies: MULTIMEDIA_CHOICE_DEFINITION.dependencies, containers: MULTIMEDIA_CHOICE_DEFINITION.containers,
    purpose: MULTIMEDIA_CHOICE_DEFINITION.purpose, graded: true, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: MULTIMEDIA_CHOICE_DEFINITION.review
  },
  {
    type: AUDIO_DICTATION_TYPE, label: AUDIO_DICTATION_DEFINITION.label, mainLibrary: AUDIO_DICTATION_DEFINITION.library,
    dependencies: AUDIO_DICTATION_DEFINITION.dependencies, containers: AUDIO_DICTATION_DEFINITION.containers,
    purpose: AUDIO_DICTATION_DEFINITION.purpose, graded: true, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: AUDIO_DICTATION_DEFINITION.review
  },
  {
    type: IMAGE_SEQUENCING_TYPE, label: IMAGE_SEQUENCING_DEFINITION.label, mainLibrary: IMAGE_SEQUENCING_DEFINITION.library,
    dependencies: IMAGE_SEQUENCING_DEFINITION.dependencies, containers: IMAGE_SEQUENCING_DEFINITION.containers,
    purpose: IMAGE_SEQUENCING_DEFINITION.purpose, graded: true, aiEnabled: true, requiresNativeTemplate: true,
    directStandaloneExport: true, semanticReviewGuidance: IMAGE_SEQUENCING_DEFINITION.review
  },
  {
    type: IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE, label: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.label,
    mainLibrary: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.library, dependencies: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.dependencies,
    containers: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.containers, purpose: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.purpose,
    graded: true, aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true,
    semanticReviewGuidance: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review
  },
  {
    type: VIRTUAL_TOUR_TYPE, label: VIRTUAL_TOUR_DEFINITION.label,
    mainLibrary: VIRTUAL_TOUR_DEFINITION.library, dependencies: VIRTUAL_TOUR_DEFINITION.dependencies,
    containers: VIRTUAL_TOUR_DEFINITION.containers, purpose: VIRTUAL_TOUR_DEFINITION.purpose,
    graded: false, aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true,
    semanticReviewGuidance: VIRTUAL_TOUR_DEFINITION.review
  },
  {
    type: INTERACTIVE_VIDEO_TYPE, label: INTERACTIVE_VIDEO_DEFINITION.label,
    mainLibrary: INTERACTIVE_VIDEO_DEFINITION.library, dependencies: INTERACTIVE_VIDEO_DEFINITION.dependencies,
    containers: INTERACTIVE_VIDEO_DEFINITION.containers, purpose: INTERACTIVE_VIDEO_DEFINITION.purpose,
    scoringMode: 'source-native', aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true,
    semanticReviewGuidance: INTERACTIVE_VIDEO_DEFINITION.review
  },
  {
    type: 'free-text',
    label: 'Free Text',
    mainLibrary: 'H5P.FreeTextQuestion 1.0',
    dependencies: ['H5P.FreeTextQuestion', 'H5P.CKEditor'],
    containers: [],
    aiEnabled: false
  },
  {
    type: 'open-ended',
    label: 'Open Ended',
    mainLibrary: 'H5P.OpenEndedQuestion 1.0',
    dependencies: ['H5P.OpenEndedQuestion'],
    containers: [],
    aiEnabled: false
  },
  {
    type: 'simple-multi-choice',
    label: 'Simple Multi Choice',
    mainLibrary: 'H5P.SimpleMultiChoice 1.1',
    dependencies: ['H5P.SimpleMultiChoice'],
    containers: [],
    aiEnabled: false
  },
  {
    type: 'dictation',
    label: 'Dictation',
    mainLibrary: 'H5P.Dictation 1.4',
    dependencies: ['H5P.Dictation', 'H5P.Question', 'H5P.Audio', 'H5P.TextUtilities'],
    containers: [],
    aiEnabled: false
  },
  {
    type: 'question-set',
    label: 'Question Set',
    mainLibrary: 'H5P.QuestionSet 1.20',
    dependencies: ['H5P.QuestionSet', 'H5P.Video'],
    containers: [],
    aiEnabled: false,
    convertible: false
  },
  {
    type: COLLAGE_TYPE, label: COLLAGE_DEFINITION.label,
    mainLibrary: COLLAGE_DEFINITION.library, dependencies: COLLAGE_DEFINITION.dependencies,
    containers: COLLAGE_DEFINITION.containers, purpose: COLLAGE_DEFINITION.purpose,
    graded: false, aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true,
    semanticReviewGuidance: COLLAGE_DEFINITION.review
  },
  {
    type: IMAGE_SLIDER_TYPE, label: IMAGE_SLIDER_DEFINITION.label,
    mainLibrary: IMAGE_SLIDER_DEFINITION.library, dependencies: IMAGE_SLIDER_DEFINITION.dependencies,
    containers: IMAGE_SLIDER_DEFINITION.containers, purpose: IMAGE_SLIDER_DEFINITION.purpose,
    graded: false, aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true,
    semanticReviewGuidance: IMAGE_SLIDER_DEFINITION.review
  },
  {
    type: AUDIO_NARRATION_TYPE, label: 'Audio', mainLibrary: AUDIO_NARRATION_LIBRARY,
    dependencies: ['H5P.Audio', 'FontAwesome'], containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
    purpose: 'listening-resource', graded: false, aiEnabled: true, directStandaloneExport: true,
    semanticReviewGuidance: AUDIO_NARRATION_REVIEW_GUIDANCE
  },
  {
    type: IFRAME_TEXT_TYPE, label: 'IFrame Embed', mainLibrary: IFRAME_TEXT_LIBRARY,
    dependencies: ['H5P.IFrameEmbed'], containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
    purpose: 'support', graded: false, aiEnabled: true, directStandaloneExport: true,
    semanticReviewGuidance: IFRAME_TEXT_REVIEW_GUIDANCE
  },
  {
    type: AR_SCAVENGER_TYPE, label: AR_SCAVENGER_DEFINITION.label, mainLibrary: AR_SCAVENGER_DEFINITION.library,
    dependencies: ['H5P.ARScavenger'], containers: AR_SCAVENGER_DEFINITION.containers,
    purpose: AR_SCAVENGER_DEFINITION.purpose, scoringMode: 'source-native',
    requiresNativeTemplate: true, aiEnabled: true, directStandaloneExport: true,
    semanticReviewGuidance: AR_SCAVENGER_DEFINITION.review
  }
];

export const H5P_TYPE_ADAPTERS = Object.freeze(Object.fromEntries(
  adapterDefinitions.map(definition => [
    definition.type,
    Object.freeze({
      ...definition,
      nativeLibraryAliases: Object.freeze([...(definition.nativeLibraryAliases || [])]),
      dependencies: Object.freeze([...definition.dependencies]),
      containers: Object.freeze([...definition.containers]),
      aiEnabled: Boolean(definition.aiEnabled),
      convertible: definition.convertible !== false,
      directStandaloneExport: Boolean(definition.directStandaloneExport)
    })
  ])
));

export function getH5PTypeAdapter(type) {
  return typeof type === 'string' && Object.hasOwn(H5P_TYPE_ADAPTERS, type) ? H5P_TYPE_ADAPTERS[type] : null;
}

// Explicit app-owned minor aliases preserve normal container pins while the
// Studio catalog exposes the latest compatible native authoring version.
export const h5pAdapterAcceptsLibrary = (adapter, library) => Boolean(adapter
  && (adapter.mainLibrary === library || adapter.nativeLibraryAliases?.includes(library)));

export function listH5PTypeAdapters({ aiEnabled } = {}) {
  const adapters = Object.values(H5P_TYPE_ADAPTERS);
  if (aiEnabled === undefined) return adapters;
  return adapters.filter(adapter => adapter.aiEnabled === aiEnabled);
}

export function getH5PTypeDependencies(type) {
  return getH5PTypeAdapter(type)?.dependencies || [];
}

export function isH5PTypeAllowedInContainer(type, container) {
  return Boolean(getH5PTypeAdapter(type)?.containers.includes(container));
}

export function getH5PTypesForContainer(container, { aiEnabled = true } = {}) {
  return listH5PTypeAdapters({ aiEnabled })
    .filter(adapter => adapter.containers.includes(container))
    .map(adapter => adapter.type);
}

export function getDirectStandaloneQuestionTypes() {
  return new Set(
    listH5PTypeAdapters()
      .filter(adapter => adapter.directStandaloneExport)
      .map(adapter => adapter.type)
  );
}

export default H5P_TYPE_ADAPTERS;
