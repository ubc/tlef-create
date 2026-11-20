import { TEXT_DRAG_DROP_DEFINITION, textDragDropNativeContentSchema } from './textDragDropContracts.js';
import { buildTextDragDropNativeParameters, projectNativeTextDragDrop } from './h5pTypeAdapters/textDragDropAdapter.js';
import { buildStudioJSONContract, studioMediaPaths } from './h5pStudioSemantics.js';
import { libraryProblems } from './h5pStudioCatalog.js';

const invalid = message => { throw Object.assign(new Error(message), { code: 'H5P_AI_INVALID', status: 422 }); };
const hasMedia = params => studioMediaPaths(params).length || params?.question?.settings?.background !== undefined
  && !(typeof params.question.settings.background === 'object' && params.question.settings.background !== null && !Array.isArray(params.question.settings.background) && !Object.keys(params.question.settings.background).length)
  || params?.question?.task?.elements?.some(element => element.type?.library !== 'H5P.AdvancedText 1.1');
export const textDragDropAuthoringStrategy = Object.freeze({
  id: 'drag-and-drop-native-text-v1', guidance: TEXT_DRAG_DROP_DEFINITION.review,
  buildContract(context) {
    if (!['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'].includes(context.library))
      throw Object.assign(new Error('Choose installed DragQuestion 1.14 or 1.15.'), { code: 'H5P_AI_INPUT', status: 400 });
    for (const library of [context.library, 'H5P.AdvancedText 1.1']) if (libraryProblems(library, context.libraries).length)
      throw Object.assign(new Error('The installed text Drag and Drop runtime is unavailable.'), { code: 'H5P_AI_COMPONENT_UNAVAILABLE', status: 503 });
    if (context.template) {
      const mediaTemplate = hasMedia(context.templateParameters);
      try {
        if (mediaTemplate && !context.trustedMedia?.size) throw new Error('Media templates require verified files from the saved activity.');
        if (!mediaTemplate) projectNativeTextDragDrop(context.templateParameters, { allowMissingExplanation: true });
      } catch (error) { throw Object.assign(new Error(error.message), { code: 'H5P_AI_INPUT', status: 400 }); }
      return { paramsSchema: buildStudioJSONContract(context.library, context.libraries, context.templateParameters, context.trustedMedia), outputSchema: null,
        outputRepresentation: mediaTemplate ? 'native-media-template' : 'native-text-template',
        guidance: mediaTemplate ? ['Edit this saved media template using its installed native parameter schema. Preserve trusted media paths, geometry, drop-zone associations and unrequested text/settings. Do not invent images, file paths or claim to inspect images through text-only evidence. Retain real template media.']
          : [TEXT_DRAG_DROP_DEFINITION.review, 'Edit the saved native text task using its installed schema; preserve exact source version, layout, text, hints, feedback, valid associations and unrequested settings. Do not replace native parameters with compact fields.'], contractVersion: 1 };
    }
    const paramsSchema = textDragDropNativeContentSchema();
    return { paramsSchema, outputRepresentation: 'bounded-text-content', outputSchema: { name: 'studio_text_drag_and_drop', schema: {
      type: 'object', additionalProperties: false, required: ['title', 'params'], properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: paramsSchema } } },
      guidance: [TEXT_DRAG_DROP_DEFINITION.review, `Return compact params {"question":"A genuine association task","dropPairs":${JSON.stringify(TEXT_DRAG_DROP_DEFINITION.sample.dropPairs)}}. CREATE builds the native caption, layout, text children and correct index mappings; do not output coordinates, IDs or media.`], contractVersion: 1 };
  },
  prepareParameters({ parameters, library, template }) {
    if (template) return parameters;
    try {
      if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters) || Object.keys(parameters).some(key => !['question', 'dropPairs'].includes(key))) throw new Error('Invalid compact text Drag and Drop fields.');
      return buildTextDragDropNativeParameters({ dropPairs: parameters.dropPairs }, { library, taskText: parameters.question });
    } catch (error) { invalid(error.message); }
  },
  postValidate({ parameters, trustedMedia, template }) {
    if (template && hasMedia(template.params?.params)) {
      // The ordinary installed-semantics pipeline already validates each copied
      // file against its owned template map. Retain that separate media lane.
      if (!trustedMedia?.size || !studioMediaPaths(parameters).length) invalid('A media template must retain verified source media.');
      return parameters;
    }
    if (trustedMedia?.size) invalid('The text-only path cannot author or import media.');
    try { projectNativeTextDragDrop(parameters, { allowMissingExplanation: !!template }); } catch (error) { invalid(error.message); }
    return parameters;
  }
});
