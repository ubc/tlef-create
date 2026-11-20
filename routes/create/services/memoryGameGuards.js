import { COLLAGE_TYPE } from './collageActivityContracts.js';
import { IMAGE_SLIDER_TYPE } from './imageSliderActivityContracts.js';
import { INTERACTIVE_VIDEO_TYPE } from './interactiveVideoActivityContracts.js';
import { VIRTUAL_TOUR_TYPE } from './virtualTourActivityContracts.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE } from './imageMultipleHotspotQuestionActivityContracts.js';
import { IMAGE_SEQUENCING_TYPE } from './imageSequencingActivityContracts.js';
import { MEMORY_GAME_TYPE } from './memoryGameContracts.js';
import { IMAGE_HOTSPOTS_TYPE } from './imageHotspotsActivityContracts.js';
import { IMAGE_JUXTAPOSITION_TYPE } from './imageJuxtapositionActivityContracts.js';
import { IMAGE_PAIR_TYPE } from './imagePairActivityContracts.js';
import { IMAGE_HOTSPOT_QUESTION_TYPE } from './imageHotspotQuestionActivityContracts.js';
import { MULTIMEDIA_CHOICE_TYPE } from './multimediaChoiceActivityContracts.js';
import { AUDIO_DICTATION_TYPE } from './audioDictationActivityContracts.js';
import { isOwnedMediaActivityType, getOwnedMediaActivityDefinition, normalizeOwnedMediaActivityVersionId,
  normalizeOwnedMediaActivityContent } from './ownedMediaActivityContracts.js';

