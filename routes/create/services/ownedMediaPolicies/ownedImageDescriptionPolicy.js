import {ownedImageDescriptionWrittenContext,projectOwnedImageDescriptionField as projection} from '../ownedImageDescriptionWrittenContext.js';
export {ownedImageDescriptionWrittenContext} from '../ownedImageDescriptionWrittenContext.js';
import { decodeHTML } from 'entities';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { getOwnedImageDescriptionNativeCodec } from '../ownedImageDescriptionNativeCodec.js';
import { OWNED_IMAGE_DESCRIPTION_DEFINITIONS, OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE, descriptionSurfaces,
  descriptionFail as fail, normalizeOwnedImageDescriptionPlain } from '../ownedImageDescriptionContracts.js';
const own=(v,k)=>Object.hasOwn(v||{},k),object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),copy=v=>structuredClone(v);
const Enforcer=EnforcerModule.default||EnforcerModule,textEnforcer=new Enforcer({});
const safePath=v=>typeof v==='string'&&v.length<=500&&/^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/u.test(v)&&!v.split('/').some(p=>p==='.'||p==='..');
const uuid=v=>typeof v==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(v);
const at=(v,path)=>path.reduce((x,k)=>x?.[k],v);
function set(v,path,value){const parent=at(v,path.slice(0,-1));if(!object(parent))fail('The original native description path changed.');parent[path.at(-1)]=value;}
function jsonOnly(v,seen=new Set()) {
  if(typeof v==='string'){if(Buffer.from(v,'utf8').toString('utf8')!==v)fail('Keep well-formed teacher text.');return v;}
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return v;
  if(!object(v)&&!Array.isArray(v)||seen.has(v))fail('Use native JSON data without cycles or functions.');
  const proto=Object.getPrototypeOf(v);if(!Array.isArray(v)&&!(v instanceof ContentMetadata)&&proto!==null&&!(Object.getPrototypeOf(proto)===null&&typeof proto.constructor==='function'&&Function.prototype.toString.call(proto.constructor)==='function Object() { [native code] }'))fail('Unsupported teacher data object.');
  if(Object.getOwnPropertySymbols(v).length)fail('Keep JSON data without symbols.');seen.add(v);
  let out;if(Array.isArray(v)){if(Reflect.ownKeys(v).some(k=>k!=='length'&&!/^(0|[1-9]\d*)$/u.test(k)))fail('Unsupported array fields.');out=Array.from({length:v.length},(_,i)=>jsonOnly(v[i],seen));}
  else out=Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>{if(['__proto__','prototype','constructor'].includes(k))fail('Unsafe native field.');return[k,jsonOnly(x,seen)];}));
  seen.delete(v);return out;
}
function codecFor(type,codec){return codec||getOwnedImageDescriptionNativeCodec(type);}
export function projectOwnedImageDescriptionSummary(type,actualParameters,{codec}={}) {
  codec=codecFor(type,codec);
  return descriptionSurfaces(type,actualParameters).flatMap(field=>{
    const p=projection(type,field,codec);return p.useful?[{kind:field.kind,label:field.label,text:p.plain}]:[];
  });
}
// Root package title/alias uses the already accepted native MetadataForm
// contract, not the new image-description codec. Reject unstable input before
// paid work; never normalize a teacher title or any metadata in place.
export function assertOwnedImageDescriptionRootMetadata(metadata) {
  metadataValid(metadata,{root:true});return metadata;
}
function metadataValid(metadata,{root=false}={}) {
  if(!object(metadata)||typeof metadata.title!=='string'||!metadata.title.trim()||metadata.title.length>255||Buffer.from(metadata.title,'utf8').toString('utf8')!==metadata.title)fail('Save a complete native title within the package255-character limit.');
  if(root){const visible=decodeHTML(metadata.title),canonical=visible.replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('"','&quot;');
    if(visible!==visible.trim()||/[\r\n\u2028\u2029\u0000-\u001f\u007f]/u.test(visible)||visible.length>255||visible.normalize('NFC').length>255||canonical!==metadata.title||own(metadata,'extraTitle')&&metadata.extraTitle!==metadata.title)fail('The teacher resource title and existing alias must remain stable in the official metadata editor. Save/reload the template, then pin a new copy. No title is rewritten automatically.');
  }
}

