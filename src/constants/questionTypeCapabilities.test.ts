import { describe, expect, it } from 'vitest';
import {
  getDefaultFormatForDeliveryTarget,
  getFormatsForDeliveryTarget,
  H5P_PACKAGE_FORMATS,
  QUESTION_TYPES,
  UNAVAILABLE_QUESTION_TYPES,
  QUESTION_TYPES_BY_TARGET,
  QUESTION_TYPES_BY_APPROACH
} from './questionTypeCapabilities';
import {
  getH5PTypesForContainer,
  listH5PTypeAdapters
} from '../../routes/create/config/h5pTypeAdapterRegistry.js';

describe('H5P package format presentation', () => {
  it('shows formats in the order requested for Generate Questions', () => {
    expect(H5P_PACKAGE_FORMATS.map(format => format.label)).toEqual([
      'Question Set',
      'Interactive Book',
      'Column',
      'Standalone'
    ]);
    expect(getFormatsForDeliveryTarget('h5p-package')).toBe(H5P_PACKAGE_FORMATS);
  });

  it('uses the approved Question Set description', () => {
    expect(H5P_PACKAGE_FORMATS.find(format => format.value === 'question-set')?.description)
      .toBe('Scored quiz format which combines different types of questions in a sequence with text or video feedback');
  });

  it('does not change the existing default format when display order changes', () => {
    expect(getDefaultFormatForDeliveryTarget('h5p-package')).toBe('column');
    expect(getDefaultFormatForDeliveryTarget('canvas-lti')).toBe('mixed-activity');
  });
});

