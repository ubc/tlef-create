import { COLLAGE_TYPE } from '../services/collageActivityContracts.js';
import { IMAGE_SLIDER_TYPE } from '../services/imageSliderActivityContracts.js';
import { VIRTUAL_TOUR_TYPE } from '../services/virtualTourActivityContracts.js';
import { INTERACTIVE_VIDEO_TYPE } from '../services/interactiveVideoActivityContracts.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE } from '../services/imageMultipleHotspotQuestionActivityContracts.js';
import { IMAGE_SEQUENCING_TYPE } from '../services/imageSequencingActivityContracts.js';
import { getStudioCatalog, libraryProblems } from '../services/h5pStudioCatalog.js';
import { getH5PTypeAdapter } from '../config/h5pTypeAdapterRegistry.js';
import { TEXT_LESSON_TYPES } from '../services/textLessonContracts.js';
import { SPEECH_ACTIVITY_TYPES } from '../services/speechActivityContracts.js';
import { DATA_ACTIVITY_TYPES } from '../services/dataActivityContracts.js';
import { PRACTICE_PRESENTATION_TYPES } from '../services/practicePresentationContracts.js';
import { AUDIO_RECORDER_TYPE } from '../services/audioRecorderContracts.js';
import { TEXT_DRAG_DROP_TYPE } from '../services/textDragDropContracts.js';
import { MEMORY_GAME_TYPE } from '../services/memoryGameContracts.js';
import { AGAMOTTO_TYPE } from '../services/agamottoActivityContracts.js';
import { IMAGE_HOTSPOTS_TYPE } from '../services/imageHotspotsActivityContracts.js';
import { IMAGE_JUXTAPOSITION_TYPE } from '../services/imageJuxtapositionActivityContracts.js';
import { IMAGE_PAIR_TYPE } from '../services/imagePairActivityContracts.js';
import { IMAGE_HOTSPOT_QUESTION_TYPE } from '../services/imageHotspotQuestionActivityContracts.js';
import { MULTIMEDIA_CHOICE_TYPE } from '../services/multimediaChoiceActivityContracts.js';
import { AUDIO_DICTATION_TYPE } from '../services/audioDictationActivityContracts.js';
import LIBRARY_REGISTRY from '../config/h5pLibraryRegistry.js';
import { IFRAME_TEXT_TYPE } from '../services/iframeTextContracts.js';
import { AR_SCAVENGER_TYPE } from '../services/arScavengerActivityContracts.js';

const checkedTypes = new Set(['audio', 'branching-scenario', 'find-the-words', 'advanced-blanks', 'flashcards', ...TEXT_LESSON_TYPES, ...SPEECH_ACTIVITY_TYPES, ...DATA_ACTIVITY_TYPES, ...PRACTICE_PRESENTATION_TYPES, AUDIO_RECORDER_TYPE, TEXT_DRAG_DROP_TYPE, MEMORY_GAME_TYPE, AGAMOTTO_TYPE, IMAGE_HOTSPOTS_TYPE, IMAGE_JUXTAPOSITION_TYPE, IMAGE_PAIR_TYPE, IMAGE_HOTSPOT_QUESTION_TYPE, MULTIMEDIA_CHOICE_TYPE, AUDIO_DICTATION_TYPE, IMAGE_SEQUENCING_TYPE, IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE, VIRTUAL_TOUR_TYPE, INTERACTIVE_VIDEO_TYPE, COLLAGE_TYPE, IMAGE_SLIDER_TYPE]);

// Guard authoring/export against incomplete deployed runtime assets while
// keeping existing content readable. Healthy pinned installations are enabled.
export function getQuestionTypeAvailability(type) {
  if (!checkedTypes.has(type) && ![IFRAME_TEXT_TYPE, AR_SCAVENGER_TYPE].includes(type)) return { available: true };
  const adapter = getH5PTypeAdapter(type);
  const libraries = getStudioCatalog().libraries;
  const required = [adapter.mainLibrary, ...adapter.dependencies.map(name => {
    // A type's explicit root minor is authoritative even when a legacy type
    // shares its machine name and retains a different global registry pin.
    if (name === adapter.mainLibrary.split(' ')[0]) return adapter.mainLibrary;
    const entry = LIBRARY_REGISTRY[name]; return entry ? `${name} ${entry.majorVersion}.${entry.minorVersion}` : null;
  }).filter(Boolean)];
  const problems = required.flatMap(library => libraryProblems(library, libraries));
  if (!problems.length) return { available: true };
  return {
    available: false,
    code: 'QUESTION_TYPE_UNAVAILABLE',
    status: 503,
    message: `${adapter.label} cannot start because its H5P runtime is incomplete. Existing activities are kept. Please contact support to restore the installed libraries. ${problems[0]}`
  };
}
