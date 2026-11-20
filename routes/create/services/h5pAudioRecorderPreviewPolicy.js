import { getStudioCatalog } from './h5pStudioCatalog.js';
import { normalizeStudioParameters } from './h5pStudioSemantics.js';
import { assertAudioRecorderNativeParameters } from './h5pTypeAdapters/audioRecorderAdapter.js';
import { projectNativeTextDragDrop } from './h5pTypeAdapters/textDragDropAdapter.js';

export const isAudioRecorderH5PLibrary = library => library === 'H5P.AudioRecorder 1.0';
const deviceSafeLibraries = new Set(['AudioRecorder', 'Column', 'InteractiveBook', 'QuestionSet', 'AdvancedText', 'Text', 'Accordion', 'MultiChoice',
  'TrueFalse', 'Blanks', 'DragText', 'MarkTheWords', 'SingleChoiceSet', 'Essay', 'Dialogcards', 'Summary', 'Questionnaire',
  'OpenEndedQuestion', 'SimpleMultiChoice', 'Timeline', 'Chart', 'DocumentationTool', 'StandardPage', 'TextInputField',
  'GoalsPage', 'GoalsAssessmentPage', 'DocumentExportPage', 'CoursePresentation', 'GuessTheAnswer', 'DragQuestion']);
const walk = (value, visit) => {
  if (Array.isArray(value)) value.forEach(child => walk(child, visit));
  else if (value && typeof value === 'object') { visit(value); Object.values(value).forEach(child => walk(child, visit)); }
};
export function documentContainsAudioRecorder(document) {
  let found = isAudioRecorderH5PLibrary(document?.library);
  walk(document?.parameters, node => { if (isAudioRecorderH5PLibrary(node.library) && node.params && typeof node.params === 'object') found = true; });
  return found;
}
const fail = () => { throw Object.assign(new Error('Recording preview needs verified text activities. Use Mixed Activity to keep recordings separate from media or external embeds.'), { code: 'AUDIO_RECORDER_PREVIEW_UNSAFE', status: 400 }); };

// Legacy converters emit an empty optional feedback list. Absence is the
// installed semantics' canonical representation; do not relax list validation
// for authored items or change the saved document.
const canonicalizeEmptyFeedback = (library, params, libraries) => {
  if (!Array.isArray(params?.overallFeedback) || params.overallFeedback.length) return;
  const field = libraries.get(library)?.semantics?.find(item => item.name === 'overallFeedback');
  const list = field?.type === 'list' ? field : field?.type === 'group' && field.fields?.length === 1
    && field.fields[0].name === 'overallFeedback' ? field.fields[0] : null;
  if (list?.type === 'list' && list.optional === true) delete params.overallFeedback;
};

// A stable origin is required by getUserMedia. Grant it only after every active
// child has passed installed semantics and HTML attribute sanitization, and
// recorder titles/labels have passed their stronger plain-text contract.
export function prepareAudioRecorderPreviewDocument(document, libraries) {
  if (!documentContainsAudioRecorder(document)) return { document, recording: false };
  libraries ||= getStudioCatalog().libraries;
  if (isAudioRecorderH5PLibrary(document.library)) assertAudioRecorderNativeParameters(document.parameters, { libraries });
  walk(document.parameters, node => { if (isAudioRecorderH5PLibrary(node.library) && node.params) assertAudioRecorderNativeParameters(node.params, { libraries }); });
  const inspectRunnable = (library, params) => {
    if (!deviceSafeLibraries.has(String(library).split(' ')[0].replace(/^H5P\./, ''))) fail();
    if (isAudioRecorderH5PLibrary(library)) assertAudioRecorderNativeParameters(params, { libraries });
    if (String(library).startsWith('H5P.DragQuestion ')) {
      if (!['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'].includes(library)) fail();
      projectNativeTextDragDrop(params);
    }
  };
  inspectRunnable(document.library, document.parameters);
  walk(document.parameters, node => { if (node.library && node.params) inspectRunnable(node.library, node.params); });
  const input = structuredClone(document.parameters);
  canonicalizeEmptyFeedback(document.library, input, libraries);
  walk(input, node => { if (node.library && node.params) canonicalizeEmptyFeedback(node.library, node.params, libraries); });
  const parameters = normalizeStudioParameters(document.library, input, libraries);
  const prepared = { ...document, parameters };
  if (!documentContainsAudioRecorder(prepared)) fail();
  inspectRunnable(prepared.library, prepared.parameters);
  walk(parameters, node => { if (node.library && node.params) inspectRunnable(node.library, node.params); });
  return { document: prepared, recording: true };
}

export const generatedPreviewSandbox = recording => recording ? 'allow-scripts allow-same-origin allow-downloads' : 'allow-scripts';
export const generatedPreviewContentSecurityPolicy = recording => `sandbox ${generatedPreviewSandbox(recording)}; default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self'${recording ? "; worker-src 'self' blob:" : ''}`;
