import { isOwnedMediaActivityType } from './ownedMediaActivityTypes';

export type DeliveryTarget = 'h5p-package' | 'canvas-lti';
export type H5PPackageFormat = 'column' | 'interactive-book' | 'question-set' | 'standalone';
export type CanvasLTIFormat = 'mixed-activity';
export type TargetFormat = H5PPackageFormat | CanvasLTIFormat;

export interface DeliveryTargetOption {
  value: DeliveryTarget;
  label: string;
  description: string;
}

export interface TargetFormatOption {
  value: TargetFormat;
  label: string;
  description: string;
}

export interface QuestionTypeOption {
  value: string;
  label: string;
}

export const DELIVERY_TARGETS: DeliveryTargetOption[] = [
  {
    value: 'h5p-package',
    label: 'H5P Package',
    description: 'Download a standard .h5p package for Lumi, WordPress, Moodle, or h5p.org.'
  },
  {
    value: 'canvas-lti',
    label: 'Canvas LTI',
    description: 'Publish through CREATE’s LTI player for Canvas modules.'
  }
];

export const H5P_PACKAGE_FORMATS: TargetFormatOption[] = [
  {
    value: 'question-set',
    label: 'Question Set',
    description: 'Scored quiz format which combines different types of questions in a sequence with text or video feedback'
  },
  {
    value: 'interactive-book',
    label: 'Interactive Book',
    description: 'Chapter-based learning object with Column pages.'
  },
  {
    value: 'column',
    label: 'Column',
    description: 'Flexible page layout with mixed content.'
  },
  {
    value: 'standalone',
    label: 'Standalone',
    description: 'One native H5P activity, including text questions, reflection, presentations, or a learning game.'
  }
];

export const CANVAS_LTI_FORMATS: TargetFormatOption[] = [
  {
    value: 'mixed-activity',
    label: 'Mixed Activity',
    description: 'CREATE player runtime for Canvas LTI; supports all CREATE-renderable question types.'
  }
];

export const TARGET_FORMATS: TargetFormatOption[] = [
  ...H5P_PACKAGE_FORMATS,
  ...CANVAS_LTI_FORMATS
];

export const QUESTION_TYPES: QuestionTypeOption[] = [
  { value: 'multiple-choice', label: 'Multiple Choice' },
  { value: 'true-false', label: 'True/False' },
  { value: 'flashcard', label: 'Flashcard' },
  { value: 'guess-the-answer', label: 'Guess the Answer' },
  { value: 'summary', label: 'Summary' },
  { value: 'discussion', label: 'Discussion' },
  { value: 'matching', label: 'Matching' },
  { value: 'ordering', label: 'Ordering' },
  { value: 'cloze', label: 'Fill in the Blank' },
  { value: 'mark-the-words', label: 'Mark the Words' },
  { value: 'single-choice-set', label: 'Single Choice Set' },
  { value: 'essay', label: 'Essay' },
  { value: 'sort-paragraphs', label: 'Sort Paragraphs' },
  { value: 'crossword', label: 'Crossword' },
  { value: 'branching-scenario', label: 'Branching Scenario' },
  { value: 'documentation-tool', label: 'Documentation Tool' },
  { value: 'find-the-words', label: 'Find the Words' },
  { value: 'advanced-blanks', label: 'Advanced Fill in the Blanks' },
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'structure-strip', label: 'Structure Strip' },
  { value: 'cornell-notes', label: 'Cornell Notes' },
  { value: 'information-wall', label: 'Information Wall' },
  { value: 'personality-quiz', label: 'Personality Quiz' },
  { value: 'advent-calendar', label: 'Advent Calendar' },
  { value: 'game-map', label: 'Game Map' },
  { value: 'impressive-presentation', label: 'Impressive Presentation' },
  { value: 'kewar-code', label: 'KewAr Code' },
  { value: 'speak-the-words', label: 'Speak the Words' },
  { value: 'speak-the-words-set', label: 'Speak the Words Set' },
  { value: 'h5p-summary', label: 'H5P Summary' },
  { value: 'questionnaire', label: 'Questionnaire' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'chart', label: 'Chart' },
  { value: 'arithmetic-quiz', label: 'Arithmetic Quiz' },
  { value: 'course-presentation', label: 'Course Presentation' },
  { value: 'audio-recorder', label: 'Audio Recorder' },
  { value: 'drag-and-drop', label: 'Text Drag and Drop' },
  { value: 'memory-game', label: 'Memory Game' },
  { value: 'agamotto', label: 'Agamotto' },
  { value: 'image-hotspots', label: 'Image Hotspots' },
  { value: 'image-juxtaposition', label: 'Image Juxtaposition' },
  { value: 'image-pair', label: 'Image Pair' },
  { value: 'find-the-hotspot', label: 'Find the Hotspot' },
  { value: 'multimedia-choice', label: 'Multimedia Choice' },
  { value: 'audio-dictation', label: 'Dictation' },
  { value: 'image-sequencing', label: 'Image Sequencing' },
  { value: 'find-multiple-hotspots', label: 'Find Multiple Hotspots' },
  { value: 'virtual-tour', label: 'Virtual Tour (360)' },
  { value: 'interactive-video', label: 'Interactive Video' },
  { value: 'collage', label: 'Collage' },
  { value: 'image-slider', label: 'Image Slider' },
  { value: 'audio', label: 'Audio' },
  { value: 'iframe-embed', label: 'IFrame Embed' },
  { value: 'ar-scavenger', label: 'AR Scavenger' }
];