describe('H5P adapter capability parity', () => {
  it('offers saved-template AR Scavenger only as source-native support in Standalone and Mixed', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'ar-scavenger')?.label).toBe('AR Scavenger');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('ar-scavenger');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('ar-scavenger');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('ar-scavenger');
    for (const purpose of ['assess', 'gamify'] as const) expect(QUESTION_TYPES_BY_APPROACH[purpose]).not.toContain('ar-scavenger');
  });
  it('offers IFrame Embed as ungraded embedded-reading support only in its four audited layouts', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'iframe-embed')?.label).toBe('IFrame Embed');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('iframe-embed');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('iframe-embed');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('iframe-embed');
    for (const purpose of ['assess', 'gamify'] as const) expect(QUESTION_TYPES_BY_APPROACH[purpose]).not.toContain('iframe-embed');
  });
  it('offers generated Audio as ungraded learning support in four compatible layouts', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'audio')?.label).toBe('Audio');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('audio');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('audio');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('audio');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('audio');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('audio');
  });
  it('offers source-native Interactive Video with an explicit owned template in Standalone and Mixed', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'interactive-video')?.label).toBe('Interactive Video');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('interactive-video');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('interactive-video');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('interactive-video');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('interactive-video');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('interactive-video');
  });
  it('offers template-required Virtual Tour only as ungraded learning support in Standalone and Mixed', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'virtual-tour')?.label).toBe('Virtual Tour (360)');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('virtual-tour');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('virtual-tour');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('virtual-tour');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('virtual-tour');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('virtual-tour');
  });

  it('offers the template-required multiple-target identity only for gamify in Standalone and Mixed', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'find-multiple-hotspots')?.label).toBe('Find Multiple Hotspots');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('find-multiple-hotspots');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('find-multiple-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('find-multiple-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('find-multiple-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('find-multiple-hotspots');
  });

  it('offers a separate owned-audio Dictation assessment only in Standalone and Mixed Activity', () => {
    expect(QUESTION_TYPES).toHaveLength(54);
    expect(QUESTION_TYPES.find(type => type.value === 'audio-dictation')?.label).toBe('Dictation');
    expect(QUESTION_TYPES.find(type => type.value === 'dictation')).toBeUndefined();
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('audio-dictation');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('audio-dictation');
    expect(QUESTION_TYPES_BY_APPROACH.assess).toContain('audio-dictation');
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('audio-dictation');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('audio-dictation');
  });
  it('offers template-required Multimedia Choice assessment in all five audited formats', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'multimedia-choice')?.label).toBe('Multimedia Choice');
    for (const target of Object.keys(QUESTION_TYPES_BY_TARGET)) expect(QUESTION_TYPES_BY_TARGET[target as keyof typeof QUESTION_TYPES_BY_TARGET]).toContain('multimedia-choice');
    expect(QUESTION_TYPES_BY_APPROACH.assess).toContain('multimedia-choice');
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('multimedia-choice');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('multimedia-choice');
  });
  it('offers Find the Hotspot as template-required gamify in four audited formats, separate from popup reading', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'find-the-hotspot')?.label).toBe('Find the Hotspot');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('find-the-hotspot');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('find-the-hotspot');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('find-the-hotspot');
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('find-the-hotspot');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('find-the-hotspot');
  });
  it('offers Image Hotspots as template-required support in its audited four formats', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'image-hotspots')?.label).toBe('Image Hotspots');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('image-hotspots');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('image-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('image-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('image-hotspots');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('image-hotspots');
  });
  it('offers native-graded Image Pair only for gamify in Standalone and Mixed Activity', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'image-pair')?.label).toBe('Image Pair');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('image-pair');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('image-pair');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('image-pair');
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('image-pair');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('image-pair');
  });
  it('offers Image Juxtaposition only as template-required support in Standalone and Mixed Activity', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'image-juxtaposition')?.label).toBe('Image Juxtaposition');
    for (const target of ['standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('image-juxtaposition');
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain('image-juxtaposition');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('image-juxtaposition');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('image-juxtaposition');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('image-juxtaposition');
  });
  it('offers template-required Agamotto only as learning support in its audited four containers', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'agamotto')?.label).toBe('Agamotto');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('agamotto');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('agamotto');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('agamotto');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('agamotto');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('agamotto');
  });
  it('offers owned-template Memory Game for gamified native delivery, excluding Question Set', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'memory-game')?.label).toBe('Memory Game');
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain('memory-game');
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain('memory-game');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('memory-game');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('memory-game');
  });
  it('registers every frontend AI question type in the backend adapter registry', () => {
    expect(listH5PTypeAdapters({ aiEnabled: true }).map(adapter => adapter.type))
      .toEqual(QUESTION_TYPES.filter(type => !UNAVAILABLE_QUESTION_TYPES[type.value]).map(type => type.value));
  });

  it.each(Object.keys(QUESTION_TYPES_BY_TARGET))(
    'keeps the %s container matrix aligned with backend adapters',
    target => {
      expect(new Set(getH5PTypesForContainer(target)))
        .toEqual(new Set(QUESTION_TYPES_BY_TARGET[target as keyof typeof QUESTION_TYPES_BY_TARGET]));
    }
  );

  it.each(['find-the-words', 'advanced-blanks', 'flashcards', 'structure-strip', 'cornell-notes', 'information-wall',
    'personality-quiz', 'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set', 'arithmetic-quiz'])('keeps %s out of unsupported official containers', type => {
    expect(QUESTION_TYPES_BY_TARGET.standalone).toContain(type);
    expect(QUESTION_TYPES_BY_TARGET['mixed-activity']).toContain(type);
    for (const target of ['column', 'interactive-book', 'question-set'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).not.toContain(type);
  });

  it.each(['h5p-summary', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'audio-recorder'])('allows %s only in its audited containers', type => {
    for (const target of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as const) expect(QUESTION_TYPES_BY_TARGET[target]).toContain(type);
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain(type);
  });
  it('distinguishes native H5P Summary assessment from legacy Summary and non-graded support resources', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'summary')?.label).toBe('Summary');
    expect(QUESTION_TYPES.find(type => type.value === 'h5p-summary')?.label).toBe('H5P Summary');
    expect(QUESTION_TYPES_BY_APPROACH.assess).toContain('h5p-summary');
    for (const type of ['questionnaire', 'timeline', 'chart']) expect(QUESTION_TYPES_BY_APPROACH.support).toContain(type);
    expect(QUESTION_TYPES_BY_APPROACH.support).not.toContain('h5p-summary');
  });
  it('offers random Arithmetic Quiz as gamified practice and Course Presentation as reading support', () => {
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('arithmetic-quiz');
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('course-presentation');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('course-presentation');
  });
  it('offers Audio Recorder as non-graded learning support rather than spoken-answer assessment', () => {
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain('audio-recorder');
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain('audio-recorder');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain('audio-recorder');
  });
  it('offers text-only Drag and Drop as gamified practice in all five audited formats', () => {
    expect(QUESTION_TYPES.find(type => type.value === 'drag-and-drop')?.label).toBe('Text Drag and Drop');
    for (const target of Object.keys(QUESTION_TYPES_BY_TARGET)) expect(QUESTION_TYPES_BY_TARGET[target as keyof typeof QUESTION_TYPES_BY_TARGET]).toContain('drag-and-drop');
    expect(QUESTION_TYPES_BY_APPROACH.gamify).toContain('drag-and-drop');
    for (const approach of ['support', 'assess'] as const) expect(QUESTION_TYPES_BY_APPROACH[approach]).not.toContain('drag-and-drop');
  });
});
