import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { parseDocument } from 'htmlparser2';
import { decodeHTML } from 'entities';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { INTERACTIVE_VIDEO_TEMPLATE_LIMITS, normalizeInteractiveVideoSlotText, interactiveVideoPlainText, interactiveVideoWrittenContext,
  assertInteractiveVideoOutputBudget } from '../interactiveVideoActivityContracts.js';

export const INTERACTIVE_VIDEO_LIBRARY='H5P.InteractiveVideo 1.28';
const ACTIONS=new Set(['H5P.Nil 1.0','H5P.Text 1.1','H5P.Table 1.2','H5P.Link 1.3','H5P.Image 1.1','H5P.Summary 1.10','H5P.SingleChoiceSet 1.11','H5P.MultiChoice 1.16','H5P.TrueFalse 1.8','H5P.Blanks 1.14','H5P.DragQuestion 1.15','H5P.MarkTheWords 1.11','H5P.DragText 1.10','H5P.GoToQuestion 1.3','H5P.IVHotspot 1.2','H5P.Questionnaire 1.3','H5P.FreeTextQuestion 1.0','H5P.MultiMediaChoice 0.3']);
const fail=message=>{throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400});};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const own=(value,key)=>Object.hasOwn(value||{},key);
const copy=value=>structuredClone(value);
const wellFormed=value=>Buffer.from(value,'utf8').toString('utf8')===value;
const safePath=value=>typeof value==='string'&&value.length<=500&&/^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/u.test(value)&&!value.split('/').some(p=>p==='.'||p==='..');
const Enforcer=EnforcerModule.default||EnforcerModule,textEnforcer=new Enforcer({});
function jsonOnly(value,seen=new Set()) {
  if(typeof value==='string'){if(!wellFormed(value))fail('The teacher video contains incomplete Unicode.');return value;}
  if(value===null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return value;
  if(!object(value)&&!Array.isArray(value)||seen.has(value))fail('Use native JSON video data, without cycles/functions.');
  const proto=Object.getPrototypeOf(value);
  if(!Array.isArray(value)&&!(value instanceof ContentMetadata)&&proto!==null&&!(Object.getPrototypeOf(proto)===null&&typeof proto.constructor==='function'&&Function.prototype.toString.call(proto.constructor)==='function Object() { [native code] }'))fail('Unsupported teacher video object.');
  if(Object.getOwnPropertySymbols(value).length)fail('Unsupported symbolic video data.');seen.add(value);
  let out;if(Array.isArray(value)){if(Reflect.ownKeys(value).some(k=>k!=='length'&&!/^(0|[1-9]\d*)$/u.test(k)))fail('Unsupported array properties.');out=Array.from({length:value.length},(_,i)=>jsonOnly(value[i],seen));}
  else out=Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>{if(['__proto__','constructor','prototype'].includes(k))fail('Unsafe native field.');return[k,jsonOnly(v,seen)];}));
  seen.delete(value);return out;
}
// This is an inert markup comparison, not a new allowlist. The real installed
// SDK supplies each native field's tags/attributes/styles. Syntax such as
// <br> versus <br /> or attribute quoting/order has the same signature.
export function interactiveVideoMarkupIdentity(html) {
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
  if(!field.optional&&field.default===undefined&&!interactiveVideoPlainText(value).trim())fail('A required teacher reading field is empty.');
  if(field.widget==='html') {
    if(!isDeepStrictEqual(interactiveVideoMarkupIdentity(value),interactiveVideoMarkupIdentity(parent[field.name])))fail('Teacher HTML would lose text, tags, attributes or styles in its native save. Review it in the official editor, Save/reload, then pin a new copy.');
  } else if(parent[field.name]!==value||/[\r\n\u2028\u2029]/u.test(value+decodeHTML(value))||decodeHTML(value)!==decodeHTML(value).trim())fail('Protected native Text must roundtrip unchanged. Save/reload the official editor and pin a new copy.');
}
function validateMetadata(metadata,root=false) {
  if(!object(metadata)||typeof metadata.title!=='string'||!metadata.title.trim()||!wellFormed(metadata.title)||metadata.title.length>255)fail('Save a complete native title within the package255-character limit.');
  if(root){const visible=decodeHTML(metadata.title),canonical=visible.replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('"','&quot;');
    if(visible!==visible.trim()||/[\r\n\u2028\u2029\u0000-\u001f\u007f]/u.test(visible)||visible.length>255||visible.normalize('NFC').length>255||canonical!==metadata.title||own(metadata,'extraTitle')&&metadata.extraTitle!==metadata.title)fail('The teacher video title and existing alias must remain stable in the official metadata editor. Save/reload and pin a new copy.');}
}
function collectInteractiveVideoMedia(parameters) {
  const kinds=new Map(),files=new Map(),image=new Set(['image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp']),audio=new Set(['audio/mpeg','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/mp4','audio/x-m4a','audio/flac']),video=new Set(['video/mp4','video/webm','video/ogg']);
  function visit(node) {
    if(!node||typeof node!=='object')return;
    if(own(node,'path')){
      const kind=image.has(node.mime)?'image':audio.has(node.mime)?'audio':video.has(node.mime)?'video':['text/vtt','text/plain','application/octet-stream'].includes(node.mime)&&/\.(?:vtt|webvtt)$/iu.test(node.path||'')?'text-track':null;
      if(!kind||!safePath(node.path)||own(node,'width')&&(!Number.isFinite(node.width)||node.width<=0)||own(node,'height')&&(!Number.isFinite(node.height)||node.height<=0)||own(node,'codecs')&&typeof node.codecs!=='string')fail('Use real local teacher video/image/audio/WebVTT with exact native file metadata.');
      if(files.has(node.path)&&(!isDeepStrictEqual(files.get(node.path),node)||kinds.get(node.path)!==kind))fail('A media path has conflicting kind or file metadata.');
      files.set(node.path,copy(node));kinds.set(node.path,kind);return;
    }
    for(const[key,value]of Object.entries(node))if(key!=='metadata'&&key!=='copyright')visit(value);
  }
  visit(parameters);return{kinds,files};
}
export function collectInteractiveVideoKinds(parameters){return collectInteractiveVideoMedia(parameters).kinds;}
function interactions(parameters) {
  const iv=parameters?.interactiveVideo,items=iv?.assets?.interactions;
  if(!Array.isArray(iv?.video?.files)||!iv.video.files.length||iv.video.files.some(f=>!/^video\//u.test(f?.mime||'')))fail('Save an owned local video with real video encoding files.');
  if(!Array.isArray(items)||items.length>INTERACTIVE_VIDEO_TEMPLATE_LIMITS.interactions)fail('Keep at most100 existing interactions in this AI lane; manual native capacity is unchanged.');
  const ids=new Set(),id=value=>{if(typeof value!=='string'||! /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(value)||ids.has(value))fail('Retain unique existing native child IDs. Save/reload in the official editor, then pin a new copy.');ids.add(value);};
  for(const item of items){
    id(item?.action?.subContentId);
    if(item?.action?.library==='H5P.DragQuestion 1.15'&&(item.action.params?.question?.task?.dropZones||[]).some(zone=>!object(zone.tipsAndFeedback)))fail('The native DragQuestion requires saved tips/feedback groups. Open the official editor, Save/reload and pin a new copy.');
    if(!object(item)||!object(item.duration)||!Number.isFinite(item.duration.from)||item.duration.from<0||!Number.isFinite(item.duration.to)||item.duration.to<item.duration.from||!ACTIONS.has(item.action?.library))fail('Keep native finite ordered display times and one of the eighteen allowed action libraries.');
    if(!Number.isFinite(item.x)||!Number.isFinite(item.y)||own(item,'width')&&(!Number.isFinite(item.width)||item.width<=0)||own(item,'height')&&(!Number.isFinite(item.height)||item.height<=0))fail('Keep finite native interaction placement and positive supplied dimensions.');
  }
  if(!inactiveSummary(parameters))id(iv.summary?.task?.subContentId);
  return items;
}
export function extractInteractiveVideoSlots(parameters,{idFactory=randomUUID}={}) {
  const slots=[];for(const[index,item]of interactions(parameters).entries())if(item.action.library==='H5P.Text 1.1'){
    const text=interactiveVideoPlainText(item.action.params?.text);if(!text.trim())fail('Write useful existing timed Text in the official editor, Save/reload and pin a new version.');
    slots.push({id:idFactory(),kind:'body',path:['interactiveVideo','assets','interactions',index,'action','params','text'],text,label:`Timed reading ${index+1}`,maxLength:2000});
  }
  if(!slots.length||slots.some(slot=>typeof slot.id!=='string'||! /^[\w-]{1,150}$/u.test(slot.id))||new Set(slots.map(slot=>slot.id)).size!==slots.length)fail('Save useful existing timed Text bodies and retain unique server-owned reading slot IDs.');
  return slots;
}
const inactiveSummary=p=>{const summary=p?.interactiveVideo?.summary;return summary===undefined||object(summary)&&(!summary.task||object(summary.task)&&summary.task.library==='H5P.Summary 1.10'&&object(summary.task.params)&&Object.keys(summary.task.params).length===0);};
function validationCopy(field,value,libraries,media,path=['params'],root=false) {
  if(value===undefined)return undefined;
  if(field.type==='text'){nativeText(field,value,path);return value===null?undefined:field.widget==='html'?'Validated native text':copy(value);}
  if(field.type==='group'){
    if(!root&&field.fields?.length===1&&!field.isSubContent)return validationCopy(field.fields[0],value,libraries,media,path);
    if(value===null&&field.optional)return undefined;if(!object(value))fail('Keep the native video group structure.');const known=new Map((field.fields||[]).map(c=>[c.name,c]));
    return Object.fromEntries(Object.entries(value).map(([k,v])=>{if(!known.has(k)){if(object(field.default)&&own(field.default,k)&&isDeepStrictEqual(field.default[k],v))return[k,copy(v)];fail(`Unknown native video field: ${path.join('.')}.${k}`);}return[k,validationCopy(known.get(k),v,libraries,media,[...path,k])];}).filter(([,v])=>v!==undefined));
  }
  if(field.type==='list'){if(Array.isArray(value)&&!value.length&&field.optional)return undefined;if(!Array.isArray(value))fail('Keep the native list shape.');return value.map((v,i)=>validationCopy(field.field,v,libraries,media,[...path,i]));}
  if(field.type==='library'){
    if(!object(value)||Object.keys(value).some(k=>!['library','params','subContentId','metadata'].includes(k))||!field.options?.includes(value.library))fail('Unknown native child library or fields.');
    const entry=libraries.get(value.library);if(!entry||libraryProblems(value.library,libraries).length)fail('A selected child library is unavailable.');
    if(own(value,'subContentId')&&(typeof value.subContentId!=='string'||! /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(value.subContentId)))fail('Keep existing native child IDs.');if(own(value,'metadata'))validateMetadata(value.metadata);
    return{...copy(value),params:validationCopy({type:'group',fields:entry.semantics},value.params,libraries,media,[...path,'params'],true)};
  }
  if(['image','audio','video','file'].includes(field.type)){
    if(value===null&&field.optional||Array.isArray(value)&&!value.length&&field.optional)return undefined;
    for(const file of Array.isArray(value)?value:[value])if(!object(file)||!media.has(file.path))fail('An unowned teacher file was encountered.');return copy(value);
  }
  return copy(value);
}
export function prepareInteractiveVideoValidationParameters(parameters,libraries) {
  const {files:media}=collectInteractiveVideoMedia(parameters),input=copy(parameters);
  // The semantics itself declares an empty main-Summary task default. The
  // runtime treats it as inactive. Generic structural checks cannot turn it
  // into a mandatory scored question or mutate its original presence.
  if(inactiveSummary(input)&&input.interactiveVideo)delete input.interactiveVideo.summary;
  return validationCopy({type:'group',fields:libraries.get(INTERACTIVE_VIDEO_LIBRARY)?.semantics||[]},input,libraries,media);
}
export function interactiveVideoValidationLibraries(parameters,libraries){
  const blankSummary=inactiveSummary(parameters),optionalGoto=(parameters?.interactiveVideo?.assets?.interactions||[]).some(item=>item.goto===undefined);
  if(!blankSummary&&!optionalGoto)return libraries;
  const original=libraries.get(INTERACTIVE_VIDEO_LIBRARY);if(!original)return libraries;
  const entry={...original,semantics:copy(original.semantics)},iv=entry.semantics.find(field=>field.name==='interactiveVideo');
  const summary=iv?.fields.find(field=>field.name==='summary');if(blankSummary&&summary)summary.optional=true;
  // Native Interaction checks options.goto before using it; both the saved SDK
  // default fixture and real native constructors accept its absence. This
  // validation-only map must not synthesize a navigation decision.
  const assetFields=iv?.fields.find(field=>field.name==='assets')?.fields,interaction=assetFields?.find(field=>field.name==='interactions')?.field;
  const goto=interaction?.fields.find(field=>field.name==='goto');if(optionalGoto&&goto)goto.optional=true;
  const detached=new Map(libraries);detached.set(INTERACTIVE_VIDEO_LIBRARY,entry);return detached;
}
export function validateInteractiveVideoSource(document,libraries) {
  const entry=libraries?.get(INTERACTIVE_VIDEO_LIBRARY),text=libraries?.get('H5P.Text 1.1');
  if(document?.library!==INTERACTIVE_VIDEO_LIBRARY||entry?.descriptor.patchVersion!==37||text?.descriptor.patchVersion!==17||libraryProblems(INTERACTIVE_VIDEO_LIBRARY,libraries).length)fail('Choose a healthy installed InteractiveVideo1.28.37/Text1.1.17 owned template.');
  const source=jsonOnly(document),original=copy(source.parameters);validateMetadata(source.metadata,true);interactions(original);const{kinds,files:media}=collectInteractiveVideoMedia(original);
  const input=prepareInteractiveVideoValidationParameters(original,libraries),validationLibraries=interactiveVideoValidationLibraries(original,libraries);
  try{normalizeStudioParameters(INTERACTIVE_VIDEO_LIBRARY,input,validationLibraries,media);}catch(error){fail(`The saved video does not satisfy installed native structure: ${error.message}`);}
  const slots=extractInteractiveVideoSlots(original);interactiveVideoWrittenContext(original);assertInteractiveVideoOutputBudget(original,source.metadata,slots);
  return{parameters:original,metadata:copy(source.metadata),media,kinds};
}
const at=(root,path)=>path.reduce((v,k)=>v?.[k],root);
const set=(root,path,value)=>{let p=root;for(const k of path.slice(0,-1))p=p[k];p[path.at(-1)]=value;};
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function mergeInteractiveVideoExactPatches(parameters,slots,patches) {
  let index=0;const expected=extractInteractiveVideoSlots(parameters,{idFactory:()=>slots?.[index++]?.id});
  if(!isDeepStrictEqual(slots,expected)||!Array.isArray(patches)||patches.length!==expected.length||patches.some((patch,index)=>patch?.slotId!==expected[index].id))fail('Retain the complete trusted timed Text inventory.');const map=new Map();for(const p of patches){if(!object(p)||Object.keys(p).sort().join(',')!=='slotId,text'||map.has(p.slotId))fail('Use exact unique text patches.');map.set(p.slotId,p.text);}
  assertInteractiveVideoOutputBudget(parameters,undefined,slots,patches);const result=copy(parameters);for(const slot of expected){if(!map.has(slot.id))fail('Missing or foreign video reading slot.');const raw=map.get(slot.id),text=normalizeInteractiveVideoSlotText(raw,slot.kind,{originalText:slot.text});
    if(text===slot.text)continue;
    // No-op retains exact original HTML; changed reading uses canonical
    // native HTML text nodes without changing any teacher-authored control.
    set(result,slot.path,text?'<p>'+escape(text).replaceAll('\r\n','\n').replaceAll('\r','\n').replaceAll('\n','<br />')+'</p>':'');
  }
  if(JSON.stringify({questionText:'x'.repeat(255),content:result}).length>100000)fail('The complete revised native video exceeds the reviewer envelope.');
  if(!isDeepStrictEqual(stripInteractiveVideoProtectedComparison(parameters),stripInteractiveVideoProtectedComparison(result)))fail('A reading patch changed protected teacher data.');return result;
}
export function stripInteractiveVideoProtectedComparison(value){const out=copy(value),p=own(out,'parameters')?out.parameters:out;for(const item of p?.interactiveVideo?.assets?.interactions||[])if(item.action?.library==='H5P.Text 1.1')delete item.action.params.text;return out;}
export function interactiveVideoNativeReviewContext({library,parameters,metadata}={}) {
  if(library!==INTERACTIVE_VIDEO_LIBRARY)return{};
  if(!own(metadata,'title'))fail('Native Interactive Video review requires its trusted original root metadata title.');
  validateMetadata(metadata,true);
  return{trustedBaselineActivityTitle:metadata.title,trustedBaselineTaskInstructions:interactiveVideoWrittenContext(parameters)};
}
export const InteractiveVideoOwnedTemplatePolicy=Object.freeze({library:INTERACTIVE_VIDEO_LIBRARY,label:'Interactive Video',scoringMode:'source-native',version:'interactive-video-owned-text-v1',validateSource:validateInteractiveVideoSource,
  collectKinds:collectInteractiveVideoKinds,extractSlots:extractInteractiveVideoSlots,mergeExactPatches:mergeInteractiveVideoExactPatches,stripProtected:stripInteractiveVideoProtectedComparison});
