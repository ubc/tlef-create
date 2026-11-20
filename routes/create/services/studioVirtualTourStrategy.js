import { VirtualTourOwnedTemplatePolicy, VIRTUAL_TOUR_LIBRARY, virtualTourValidationLibraries, prepareVirtualTourValidationParameters } from './ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { VIRTUAL_TOUR_DEFINITION, virtualTourDraftSchema, normalizeVirtualTourDraft, virtualTourRequestChangesProtectedFields, virtualTourWrittenContext } from './virtualTourActivityContracts.js';

const invalid=(message,code='H5P_AI_INVALID',status=422)=>{throw Object.assign(new Error(message),{code,status});};
const slotsFor=parameters=>{let n=0;return VirtualTourOwnedTemplatePolicy.extractSlots(parameters,{idFactory:()=>`virtual-tour-reading-slot-${++n}`});};
const copyPaths=(value,media)=>Array.isArray(value)?value.map(v=>copyPaths(v,media)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,
  // These are opaque teacher data, even when a custom key matches a media path.
  k==='metadata'||k==='copyright'?structuredClone(v):k==='path'&&media?.has(v)?media.get(v).path:copyPaths(v,media)])):value;
function draftFor(original,metadata,content,title='Revise the existing teacher tour reading.'){return normalizeVirtualTourDraft({questionText:title,explanation:'Reading revision of the existing teacher tour.',content},{slots:slotsFor(original),parameters:original,metadata});}
export const virtualTourAuthoringStrategy=Object.freeze({id:'virtual-tour-owned-reading-template-v1',guidance:VIRTUAL_TOUR_DEFINITION.review,
  validateRequest({instructions}){if(virtualTourRequestChangesProtectedFields(instructions))invalid('Virtual Tour AI revises only scene descriptions and existing AdvancedText reading. Use the official editor for scenes, routing, media, questions, titles or settings.','H5P_AI_INPUT',400);},
  buildContract({library,libraries,template,templateParameters}){
    if(!template)invalid('Save an owned multi-scene Virtual Tour with real teacher media first.','H5P_AI_TEMPLATE_REQUIRED',400);
    try{VirtualTourOwnedTemplatePolicy.validateSource({library,parameters:templateParameters,metadata:template.params?.metadata},libraries);}catch(error){invalid(error.message,'H5P_AI_INPUT',400);}
    const slots=slotsFor(templateParameters),paramsSchema=virtualTourDraftSchema({slots}).properties.content,textSlots=slots.map(s=>({slotId:s.id,kind:s.kind,existingText:s.text}));
    return{paramsSchema,outputRepresentation:'bounded-text-content',contractVersion:1,templatePromptData:{textSlots,trustedBaselineTaskInstructions:virtualTourWrittenContext(templateParameters)},normalizationLibraries:virtualTourValidationLibraries(templateParameters,libraries),
      outputSchema:{name:'studio_virtual_tour_reading_text',schema:{type:'object',additionalProperties:false,required:['title','params'],properties:{title:{type:'string',minLength:1,maxLength:255},params:paramsSchema}}},
      guidance:[VIRTUAL_TOUR_DEFINITION.review,'Return compact params.textPatches for every exact server slot: '+JSON.stringify(textSlots),'The application retains all native root and child metadata/title values. Draft title is only a planning label; no native-title rename is authorized.']};
  },
  prepareParameters({parameters,template,title,libraries}){
    const original=template?.params?.params;if(!original||template.library!==VIRTUAL_TOUR_LIBRARY)invalid('Choose the exact saved teacher tour.');
    try{const merged=VirtualTourOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,template.params.metadata,parameters,title).content.textPatches);
      return prepareVirtualTourValidationParameters(merged,libraries);}catch(error){invalid(error.message);}
  },
  postValidate({rawParameters,template,trustedMedia}){
    const original=template?.params?.params;if(!original||template.library!==VIRTUAL_TOUR_LIBRARY)invalid('The saved teacher tour library changed.');
    try{return copyPaths(VirtualTourOwnedTemplatePolicy.mergeExactPatches(original,slotsFor(original),draftFor(original,template.params.metadata,rawParameters).content.textPatches),trustedMedia);}catch(error){invalid(error.message);}
  }
});