const fail = (message, type = MEMORY_GAME_TYPE) => { throw Object.assign(new Error(message), {
  code: type === MEMORY_GAME_TYPE ? 'INVALID_MEMORY_GAME_CONTENT' : 'H5P_MEDIA_CONTENT', status: 400
}); };
const resolvers = () => import('./h5pMediaVersionService.js');
function assertOwnedLibrary(version, type) {
  if (version?.library !== getOwnedMediaActivityDefinition(type)?.library) {
    throw Object.assign(new Error('The fixed template belongs to another activity type.'), { code: 'H5P_MEDIA_TYPE', status: 404 });
  }
}
export function assertMemoryGameContainer(container, type = MEMORY_GAME_TYPE) {
  const definition = getOwnedMediaActivityDefinition(type);
  if (!definition) fail('Choose a supported owned-media activity.', type);
  if (container && !definition.containers.includes(container)) fail(`${definition.label} is not supported by this delivery format.`, type);
}
export function normalizeMemoryGameBinding(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) fail('Blueprint rows must be objects.');
  const type = row.questionType ?? row.type;
  if (!isOwnedMediaActivityType(type)) {
    if (row.nativeTemplateVersionId !== undefined) fail('An owned media template can only be bound to a supported owned-media activity.');
    return row;
  }
  // The reference is the only supported client-authored native configuration.
  const nativeFields = ['parameters', 'params', 'files', 'cards', 'cardDescriptions', 'textPatches', 'items', 'slots', 'images', 'media', 'audio', 'video',
    'path', 'paths', 'nativeActivityVersionId', 'nativeParams', 'nativeLibrary'];
  if (type === IMAGE_HOTSPOTS_TYPE) nativeFields.push('hotspots', 'position', 'positions', 'coordinates', 'image', 'icon', 'iconType',
    'iconImage', 'color', 'header', 'body', 'content', 'backgroundImageAltText', 'alwaysFullscreen', 'a11y', 'l10n', 'subContentId', 'metadata');
  if (type === IMAGE_JUXTAPOSITION_TYPE) nativeFields.push('taskDescription', 'description', 'imageBefore', 'imageAfter', 'labelBefore', 'labelAfter',
    'before', 'after', 'behavior', 'behaviour', 'startingPosition', 'sliderOrientation', 'sliderColor', 'position', 'coordinates',
    'image', 'alt', 'title', 'a11y', 'l10n', 'subContentId', 'metadata', 'content');
  if (type === IMAGE_PAIR_TYPE) nativeFields.push('taskDescription', 'description', 'image', 'imageAlt', 'match', 'matchAlt',
    'pairs', 'pairMap', 'correct', 'correctAnswer', 'behavior', 'behaviour', 'allowRetry', 'title',
    'l10n', 'subContentId', 'metadata', 'content');
  if (type === IMAGE_HOTSPOT_QUESTION_TYPE) nativeFields.push('imageHotspotQuestion', 'backgroundImageSettings', 'backgroundImage',
    'hotspotSettings', 'taskDescription', 'description', 'hotspot', 'hotspots', 'userSettings', 'computedSettings',
    'figure', 'shape', 'geometry', 'x', 'y', 'width', 'height', 'position', 'positions', 'coordinates', 'correct', 'correctAnswer',
    'feedback', 'feedbackText', 'noneSelectedFeedback', 'showFeedbackAsPopup', 'behavior', 'behaviour', 'enableRetry',
    'image', 'mime', 'copyright', 'license', 'licenseVersion', 'authors', 'title', 'a11y', 'a11yRetry', 'scoreBarLabel',
    'l10n', 'localization', 'retryText', 'closeText', 'subContentId', 'metadata', 'content');
  if (type === MULTIMEDIA_CHOICE_TYPE) nativeFields.push('question', 'description', 'options', 'option', 'choices', 'correct', 'correctAnswer',
    'poster', 'singlePoint', 'passPercentage', 'overallFeedback', 'feedback', 'behavior', 'behaviour',
    'enableRetry', 'enableSolutionsButton', 'confirmCheckDialog', 'confirmRetryDialog', 'showSolutionsRequiresInput',
    'aspectRatio', 'maxAlternativesPerRow', 'disableImageZooming', 'image', 'file', 'mime', 'width', 'height', 'alt', 'decorative',
    'copyright', 'license', 'licenseVersion', 'authors', 'title', 'l10n', 'localization', 'a11y', 'subContentId', 'metadata', 'content');
  if (type === AUDIO_DICTATION_TYPE) nativeFields.push('taskDescription', 'sentences', 'sentence', 'sample', 'sampleAlternative',
    'text', 'description', 'transcript', 'transcripts', 'answers', 'correctAnswer', 'overallFeedback', 'feedback',
    'behaviour', 'behavior', 'scoring', 'textual', 'feedbackPresentation', 'enableRetry', 'enableSolutionsButton',
    'l10n', 'a11y', 'metadata', 'copyright', 'title', 'content');
  if (type === IMAGE_SEQUENCING_TYPE) nativeFields.push('taskDescription', 'altTaskDescription', 'sequenceImages',
    'image', 'imageDescription', 'captions', 'sequence', 'correctOrder', 'correctAnswer', 'behaviour', 'behavior',
    'enableRetry', 'enableResume', 'enableSolution', 'l10n', 'metadata', 'copyright', 'title', 'content');
  if (type === IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE) nativeFields.push('imageMultipleHotspotQuestion', 'backgroundImageSettings',
    'backgroundImage', 'questionTitle', 'hotspotSettings', 'taskDescription', 'hotspotName', 'numberHotspots', 'hotspot',
    'userSettings', 'computedSettings', 'feedbackText', 'correct', 'figure', 'x', 'y', 'width', 'height',
    'noneSelectedFeedback', 'alreadySelectedFeedback', 'correctAnswer', 'behaviour', 'behavior', 'settings',
    'enableRetry', 'l10n', 'metadata', 'copyright', 'title', 'content');
  if (type === VIRTUAL_TOUR_TYPE) nativeFields.push('threeImage', 'scenes', 'sceneId', 'sceneType', 'scenename',
    'scenedescription', 'startSceneId', 'scenesrc', 'interactions', 'interactionpos', 'cameraStartPosition', 'showBackButton',
    'action', 'nextSceneId', 'label', 'labelText', 'iconType', 'questions', 'answers', 'correctAnswer', 'feedback',
    'behaviour', 'behavior', 'settings', 'l10n', 'metadata', 'copyright', 'title', 'content');
  if (type === INTERACTIVE_VIDEO_TYPE) nativeFields.push('interactiveVideo', 'assets', 'interactions', 'action', 'duration',
    'pause', 'displayType', 'buttonOnMobile', 'label', 'x', 'y', 'width', 'height', 'visuals', 'adaptivity',
    'bookmarks', 'endscreens', 'summary', 'override', 'questions', 'answers', 'correctAnswer', 'feedback',
    'behaviour', 'behavior', 'settings', 'l10n', 'metadata', 'copyright', 'title', 'content', 'scored', 'scorePolicy', 'scoringMode');
  if ([COLLAGE_TYPE, IMAGE_SLIDER_TYPE].includes(type)) nativeFields.push('collage', 'clips', 'template', 'imageSlides', 'imageSlide', 'image', 'file', 'offset', 'scale', 'alt', 'title', 'decorative', 'options', 'heightRatio', 'spacing', 'frame', 'aspectRatio', 'aspectRatioMode', 'contentName', 'expandImage', 'minimizeImage', 'metadata', 'copyright', 'subContentId', 'l10n', 'a11y', 'content', 'descriptionSlots');
  if (nativeFields.some(key => row[key] !== undefined))
    fail(`Choose a fixed owned ${getOwnedMediaActivityDefinition(type).label} template; native parameters and media are not Blueprint settings.`, type);
  return { ...row, nativeTemplateVersionId: normalizeOwnedMediaActivityVersionId(type, row.nativeTemplateVersionId,
    `${getOwnedMediaActivityDefinition(type).label} template`) };
}
export async function validateMemoryGamePlanBindings(rows, { owner, quizId, container, resolveTemplate } = {}) {
  if (!Array.isArray(rows)) fail('Blueprint rows must be an array.');
  const normalized = rows.map(normalizeMemoryGameBinding), cache = new Map();
  for (const row of normalized) {
    const type = row.questionType ?? row.type;
    if (!isOwnedMediaActivityType(type)) continue;
    assertMemoryGameContainer(container, type);
    const key = `${type}:${row.nativeTemplateVersionId}`;
    if (!cache.has(key)) {
      const resolve = resolveTemplate || (await resolvers()).resolveMediaTemplate;
      const template = await resolve(row.nativeTemplateVersionId, { owner: String(owner || ''), quizId: String(quizId || '') });
      assertOwnedLibrary(template, type);
      cache.set(key, template);
    }
  }
  return normalized;
}
export async function validateMemoryGameQuestionContent(content, { owner, quizId, type = MEMORY_GAME_TYPE, strict = true, resolveActivity } = {}) {
  const normalized = normalizeOwnedMediaActivityContent(type, content, { strict });
  const resolve = resolveActivity || (await resolvers()).resolveMediaActivityVersion;
  const activity = await resolve(normalized.nativeActivityVersionId, { owner: String(owner || ''), quizId: String(quizId || '') });
  assertOwnedLibrary(activity, type);
  return normalized;
}
export const normalizeOwnedMediaBinding = normalizeMemoryGameBinding;
export const validateOwnedMediaPlanBindings = validateMemoryGamePlanBindings;
export const validateOwnedMediaQuestionContent = validateMemoryGameQuestionContent;
export const assertOwnedMediaContainer = (type, container) => assertMemoryGameContainer(container, type);
