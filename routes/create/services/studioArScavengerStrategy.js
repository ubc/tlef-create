import { AR_SCAVENGER_LIBRARY, AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE, mergeArScavengerExactPatches } from './arScavengerActivityContracts.js';
import { arScavengerGenerationContract } from './arScavengerQuestionStrategy.js';
import { validateArScavengerSource } from './ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { stableArNativeSlots } from './arScavengerDocumentService.js';
const fail = (message, code = 'H5P_AI_INPUT') => { throw Object.assign(new Error(message), { code, status: code === 'H5P_AI_INPUT' ? 400 : 422 }); };
const source = (library, template, parameters, libraries) => {
  if (!template || library !== AR_SCAVENGER_LIBRARY || template.library !== library) fail('Save and choose an owned AR Scavenger template before asking AI to revise its existing readings.');
  validateArScavengerSource({ library, parameters, metadata: template.params?.metadata }, libraries);
  return { library, parameters, metadata: template.params.metadata, slots: stableArNativeSlots(parameters) };
};
export const arScavengerAuthoringStrategy = Object.freeze({
  id: 'ar-scavenger-owned-reading-native-v1', guidance: AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE,
  validateRequest({ instructions }) {
    if (arScavengerGenerationContract.changesProtected(instructions)) fail('AR AI revises existing enabled readings only. Use the official editor for markers, models, child questions, answers, feedback and settings.');
  },
  buildContract({ library, libraries, template, templateParameters }) {
    const trusted = source(library, template, templateParameters, libraries), schema = arScavengerGenerationContract.schema(trusted);
    return { paramsSchema: schema.properties.content, outputRepresentation: 'bounded-text-content', contractVersion: 1,
      templatePromptData: { slots: trusted.slots.map(({ id, kind, text }) => ({ slotId: id, kind, existingText: text })) },
      outputSchema: { name: 'studio_ar_scavenger_reading', schema: { type: 'object', additionalProperties: false, required: ['title', 'params'],
        properties: { title: { type: 'string', minLength: 1, maxLength: 255 }, params: schema.properties.content } } },
      guidance: [AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE, arScavengerGenerationContract.reviewContext(trusted)] };
  },
  prepareParameters({ library, libraries, parameters, template }) {
    const trusted = source(library, template, template?.params?.params, libraries);
    const draft = arScavengerGenerationContract.normalize({ questionText: 'Revise existing teacher AR readings.', explanation: '', correctAnswer: null, content: parameters }, trusted);
    return mergeArScavengerExactPatches(trusted.parameters, trusted.slots, draft.content.textPatches);
  },
  postValidate({ library, libraries, rawParameters, template }) {
    return this.prepareParameters({ library, libraries, parameters: rawParameters, template });
  }
});