export const UNAVAILABLE_QUESTION_TYPES: Record<string, string> = {};

export const QUESTION_TYPES_BY_TARGET: Record<TargetFormat, string[]> = {
  column: [
    'multiple-choice',
    'true-false',
    'cloze',
    'mark-the-words',
    'ordering',
    'matching',
    'single-choice-set',
    'essay',
    'flashcard',
    'guess-the-answer',
    'summary',
    'discussion',
    'documentation-tool',
    'h5p-summary', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'find-the-hotspot', 'multimedia-choice', 'collage', 'image-slider', 'audio', 'iframe-embed'
  ],
  'interactive-book': [
    'multiple-choice',
    'true-false',
    'cloze',
    'mark-the-words',
    'ordering',
    'matching',
    'single-choice-set',
    'essay',
    'flashcard',
    'guess-the-answer',
    'summary',
    'discussion',
    'documentation-tool',
    'h5p-summary', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'find-the-hotspot', 'multimedia-choice', 'collage', 'image-slider', 'audio', 'iframe-embed'
  ],
  'question-set': [
    'multiple-choice',
    'true-false',
    'cloze',
    'mark-the-words',
    'essay',
    'drag-and-drop',
    'multimedia-choice'
  ],
  standalone: [
    'crossword',
    'sort-paragraphs',
    'branching-scenario',
    'find-the-words',
    'advanced-blanks',
    'flashcards',
    'structure-strip', 'cornell-notes', 'information-wall', 'personality-quiz',
    'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set',
    'h5p-summary', 'questionnaire', 'timeline', 'chart', 'arithmetic-quiz', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video', 'collage', 'image-slider', 'audio', 'iframe-embed', 'ar-scavenger'
  ],
  'mixed-activity': [
    'multiple-choice',
    'true-false',
    'cloze',
    'mark-the-words',
    'ordering',
    'matching',
    'single-choice-set',
    'essay',
    'flashcard',
    'guess-the-answer',
    'summary',
    'discussion',
    'documentation-tool',
    'crossword',
    'sort-paragraphs',
    'branching-scenario',
    'find-the-words',
    'advanced-blanks',
    'flashcards',
    'structure-strip', 'cornell-notes', 'information-wall', 'personality-quiz',
    'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set',
    'h5p-summary', 'questionnaire', 'timeline', 'chart', 'arithmetic-quiz', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video', 'collage', 'image-slider', 'audio', 'iframe-embed', 'ar-scavenger'
  ]
};

