import { ImageSequencingOwnedTemplatePolicy, IMAGE_SEQUENCING_LIBRARY, imageSequencingValidationLibraries } from './ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import { IMAGE_SEQUENCING_DEFINITION, imageSequencingDraftSchema, normalizeImageSequencingDraft,
  imageSequencingRequestChangesProtectedFields } from './imageSequencingActivityContracts.js';

const invalid = (message, code = 'H5P_AI_INVALID', status = 422) => { throw Object.assign(new Error(message),{code,status}); };
const slotsFor = parameters => ImageSequencingOwnedTemplatePolicy.extractSlots(parameters,{idFactory:()=> 'image-sequencing-task-description-slot'});
const copyPaths = (value, media) => Array.isArray(value) ? value.map(child=>copyPaths(child,media)) : value && typeof value==='object'
  ? Object.fromEntries(Object.entries(value).map(([key,child])=>[key,key==='path'&&media?.has(child)?media.get(child).path:copyPaths(child,media)])) : value;
const draftFor = (original,content,title='Revise existing teacher image-ordering instructions.') => normalizeImageSequencingDraft({questionText:title,
  explanation:'Task-wording revision of the existing teacher image sequence.',content},{slots:slotsFor(original)});
export const imageSequencingAuthoringStrategy = Object.freeze({
  id:'image-sequencing-owned-task-template-v1',guidance:IMAGE_SEQUENCING_DEFINITION.review,
  validateRequest({instructions}) {
    if(imageSequencingRequestChangesProtectedFields(instructions)) invalid('This Image Sequencing AI path revises existing task wording only. Use the official editor for images, captions, ordering answers, audio or settings.','H5P_AI_INPUT',400);
  },
  buildContract({library,libraries,template,templateParameters}) {
    if(!template) invalid('Save an owned Image Sequencing activity with at least three teacher images before requesting AI task revisions.','H5P_AI_TEMPLATE_REQUIRED',400);
    try { ImageSequencingOwnedTemplatePolicy.validateSource({library,parameters:templateParameters,metadata:template.params?.metadata},libraries); }
    catch(error) { invalid(error.message,'H5P_AI_INPUT',400); }
    const slots=slotsFor(templateParameters),paramsSchema=imageSequencingDraftSchema({slots}).properties.content;
    const textSlots=slots.map(slot=>({slotId:slot.id,kind:slot.kind,existingText:slot.text}));
    return {paramsSchema,outputRepresentation:'bounded-text-content',contractVersion:1,templatePromptData:{textSlots},
      normalizationLibraries:imageSequencingValidationLibraries(templateParameters,libraries),
      outputSchema:{name:'studio_image_sequencing_task_text',schema:{type:'object',additionalProperties:false,required:['title','params'],
        properties:{title:{type:'string',minLength:1,maxLength:255},params:paramsSchema}}},
      guidance:[IMAGE_SEQUENCING_DEFINITION.review,'Return compact params.textPatches for this one exact existing teacher task slot: '+JSON.stringify(textSlots),
        'One line of1–2000 plain characters; never output images, captions, ordering keys, paths, audio, metadata or settings. The native teacher title/metadata remain unchanged.']};
  },
  prepareParameters({parameters,template,title}) {
    const original=template?.params?.params;
    if(!original||template.library!==IMAGE_SEQUENCING_LIBRARY) invalid('An exact owned Image Sequencing template is required.');
    try {
      const result=ImageSequencingOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,parameters,title).content.textPatches);
      result.sequenceImages.forEach(item=>{if(Array.isArray(item.audio)&&!item.audio.length)delete item.audio;});return result;
    } catch(error) { invalid(error.message); }
  },
  postValidate({rawParameters,template,trustedMedia}) {
    const original=template?.params?.params;
    if(!original||template.library!==IMAGE_SEQUENCING_LIBRARY) invalid('The saved Image Sequencing library changed.');
    try {return copyPaths(ImageSequencingOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,rawParameters).content.textPatches),trustedMedia);}
    catch(error){invalid(error.message);}
  }
});
