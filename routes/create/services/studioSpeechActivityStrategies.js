import { SPEECH_ACTIVITY_DEFINITIONS, SPEECH_REVIEW_GUIDANCE, normalizeSpeechActivityContent, normalizeSpeechTask, speechActivityContentSchema } from './speechActivityContracts.js';
import { buildSpeechActivityNativeParameters, projectNativeSpeechActivity } from './h5pTypeAdapters/speechActivityAdapters.js';
import { buildStudioJSONContract, studioMediaPaths } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';
import LIBRARY_REGISTRY from '../config/h5pLibraryRegistry.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
export function createStudioSpeechActivityStrategy(type) {
  const definition = SPEECH_ACTIVITY_DEFINITIONS[type];
  return { id: `${type}-native-speech-v1`,
    buildContract(context) {
      for (const name of definition.dependencies) {
        const entry = LIBRARY_REGISTRY[name];
        if (!entry || libraryProblems(`${name} ${entry.majorVersion}.${entry.minorVersion}`, context.libraries).length) throw Object.assign(new Error('A required installed speech component is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 });
      }
      const guidance = [SPEECH_REVIEW_GUIDANCE, 'All authored fields are text only. Never add audio/image/video assets or recording paths. Do not promise microphone access or recognition accuracy.'];
      if (context.template) {
        try {
          if (context.trustedMedia?.size || studioMediaPaths(context.templateParameters).length) throw new Error('Use the official editor to adapt media templates. Speech AI supports text-authored questions only.');
          normalizeSpeechActivityContent(type, projectNativeSpeechActivity(type, context.templateParameters));
        } catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
        return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null,
          guidance: [...guidance, 'Edit this saved native speech activity using its installed parameters. Preserve unrequested task text, accepted alternatives, input languages, child ordering, feedback, introduction and labels.'], contractVersion: 1 };
      }
      const paramsSchema = speechActivityContentSchema(type, { native: true });
      return { paramsSchema, outputRepresentation: 'bounded-text-content', outputSchema: {
        name: `studio_${type.replaceAll('-', '_')}_speech`, schema: { type: 'object', additionalProperties: false, required: ['title', 'params'],
          properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
        guidance: [...guidance, `Generate compact speech fields. ${type === 'speak-the-words' ? 'params.question is the actual source-grounded spoken task.' : 'speechQuestions holds 1–8 separate native spoken tasks, preserving alternatives per child.'} Use a valid installed inputLanguage, default en-US unless otherwise requested.`], contractVersion: 1 };
    },
    prepareParameters({ parameters, template }) {
      if (template) return parameters;
      try {
        if (type === 'speak-the-words') {
          if (!parameters || Object.keys(parameters).some(key => !['question', 'acceptedAnswers', 'inputLanguage'].includes(key))) throw new Error('Unexpected compact speech fields.');
          const { question, ...content } = parameters;
          return buildSpeechActivityNativeParameters(type, normalizeSpeechActivityContent(type, content), normalizeSpeechTask(question));
        }
        return buildSpeechActivityNativeParameters(type, normalizeSpeechActivityContent(type, parameters));
      } catch (error) { invalid(error.message); }
    },
    postValidate({ parameters, trustedMedia }) {
      if (trustedMedia?.size || studioMediaPaths(parameters).length) invalid('Speech AI supports text-authored tasks only, without media assets.');
      try { normalizeSpeechActivityContent(type, projectNativeSpeechActivity(type, parameters)); }
      catch (error) { invalid(error.message); }
      if (type === 'speak-the-words-set' && (!Array.isArray(parameters.overallFeedback) || !parameters.overallFeedback.length)) invalid('The spoken Set requires a native overall-feedback range for its result screen.');
      return parameters;
    }
  };
}