export type PedagogicalApproach = 'support' | 'assess' | 'gamify';

// Mirrors the `allowedTypes` lists in routes/create/services/promptTemplateInitializer.js
// so the UI can show users which H5P question types each AI approach will draw from.
export const QUESTION_TYPES_BY_APPROACH: Record<PedagogicalApproach, string[]> = {
  support: ['flashcard', 'summary', 'mark-the-words', 'flashcards', 'structure-strip', 'cornell-notes', 'information-wall', 'impressive-presentation', 'kewar-code', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'audio-recorder', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'virtual-tour', 'interactive-video', 'collage', 'image-slider', 'audio', 'iframe-embed', 'ar-scavenger'],
  assess: ['multiple-choice', 'true-false', 'single-choice-set', 'essay', 'advanced-blanks', 'speak-the-words', 'speak-the-words-set', 'h5p-summary', 'multimedia-choice', 'audio-dictation'],
  gamify: ['matching', 'ordering', 'cloze', 'discussion', 'crossword', 'sort-paragraphs', 'mark-the-words', 'find-the-words', 'personality-quiz', 'advent-calendar', 'game-map', 'arithmetic-quiz', 'drag-and-drop', 'memory-game', 'image-pair', 'find-the-hotspot', 'image-sequencing', 'find-multiple-hotspots']
};

export function getQuestionTypesForApproach(approach: PedagogicalApproach): QuestionTypeOption[] {
  const allowed = new Set(QUESTION_TYPES_BY_APPROACH[approach]);
  return QUESTION_TYPES.filter(type => allowed.has(type.value));
}

export function getFormatsForDeliveryTarget(deliveryTarget: DeliveryTarget): TargetFormatOption[] {
  return deliveryTarget === 'canvas-lti' ? CANVAS_LTI_FORMATS : H5P_PACKAGE_FORMATS;
}

export function getDefaultFormatForDeliveryTarget(deliveryTarget: DeliveryTarget): TargetFormat {
  return deliveryTarget === 'canvas-lti' ? 'mixed-activity' : 'column';
}

export function getDeliveryTargetForFormat(targetFormat: TargetFormat): DeliveryTarget {
  return targetFormat === 'mixed-activity' ? 'canvas-lti' : 'h5p-package';
}

export function getQuestionTypesForTarget(targetFormat: TargetFormat): QuestionTypeOption[] {
  const allowed = new Set(QUESTION_TYPES_BY_TARGET[targetFormat]);
  return QUESTION_TYPES.filter(type => allowed.has(type.value));
}

export function getBlueprintQuestionTypes(format: TargetFormat) {
  return getQuestionTypesForTarget(format).filter(type => !isOwnedMediaActivityType(type.value));
}

export function getFallbackQuestionType(targetFormat: TargetFormat): string {
  return QUESTION_TYPES_BY_TARGET[targetFormat][0] || QUESTION_TYPES[0].value;
}

export function isQuestionTypeAllowedForTarget(type: string, targetFormat: TargetFormat): boolean {
  return QUESTION_TYPES_BY_TARGET[targetFormat].includes(type);
}

export function normalizeQuestionTypeForTarget(type: string, targetFormat: TargetFormat): string {
  return isQuestionTypeAllowedForTarget(type, targetFormat)
    ? type
    : getFallbackQuestionType(targetFormat);
}

export function getUnsupportedQuestionTypesForTarget(types: string[], targetFormat: TargetFormat): QuestionTypeOption[] {
  const seen = new Set<string>();
  return types.reduce<QuestionTypeOption[]>((unsupported, type) => {
    if (seen.has(type) || isQuestionTypeAllowedForTarget(type, targetFormat)) {
      return unsupported;
    }
    seen.add(type);
    unsupported.push(QUESTION_TYPES.find(option => option.value === type) || { value: type, label: type });
    return unsupported;
  }, []);
}
