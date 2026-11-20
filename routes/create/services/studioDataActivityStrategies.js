import { DATA_ACTIVITY_DEFINITIONS, normalizeDataActivityContent, dataActivityContentSchema, normalizeTimelineDate, timelineDateSortKey } from './dataActivityContracts.js';
import { buildDataActivityNativeParameters, projectNativeDataActivity, projectTimelineDate } from './h5pTypeAdapters/dataActivityAdapters.js';
import { buildStudioJSONContract, studioMediaPaths } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';
import LIBRARY_REGISTRY from '../config/h5pLibraryRegistry.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
function rejectNativeMedia(parameters) {
  if (studioMediaPaths(parameters).length) invalid('This activity AI path supports pure text/data only.');
  const inspect = value => { if (typeof value === 'string' && /(?:https?:\/\/|www\.|javascript:|data:|file:\/\/)/i.test(value)) invalid('External URLs and media are unsupported on this text/data path.');
    if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'media' && typeof child === 'string' && child.trim()) invalid('Timeline media assets are unsupported on this text-only path.');
      inspect(child);
    } }; inspect(parameters);
}
export function createStudioDataActivityStrategy(type) {
  const definition = DATA_ACTIVITY_DEFINITIONS[type];
  return { id: `${type}-native-data-v1`,
    buildContract(context) {
      for (const name of definition.dependencies) {
        const entry = LIBRARY_REGISTRY[name];
        if (!entry || libraryProblems(`${name} ${entry.majorVersion}.${entry.minorVersion}`, context.libraries).length) throw Object.assign(new Error('A required installed activity component is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 });
      }
      const guidance = [definition.review, 'Never introduce media assets, URLs, executable child libraries or artificial correct answers for non-graded content.'];
      if (context.template) {
        try { if (context.trustedMedia?.size) throw new Error('Use the official editor for media-bearing templates.');
          rejectNativeMedia(context.templateParameters); normalizeDataActivityContent(type, projectNativeDataActivity(type, context.templateParameters)); }
        catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
        return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null, outputRepresentation: 'native-text-template',
          guidance: [...guidance, 'Edit this saved native activity using its installed parameter schema. Preserve all unrequested text, dates and date precision, numeric values, choice associations/order, response modes, required flags, interface labels, feedback, colors, dimensions, language and other accepted settings.'], contractVersion: 1 };
      }
      const paramsSchema = dataActivityContentSchema(type);
      return { paramsSchema, outputRepresentation: 'bounded-text-content', outputSchema: {
        name: `studio_${type.replaceAll('-', '_')}_data`, schema: { type: 'object', additionalProperties: false, required: ['title', 'params'], properties: {
          title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
        guidance: [...guidance, `Generate compact data exactly as this example: ${JSON.stringify(definition.sample)}. Native fields, child IDs, layout, chart colors and runtime defaults are application-owned.`], contractVersion: 1 };
    },
    prepareParameters({ parameters, template }) {
      if (template) return parameters;
      try { return buildDataActivityNativeParameters(type, parameters); } catch (error) { invalid(error.message); }
    },
    postValidate({ parameters, trustedMedia }) {
      if (trustedMedia?.size) invalid('Media-bearing templates require the official editor.');
      rejectNativeMedia(parameters);
      try { normalizeDataActivityContent(type, projectNativeDataActivity(type, parameters));
        if (type === 'timeline') for (const era of parameters.timeline.era || []) {
          const start = normalizeTimelineDate(projectTimelineDate(era.startDate)), end = normalizeTimelineDate(projectTimelineDate(era.endDate));
          if (timelineDateSortKey(end) < timelineDateSortKey(start)) throw new Error('A native timeline era cannot end before it starts.');
        }
      } catch (error) { invalid(error.message); }
      return parameters;
    }
  };
}
