import { PRACTICE_PRESENTATION_DEFINITIONS, normalizePracticePresentationContent, practicePresentationContentSchema } from './practicePresentationContracts.js';
import { buildPracticePresentationNativeParameters, projectNativePracticePresentation } from './h5pTypeAdapters/practicePresentationAdapters.js';
import { buildStudioJSONContract, studioMediaPaths } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';
import LIBRARY_REGISTRY from '../config/h5pLibraryRegistry.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
function rejectMedia(parameters) {
  if (studioMediaPaths(parameters).length) invalid('This AI path supports authored text/settings only.');
  const inspect = value => { if (typeof value === 'string' && /(?:https?:\/\/|www\.|javascript:|data:|file:\/\/)/i.test(value)) invalid('External URLs and authored media are unsupported on this path.');
    if (value && typeof value === 'object') for (const child of Object.values(value)) inspect(child); }; inspect(parameters);
}
export function createStudioPracticePresentationStrategy(type) {
  const definition = PRACTICE_PRESENTATION_DEFINITIONS[type];
  return { id: `${type}-native-practice-presentation-v1`,
    buildContract(context) {
      if (type === 'course-presentation' && !['H5P.CoursePresentation 1.26', 'H5P.CoursePresentation 1.27'].includes(context.library))
        throw Object.assign(new Error('Choose an installed Course Presentation 1.26 or 1.27 version.'), { code: 'H5P_AI_INPUT', status: 400 });
      for (const name of definition.dependencies) { const entry = LIBRARY_REGISTRY[name];
        if (!entry || libraryProblems(`${name} ${entry.majorVersion}.${entry.minorVersion}`, context.libraries).length)
          throw Object.assign(new Error('A required installed reading component is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 }); }
      const guidance = [definition.review];
      if (context.template) {
        try { if (context.trustedMedia?.size) throw new Error('Use the official editor for media-bearing templates.');
          rejectMedia(context.templateParameters); normalizePracticePresentationContent(type, projectNativePracticePresentation(type, context.templateParameters)); }
        catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
        return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null,
          outputRepresentation: 'native-text-template', guidance: [...guidance, 'Edit the native text-only template. Preserve all unrequested slide text, ordering, layout, settings, interface labels and source library version. Never replace native parameters with compact content when editing.'], contractVersion: 1 };
      }
      const paramsSchema = practicePresentationContentSchema(type);
      return { paramsSchema, outputRepresentation: 'bounded-text-content', outputSchema: { name: `studio_${type.replaceAll('-', '_')}_practice`,
        schema: { type: 'object', additionalProperties: false, required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
        guidance: [...guidance, `Return compact content exactly as ${JSON.stringify(definition.sample)}. Native child IDs, escaped headings, layout and interface defaults are application-owned.`], contractVersion: 1 };
    },
    prepareParameters({ parameters, template }) { if (template) return parameters;
      try { return buildPracticePresentationNativeParameters(type, parameters); } catch (error) { invalid(error.message); } },
    postValidate({ parameters, trustedMedia }) {
      if (trustedMedia?.size) invalid('Media-bearing templates require the official editor.');
      rejectMedia(parameters);
      try { normalizePracticePresentationContent(type, projectNativePracticePresentation(type, parameters));
        if (type === 'course-presentation' && parameters.override?.activeSurface) throw new Error('The reading presentation requires its native slide navigation.'); }
      catch (error) { invalid(error.message); }
      return parameters;
    }
  };
}
