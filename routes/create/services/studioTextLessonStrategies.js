import { TEXT_LESSON_DEFINITIONS, normalizeTextLessonContent, textLessonContentSchema } from './textLessonContracts.js';
import { buildTextLessonNativeParameters, projectNativeTextLesson } from './h5pTypeAdapters/textLessonAdapters.js';
import { buildStudioJSONContract, studioMediaPaths } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';
import LIBRARY_REGISTRY from '../config/h5pLibraryRegistry.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
export function createStudioTextLessonStrategy(type) {
  const definition = TEXT_LESSON_DEFINITIONS[type];
  return { id: `${type}-native-text-v1`,
    buildContract(context) {
      for (const name of definition.dependencies || []) {
        const entry = LIBRARY_REGISTRY[name];
        if (!entry || libraryProblems(`${name} ${entry.majorVersion}.${entry.minorVersion}`, context.libraries).length) {
          throw Object.assign(new Error('A required installed text component is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 });
        }
      }
      const guidance = [definition.review, 'All authored content must be text only. Do not introduce external URLs, media, scoring for non-scored activities or diagnostic claims.'];
      if (context.template) {
        try {
          if (context.trustedMedia?.size || studioMediaPaths(context.templateParameters).length) throw new Error('Use the official editor to adapt media templates. This AI path supports text only.');
          normalizeTextLessonContent(type, projectNativeTextLesson(type, context.templateParameters));
        } catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
        return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null,
        guidance: [...guidance, 'Edit this existing native text activity using its installed parameter contract. Preserve every unrequested text, layout, stage ID/path and outcome association from the saved template.'], contractVersion: 1 };
      }
      const contentSchema = textLessonContentSchema(type);
      return { paramsSchema: contentSchema, outputRepresentation: 'bounded-text-content', outputSchema: {
        name: `studio_${type.replaceAll('-', '_')}_text`, schema: { type: 'object', additionalProperties: false, required: ['title', 'params'],
          properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: contentSchema } } },
        guidance: [...guidance, `Generate compact text fields using this example shape: ${JSON.stringify(definition.sample)}. ${type === 'personality-quiz' ? 'Fields named personalities refer to exact declared outcome names.' : ''} ${type === 'advent-calendar' ? 'Calendar requires exactly 24 text doors.' : ''}`], contractVersion: 1 };
    },
    prepareParameters({ parameters, title, template }) {
      if (template) return parameters;
      try { return buildTextLessonNativeParameters(type, normalizeTextLessonContent(type, parameters), title); }
      catch (error) { invalid(error.message); }
    },
    postValidate({ parameters, trustedMedia, template }) {
      if (trustedMedia?.size || studioMediaPaths(parameters).length) invalid('This activity AI path supports text only; use the official editor for media.');
      try { normalizeTextLessonContent(type, projectNativeTextLesson(type, parameters)); }
      catch (error) { invalid(error.message); }
      if (type === 'advent-calendar' && parameters.behaviour.designMode !== true) invalid('Text calendar doors must remain accessible year-round.');
      if (type === 'game-map') {
        const elements = parameters.gamemapSteps.gamemap.elements;
        if (parameters.behaviour.finishScore !== elements.length) invalid('Game Map score must aggregate all scored checkpoints.');
        if (new Set(elements.map(element => element.id)).size !== elements.length || elements.filter(element => element.canBeStartStage).length !== 1
          || !elements[0].canBeStartStage || elements.some((element, index) => JSON.stringify(element.neighbors.map(Number).sort((a,b) => a-b))
            !== JSON.stringify([index-1,index+1].filter(i=>i>=0&&i<elements.length)))) invalid('Game Map requires one starting checkpoint and valid sequential stage connections.');
        const paths = parameters.gamemapSteps.gamemap.paths;
        if (paths.length !== elements.length-1 || paths.some((item,index)=>item.from!==index||item.to!==index+1)) invalid('Game Map paths must connect the checkpoints in sequence.');
      }
      if (template && type === 'kewar-code' && parameters.codeType !== 'text') invalid('KewAr Code AI supports only plain text payloads.');
      return parameters;
    }
  };
}
