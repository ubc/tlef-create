import { AUDIO_RECORDER_TYPE } from '../../services/audioRecorderContracts.js';
import { TEXT_DRAG_DROP_TYPE } from '../../services/textDragDropContracts.js';
import { describe, expect, jest, test } from '@jest/globals';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { TEXT_LESSON_TYPES } from '../../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_TYPES } from '../../services/speechActivityContracts.js';
import { PRACTICE_PRESENTATION_DEFINITIONS, PRACTICE_PRESENTATION_TYPES } from '../../services/practicePresentationContracts.js';
import { DATA_ACTIVITY_TYPES } from '../../services/dataActivityContracts.js';
const actual = await import('../../services/h5pStudioCatalog.js');
const installed = actual.readStudioLibraries();
let libraries = installed;
jest.unstable_mockModule('../../services/h5pStudioCatalog.js', () => ({
  getStudioCatalog: () => ({ libraries }), libraryProblems: actual.libraryProblems
}));
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');

describe('text activity runtime availability before generation', () => {
  test.each(['find-the-words', 'advanced-blanks', 'flashcards', ...TEXT_LESSON_TYPES, ...SPEECH_ACTIVITY_TYPES, ...DATA_ACTIVITY_TYPES, ...PRACTICE_PRESENTATION_TYPES, AUDIO_RECORDER_TYPE, TEXT_DRAG_DROP_TYPE])('%s requires its actual installed dependency closure', type => {
    libraries = installed;
    expect(getQuestionTypeAvailability(type)).toEqual({ available: true });
    const adapter = getH5PTypeAdapter(type);
    const descriptor = installed.get(adapter.mainLibrary).descriptor;
    const dependency = descriptor.preloadedDependencies?.[0] || descriptor.editorDependencies?.[0] || descriptor;
    libraries = new Map(installed);
    libraries.delete(`${dependency.machineName} ${dependency.majorVersion}.${dependency.minorVersion}`);
    expect(getQuestionTypeAvailability(type)).toMatchObject({
      available: false, status: 503, code: 'QUESTION_TYPE_UNAVAILABLE',
      message: expect.stringContaining('Missing installed dependency')
    });
    expect(getQuestionTypeAvailability(type).message).toContain(adapter.label);
    // The new guard does not change unrelated legacy type behavior.
    expect(getQuestionTypeAvailability('multiple-choice')).toEqual({ available: true });
  });
  test('the spoken Set requires its actual nested speech library before generation', () => {
    libraries = new Map(installed);
    libraries.delete('H5P.SpeakTheWords 1.5');
    expect(getQuestionTypeAvailability('speak-the-words-set')).toMatchObject({ available: false, status: 503 });
    libraries = installed;
  });
  test('text Drag and Drop requires its native AdvancedText child even though it is dynamically selected', () => {
    libraries = new Map(installed); libraries.delete('H5P.AdvancedText 1.1');
    expect(getQuestionTypeAvailability(TEXT_DRAG_DROP_TYPE)).toMatchObject({ available: false, status: 503 });
    libraries = installed;
  });
});
