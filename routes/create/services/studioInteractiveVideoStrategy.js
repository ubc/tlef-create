import { InteractiveVideoOwnedTemplatePolicy, INTERACTIVE_VIDEO_LIBRARY, interactiveVideoValidationLibraries, prepareInteractiveVideoValidationParameters } from './ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { INTERACTIVE_VIDEO_DEFINITION, interactiveVideoDraftSchema, normalizeInteractiveVideoDraft, interactiveVideoRequestChangesProtectedFields, interactiveVideoWrittenContext } from './interactiveVideoActivityContracts.js';

const invalid=(message,code='H5P_AI_INVALID',status=422)=>{throw Object.assign(new Error(message),{code,status});};
const slotsFor=parameters=>{let n=0;return InteractiveVideoOwnedTemplatePolicy.extractSlots(parameters,{idFactory:()=>`interactive-video-reading-slot-${++n}`});};
const copyPaths=(value,media)=>Array.isArray(value)?value.map(v=>copyPaths(v,media)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,
  // These are opaque teacher data, even when a custom key matches a media path.
  k==='metadata'||k==='copyright'?structuredClone(v):k==='path'&&media?.has(v)?media.get(v).path:copyPaths(v,media)])):value;
function draftFor(original,metadata,content,title='Revise the existing teacher video reading.'){return normalizeInteractiveVideoDraft({questionText:title,explanation:'Reading revision of the existing teacher video.',content},{slots:slotsFor(original),parameters:original,metadata});}
export const interactiveVideoAuthoringStrategy=Object.freeze({id:'interactive-video-owned-text-template-v1',guidance:INTERACTIVE_VIDEO_DEFINITION.review,
  validateRequest({instructions}){if(interactiveVideoRequestChangesProtectedFields(instructions))invalid('Interactive Video AI revises only existing timed Text reading. Use the official editor for video, timing, routing, media, questions, titles or settings.','H5P_AI_INPUT',400);},
  buildContract({library,libraries,template,templateParameters}){
    if(!template)invalid('Save an owned timed Interactive Video with real teacher media first.','H5P_AI_TEMPLATE_REQUIRED',400);
    try{InteractiveVideoOwnedTemplatePolicy.validateSource({library,parameters:templateParameters,metadata:template.params?.metadata},libraries);}catch(error){invalid(error.message,'H5P_AI_INPUT',400);}
    const slots=slotsFor(templateParameters),paramsSchema=interactiveVideoDraftSchema({slots}).properties.content,textSlots=slots.map(s=>({slotId:s.id,kind:s.kind,existingText:s.text}));
    return{paramsSchema,outputRepresentation:'bounded-text-content',contractVersion:1,templatePromptData:{textSlots,trustedBaselineTaskInstructions:interactiveVideoWrittenContext(templateParameters)},normalizationLibraries:interactiveVideoValidationLibraries(templateParameters,libraries),
      outputSchema:{name:'studio_interactive_video_reading_text',schema:{type:'object',additionalProperties:false,required:['title','params'],properties:{title:{type:'string',minLength:1,maxLength:255},params:paramsSchema}}},
      guidance:[INTERACTIVE_VIDEO_DEFINITION.review,'Return compact params.textPatches for every exact server slot: '+JSON.stringify(textSlots),'The application retains all native root and child metadata/title values. Draft title is only a planning label; no native-title rename is authorized.']};
  },
  prepareParameters({parameters,template,title,libraries}){
    const original=template?.params?.params;if(!original||template.library!==INTERACTIVE_VIDEO_LIBRARY)invalid('Choose the exact saved teacher video.');
    try{const merged=InteractiveVideoOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,template.params.metadata,parameters,title).content.textPatches);
      return prepareInteractiveVideoValidationParameters(merged,libraries);}catch(error){invalid(error.message);}
  },
  postValidate({rawParameters,template,trustedMedia}){
    const original=template?.params?.params;if(!original||template.library!==INTERACTIVE_VIDEO_LIBRARY)invalid('The saved teacher video library changed.');
    try{return copyPaths(InteractiveVideoOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,template.params.metadata,rawParameters).content.textPatches),trustedMedia);}catch(error){invalid(error.message);}
  }
});