function mediaFor(type,parameters) {
  descriptionSurfaces(type,parameters);
  const files=type==='collage'?parameters.collage.clips.map((clip,index)=>{
    if(!object(clip))fail('Keep the original native clip object structure.');
    const rendered=index<parameters.collage.template.split('-').reduce((n,v)=>n+Number(v),0);
    return{file:clip.image,rendered,present:own(clip,'image')};
  }):parameters.imageSlides.map(slide=>({file:slide.params.image.params.file,rendered:true,present:own(slide.params.image.params,'file')}));
  const media=new Map(),kinds=new Map();for(const{file,rendered,present}of files){
    // A hidden extra with no supplied image is not rendered. The actual SDK
    // preservation gate must establish its admissibility before activation;
    // never invent an image or remove the original clip to satisfy AI checks.
    if(!rendered&&!present)continue;
    if(!object(file)||!safePath(file.path)||! /^image\//u.test(file.mime||'')||!Number.isFinite(file.width)||file.width<=0||!Number.isFinite(file.height)||file.height<=0)fail('Every rendered image and every supplied hidden image needs its real local file and original positive dimensions/MIME.');
    if(media.has(file.path)&&!isDeepStrictEqual(media.get(file.path),file))fail('One image path has conflicting original file metadata.');
    media.set(file.path,copy(file));kinds.set(file.path,'image');
  }return{media,kinds};
}
export function collectOwnedImageDescriptionKinds(type,parameters){return mediaFor(type,parameters).kinds;}
export function extractOwnedImageDescriptionSlots(type,parameters,{idFactory=randomUUID,codec}={}) {
  codec=codecFor(type,codec);const inventory=[];
  for(const field of descriptionSurfaces(type,parameters)){
    const p=projection(type,field,codec);if(!p.useful){if(field.required)fail('Supply a meaningful teacher alternative description in the official editor, Save/reload and pin a new copy.');continue;}
    const id=idFactory();if(typeof id!=='string'||! /^[\w-]{1,150}$/u.test(id)||inventory.some(s=>s.id===id))fail('Retain unique opaque server description IDs.');
    inventory.push({id,kind:field.kind,path:field.path,text:p.plain,label:field.label,maxLength:255});
  }
  if(!inventory.length||inventory.reduce((n,s)=>n+s.text.length,0)>8000)fail('Save useful existing descriptions within the aggregate8000-character AI lane.');return inventory;
}
// Validate all native structure and untouched Text against its installed field,
// without making the generic normalizer an encoder for image descriptions.
function validationCopy(field,value,libraries,descriptionPaths,path=[],root=false,ids=new Set()) {
  if(value===undefined)return undefined;
  if(field.type==='text') {
    if(descriptionPaths.has(JSON.stringify(path)))return value===null&&field.optional?undefined:'Native image description';
    if(value===null&&field.optional)return undefined;
    if(typeof value!=='string'||value.length>100000||Buffer.from(value,'utf8').toString('utf8')!==value)fail('A protected native Text field exceeds this AI lane or contains invalid Unicode.');
    const parent={[field.name]:value};textEnforcer.enforceTextSemantics(field,value,parent,path.map(String));
    if(parent[field.name]!==value)fail('Protected native Text would change in a native save. Save/reload the official editor and pin a new copy.');return copy(value);
  }
  if(field.type==='group') {
    if(!root&&field.fields?.length===1&&!field.isSubContent)return validationCopy(field.fields[0],value,libraries,descriptionPaths,path,false,ids);
    if(value===null&&field.optional)return undefined;if(!object(value))fail('Keep the saved native group structure.');
    const known=new Map((field.fields||[]).map(c=>[c.name,c]));return Object.fromEntries(Object.entries(value).map(([key,child])=>{
      if(!known.has(key))fail('Unknown native image-resource field: '+[...path,key].join('.'));
      return[key,validationCopy(known.get(key),child,libraries,descriptionPaths,[...path,key],false,ids)];}).filter(([,v])=>v!==undefined));
  }
  if(field.type==='list'){if(!Array.isArray(value))fail('Keep native list values.');if(!value.length&&field.optional)return undefined;return value.map((v,i)=>validationCopy(field.field,v,libraries,descriptionPaths,[...path,i],false,ids));}
  if(field.type==='library'){
    if(!object(value)||Object.keys(value).some(k=>!['library','params','metadata','subContentId'].includes(k))||!field.options?.includes(value.library))fail('Keep the exact selected native child library and fields.');
    if(own(value,'subContentId')){if(!uuid(value.subContentId)||ids.has(value.subContentId))fail('Keep unique saved native child UUIDs.');ids.add(value.subContentId);}
    if(own(value,'metadata'))metadataValid(value.metadata);const entry=libraries.get(value.library);if(!entry||libraryProblems(value.library,libraries).length)fail('A selected native child is unavailable.');
    return{...copy(value),params:validationCopy({type:'group',fields:entry.semantics},value.params,libraries,descriptionPaths,[...path,'params'],true,ids)};
  }
  return copy(value);
}
export function prepareOwnedImageDescriptionValidationParameters(type,parameters,libraries) {
  const def=typeof type==='string'&&Object.hasOwn(OWNED_IMAGE_DESCRIPTION_DEFINITIONS,type)?OWNED_IMAGE_DESCRIPTION_DEFINITIONS[type]:null;if(!def)fail('Unknown owned image resource.');
  const fields=descriptionSurfaces(type,parameters,{all:true});
  for(const field of fields)if(field.present&&field.raw!==null&&typeof field.raw!=='string')fail('Keep native alternative/hover fields as saved strings or native null values.');
  // Noneligible hidden/decorative strings are never projected, bounded to255,
  // or replaced with placeholders: actual native S stability protects them.
  const paths=new Set(fields.filter(f=>f.eligible).map(f=>JSON.stringify(f.path)));
  for(const field of fields.filter(f=>!f.eligible&&f.present)){
    if(typeof field.raw!=='string')fail('A protected hidden description would change in a native save. Deliberately edit it, Save/reload and pin a new copy.');
    const parent={value:field.raw};textEnforcer.enforceTextSemantics({type:'text',name:'value'},field.raw,parent,['value']);
    if(parent.value!==field.raw)fail('A protected hidden description would change in a native save. Deliberately edit it, Save/reload and pin a new copy.');
  }
  return validationCopy({type:'group',fields:libraries.get(def.library)?.semantics||[]},parameters,libraries,paths,[],true);
}
// Validation-only detached semantics. Visible required images/descriptions are
// independently enforced by mediaFor/extractSlots. Missing inactive extras must
// not become writable slots or force generated images. This map never reaches
// the ordinary editor/import SDK path. Actual raw SDK preservation remains a
// required activation proof, recorded in the pending readiness artifact.
export function ownedImageDescriptionValidationLibraries(type,parameters,libraries) {
  if(type!=='collage')return libraries;
  const collage=parameters?.collage,count=collage?.template?.split('-').reduce((n,v)=>n+Number(v),0);
  if(!Array.isArray(collage?.clips)||collage.clips.length<=count)return libraries;
  const entry=libraries.get('H5P.Collage 0.3');if(!entry)return libraries;
  const semantics=copy(entry.semantics),group=semantics.find(f=>f.name==='collage');
  const fields=group?.fields?.find(f=>f.name==='clips')?.field?.fields;
  if(!Array.isArray(fields))fail('The installed Collage clip semantics changed.');
  for(const field of fields)if(field.name==='image'||field.name==='alt')field.optional=true;
  const detached=new Map(libraries);detached.set('H5P.Collage 0.3',{...entry,semantics});return detached;
}
export function assertOwnedImageDescriptionReviewEnvelope(type,parameters,metadata,inventory,codec) {
  const protectedParameters=copy(parameters);
  const reserveSlots=inventory.map(slot=>{const raw=at(parameters,slot.path);set(protectedParameters,slot.path,'');return{...slot,raw};});
  // Empty existing writable values in the protected baseline; reserve the full
  // aggregate output once. Huge legacy raw spellings retain an additional exact
  // no-op reserve when they exceed the canonical per-visible-unit ceiling.
  const baseline=JSON.stringify({questionText:'x'.repeat(255),content:protectedParameters}).length;
  const reserve=codec.maxSerializedChangedLength({type,aggregatePlainUTF16:8000,slots:reserveSlots});
  if(!Number.isSafeInteger(reserve)||reserve<8000||baseline+reserve>100000)fail('The complete native resource cannot safely fit the100000-character reviewer envelope. Save a smaller template and pin a new copy.');
  return{baseline,reserve,maximumEnvelope:baseline+reserve};
}
export function createOwnedImageDescriptionPolicy(type,{codec:injectedCodec}={}) {
  const definition=typeof type==='string'&&Object.hasOwn(OWNED_IMAGE_DESCRIPTION_DEFINITIONS,type)?OWNED_IMAGE_DESCRIPTION_DEFINITIONS[type]:null;if(!definition)fail('Unknown image resource.');
  const codec=()=>codecFor(type,injectedCodec),extract=(p,o={})=>extractOwnedImageDescriptionSlots(type,p,{...o,codec:codec()});
  const strip=value=>{const out=copy(value),p=own(out,'parameters')?out.parameters:out;for(const f of descriptionSurfaces(type,p)){const projected=projection(type,f,codec());if(projected.useful){const parent=at(p,f.path.slice(0,-1));delete parent[f.path.at(-1)];}}return out;};
  function validateSource(document,libraries){
    if(document?.library!==definition.library||libraries?.get(definition.library)?.descriptor.patchVersion!==definition.patchVersion||libraryProblems(definition.library,libraries).length)fail('Choose the exact healthy installed teacher image resource.');
    if(type==='image-slider'&&[['H5P.ImageSlide 1.1',4],['H5P.Image 1.1',33]].some(([name,patch])=>libraries.get(name)?.descriptor.patchVersion!==patch||libraryProblems(name,libraries).length))fail('Keep healthy exact ImageSlide1.1.4/Image1.1.33 children.');
    if(type==='collage'&&libraries.get('H5PEditor.Collage 0.3')?.descriptor.patchVersion!==22)fail('Use the exact installed Collage0.3.25/EditorCollage0.3.22 pair; Save/reload and pin a new copy after restoring the qualified editor.');
    const source=jsonOnly(document),original=copy(source.parameters);metadataValid(source.metadata,{root:true});
    const{media,kinds}=mediaFor(type,original),discovered=collectTemplateMedia(definition.library,original,libraries,'source');
    if(discovered.size!==media.size||[...discovered.keys()].some(name=>!media.has(name)))fail('The full original image set, including hidden clips, cannot be preserved.');
    const input=prepareOwnedImageDescriptionValidationParameters(type,original,libraries);
    try{normalizeStudioParameters(definition.library,input,ownedImageDescriptionValidationLibraries(type,original,libraries),media);}catch(e){fail('Save valid native image-resource parameters in the official editor, Save/reload and pin a new copy: '+e.message);}
    const inventory=extract(original);ownedImageDescriptionWrittenContext(type,original,source.metadata,{codec:codec()});assertOwnedImageDescriptionReviewEnvelope(type,original,source.metadata,inventory,codec());
    return{parameters:original,metadata:copy(source.metadata),media,kinds};
  }
  function mergeExactPatches(original,inventory,patches){
    let n=0;const expected=extract(original,{idFactory:()=>inventory?.[n++]?.id});
    if(!isDeepStrictEqual(expected,inventory)||!Array.isArray(patches)||patches.length!==expected.length||patches.some((p,i)=>p?.slotId!==expected[i].id||!object(p)||Object.keys(p).sort().join(',')!=='slotId,text'))fail('Use the complete exact server description inventory once in order.');
    const result=copy(original);let total=0;expected.forEach((slot,index)=>{const plain=normalizeOwnedImageDescriptionPlain(patches[index].text);total+=plain.length;
      codec().assertNewPlain({type,text:plain,kind:slot.kind});if(plain!==slot.text){const raw=codec().encodeChanged({type,text:plain,kind:slot.kind});
        if(typeof raw!=='string')fail('The measured native codec returned invalid storage text.');const field={type,kind:slot.kind,path:slot.path,raw,present:true};const p=projection(type,field,codec());if(p.plain!==plain)fail('The proposed changed description does not roundtrip to its exact plain input.');set(result,slot.path,raw);}});
    if(total>8000)fail('The complete description output exceeds8000 plain characters.');
    if(JSON.stringify({questionText:'x'.repeat(255),content:result}).length>100000)fail('The complete revised native resource exceeds its reviewer envelope.');
    if(!isDeepStrictEqual(strip(original),strip(result)))fail('Description patches changed protected teacher media, metadata, layout or settings.');return result;
  }
  return Object.freeze({library:definition.library,label:definition.label,graded:false,version:`${type}-owned-description-v1`,validateSource,
    collectKinds:p=>collectOwnedImageDescriptionKinds(type,p),extractSlots:extract,mergeExactPatches,stripProtected:strip,
    descriptionSlots:p=>projectOwnedImageDescriptionSummary(type,p,{codec:codec()}),
    nativeReviewContext:({library,parameters,metadata}={})=>library===definition.library?ownedImageDescriptionWrittenContext(type,parameters,metadata,{codec:codec()}):{}});
}
