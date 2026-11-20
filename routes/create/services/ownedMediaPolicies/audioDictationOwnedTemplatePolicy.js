import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import sanitizeHtml from 'sanitize-html';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { normalizeAudioDictationText, normalizeAudioDictationSlotText, buildAudioDictationTeacherTaskReviewContext } from '../audioDictationActivityContracts.js';

export const AUDIO_DICTATION_LIBRARY='H5P.Dictation 1.3';
const fail=message=>{throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400});};
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const clone=v=>structuredClone(v);
const plainObject=value=>{const p=Object.getPrototypeOf(value);return p===null || p===Object.prototype
  || Object.getPrototypeOf(p)===null && typeof p.constructor==='function' && Function.prototype.toString.call(p.constructor)==='function Object() { [native code] }';};
function jsonOnly(value) {
  if(typeof value==='string') {if(Buffer.from(value,'utf8').toString('utf8')!==value)fail('The saved Dictation contains incomplete Unicode.');return value;}
  if(value===null || typeof value==='boolean' || typeof value==='number' && Number.isFinite(value))return value;
  if(Array.isArray(value)) {if(Reflect.ownKeys(value).some(k=>typeof k!=='string' || k!=='length'&&!/^(0|[1-9]\d*)$/.test(k)))fail('Unsupported saved audio array fields.');
    return Array.from({length:value.length},(_,i)=>jsonOnly(value[i]));}
  if(!object(value) || !plainObject(value)&&!(value instanceof ContentMetadata) || Object.getOwnPropertySymbols(value).length)fail('Unsupported saved Dictation non-JSON data.');
  return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>{
    if(['__proto__','prototype','constructor'].includes(k))fail('Unsafe Dictation data field.');return[k,jsonOnly(v)];}));
}
const localPath=p=>typeof p==='string' && /^(?!\/)[\w./-]+$/.test(p) && !p.split('/').includes('..');
const unselectedHeader=value=>object(value)&&Object.keys(value).every(k=>k==='params')
  &&(!own(value,'params')||object(value.params)&&!Object.keys(value.params).length);
