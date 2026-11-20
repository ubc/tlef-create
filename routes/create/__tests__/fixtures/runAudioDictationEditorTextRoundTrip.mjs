import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {JSDOM} from 'jsdom';
import {decodeHTML} from 'entities';
import H5PServer from '@lumieducation/h5p-server';
import LibraryManager from '@lumieducation/h5p-server/build/src/LibraryManager.js';
import {getStudioCatalog} from '../../services/h5pStudioCatalog.js';
import * as helper from '../../services/audioDictationEditorSemantics.js';
import {audioDictationEditorFixture,escapeDictationEditorText as escape} from './audioDictationEditorFixture.js';

if(process.env.RAG_SKIP_AUTO_INIT!=='true')throw Error('OFFLINE_GUARD_REQUIRED');
const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url))),require=createRequire(import.meta.url),catalog=getStudioCatalog();
const name='H5P.Dictation 1.3',entry=catalog.libraries.get(name),lib={machineName:'H5P.Dictation',majorVersion:1,minorVersion:3},clone=structuredClone;
const storageLibraries=new H5PServer.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs'));
const Manager=LibraryManager.default||LibraryManager,manager=new Manager(storageLibraries,undefined,(library,semantics)=>helper.audioDictationServerSemantics(library,semantics,entry.descriptor));
const rawManager=new Manager(storageLibraries),Enforcer=require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const enforcer=new Enforcer(manager),rawEnforcer=new Enforcer(rawManager);
const enforce=async(parameters,raw=false)=>{helper.validateAudioDictationEditorParameters(name,parameters,entry.descriptor);const result=clone(parameters);await(raw?rawEnforcer:enforcer).enforceSemanticStructure(result,lib);return result;};
const core=['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-confirmation-dialog.js'];
const widgets=['h5peditor.js','h5peditor-semantic-structure.js','h5peditor-text.js','h5peditor-textarea.js','h5peditor-number.js',
 'h5peditor-boolean.js','h5peditor-select.js','h5peditor-group.js','h5peditor-list-editor.js','h5peditor-list.js','h5peditor-none.js',
 'h5peditor-html.js','h5peditor-library-list-cache.js','h5peditor-library.js','h5peditor-form.js','h5peditor-library-selector.js',
 'h5peditor-file-uploader.js','h5peditor-file.js','h5peditor-av.js','h5peditor-image-popup.js','h5peditor-image.js',
 'h5peditor-metadata-author-widget.js','h5peditor-metadata-changelog-widget.js','h5peditor-metadata.js'];
const libraries=['H5PEditor.ShowWhen-1.0/h5p-show-when.js','H5PEditor.TableList-1.0/h5p-editor-table-list.js','H5PEditor.RangeList-1.0/h5p-editor-range-list.js',
 'H5PEditor.VerticalTabs-1.3/vertical-tabs.js','H5PEditor.AudioRecorder-1.0/dist/h5p-editor-audio-recorder.js'];
const sourceFiles=[...core.map(p=>'routes/create/h5p-core/js/'+p),...widgets.map(p=>'routes/create/h5p-editor-core/scripts/'+p),...libraries.map(p=>'routes/create/h5p-libs/'+p),
 'routes/create/h5p-libs/H5P.Dictation-1.3/semantics.json','routes/create/h5p-libs/H5P.Dictation-1.3/library.json','routes/create/services/audioDictationEditorSemantics.js',
 'routes/create/__tests__/fixtures/audioDictationEditorFixture.js','routes/create/__tests__/fixtures/runAudioDictationEditorTextRoundTrip.mjs'];
