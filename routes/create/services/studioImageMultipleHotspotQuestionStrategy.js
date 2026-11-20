import { ImageMultipleHotspotQuestionOwnedTemplatePolicy, IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY, imageMultipleHotspotQuestionValidationLibraries } from './ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION, imageMultipleHotspotQuestionDraftSchema, normalizeImageMultipleHotspotQuestionDraft,
  imageMultipleHotspotQuestionRequestChangesProtectedFields } from './imageMultipleHotspotQuestionActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => { throw Object.assign(new Error(message),{code,status}); };
const slotsFor = parameters => ImageMultipleHotspotQuestionOwnedTemplatePolicy.extractSlots(parameters,{idFactory:()=> 'find-multiple-hotspots-task-description-slot'});
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child=>copyPaths(child,media)) : value && typeof value==='object'
  ? Object.fromEntries(Object.entries(value).map(([key,child])=>[key,key==='path'&&media?.has(child)?media.get(child).path:copyPaths(child,media)])) : value;
const draftFor = (original,content,title='Revise existing teacher multiple-hotspot instructions.') => normalizeImageMultipleHotspotQuestionDraft({questionText:title,
  explanation:'Task-wording revision of the existing teacher multiple-hotspot task.',content},{slots:slotsFor(original)});
export const imageMultipleHotspotQuestionAuthoringStrategy = Object.freeze({
  id:'find-multiple-hotspots-owned-task-template-v1',guidance:IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review,
  validateRequest({instructions}) {
    if(imageMultipleHotspotQuestionRequestChangesProtectedFields(instructions)) invalid('This Find Multiple Hotspots AI path revises existing task wording only. Use the official editor for background images, regions, correct flags, thresholds, names, feedback or settings.','H5P_AI_INPUT',400);
  },
  buildContract({library,libraries,template,templateParameters}) {
    if(!template) invalid('Save an owned Find Multiple Hotspots activity with an existing teacher background and answer regions before requesting AI task revisions.','H5P_AI_TEMPLATE_REQUIRED',400);
    try { ImageMultipleHotspotQuestionOwnedTemplatePolicy.validateSource({library,parameters:templateParameters,metadata:template.params?.metadata},libraries); }
    catch(error) { invalid(error.message,'H5P_AI_INPUT',400); }
    const slots=slotsFor(templateParameters),paramsSchema=imageMultipleHotspotQuestionDraftSchema({slots}).properties.content;
    const textSlots=slots.map(slot=>({slotId:slot.id,kind:slot.kind,existingText:slot.text}));
    return {paramsSchema,outputRepresentation:'bounded-text-content',contractVersion:1,templatePromptData:{textSlots},
      normalizationLibraries:imageMultipleHotspotQuestionValidationLibraries(templateParameters,libraries),
      outputSchema:{name:'studio_image_multiple_hotspot_question_task_text',schema:{type:'object',additionalProperties:false,required:['title','params'],
        properties:{title:{type:'string',minLength:1,maxLength:255},params:paramsSchema}}},
      guidance:[IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review,'Return compact params.textPatches for this one exact existing teacher task slot: '+JSON.stringify(textSlots),
        'One line of1–2000 plain characters; never output images, regions, coordinates, keys, thresholds, names, feedback, paths, metadata or settings. The native teacher title/metadata remain unchanged.']};
  },
  prepareParameters({parameters,template,title}) {
    const original=template?.params?.params;
    if(!original||template.library!==IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY) invalid('An exact owned Find Multiple Hotspots template is required.');
    try {
      const result=ImageMultipleHotspotQuestionOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,parameters,title).content.textPatches);
      return result;
    } catch(error) { invalid(error.message); }
  },
  postValidate({rawParameters,template,trustedMedia}) {
    const original=template?.params?.params;
    if(!original||template.library!==IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY) invalid('The saved Find Multiple Hotspots library changed.');
    try {return copyPaths(ImageMultipleHotspotQuestionOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,rawParameters).content.textPatches),trustedMedia);}
    catch(error){invalid(error.message);}
  }
});