const markup=value=>{
  const node=n=>({type:n.type,...(n.name!==undefined&&{name:n.name}),...(n.data!==undefined&&{data:n.data}),
    ...(n.attribs&&{attributes:Object.fromEntries(Object.entries(n.attribs).sort())}),...(n.children&&{children:n.children.map(node)})});
  return parseDocument(value,{decodeEntities:true}).children.map(node);
};
const Enforcer=EnforcerModule.default || EnforcerModule;
const textEnforcer=new Enforcer({});
export function audioDictationPlainInstructions(html) {
  if(typeof html!=='string')fail('Save existing Dictation task instructions.');
  let result='',terminalBoundary=false; const blocks=new Set(['p','div','ul','ol','li','h2','h3','pre','hr']);
  const boundary=()=>{if(result&&!result.endsWith('\n')){result+='\n';terminalBoundary=true;}};
  const walk=nodes=>nodes.forEach(node=>{
    if(node.type==='text'){result+=node.data;if(node.data)terminalBoundary=false;return;}
    if(node.name==='br'){result+='\n';terminalBoundary=false;return;}
    if(blocks.has(node.name))boundary();
    if(node.children)walk(node.children);
    if(blocks.has(node.name))boundary();
  });
  walk(parseDocument(html,{decodeEntities:true}).children);
  // A closing block adds a projection separator, not an authored character.
  // Do not turn an exact 2,000-character task into an over-limit 2,001 task.
  if(terminalBoundary)result=result.slice(0,-1);
  return normalizeAudioDictationText(result,{label:'Existing teacher task',allowUrls:true});
}
function validatePlain(field,value,location) {
  if(typeof value!=='string')fail('Protected Dictation text must be saved as actual text, not null.');
  if(markup(value).some(node=>node.name))fail('Protected Dictation plain fields cannot contain authored HTML.');
  const plain=decodeHTML(sanitizeHtml(value,{allowedTags:[],allowedAttributes:{}})), max=field.maxLength??255;
  const separator=location==='params.behaviour.textual.wordSeparator' && value===' ';
  if((!field.optional&&!plain.trim() || plain!==plain.trim())&&!separator || /[\r\n]/.test(value+plain)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value+plain)
    || plain.length>max || plain.normalize('NFC').length>max)
    fail('Save protected Dictation transcripts, descriptions, feedback and labels within their visible native limits, without line breaks or unstable whitespace.');
  // The real SDK decodes some entity spellings even without an editor form.
  // Require a stable stored representation before promising exact protection.
  // Visible bounds above replace the serialized transcript cap, as in the
  // installed Dictation server hook; valid long &amp; sequences stay intact.
  const {maxLength:_serializedLimit,...nativeField}=field,parent={[field.name]:value};
  textEnforcer.enforceTextSemantics(nativeField,value,parent,location.split('.'));
  if(parent[field.name]!==value)
    fail('Protected Dictation text must roundtrip unchanged through its native save. Save the template in the official editor, reload it, then pin a new copy.');
}
function validatedProjection(field,value,path,texts,root=false) {
  if(value===undefined)return undefined;
  if(field.type==='text') {
    if(typeof value!=='string')fail('Save native Dictation text fields as strings.');
    if(field.widget==='html') {
      const parent={[field.name]:value};
      // Use the real pinned native HTML enforcer, not CREATE's narrower common
      // HTML palette. Only semantic no-op markup may be admitted as teacher data.
      textEnforcer.enforceTextSemantics(field,value,parent,path);
      if(!isDeepStrictEqual(markup(value),markup(parent[field.name])))fail('Save supported native Dictation rich formatting before pinning; protected structure cannot be removed.');
    } else validatePlain(field,value,path.join('.'));
    texts.set(JSON.stringify(path),value);
    // The leaf validates real text independently above. A neutral validation
    // projection lets the common structural normalizer validate every other
    // field without clipping entities or deleting legitimate native rich tags.
    return field.widget==='html'?'Validated native text':value;
  }
  if(value===null)fail('Save absent optional Dictation fields without null placeholders.');
  if(field.type==='group') {
    if(!root&&field.fields?.length===1&&!field.isSubContent)return validatedProjection(field.fields[0],value,path,texts);
    if(!object(value))return value;
    const known=new Map((field.fields||[]).map(f=>[f.name,f]));
    return Object.fromEntries(Object.entries(value).map(([key,child])=>{
      if(!known.has(key))fail('The saved Dictation contains an unknown native field.');
      return[key,validatedProjection(known.get(key),child,[...path,key],texts)];}));
  }
  if(field.type==='list'&&Array.isArray(value))return value.map((v,i)=>validatedProjection(field.field,v,[...path,i],texts));
  return clone(value);
}
function restoreText(value,texts,path=['params']) {
  if(texts.has(JSON.stringify(path)))return texts.get(JSON.stringify(path));
  if(Array.isArray(value))return value.map((v,i)=>restoreText(v,texts,[...path,i]));
  if(object(value))return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,restoreText(v,texts,[...path,k])]));
  return value;
}
function preserved(source,normalized) {
  if(Array.isArray(source)) {if(!Array.isArray(normalized)||source.length!==normalized.length)fail('Saved Dictation arrays cannot be preserved.');source.forEach((v,i)=>preserved(v,normalized[i]));}
  else if(object(source)) {if(!object(normalized))fail('Saved Dictation structure cannot be preserved.');for(const[k,v]of Object.entries(source)){if(!own(normalized,k))fail('Saved Dictation field cannot be preserved.');preserved(v,normalized[k]);}}
  else if(source!==normalized)fail('Saved Dictation settings or text cannot be preserved.');
}
function validateRootMetadata(metadata) {
  if(!object(metadata)||typeof metadata.title!=='string')fail('Save the Dictation content title in the official editor before pinning.');
  const title=metadata.title,visible=decodeHTML(sanitizeHtml(title,{allowedTags:[],allowedAttributes:{}}));
  // Independently measured Dictation MetadataForm Save/Lumi/FileStorage proof:
  // its linked title aliases trim/decode and escape quotes, without escaping &.
  // Preserve the stable source form, never silently rewrite teacher metadata.
  const saved=visible.replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,'&#039;').replace(/"/g,'&quot;');
  if(title.length>255||!visible.trim()||visible!==visible.trim()||/[\u0000-\u001f\u007f]/.test(title+visible)
    ||visible.length>255||visible.normalize('NFC').length>255||saved!==title
    ||own(metadata,'extraTitle')&&metadata.extraTitle!==title)
    fail('The Dictation title must roundtrip unchanged in its official metadata editor and package. Correct Content title, save, reload and pin a new copy.');
}
export function collectAudioDictationKinds(parameters) {
  if(!object(parameters)||!Array.isArray(parameters.sentences)||parameters.sentences.length<1||parameters.sentences.length>100)
    fail('Use 1–100 saved Dictation sentences (current application structural limit).');
  if(parameters.media?.type!==undefined&&!unselectedHeader(parameters.media.type))fail('The initial Dictation audio lane does not support selected header media.');
  const kinds=new Map(),files=new Map(),supported=new Set(['audio/mpeg','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/mp4','audio/x-m4a','audio/flac']);
  for(const sentence of parameters.sentences) {
    if(!object(sentence)||!Array.isArray(sentence.sample)||!sentence.sample.length)fail('Every teacher sentence requires its existing local audio sample array.');
    if(sentence.sampleAlternative!==undefined&&!Array.isArray(sentence.sampleAlternative))fail('Preserve the native slower-audio array.');
    for(const file of [...sentence.sample,...(sentence.sampleAlternative||[])]) {
      if(!object(file)||Object.keys(file).some(k=>!['path','mime','copyright','codecs'].includes(k))||!localPath(file.path)||!supported.has(file.mime)
        || file.codecs!==undefined&&typeof file.codecs!=='string')fail('Use existing local supported audio files with their exact native metadata/codecs.');
      if(files.has(file.path)&&!isDeepStrictEqual(files.get(file.path),file))fail('A saved audio path has inconsistent teacher metadata.');
      files.set(file.path,file);kinds.set(file.path,'audio');
    }
  }
  if(!Array.isArray(parameters.overallFeedback))fail('Save an existing overall-feedback array before using Dictation; the native evaluator requires it.');
  return kinds;
}
export function extractAudioDictationSlots(parameters,{idFactory=randomUUID}={}) {
  collectAudioDictationKinds(parameters);const id=idFactory();
  if(typeof id!=='string'||!/^[\w-]{1,150}$/.test(id))fail('Use one trusted opaque Dictation instruction identity.');
  return[{id,kind:'description',path:['taskDescription'],text:audioDictationPlainInstructions(parameters.taskDescription),maxLength:2000,label:'Listening task instructions'}];
}
export function audioDictationNativeReviewContext({library,parameters}={}) {
  if(library!==AUDIO_DICTATION_LIBRARY)return{};
  return{trustedBaselineTaskInstructions:buildAudioDictationTeacherTaskReviewContext(audioDictationPlainInstructions(parameters.taskDescription))};
}
export function audioDictationValidationLibraries(parameters,libraries) {
  const entry=libraries?.get(AUDIO_DICTATION_LIBRARY);
  if(!entry || entry.descriptor.patchVersion!==9)return libraries;
  const fields=clone(entry.semantics);
  // Source-visible limits are checked independently above. The common
  // normalizer otherwise counts serialized entity characters as typed input.
  const relax=field=>{if(field.type==='text')field.maxLength=50000;for(const f of field.fields||[])relax(f);if(field.field)relax(field.field);};
  fields.forEach(relax);
  if(Array.isArray(parameters?.overallFeedback)&&!parameters.overallFeedback.length)
    fields.find(f=>f.name==='overallFeedback').fields[0].min=0;
  const result=new Map(libraries);result.set(AUDIO_DICTATION_LIBRARY,{...entry,semantics:fields});return result;
}
export function validateAudioDictationSource(document,libraries) {
  const entry=libraries?.get(AUDIO_DICTATION_LIBRARY);
  if(document?.library!==AUDIO_DICTATION_LIBRARY||entry?.descriptor.patchVersion!==9||libraryProblems(AUDIO_DICTATION_LIBRARY,libraries).length)
    fail('Choose a saved activity using healthy installed Dictation 1.3.9.');
  const source=jsonOnly(document),original=clone(source.parameters);validateRootMetadata(source.metadata);
  const kinds=collectAudioDictationKinds(original);
  const discovered=collectTemplateMedia(AUDIO_DICTATION_LIBRARY,original,libraries,'source');
  if(discovered.size!==kinds.size)fail('The saved Dictation media closure changed.');
  const media=new Map([...discovered].map(([filename,file])=>{if(!kinds.has(filename)||!localPath(filename))fail('Use only existing owned local audio.');return[filename,{...clone(file),path:filename}];}));
  const texts=new Map();
  const validation=validatedProjection({type:'group',fields:entry.semantics},original,['params'],texts,true);
  // An optional empty slower list is inert and source-owned, not required audio.
  validation.sentences.forEach(s=>{if(Array.isArray(s.sampleAlternative)&&!s.sampleAlternative.length)delete s.sampleAlternative;});
  // Empty feedback is accepted by the actual native evaluator. The ordinary
  // editor's RangeList min is still tested separately before full activation.
  const validationLibraries=audioDictationValidationLibraries(original,libraries);
  let normalized;
  try{normalized=normalizeStudioParameters(AUDIO_DICTATION_LIBRARY,validation,validationLibraries,media);}catch{fail('The saved Dictation does not satisfy its installed native semantics.');}
  original.sentences.forEach((s,i)=>{if(Array.isArray(s.sampleAlternative)&&!s.sampleAlternative.length)normalized.sentences[i].sampleAlternative=[];});
  // An explicitly unselected optional Library is not executable media. The
  // normalizer omits that inert editor placeholder; private AI preserves it.
  if(unselectedHeader(original.media?.type))normalized.media={...(normalized.media||{}),type:clone(original.media.type)};
  normalized=restoreText(normalized,texts);preserved(original,normalized);extractAudioDictationSlots(original);
  return{parameters:original,metadata:clone(source.metadata),media,kinds};
}
// Task text lives in HTML text nodes, not attributes. Use the SDK-stable text
// representation so normal and native private saves retain identical bytes.
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function mergeAudioDictationExactPatches(parameters,slots,patches) {
  const expected=extractAudioDictationSlots(parameters,{idFactory:()=>slots?.[0]?.id});
  if(!isDeepStrictEqual(slots,expected)||!Array.isArray(patches)||patches.length!==1||!object(patches[0])
    ||Object.keys(patches[0]).sort().join(',')!=='slotId,text'||patches[0].slotId!==expected[0].id)fail('Revise exactly the server-owned Dictation instruction slot.');
  const text=normalizeAudioDictationSlotText(patches[0].text,'description'),result=clone(parameters);
  if(text!==expected[0].text)result.taskDescription='<div>'+escape(text).replaceAll('\n','<br />')+'</div>';
  if(!isDeepStrictEqual(stripAudioDictationProtectedComparison(parameters),stripAudioDictationProtectedComparison(result)))fail('Dictation patch changed protected teacher fields.');
  return result;
}
export function stripAudioDictationProtectedComparison(value) {const result=clone(value);delete (own(result,'parameters')?result.parameters:result).taskDescription;return result;}
export const AudioDictationOwnedTemplatePolicy=Object.freeze({library:AUDIO_DICTATION_LIBRARY,label:'Dictation',graded:true,version:'audio-dictation-owned-task-v1',
  validateSource:validateAudioDictationSource,collectKinds:collectAudioDictationKinds,extractSlots:extractAudioDictationSlots,mergeExactPatches:mergeAudioDictationExactPatches,stripProtected:stripAudioDictationProtectedComparison});
