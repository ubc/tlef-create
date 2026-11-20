import { IMAGE_SLIDER_TYPE, IMAGE_SLIDER_DEFINITION, normalizeImageSliderContent, normalizeImageSliderTask, normalizeImageSliderExplanation, normalizeImageSliderVersionId, deriveImageSliderAnswer } from './imageSliderActivityContracts.js';
import { COLLAGE_TYPE, COLLAGE_DEFINITION, normalizeCollageContent, normalizeCollageTask, normalizeCollageExplanation, normalizeCollageVersionId, deriveCollageAnswer } from './collageActivityContracts.js';
import { INTERACTIVE_VIDEO_TYPE, INTERACTIVE_VIDEO_DEFINITION, normalizeInteractiveVideoContent, normalizeInteractiveVideoTask,
  normalizeInteractiveVideoExplanation, normalizeInteractiveVideoVersionId, deriveInteractiveVideoAnswer } from './interactiveVideoActivityContracts.js';
import { VIRTUAL_TOUR_TYPE, VIRTUAL_TOUR_DEFINITION, normalizeVirtualTourContent, normalizeVirtualTourTask,
  normalizeVirtualTourExplanation, normalizeVirtualTourVersionId, deriveVirtualTourAnswer } from './virtualTourActivityContracts.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE, IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION, normalizeImageMultipleHotspotQuestionContent, normalizeImageMultipleHotspotQuestionTask,
  normalizeImageMultipleHotspotQuestionExplanation, normalizeImageMultipleHotspotQuestionVersionId, deriveImageMultipleHotspotQuestionAnswer } from './imageMultipleHotspotQuestionActivityContracts.js';
import { IMAGE_SEQUENCING_TYPE, IMAGE_SEQUENCING_DEFINITION, normalizeImageSequencingContent, normalizeImageSequencingTask,
  normalizeImageSequencingExplanation, normalizeImageSequencingVersionId, deriveImageSequencingAnswer } from './imageSequencingActivityContracts.js';
import { MEMORY_GAME_TYPE, MEMORY_GAME_DEFINITION, normalizeMemoryGameContent, normalizeMemoryGameTask,
  normalizeMemoryGameExplanation, normalizeMemoryGameVersionId, deriveMemoryGameAnswer } from './memoryGameContracts.js';
import { AGAMOTTO_TYPE, AGAMOTTO_DEFINITION, normalizeAgamottoContent, normalizeAgamottoTask,
  normalizeAgamottoExplanation, normalizeAgamottoVersionId, deriveAgamottoAnswer } from './agamottoActivityContracts.js';
import { IMAGE_HOTSPOTS_TYPE, IMAGE_HOTSPOTS_DEFINITION, normalizeImageHotspotsContent, normalizeImageHotspotsTask,
  normalizeImageHotspotsExplanation, normalizeImageHotspotsVersionId, deriveImageHotspotsAnswer } from './imageHotspotsActivityContracts.js';
import { IMAGE_JUXTAPOSITION_TYPE, IMAGE_JUXTAPOSITION_DEFINITION, normalizeImageJuxtapositionContent, normalizeImageJuxtapositionTask,
  normalizeImageJuxtapositionExplanation, normalizeImageJuxtapositionVersionId, deriveImageJuxtapositionAnswer } from './imageJuxtapositionActivityContracts.js';
import { IMAGE_PAIR_TYPE, IMAGE_PAIR_DEFINITION, normalizeImagePairContent, normalizeImagePairTask,
  normalizeImagePairExplanation, normalizeImagePairVersionId, deriveImagePairAnswer } from './imagePairActivityContracts.js';
import { IMAGE_HOTSPOT_QUESTION_TYPE, IMAGE_HOTSPOT_QUESTION_DEFINITION, normalizeImageHotspotQuestionContent, normalizeImageHotspotQuestionTask,
  normalizeImageHotspotQuestionExplanation, normalizeImageHotspotQuestionVersionId, deriveImageHotspotQuestionAnswer } from './imageHotspotQuestionActivityContracts.js';
import { MULTIMEDIA_CHOICE_TYPE, MULTIMEDIA_CHOICE_DEFINITION, normalizeMultimediaChoiceContent, normalizeMultimediaChoiceTask,
  normalizeMultimediaChoiceExplanation, normalizeMultimediaChoiceVersionId, deriveMultimediaChoiceAnswer } from './multimediaChoiceActivityContracts.js';
import { AUDIO_DICTATION_TYPE, AUDIO_DICTATION_DEFINITION, normalizeAudioDictationContent, normalizeAudioDictationTask,
  normalizeAudioDictationExplanation, normalizeAudioDictationVersionId, deriveAudioDictationAnswer } from './audioDictationActivityContracts.js';
import { AR_SCAVENGER_TYPE, AR_SCAVENGER_DEFINITION } from './arScavengerActivityContracts.js';
import { normalizeArScavengerQuestionContent, normalizeArScavengerTask, normalizeArScavengerExplanation,
  normalizeArScavengerVersionId, deriveArScavengerAnswer } from './arScavengerQuestionStrategy.js';