const scripts=await Promise.all(sourceFiles.slice(0,core.length+widgets.length+libraries.length).map(p=>fs.readFile(path.join(root,p),'utf8')));
const metadataSemantics=require('@lumieducation/h5p-server/build/assets/defaultMetadataSemantics.json'),copyright=require('@lumieducation/h5p-server/build/assets/defaultCopyrightSemantics.json');
const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,createHash('sha256').update(await fs.readFile(path.join(root,p))).digest('hex')])));
async function environment({support=true}={}){
 const dom=new JSDOM('<!doctype html><div class="h5peditor" id="editor"></div>',{runScripts:'outside-only',url:'https://offline-audio-dictation.invalid/',pretendToBeVisual:true}),w=dom.window;
 w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};w.Worker=class{postMessage(){}terminate(){}addEventListener(){}removeEventListener(){}};w.URL.createObjectURL=()=> 'blob:offline-audio-dictation';w.URL.revokeObjectURL=()=>{};Object.defineProperty(w.document,'fonts',{value:{ready:Promise.resolve()}});
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;},set(v){this.textContent=v;}});
 w.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN');}};
 w.H5PIntegration={url:'/offline',baseUrl:'https://offline-audio-dictation.invalid',postUserStatistics:false,contents:{},l10n:{H5P:{}}};
 for(let i=0;i<core.length;i++)w.eval(scripts[i]);w.H5P.externalDispatcher ||= new w.H5P.EventDispatcher();
 w.H5PEditor={t:(_lib,key)=>key,metadataSemantics:w.JSON.parse(JSON.stringify(metadataSemantics)),copyrightSemantics:w.JSON.parse(JSON.stringify(copyright)),
  contentId:17,filesPath:'https://offline-audio-dictation.invalid/files',basePath:'/offline/editor',contentLanguage:'en'};
 for(let i=core.length;i<scripts.length;i++){const tag=w.document.createElement('script');tag.src='https://offline-audio-dictation.invalid/'+sourceFiles[i];w.document.head.appendChild(tag);w.eval(scripts[i]);}
 const ns=w.H5PEditor,original={Text:ns.Text,Html:ns.Html,Library:ns.Library,ShowWhen:ns.ShowWhen,AV:ns.AV,List:ns.List};
 if(support)w.eval(helper.audioDictationEditorTextSupportScript());
 const descriptors=[...catalog.libraries].map(([uberName,item])=>({uberName,title:item.descriptor.title,...(item.descriptor.metadataSettings?{metadataSettings:clone(item.descriptor.metadataSettings)}:{})}));
 ns.LibraryListCache.setLibraries(descriptors,descriptors.map(x=>x.uberName));
 for(const[uberName,item]of catalog.libraries){if(!Array.isArray(item.semantics))continue;
  const raw=clone(item.semantics),fields=uberName===name&&support?helper.audioDictationEditorSemantics(lib,raw,entry.descriptor):raw;
  ns.libraryCache[uberName]={semantics:w.JSON.parse(JSON.stringify(fields)),languages:[],translation:{}};ns.libraryLoaded[uberName]=true;}
 return{w,ns,original,close:()=>w.close()};
}
function children(value){const result=[];if(value.children)result.push(...value.children);else if(value.field?.type==='list'&&value.forEachChild)value.forEachChild(child=>result.push(child));return result;}
function descendants(value){const found=[],seen=new Set(),queue=children(value);while(queue.length){const next=queue.shift();if(seen.has(next))continue;seen.add(next);found.push(next);queue.push(...children(next));}return found;}
async function form(document,{support=true}={}){
 const run=await environment({support}),{w,ns}=run,instance=new ns.Form(name,[],'en');instance.currentLibrary=name;instance.library=name;instance.$form.appendTo(ns.$('#editor'));
 const parameters=support?helper.prepareAudioDictationEditorParameters(name,document.parameters,entry.descriptor):document.parameters;
 instance.processSemantics(w.JSON.parse(JSON.stringify(ns.libraryCache[name].semantics)),w.JSON.parse(JSON.stringify(parameters)),w.JSON.parse(JSON.stringify(document.metadata)));
 for(const[key,value]of Object.entries(run.original))assert.equal(ns[key],value,'Installed constructor unchanged: '+key);
 const save=()=>{const result=ns.LibrarySelector.prototype.getParams.call({form:instance});assert.notEqual(result,false,'Complete native form must validate: '+ns.$('.h5p-errors').text());
  return{library:name,parameters:JSON.parse(JSON.stringify(result)),metadata:JSON.parse(JSON.stringify(ns.LibrarySelector.prototype.getMetadata.call({form:instance})))};};
 return{...run,form:instance,fields:descendants(instance),save};
}
const checks=[];
async function check(name,action){try{checks.push({name,passed:true,...await action()});}catch(error){checks.push({name,passed:false,error:error.stack});}}
const beforeHashes=await hashes(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'create-dictation-editor-proof-'));
const contentStorage=new H5PServer.fsImplementations.FileContentStorage(directory),user={id:'synthetic-qa',name:'Synthetic QA teacher',type:'local'};
try{
 const original=audioDictationEditorFixture(),baseline={...original,parameters:await enforce(original.parameters)};
 await check('unmodified actual Text and raw Lumi expose quote clipping and transcript entity truncation',async()=>{
  const run=await form(baseline,{support:false});let quoteClipped;
  try{const field=run.fields.find(x=>x instanceof run.ns.Text&&x.field.name==='text');quoteClipped=field.$input.val()!==decodeHTML(baseline.parameters.sentences[0].text);assert.equal(quoteClipped,true);}finally{run.close();}
  const source=clone(baseline.parameters);source.sentences[0].text='&amp;'.repeat(1000);const raw=await enforce(source,true),fixed=await enforce(source);
  assert.equal(decodeHTML(raw.sentences[0].text).length,200);assert.equal(decodeHTML(fixed.sentences[0].text).length,1000);
  return{actualUnmodifiedQuoteClipping:true,rawVisibleAfterEnforcer:200,fixedVisibleAfterEnforcer:1000};
 });
 await check('ordinary native Save adds only two absent defaults',async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};delete source.parameters.media;delete source.parameters.behaviour.disablePause;
  const opened=await form(source);let saved;try{saved=opened.save();}finally{opened.close();}
  const stored=await enforce(saved.parameters),expected=clone(source.parameters);expected.media={disableImageZooming:false};expected.behaviour.disablePause=false;
  assert.deepEqual(stored,expected);return{actualCompleteNativeForm:true,measuredNativeDefaultAdditions:[{path:'/parameters/media',value:{disableImageZooming:false}},{path:'/parameters/behaviour/disablePause',value:false}],existingTeacherFieldsUnchanged:true,AIPrivateAbsenceWaiver:false};
 });
 await check('actual root MetadataForm absent extraTitle adds only its stable native alias',async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};delete source.metadata.extraTitle;
  const opened=await form(source);let saved;try{saved=opened.save();}finally{opened.close();}
  const expected={...source.metadata,extraTitle:source.metadata.title};assert.deepEqual(saved.metadata,expected);
  const id=await contentStorage.addContent(saved.metadata,await enforce(saved.parameters),user,'71');assert.deepEqual(await contentStorage.getMetadata(id,user),expected);
  return{actualMetadataForm:true,actualFileStorage:true,sourceExtraTitleAbsent:true,savedExtraTitle:saved.metadata.extraTitle,nativeBookkeepingOnly:true,existingTeacherFieldsUnchanged:true,AIPrivateAbsenceWaiver:false};
 });
 for(const[kind,mutate]of[['slow audio empty array',p=>{p.sentences[0].sampleAlternative=[];}],['overallFeedback empty array',p=>{p.overallFeedback=[];}],['optional description empty',p=>{p.sentences[0].description='';}],['optional description absent',p=>{delete p.sentences[0].description;}]])await check(kind,async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};mutate(source.parameters);const opened=await form(source);let saved;try{saved=opened.save();}finally{opened.close();}
  const actual=await enforce(saved.parameters),exact=isDeepStrictEqual(actual,source.parameters);
  return{actualCompleteNativeForm:true,optionalKind:kind,exact,source:kind.includes('overallFeedback')?source.parameters.overallFeedback:kind.includes('slow')?source.parameters.sentences[0].sampleAlternative:{presence:Object.hasOwn(source.parameters.sentences[0],'description'),value:source.parameters.sentences[0].description},
   saved:kind.includes('overallFeedback')?actual.overallFeedback:kind.includes('slow')?actual.sentences[0].sampleAlternative:{presence:Object.hasOwn(actual.sentences[0],'description'),value:actual.sentences[0].description},sourceAdmissionNeedsReview:!exact};
 });
 await check('actual AV constructor copyright association audit for multiple encodings',async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)},second={...clone(source.parameters.sentences[0].sample[0]),path:'audios/second-encoding.wav'};
  second.copyright.author='Another protected teacher';source.parameters.sentences[0].sample.push(second);
  const opened=await form(source);let saved;try{saved=opened.save();}finally{opened.close();}
  const actual=await enforce(saved.parameters);assert.deepEqual(actual,source.parameters);return{actualAV:true,originalCopyrights:source.parameters.sentences[0].sample.map(x=>x.copyright),savedCopyrights:actual.sentences[0].sample.map(x=>x.copyright),exact:true,constructorCopyrightPreserved:true};
 });
 await check('teacher deliberate copyright edit still uses native AV synchronization',async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)},second={...clone(baseline.parameters.sentences[0].sample[0]),path:'audios/second-encoding.wav',copyright:{...baseline.parameters.sentences[0].sample[0].copyright,author:'Another protected teacher'}};source.parameters.sentences[0].sample.push(second);
  const opened=await form(source);let saved;
  try{const audio=opened.fields.find(x=>x instanceof opened.ns.AV&&x.field.name==='sample');assert.equal(audio.setCopyright,opened.original.AV.prototype.setCopyright);
   audio.setCopyright({...clone(second.copyright),author:'Teacher explicitly changed copyright'});saved=opened.save();
  }finally{opened.close();}
  const actual=await enforce(saved.parameters);assert.equal(actual.sentences[0].sample[0].copyright.author,'Teacher explicitly changed copyright');assert.deepEqual(actual.sentences[0].sample[0].copyright,actual.sentences[0].sample[1].copyright);
  return{actualAV:true,deliberateNativeCopyrightMethod:true,nativeExplicitEditSynchronizesEncodings:true,noSilentRestoration:true};
 });
 await check('explicit empty feedback survives two Saves until teacher uses the actual Add range control',async()=>{
  let current={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};current.parameters.overallFeedback=[];
  for(let cycle=0;cycle<2;cycle++){
   const opened=await form(current);try{const list=opened.fields.find(x=>x instanceof opened.ns.List&&x.field.name==='overallFeedback');assert.ok(list);assert.equal(list.field.min,0);assert.equal(list.field.defaultNum,0);
    const saved=opened.save();saved.parameters=await enforce(saved.parameters);assert.deepEqual(saved,current);current=saved;
   }finally{opened.close();}
  }
  const opened=await form(current);let saved;try{const list=opened.fields.find(x=>x instanceof opened.ns.List&&x.field.name==='overallFeedback');assert.ok(list.widget instanceof opened.ns.ListEditor);
   const add=list.widget.container.querySelector(':scope > .h5peditor-button[role=button]');assert.ok(add,'Actual native ListEditor Add range button');
   add.click();add.click();
   const nativeFields=descendants(list),to=nativeFields.filter(x=>x instanceof opened.ns.Number&&x.field.name==='to'),from=nativeFields.filter(x=>x instanceof opened.ns.Number&&x.field.name==='from'),feedback=nativeFields.filter(x=>x instanceof opened.ns.Text&&x.field.name==='feedback');
   to[0].$input.val('50').trigger('change');from[1].$input.val('50').trigger('change');
   for(const[index,field]of feedback.entries())field.$input.val(`Teacher range ${index} "feedback" & literal &amp; 中文`).trigger('change');
   saved=opened.save();saved.parameters=await enforce(saved.parameters);
  }finally{opened.close();}
  assert.equal(saved.parameters.overallFeedback.length,2);assert.deepEqual(saved.parameters.overallFeedback.map(x=>[x.from,x.to]),[[0,50],[50,100]]);
  const reopened=await form(saved);try{const list=reopened.fields.find(x=>x instanceof reopened.ns.List&&x.field.name==='overallFeedback');assert.ok(list.widget instanceof reopened.ns.RangeList);const again=reopened.save();again.parameters=await enforce(again.parameters);assert.deepEqual(again,saved);}finally{reopened.close();}
  return{actualList:true,initialEmptyNativeListEditor:true,reopenedNativeRangeList:true,explicitEmptyPreservedCycles:2,actualAddRangeClick:true,actualNumberAndFeedbackChanges:true,teacherAddedRangeRetained:true};
 });
 await check('absent feedback keeps ordinary native default row',async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};delete source.parameters.overallFeedback;
  const opened=await form(source);try{const saved=opened.save();assert.equal(saved.parameters.overallFeedback.length,1);return{actualRangeListView:true,nativeAbsentDefaultsPreserved:true,defaultRows:1,AIPrivateAbsenceWaiver:false};}finally{opened.close();}
 });
 for(const type of[{}, {params:{}}])await check('inert unselected header '+JSON.stringify(type),async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};source.parameters.media.type=clone(type);
  const opened=await form(source);let saved;try{saved=opened.save();}finally{opened.close();}
  const actual=await enforce(saved.parameters);return{actualCompleteNativeForm:true,sourceInertHeader:type,wholeFormHeader:saved.parameters.media.type??null,rawLumiHeaderPresence:Object.hasOwn(actual.media,'type'),manualSaveChangesOnly:true,AIPrivateAbsenceWaiver:false};
 });
 for(const support of[false,true])await check(support?'two actual sibling Library instances preserve independent l10n/a11y':'unmodified common fields overwrite sibling localization',async()=>{
  let current=Object.fromEntries([0,1].map(index=>{const fixture=audioDictationEditorFixture(index),parameters=clone(baseline.parameters);parameters.l10n.checkAnswer=`Teacher ${index} Check`;parameters.a11y.retry=`Teacher ${index} Retry`;return[`activity${index}`,{library:name,params:parameters,metadata:{...fixture.metadata,contentType:entry.descriptor.title},subContentId:`${index+1}1111111-aaaa-4bbb-8ccc-123456789abc`}];})),expected=clone(current);
  for(let cycle=0;cycle<(support?2:1);cycle++){
   const opened=await environment({support}),{w,ns}=opened,instance=new ns.Form('H5P.Dictation 1.3',[],'en');instance.currentLibrary=name;instance.library=name;instance.metadataForm={};instance.$form.appendTo(ns.$('#editor'));
   instance.params=w.JSON.parse(JSON.stringify(support?helper.prepareAudioDictationEditorParameters('synthetic sibling fixture',current,entry.descriptor):current));
   const fields=[0,1].map(index=>({name:`activity${index}`,label:`Teacher activity ${index}`,type:'library',options:[name]}));
   try{ns.processSemanticsChunk(w.JSON.parse(JSON.stringify(fields)),instance.params,instance.$form.children('.tree'),instance);
    assert.equal(descendants(instance).filter(x=>x instanceof ns.Library&&x.currentLibrary===name).length,2);
    const saved=ns.LibrarySelector.prototype.getParams.call({form:instance});assert.notEqual(saved,false);
    const actual=JSON.parse(JSON.stringify(saved));
    if(support){for(const key of Object.keys(actual))actual[key].params=await enforce(actual[key].params);assert.deepEqual(actual,expected);current=actual;}
    else{assert.equal(actual.activity1.params.l10n.checkAnswer,actual.activity0.params.l10n.checkAnswer);assert.notEqual(actual.activity1.params.l10n.checkAnswer,expected.activity1.params.l10n.checkAnswer);}
   }finally{opened.close();}
  }
  return{actualSiblingNativeLibraryConstructors:2,actualTextAndMetadataForms:true,independentCommonValuesPreserved:support,unmodifiedOverwriteObserved:!support,cycles:support?2:1,qualification:'Synthetic sibling editor harness only; not an official container allowlist claim.'};
 });
 const variants=[['literal quotes and entities','" & literal &amp; 中文 < 3 > 2'],['1000ampersands','&'],['1000quotes','"'],['1000apostrophes',"'"],['CJK1000','汉'],['emoji1000','🙂'],['NFD1000','e\u0301'],['pipe alternatives and escapes','color|colour \\| pipe']];
 for(const[label,token]of variants)await check(label,async()=>{
  const fixture=audioDictationEditorFixture(),source=clone(fixture),bounded=(limit,prefix='')=>prefix+token.repeat(limit).slice(0,limit-prefix.length).replace(/[\ud800-\udbff]$/,'x');
  source.parameters.sentences.forEach((sentence,index)=>{sentence.text=escape(bounded(1000));sentence.description=escape(bounded(255));});
  source.parameters.overallFeedback[0].feedback=escape(bounded(255));
  for(const field of entry.semantics.filter(x=>['l10n','a11y'].includes(x.name)))source.parameters[field.name]=Object.fromEntries(field.fields.map(x=>[x.name,escape(bounded(255))]));
  source.parameters=await enforce(source.parameters);let current={library:name,metadata:clone(source.metadata),parameters:clone(source.parameters)},callbacks=0;
  for(let cycle=0;cycle<2;cycle++){
   const opened=await form(current);let saved;
   try{for(const field of opened.fields.filter(x=>x instanceof opened.ns.Text&&x.field.widget?.startsWith('createAudioDictation'))){
    const input=field.$input,value=input.val(),limit=field.field.name==='text'?1000:255;assert.ok(field instanceof opened.ns.Text);assert.equal(input.attr('maxlength'),String(limit));
    input.val(value).trigger('change');callbacks++;}
    saved=opened.save();assert.equal(saved.parameters.behaviour.textual.wordSeparator,' ');assert.deepEqual(saved.metadata,current.metadata);
   }finally{opened.close();}
   const parameters=await enforce(saved.parameters);assert.deepEqual(parameters,current.parameters,'All protected native params must survive ordinary Save');
   const id=await contentStorage.addContent(saved.metadata,parameters,user,String(checks.length+1));
   for(const[filename,bytes]of fixture.files)await contentStorage.addFile(id,filename,Readable.from(bytes),user);
   const restored=await contentStorage.getParameters(id,user),metadata=await contentStorage.getMetadata(id,user);assert.deepEqual(restored,parameters);assert.deepEqual(metadata,saved.metadata);
   for(const[filename,bytes]of fixture.files){const parts=[];for await(const part of await contentStorage.getFileStream(id,filename,user))parts.push(Buffer.from(part));assert.deepEqual(Buffer.concat(parts),bytes);}
   current={library:name,parameters:restored,metadata};
  }
  assert.deepEqual(fixture,original); // All generated fixtures remain immutable.
  return{actualCompleteNativeForm:true,actualText:true,actualHtml:true,actualAV:true,actualRawLumiEnforcer:true,actualFileStorage:true,cycles:2,callbacks,transcriptVisibleLength:decodeHTML(current.parameters.sentences[0].text).length,transcriptSerializedLength:current.parameters.sentences[0].text.length,wordSeparator:' ',allProtectedParametersMetadataAndBytesPreserved:true};
 });
 for(const[value,label]of[[1001,'visible1001'],[1000,'NFC expansion']])await check('server visible transcript guard '+label,async()=>{const source=clone(baseline.parameters);source.sentences[0].text=value===1001?'x'.repeat(1001):'\u0344'.repeat(501);assert.throws(()=>helper.validateAudioDictationEditorParameters(name,source,entry.descriptor),error=>error.code==='H5P_MEDIA_CONTENT');return{serverRejectedBeforeEnforcer:true};});
 await check('client rejects1001 visible characters without replacing whole native validators',async()=>{const opened=await form(baseline);try{const field=opened.fields.find(x=>x.field?.name==='text'&&x instanceof opened.ns.Text);field.$input.val('x'.repeat(1001)).trigger('change');assert.equal(field.validate(),false);assert.equal(opened.ns.LibrarySelector.prototype.getParams.call({form:opened.form}),false);return{actualTextValidationRejected:true,wholeSaveRejected:true};}finally{opened.close();}});
 for(const title of['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal','Teacher &quot;quoted&quot;','Teacher & literal','教师 中文 🙂'])await check('actual root MetadataForm '+title,async()=>{
  const source={library:name,parameters:clone(baseline.parameters),metadata:{...clone(baseline.metadata),title,extraTitle:title}},opened=await form(source);let saved;
  try{saved=opened.save();}finally{opened.close();}
  saved.parameters=await enforce(saved.parameters);const id=await contentStorage.addContent(saved.metadata,saved.parameters,user,String(checks.length+50)),restored=await contentStorage.getMetadata(id,user);
  assert.deepEqual(restored,saved.metadata);return{actualMetadataForm:true,actualRawLumiEnforcer:true,actualFileStorage:true,sourceTitle:title,storedTitle:restored.title,storedExtraTitle:restored.extraTitle,titleStable:restored.title===title,extraTitleStable:restored.extraTitle===title};
 });
 for(const tag of['div','span','p','br','strong','em','b','i','u','a','ul','ol','li','h2','h3','hr','pre','code'])await check('actual task HTML palette '+tag,async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};
  source.parameters.taskDescription=['br','hr'].includes(tag)?`before<${tag}>after`:`<${tag}>before &amp; after</${tag}>`;
  const canonical=await enforce(source.parameters),opened=await form({...source,parameters:canonical});let saved;try{saved=opened.save();}finally{opened.close();}
  const stored=await enforce(saved.parameters);assert.equal(stored.taskDescription,canonical.taskDescription,'Admitted native HTML must survive whole Save');return{actualHtml:true,task:source.parameters.taskDescription,lumi:canonical.taskDescription,saved:stored.taskDescription,exact:true};
 });
}finally{await fs.rm(directory,{recursive:true,force:true});}
const afterHashes=await hashes();assert.deepEqual(afterHashes,beforeHashes);
const report={complete:checks.every(x=>x.passed),passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,cases:checks,beforeHashes,afterHashes,actualVendorHashesUnchanged:true,temporaryStorageRemoved:true,transportShims:['ResizeObserver','inert Worker/Blob URL for unopened audio-recorder extension'],sourceAdmissionFindings:checks.filter(x=>x.sourceAdmissionNeedsReview),applicationServices:0,DBQConnections:0,providerCalls:0,realNetworkCalls:0,actualAudioPlayback:false,CKEditorFocusEditingClaimed:false,qualification:'Actual installed complete Form/Text/Html/AV/ShowWhen/Library constructors and raw Lumi Enforcer/FileContentStorage. HTML widget validation without CKEditor focus; not a browser, audio-decoding, transcript/audio-alignment or service claim.'};
console.log(JSON.stringify(report));if(!report.complete)process.exitCode=1;
