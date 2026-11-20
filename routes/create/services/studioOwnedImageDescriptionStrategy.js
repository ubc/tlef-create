import { mapH5PMediaPaths } from '../utils/h5pMediaReferences.js';
import { ownedImageDescriptionDraftSchema, normalizeOwnedImageDescriptionDraft, ownedImageDescriptionRequestChangesProtectedFields } from './ownedImageDescriptionContracts.js';
import { prepareOwnedImageDescriptionValidationParameters, ownedImageDescriptionWrittenContext, ownedImageDescriptionValidationLibraries } from './ownedMediaPolicies/ownedImageDescriptionPolicy.js';
const fail=(message,code='H5P_AI_INVALID',status=422)=>{throw Object.assign(new Error(message),{code,status});};
export function createStudioOwnedImageDescriptionStrategy({type,policy,definition}) {
  const slots=p=>{let n=0;return policy.extractSlots(p,{idFactory:()=>`${type}-description-slot-${++n}`});};
  const normalize=(raw,original,metadata,title='Refine the existing teacher image descriptions.')=>normalizeOwnedImageDescriptionDraft({questionText:title,explanation:'Revision of existing teacher alternative and hover descriptions.',content:raw},{slots:slots(original),parameters:original,metadata});
  return Object.freeze({id:`${type}-owned-description-template-v1`,guidance:definition.review,
    validateRequest({instructions}){if(ownedImageDescriptionRequestChangesProtectedFields(instructions))fail('AI refines only existing teacher alternative and hover descriptions. Use the official editor for images, layout, settings or activity titles.','H5P_AI_INPUT',400);},
    buildContract({library,libraries,template,templateParameters}){
      if(!template)fail('Save an owned native image resource with useful teacher descriptions first.','H5P_AI_TEMPLATE_REQUIRED',400);
      try{policy.validateSource({library,parameters:templateParameters,metadata:template.params?.metadata},libraries);}catch(e){fail(e.message,'H5P_AI_INPUT',400);}
      const inventory=slots(templateParameters),textSlots=inventory.map(s=>({slotId:s.id,kind:s.kind,label:s.label,existingText:s.text})),paramsSchema=ownedImageDescriptionDraftSchema({slots:inventory}).properties.content;
      return{paramsSchema,outputRepresentation:'bounded-text-content',contractVersion:1,normalizationLibraries:ownedImageDescriptionValidationLibraries(type,templateParameters,libraries),
        templatePromptData:{textSlots,...ownedImageDescriptionWrittenContext(type,templateParameters,template.params.metadata)},
        outputSchema:{name:'studio_'+type.replaceAll('-','_')+'_descriptions',schema:{type:'object',additionalProperties:false,required:['title','params'],properties:{title:{type:'string',minLength:1,maxLength:255},params:paramsSchema}}},
        guidance:[definition.review,'Return compact params.textPatches for every exact server slot: '+JSON.stringify(textSlots),'Draft title is a planning label. Preserve the original root metadata title and all native aliases.']};
    },
    prepareParameters({parameters,template,title,libraries}){
      if(template?.library!==definition.library||!template.params?.params)fail('Choose the exact saved teacher image resource.');
      try{return prepareOwnedImageDescriptionValidationParameters(type,policy.mergeExactPatches(template.params.params,slots(template.params.params),normalize(parameters,template.params.params,template.params.metadata,title).content.textPatches),libraries);}catch(e){fail(e.message);}
    },
    postValidate({rawParameters,template,trustedMedia}){
      if(template?.library!==definition.library||!template.params?.params)fail('The teacher resource changed.');
      try{const original=template.params.params,merged=policy.mergeExactPatches(original,slots(original),normalize(rawParameters,original,template.params.metadata).content.textPatches);
        return mapH5PMediaPaths(merged,path=>trustedMedia?.has(path)?trustedMedia.get(path).path:path);}catch(e){fail(e.message);}
    }
  });
}