// This boundary depends only on pure contracts. Store/model/registry services
// can consume it without introducing an authoring or materialization cycle.
const contracts = Object.freeze({
  [COLLAGE_TYPE]: { definition: COLLAGE_DEFINITION, content: normalizeCollageContent, task: normalizeCollageTask, explanation: normalizeCollageExplanation, version: normalizeCollageVersionId, answer: deriveCollageAnswer },
  [IMAGE_SLIDER_TYPE]: { definition: IMAGE_SLIDER_DEFINITION, content: normalizeImageSliderContent, task: normalizeImageSliderTask, explanation: normalizeImageSliderExplanation, version: normalizeImageSliderVersionId, answer: deriveImageSliderAnswer },

  [INTERACTIVE_VIDEO_TYPE]: { definition: INTERACTIVE_VIDEO_DEFINITION, content: normalizeInteractiveVideoContent, task: normalizeInteractiveVideoTask,
    explanation: normalizeInteractiveVideoExplanation, version: normalizeInteractiveVideoVersionId, answer: deriveInteractiveVideoAnswer },
  [MEMORY_GAME_TYPE]: { definition: MEMORY_GAME_DEFINITION, content: normalizeMemoryGameContent, task: normalizeMemoryGameTask,
    explanation: normalizeMemoryGameExplanation, version: normalizeMemoryGameVersionId, answer: deriveMemoryGameAnswer },
  [AGAMOTTO_TYPE]: { definition: AGAMOTTO_DEFINITION, content: normalizeAgamottoContent, task: normalizeAgamottoTask,
    explanation: normalizeAgamottoExplanation, version: normalizeAgamottoVersionId, answer: deriveAgamottoAnswer },
  [IMAGE_HOTSPOTS_TYPE]: { definition: IMAGE_HOTSPOTS_DEFINITION, content: normalizeImageHotspotsContent, task: normalizeImageHotspotsTask,
    explanation: normalizeImageHotspotsExplanation, version: normalizeImageHotspotsVersionId, answer: deriveImageHotspotsAnswer },
  [IMAGE_JUXTAPOSITION_TYPE]: { definition: IMAGE_JUXTAPOSITION_DEFINITION, content: normalizeImageJuxtapositionContent, task: normalizeImageJuxtapositionTask,
    explanation: normalizeImageJuxtapositionExplanation, version: normalizeImageJuxtapositionVersionId, answer: deriveImageJuxtapositionAnswer },
  [IMAGE_PAIR_TYPE]: { definition: IMAGE_PAIR_DEFINITION, content: normalizeImagePairContent, task: normalizeImagePairTask,
    explanation: normalizeImagePairExplanation, version: normalizeImagePairVersionId, answer: deriveImagePairAnswer },
  [IMAGE_HOTSPOT_QUESTION_TYPE]: { definition: IMAGE_HOTSPOT_QUESTION_DEFINITION, content: normalizeImageHotspotQuestionContent, task: normalizeImageHotspotQuestionTask,
    explanation: normalizeImageHotspotQuestionExplanation, version: normalizeImageHotspotQuestionVersionId, answer: deriveImageHotspotQuestionAnswer },
  [MULTIMEDIA_CHOICE_TYPE]: { definition: MULTIMEDIA_CHOICE_DEFINITION, content: normalizeMultimediaChoiceContent, task: normalizeMultimediaChoiceTask,
    explanation: normalizeMultimediaChoiceExplanation, version: normalizeMultimediaChoiceVersionId, answer: deriveMultimediaChoiceAnswer },
  [AUDIO_DICTATION_TYPE]: { definition: AUDIO_DICTATION_DEFINITION, content: normalizeAudioDictationContent, task: normalizeAudioDictationTask,
    explanation: normalizeAudioDictationExplanation, version: normalizeAudioDictationVersionId, answer: deriveAudioDictationAnswer },
  [IMAGE_SEQUENCING_TYPE]: { definition: IMAGE_SEQUENCING_DEFINITION, content: normalizeImageSequencingContent, task: normalizeImageSequencingTask,
    explanation: normalizeImageSequencingExplanation, version: normalizeImageSequencingVersionId, answer: deriveImageSequencingAnswer },
  [IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE]: { definition: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION, content: normalizeImageMultipleHotspotQuestionContent,
    task: normalizeImageMultipleHotspotQuestionTask, explanation: normalizeImageMultipleHotspotQuestionExplanation,
    version: normalizeImageMultipleHotspotQuestionVersionId, answer: deriveImageMultipleHotspotQuestionAnswer },
  [VIRTUAL_TOUR_TYPE]: { definition: VIRTUAL_TOUR_DEFINITION, content: normalizeVirtualTourContent, task: normalizeVirtualTourTask,
    explanation: normalizeVirtualTourExplanation, version: normalizeVirtualTourVersionId, answer: deriveVirtualTourAnswer },
  [AR_SCAVENGER_TYPE]: { definition: AR_SCAVENGER_DEFINITION, content: normalizeArScavengerQuestionContent,
    task: normalizeArScavengerTask, explanation: normalizeArScavengerExplanation, version: normalizeArScavengerVersionId, answer: deriveArScavengerAnswer }
});
export const OWNED_MEDIA_ACTIVITY_TYPES = Object.freeze(Object.keys(contracts));
export const isOwnedMediaActivityType = type => typeof type === 'string' && Object.hasOwn(contracts, type);
export const getOwnedMediaActivityDefinition = (type = MEMORY_GAME_TYPE) => isOwnedMediaActivityType(type) ? contracts[type].definition : null;
export const isUngradedOwnedMediaActivityType = type => getOwnedMediaActivityDefinition(type)?.graded === false;
function contract(type) {
  if (!isOwnedMediaActivityType(type)) throw Object.assign(new Error('Choose a supported owned-media activity.'), {
    code: 'H5P_MEDIA_CONTENT', status: 400
  });
  return contracts[type];
}
export const normalizeOwnedMediaActivityContent = (type, content, options) => contract(type).content(content, options);
export const normalizeOwnedMediaActivityTask = (type, value) => contract(type).task(value);
export const normalizeOwnedMediaActivityExplanation = (type, value) => contract(type).explanation(value);
export const normalizeOwnedMediaActivityVersionId = (type, value, label) => contract(type).version(value, label);
export const deriveOwnedMediaActivityAnswer = (type = MEMORY_GAME_TYPE) => contract(type).answer();
