import { AUDIO_RECORDER_DEFINITION, audioRecorderContentSchema } from './audioRecorderContracts.js';
import { buildAudioRecorderNativeParameters, projectNativeAudioRecorder, assertAudioRecorderNativeParameters } from './h5pTypeAdapters/audioRecorderAdapter.js';
import { buildStudioJSONContract } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
export const audioRecorderAuthoringStrategy = Object.freeze({
  id: 'audio-recorder-native-recording-v1', guidance: AUDIO_RECORDER_DEFINITION.review,
  buildContract(context) {
    if (libraryProblems(AUDIO_RECORDER_DEFINITION.library, context.libraries).length)
      throw Object.assign(new Error('The installed Audio Recorder runtime is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 });
    if (context.template) {
      try { if (context.trustedMedia?.size) throw new Error('Authored media is unsupported in this recording prompt.');
        assertAudioRecorderNativeParameters(context.templateParameters, { allowEmptyPrompt: true, libraries: context.libraries }); }
      catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
      return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null,
        outputRepresentation: 'native-text-template', guidance: [AUDIO_RECORDER_DEFINITION.review, 'Edit the native title and interface text using the installed schema. Preserve every unrequested prompt, interface label and source library version. A blank saved recorder may receive a recording task. Never add recording limits or recognition/grading/media settings.'], contractVersion: 1 };
    }
    const paramsSchema = audioRecorderContentSchema();
    return { paramsSchema, outputRepresentation: 'bounded-text-content', outputSchema: { name: 'studio_audio_recorder_recording',
      schema: { type: 'object', additionalProperties: false, required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [AUDIO_RECORDER_DEFINITION.review, `Return compact params exactly as ${JSON.stringify(AUDIO_RECORDER_DEFINITION.sample)}. CREATE maps recordingPrompt to the official task description; native interface defaults are application-owned.`], contractVersion: 1 };
  },
  prepareParameters({ parameters, template }) { if (template) return parameters;
    try { return buildAudioRecorderNativeParameters(parameters); } catch (error) { invalid(error.message); } },
  postValidate({ parameters, trustedMedia }) {
    if (trustedMedia?.size) invalid('Authored media is unsupported in this recording prompt.');
    try { projectNativeAudioRecorder(parameters); } catch (error) { invalid(error.message); }
    return parameters;
  }
});
