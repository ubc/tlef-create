import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { parseDocument } from 'htmlparser2';
import { decodeHTML } from 'entities';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { VIRTUAL_TOUR_TEMPLATE_LIMITS, normalizeVirtualTourSlotText, virtualTourPlainText, virtualTourWrittenContext,
  assertVirtualTourOutputBudget } from '../virtualTourActivityContracts.js';

export const VIRTUAL_TOUR_LIBRARY='H5P.ThreeImage 0.5';
const ACTIONS=new Set(['H5P.GoToScene 0.1','H5P.AdvancedText 1.1','H5P.Image 1.1','H5P.Audio 1.5','H5P.Video 1.6','H5P.Summary 1.10','H5P.SingleChoiceSet 1.11']);
const fail=message=>{throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400});};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const own=(value,key)=>Object.hasOwn(value||{},key);
const copy=value=>structuredClone(value);
const wellFormed=value=>Buffer.from(value,'utf8').toString('utf8')===value;
const safePath=value=>typeof value==='string'&&value.length<=500&&/^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/u.test(value)&&!value.split('/').some(p=>p==='.'||p==='..');
const Enforcer=EnforcerModule.default||EnforcerModule,textEnforcer=new Enforcer({});
function jsonOnly(value,seen=new Set()) {
  if(typeof value==='string'){if(!wellFormed(value))fail('The teacher tour contains incomplete Unicode.');return value;}
  if(value===null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return value;
  if(!object(value)&&!Array.isArray(value)||seen.has(value))fail('Use native JSON tour data, without cycles/functions.');
  const proto=Object.getPrototypeOf(value);
  if(!Array.isArray(value)&&!(value instanceof ContentMetadata)&&proto!==null&&!(Object.getPrototypeOf(proto)===null&&typeof proto.constructor==='function'&&Function.prototype.toString.call(proto.constructor)==='function Object() { [native code] }'))fail('Unsupported teacher tour object.');
  if(Object.getOwnPropertySymbols(value).length)fail('Unsupported symbolic tour data.');seen.add(value);
  let out;if(Array.isArray(value)){if(Reflect.ownKeys(value).some(k=>k!=='length'&&!/^(0|[1-9]\d*)$/u.test(k)))fail('Unsupported array properties.');out=Array.from({length:value.length},(_,i)=>jsonOnly(value[i],seen));}
  else out=Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>{if(['__proto__','constructor','prototype'].includes(k))fail('Unsafe native field.');return[k,jsonOnly(v,seen)];}));
  seen.delete(value);return out;
}
// This is an inert markup comparison, not a new allowlist. The real installed
// SDK supplies each native field's tags/attributes/styles. Syntax such as
// <br> versus <br /> or attribute quoting/order has the same signature.
export function virtualTourMarkupIdentity(html) {
  const walk=node=>{
    if(node.type==='comment')return null;
    if(node.type==='text')return{type:'text',text:node.data};
    if(!node.name)return{type:node.type,data:node.data};
    const attrs=Object.fromEntries(Object.entries(node.attribs||{}).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,k==='style'?v.split(';').map(s=>s.trim()).filter(Boolean).map(s=>{const at=s.indexOf(':');return at<0?s:s.slice(0,at).trim().toLowerCase()+':'+s.slice(at+1).trim();}).join(';'):v]));
    return{tag:node.name,attrs,children:(node.children||[]).map(walk).filter(n=>n!==null)};
  };return parseDocument(html,{decodeEntities:true}).children.map(walk).filter(n=>n!==null);
}
function nativeText(field,value,path) {
  if(value===null&&field.optional)return;
  if(typeof value!=='string'||!wellFormed(value)||value.length>50000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))fail('Teacher native text exceeds this AI lane or contains invalid text; manual native capacity is unchanged.');
  const parent={[field.name]:value};textEnforcer.enforceTextSemantics(field,value,parent,path.map(String));
  if(!field.optional&&field.default===undefined&&!virtualTourPlainText(value).trim())fail('A required teacher reading field is empty.');
  if(field.widget==='html') {
    if(!isDeepStrictEqual(virtualTourMarkupIdentity(value),virtualTourMarkupIdentity(parent[field.name])))fail('Teacher HTML would lose text, tags, attributes or styles in its native save. Review it in the official editor, Save/reload, then pin a new copy.');
  } else if(parent[field.name]!==value||/[\r\n\u2028\u2029]/u.test(value+decodeHTML(value))||decodeHTML(value)!==decodeHTML(value).trim())fail('Protected native Text must roundtrip unchanged. Save/reload the official editor and pin a new copy.');
}
function validateMetadata(metadata,root=false) {
  if(!object(metadata)||typeof metadata.title!=='string'||!metadata.title.trim()||!wellFormed(metadata.title)||metadata.title.length>255)fail('Save a complete native title within the package255-character limit.');
  if(root){const visible=decodeHTML(metadata.title),canonical=visible.replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('"','&quot;');
    if(visible!==visible.trim()||/[\r\n\u2028\u2029\u0000-\u001f\u007f]/u.test(visible)||visible.length>255||visible.normalize('NFC').length>255||canonical!==metadata.title||own(metadata,'extraTitle')&&metadata.extraTitle!==metadata.title)fail('The teacher tour title and existing alias must remain stable in the official metadata editor. Save/reload and pin a new copy.');}
}
function collectVirtualTourMedia(parameters) {
  const kinds=new Map(),files=new Map(),image=new Set(['image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp']),audio=new Set(['audio/mpeg','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/mp4','audio/x-m4a','audio/flac']),video=new Set(['video/mp4','video/webm','video/ogg']);
  const add=(file,kind)=>{
    const allowed=kind==='image'?['path','mime','width','height','copyright']:kind==='text-track'?['path','mime','copyright']:['path','mime','copyright','codecs','quality'];
    if(!object(file)||Object.keys(file).some(k=>!allowed.includes(k))||!safePath(file.path)||typeof file.mime!=='string'||(kind==='image'?!image.has(file.mime):kind==='audio'?!audio.has(file.mime):kind==='video'?!video.has(file.mime):!['text/vtt','text/plain','application/octet-stream'].includes(file.mime))
      ||kind==='image'&&(!Number.isFinite(file.width)||!Number.isFinite(file.height)||file.width<=0||file.height<=0)||own(file,'codecs')&&typeof file.codecs!=='string')fail('Use exact local teacher image/audio/video/WebVTT files, dimensions, encodings and copyright.');
    if(files.has(file.path)&&(!isDeepStrictEqual(files.get(file.path),file)||kinds.get(file.path)!==kind))fail('A media path has conflicting kinds or file metadata.');files.set(file.path,copy(file));kinds.set(file.path,kind);
  };
  const array=(value,kind,optional=false)=>{if(value===undefined||value===null){if(!optional)fail('A selected media action requires real local files.');return;}if(!Array.isArray(value)||!optional&&!value.length)fail('Keep native media encoding arrays.');value.forEach(f=>add(f,kind));};
  const scenes=parameters?.threeImage?.scenes;if(!Array.isArray(scenes)||scenes.length<1||scenes.length>100)fail('Use1–100 teacher scenes in this bounded AI lane; the native editor has no such maximum.');
  for(const scene of scenes){add(scene.scenesrc,'image');array(scene.audio,'audio',true);for(const item of scene.interactions||[]){const a=item.action;if(!object(a)||!ACTIONS.has(a.library)||!object(a.params))fail('Preserve one of the seven exact native action kinds.');
    if(a.library==='H5P.Image 1.1')add(a.params.file,'image');
    if(a.library==='H5P.Audio 1.5')array(a.params.files,'audio');
    if(a.library==='H5P.Video 1.6'){array(a.params.sources,'video');if(a.params.visuals?.poster)add(a.params.visuals.poster,'image');if(a.params.a11y!==undefined){if(!Array.isArray(a.params.a11y))fail('Native Video1.6 a11y is the flattened track array.');for(const track of a.params.a11y)add(track.track,'text-track');}}
  }}array(parameters.threeImage.audio,'audio',true);array(parameters.behaviour?.audio,'audio',true);return{kinds,files};
}
export function collectVirtualTourKinds(parameters){return collectVirtualTourMedia(parameters).kinds;}
function routes(parameters) {
  const scenes=parameters?.threeImage?.scenes;if(!Array.isArray(scenes)||!scenes.length)fail('Save a meaningful tour with existing teacher scenes.');
  const ids=new Set();for(const s of scenes){if(!object(s)||!Number.isSafeInteger(s.sceneId)||s.sceneId<0||ids.has(s.sceneId)||!['static','360'].includes(s.sceneType))fail('Keep unique native scene IDs and an existing static/360 scene type.');ids.add(s.sceneId);}
  const first=own(parameters.threeImage,'startSceneId')?parameters.threeImage.startSceneId:0;if(!ids.has(first))fail('The start scene must refer to an existing teacher scene.');
  for(const s of scenes){if(typeof s.cameraStartPosition!=='string'||!/^[-+\d.eE]+,[-+\d.eE]+$/u.test(s.cameraStartPosition)||s.cameraStartPosition.split(',').some(n=>!Number.isFinite(Number(n))))fail('Keep the existing finite native camera yaw/pitch.');
    if(!Array.isArray(s.interactions)||s.interactions.length>100)fail('Keep0–100 existing interactions per scene in this AI lane.');
    for(const i of s.interactions){if(!object(i)||typeof i.interactionpos!=='string')fail('Keep the native interaction position.');const coords=i.interactionpos.split(',');
      if(coords.length!==2||coords.some(n=>!Number.isFinite(Number(s.sceneType==='static'?n.slice(0,-1):n)))||s.sceneType==='static'&&coords.some(n=>!n.endsWith('%'))||s.sceneType==='360'&&coords.some(n=>n.endsWith('%')))fail('Keep native static percentage or360 yaw/pitch interaction positions.');
      if(i.action?.library==='H5P.GoToScene 0.1'&&!ids.has(i.action.params?.nextSceneId))fail('A Go To Scene action points to a missing teacher scene.');
    }}
}
export function extractVirtualTourSlots(parameters,{idFactory=randomUUID}={}) {
  const result=[];for(const [i,scene]of(parameters?.threeImage?.scenes||[]).entries()){
    result.push({kind:'description',path:['threeImage','scenes',i,'scenedescription'],text:scene.scenedescription==null?'':virtualTourPlainText(scene.scenedescription),label:`Scene ${scene.sceneId} description`});
    for(const[j,item]of(scene.interactions||[]).entries())if(item.action?.library==='H5P.AdvancedText 1.1')result.push({kind:'body',path:['threeImage','scenes',i,'interactions',j,'action','params','text'],text:virtualTourPlainText(item.action.params.text),label:`Scene ${scene.sceneId} reading popup ${j+1}`});
  }
  const slots=result.map(slot=>({id:idFactory(),...slot,maxLength:2000}));if(!slots.length||slots.some(s=>typeof s.id!=='string'||!/^[\w-]{1,150}$/u.test(s.id))||new Set(slots.map(s=>s.id)).size!==slots.length)fail('Use unique server-owned tour reading identities.');return slots;
}
function validationCopy(field,value,libraries,media,path=['params'],root=false) {
  if(value===undefined)return undefined;
  if(field.type==='text'){nativeText(field,value,path);return value===null?undefined:'Validated native text';}
  if(field.type==='group'){
    if(!root&&field.fields?.length===1&&!field.isSubContent)return validationCopy(field.fields[0],value,libraries,media,path);
    if(value===null&&field.optional)return undefined;if(!object(value))fail('Keep the native tour group structure.');const known=new Map((field.fields||[]).map(c=>[c.name,c]));
    return Object.fromEntries(Object.entries(value).map(([k,v])=>{if(!known.has(k))fail(`Unknown native tour field: ${path.join('.')}.${k}`);return[k,validationCopy(known.get(k),v,libraries,media,[...path,k])];}).filter(([,v])=>v!==undefined));
  }
  if(field.type==='list'){if(Array.isArray(value)&&!value.length&&field.optional)return undefined;if(!Array.isArray(value))fail('Keep the native list shape.');return value.map((v,i)=>validationCopy(field.field,v,libraries,media,[...path,i]));}
  if(field.type==='library'){
    if(!object(value)||Object.keys(value).some(k=>!['library','params','subContentId','metadata'].includes(k))||!field.options?.includes(value.library))fail('Unknown native child library or fields.');
    const entry=libraries.get(value.library);if(!entry||libraryProblems(value.library,libraries).length)fail('A selected child library is unavailable.');
    if(own(value,'subContentId')&&(typeof value.subContentId!=='string'||!value.subContentId))fail('Keep existing native child IDs.');if(own(value,'metadata'))validateMetadata(value.metadata);
    return{...copy(value),params:validationCopy({type:'group',fields:entry.semantics},value.params,libraries,media,[...path,'params'],true)};
  }
  if(['image','audio','video','file'].includes(field.type)){
    if(value===null&&field.optional||Array.isArray(value)&&!value.length&&field.optional)return undefined;
    for(const file of Array.isArray(value)?value:[value])if(!object(file)||!media.has(file.path))fail('An unowned teacher file was encountered.');return copy(value);
  }
  return copy(value);
}
export function prepareVirtualTourValidationParameters(parameters,libraries) {
  const {files:media}=collectVirtualTourMedia(parameters);
  return validationCopy({type:'group',fields:libraries.get(VIRTUAL_TOUR_LIBRARY)?.semantics||[]},parameters,libraries,media);
}
export function virtualTourValidationLibraries(_parameters,libraries){return libraries;}
export function validateVirtualTourSource(document,libraries) {
  const entry=libraries?.get(VIRTUAL_TOUR_LIBRARY);if(document?.library!==VIRTUAL_TOUR_LIBRARY||entry?.descriptor.patchVersion!==8||libraryProblems(VIRTUAL_TOUR_LIBRARY,libraries).length)fail('Choose a healthy installed Virtual Tour0.5.8 owned template.');
  const source=jsonOnly(document),original=copy(source.parameters);validateMetadata(source.metadata,true);routes(original);const{kinds,files:media}=collectVirtualTourMedia(original);
  const input=validationCopy({type:'group',fields:entry.semantics},original,libraries,media);
  // Generic validation runs only over placeholders, never teacher HTML or
  // native child metadata/IDs. Its default additions are discarded entirely.
  try{normalizeStudioParameters(VIRTUAL_TOUR_LIBRARY,input,libraries,media);}catch(error){fail(`The saved tour does not satisfy installed native structure: ${error.message}`);}
  const slots=extractVirtualTourSlots(original);virtualTourWrittenContext(original);assertVirtualTourOutputBudget(original,source.metadata,slots);
  return{parameters:original,metadata:copy(source.metadata),media,kinds};
}
const at=(root,path)=>path.reduce((v,k)=>v?.[k],root);
const set=(root,path,value)=>{let p=root;for(const k of path.slice(0,-1))p=p[k];p[path.at(-1)]=value;};
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function mergeVirtualTourExactPatches(parameters,slots,patches) {
  let index=0;const expected=extractVirtualTourSlots(parameters,{idFactory:()=>slots?.[index++]?.id});
  if(!isDeepStrictEqual(slots,expected)||!Array.isArray(patches)||patches.length!==expected.length)fail('Retain the complete trusted tour slot inventory.');const map=new Map();for(const p of patches){if(!object(p)||Object.keys(p).sort().join(',')!=='slotId,text'||map.has(p.slotId))fail('Use exact unique text patches.');map.set(p.slotId,p.text);}
  assertVirtualTourOutputBudget(parameters,undefined,slots,patches);const result=copy(parameters);for(const slot of expected){if(!map.has(slot.id))fail('Missing or foreign tour reading slot.');const raw=map.get(slot.id),text=normalizeVirtualTourSlotText(raw,slot.kind,{originalText:slot.text});
    if(text===slot.text)continue;
    // Optional missing/null/empty descriptions remain byte/presence-identical
    // on empty no-op. New bodies use canonical native HTML text nodes.
    set(result,slot.path,text?'<p>'+escape(text).replaceAll('\r\n','\n').replaceAll('\r','\n').replaceAll('\n','<br />')+'</p>':'');
  }
  if(JSON.stringify({questionText:'x'.repeat(255),content:result}).length>100000)fail('The complete revised native tour exceeds the reviewer envelope.');
  if(!isDeepStrictEqual(stripVirtualTourProtectedComparison(parameters),stripVirtualTourProtectedComparison(result)))fail('A reading patch changed protected teacher data.');return result;
}
export function stripVirtualTourProtectedComparison(value){const out=copy(value),p=own(out,'parameters')?out.parameters:out;for(const s of p?.threeImage?.scenes||[]){delete s.scenedescription;for(const i of s.interactions||[])if(i.action?.library==='H5P.AdvancedText 1.1')delete i.action.params.text;}return out;}
export function virtualTourNativeReviewContext({library,parameters}={}){return library===VIRTUAL_TOUR_LIBRARY?{trustedBaselineTaskInstructions:virtualTourWrittenContext(parameters)}:{};}
export const VirtualTourOwnedTemplatePolicy=Object.freeze({library:VIRTUAL_TOUR_LIBRARY,label:'Virtual Tour (360)',graded:false,version:'virtual-tour-owned-reading-v1',validateSource:validateVirtualTourSource,
  collectKinds:collectVirtualTourKinds,extractSlots:extractVirtualTourSlots,mergeExactPatches:mergeVirtualTourExactPatches,stripProtected:stripVirtualTourProtectedComparison});
