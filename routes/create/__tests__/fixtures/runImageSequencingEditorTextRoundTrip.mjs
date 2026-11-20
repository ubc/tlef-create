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
import * as helper from '../../services/imageSequencingEditorSemantics.js';
import {imageSequencingEditorFixture,escapeImageSequencingEditorText as escape} from './imageSequencingEditorFixture.js';

if(process.env.RAG_SKIP_AUTO_INIT!=='true')throw Error('OFFLINE_GUARD_REQUIRED');
const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url))),require=createRequire(import.meta.url),catalog=getStudioCatalog();
const name='H5P.ImageSequencing 1.1',entry=catalog.libraries.get(name),lib={machineName:'H5P.ImageSequencing',majorVersion:1,minorVersion:1},clone=structuredClone;
const storageLibraries=new H5PServer.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs'));
const Manager=LibraryManager.default||LibraryManager,manager=new Manager(storageLibraries),Enforcer=require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const enforcer=new Enforcer(manager);
const enforce=async(parameters)=>{const result=clone(parameters);await enforcer.enforceSemanticStructure(result,lib);return result;};
const core=['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-confirmation-dialog.js'];
const widgets=['h5peditor.js','h5peditor-semantic-structure.js','h5peditor-text.js','h5peditor-textarea.js','h5peditor-number.js',
 'h5peditor-boolean.js','h5peditor-select.js','h5peditor-group.js','h5peditor-list-editor.js','h5peditor-list.js','h5peditor-none.js',
 'h5peditor-html.js','h5peditor-library-list-cache.js','h5peditor-library.js','h5peditor-form.js','h5peditor-library-selector.js',
 'h5peditor-file-uploader.js','h5peditor-file.js','h5peditor-av.js','h5peditor-image-popup.js','h5peditor-image.js',
 'h5peditor-metadata-author-widget.js','h5peditor-metadata-changelog-widget.js','h5peditor-metadata.js'];
const libraries=['H5PEditor.ShowWhen-1.0/h5p-show-when.js','H5PEditor.TableList-1.0/h5p-editor-table-list.js','H5PEditor.RangeList-1.0/h5p-editor-range-list.js',
 'H5PEditor.VerticalTabs-1.3/vertical-tabs.js','H5PEditor.AudioRecorder-1.0/dist/h5p-editor-audio-recorder.js'];
const sourceFiles=[...core.map(p=>'routes/create/h5p-core/js/'+p),...widgets.map(p=>'routes/create/h5p-editor-core/scripts/'+p),...libraries.map(p=>'routes/create/h5p-libs/'+p),
 'routes/create/h5p-libs/H5P.ImageSequencing-1.1/semantics.json','routes/create/h5p-libs/H5P.ImageSequencing-1.1/library.json','routes/create/services/imageSequencingEditorSemantics.js',
 'routes/create/__tests__/fixtures/imageSequencingEditorFixture.js','routes/create/__tests__/fixtures/runImageSequencingEditorTextRoundTrip.mjs'];
const scripts=await Promise.all(sourceFiles.slice(0,core.length+widgets.length+libraries.length).map(p=>fs.readFile(path.join(root,p),'utf8')));
const metadataSemantics=require('@lumieducation/h5p-server/build/assets/defaultMetadataSemantics.json'),copyright=require('@lumieducation/h5p-server/build/assets/defaultCopyrightSemantics.json');
const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,createHash('sha256').update(await fs.readFile(path.join(root,p))).digest('hex')])));
async function environment({support=true}={}){
 const dom=new JSDOM('<!doctype html><div class="h5peditor" id="editor"></div>',{runScripts:'outside-only',url:'https://offline-image-sequencing.invalid/',pretendToBeVisual:true}),w=dom.window;
 w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};w.Worker=class{postMessage(){}terminate(){}addEventListener(){}removeEventListener(){}};w.URL.createObjectURL=()=> 'blob:offline-image-sequencing';w.URL.revokeObjectURL=()=>{};Object.defineProperty(w.document,'fonts',{value:{ready:Promise.resolve()}});
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;},set(v){this.textContent=v;}});
 w.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN');}};
 w.H5PIntegration={url:'/offline',baseUrl:'https://offline-image-sequencing.invalid',postUserStatistics:false,contents:{},l10n:{H5P:{}}};
 for(let i=0;i<core.length;i++)w.eval(scripts[i]);w.H5P.externalDispatcher ||= new w.H5P.EventDispatcher();
 w.H5PEditor={t:(_lib,key)=>key,metadataSemantics:w.JSON.parse(JSON.stringify(metadataSemantics)),copyrightSemantics:w.JSON.parse(JSON.stringify(copyright)),
  contentId:17,filesPath:'https://offline-image-sequencing.invalid/files',basePath:'/offline/editor',contentLanguage:'en'};
 for(let i=core.length;i<scripts.length;i++){const tag=w.document.createElement('script');tag.src='https://offline-image-sequencing.invalid/'+sourceFiles[i];w.document.head.appendChild(tag);w.eval(scripts[i]);}
 const ns=w.H5PEditor,original={Text:ns.Text,Image:ns.widgets.image,Html:ns.Html,Library:ns.Library,ShowWhen:ns.ShowWhen,AV:ns.AV,List:ns.List};
 if(support)w.eval(helper.imageSequencingEditorTextSupportScript());
 const descriptors=[...catalog.libraries].map(([uberName,item])=>({uberName,title:item.descriptor.title,...(item.descriptor.metadataSettings?{metadataSettings:clone(item.descriptor.metadataSettings)}:{})}));
 ns.LibraryListCache.setLibraries(descriptors,descriptors.map(x=>x.uberName));
 for(const[uberName,item]of catalog.libraries){if(!Array.isArray(item.semantics))continue;
  const raw=clone(item.semantics),fields=uberName===name&&support?helper.imageSequencingEditorSemantics(lib,raw,entry.descriptor):raw;
  ns.libraryCache[uberName]={semantics:w.JSON.parse(JSON.stringify(fields)),languages:[],translation:{}};ns.libraryLoaded[uberName]=true;}
 return{w,ns,original,close:()=>w.close()};
}
function children(value){const result=[];if(value.children)result.push(...value.children);else if(value.field?.type==='list'&&value.forEachChild)value.forEachChild(child=>result.push(child));return result;}
function descendants(value){const found=[],seen=new Set(),queue=children(value);while(queue.length){const next=queue.shift();if(seen.has(next))continue;seen.add(next);found.push(next);queue.push(...children(next));}return found;}
async function form(document,{support=true}={}){
 const run=await environment({support}),{w,ns}=run,instance=new ns.Form(name,[],'en');instance.currentLibrary=name;instance.library=name;instance.$form.appendTo(ns.$('#editor'));
 const parameters=support?helper.prepareImageSequencingEditorParameters(name,document.parameters,entry.descriptor):document.parameters;
 instance.processSemantics(w.JSON.parse(JSON.stringify(ns.libraryCache[name].semantics)),w.JSON.parse(JSON.stringify(parameters)),w.JSON.parse(JSON.stringify(document.metadata)));
 for(const[key,value]of Object.entries(run.original))assert.equal(key==='Image'?ns.widgets.image:ns[key],value,'Installed constructor unchanged: '+key);
 const save=()=>{const result=ns.LibrarySelector.prototype.getParams.call({form:instance});assert.notEqual(result,false,'Complete native form must validate: '+ns.$('.h5p-errors').text());
  return{library:name,parameters:JSON.parse(JSON.stringify(result)),metadata:JSON.parse(JSON.stringify(ns.LibrarySelector.prototype.getMetadata.call({form:instance})))};};
 return{...run,form:instance,fields:descendants(instance),save};
}
const checks=[];
async function check(name,action){try{checks.push({name,passed:true,...await action()});}catch(error){checks.push({name,passed:false,error:error.stack});}}
const diff=(a,b,p='')=>{if(isDeepStrictEqual(a,b))return[];if(a&&b&&typeof a==='object'&&typeof b==='object')return[...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>{const pointer=p+'/'+k;if(!Object.hasOwn(a,k))return[{kind:'added',path:pointer,after:b[k]}];if(!Object.hasOwn(b,k))return[{kind:'removed',path:pointer,before:a[k]}];return diff(a[k],b[k],pointer);});return[{kind:'changed',path:p,before:a,after:b}];};
const beforeHashes=await hashes(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'create-sequencing-editor-proof-'));
const contentStorage=new H5PServer.fsImplementations.FileContentStorage(path.join(directory,'form-content')),user={id:'synthetic-qa',name:'Synthetic QA teacher',type:'local'};
const canonical=async fixture=>({...fixture,metadata:clone(fixture.metadata),parameters:await enforce(fixture.parameters)});
const stripTask=parameters=>{const result=clone(parameters);delete result.taskDescription;return result;};
async function store(document,files,id){
 const parameters=await enforce(document.parameters);await contentStorage.addContent(document.metadata,parameters,user,id);
 for(const[filename,bytes]of files)await contentStorage.addFile(id,filename,Readable.from(bytes),user);
 const restored=await contentStorage.getParameters(id,user),metadata=await contentStorage.getMetadata(id,user);assert.deepEqual(restored,parameters);assert.deepEqual(metadata,document.metadata);
 for(const[filename,bytes]of files){const chunks=[];for await(const chunk of await contentStorage.getFileStream(id,filename,user))chunks.push(Buffer.from(chunk));assert.deepEqual(Buffer.concat(chunks),bytes);}
 return{library:name,parameters:restored,metadata};
}
async function cycles(fixture,{changeTask=false,changeAll=false}={}){
 let current={library:name,metadata:clone(fixture.metadata),parameters:clone(fixture.parameters)},callbacks=0;
 for(let cycle=0;cycle<2;cycle++){
  const expected=clone(current),revisedTask=`Revision ${cycle+1}: teacher's \"sequence\" & literal &amp; 中文`;
  if(changeTask){expected.parameters.taskDescription=escape(revisedTask);expected.parameters=await enforce(expected.parameters);}
  const opened=await form(current);let saved;
  try{
   assert.ok(opened.fields.some(x=>x instanceof opened.ns.widgets.image),'Actual native Image widget');
   if(current.parameters.sequenceImages.some(x=>Object.hasOwn(x,'audio')))assert.ok(opened.fields.some(x=>x instanceof opened.ns.AV),'Actual native AV widget');
   for(const field of opened.fields.filter(x=>x instanceof opened.ns.Text&&x.field.widget==='createImageSequencingPlainText')){
    assert.equal(Object.getPrototypeOf(field.constructor.prototype),opened.ns.Text.prototype);
    const visible=field.$input.val(),base=field.field.name==='taskDescription'?2000:255;
    assert.ok(Number(field.$input.attr('maxlength'))>=base);
    if(changeAll||changeTask&&field.field.name==='taskDescription'){field.$input.val(changeTask&&field.field.name==='taskDescription'?revisedTask:visible).trigger('change');callbacks++;}
   }
   saved=opened.save();
  }finally{opened.close();}
  const actual=await store(saved,fixture.files,String(checks.length*10+cycle+1));
  assert.deepEqual(actual.parameters,expected.parameters,'All protected fields and the exact task edit survive whole Form → raw Lumi → FileStorage');
  if(changeTask){assert.notEqual(actual.parameters.taskDescription,current.parameters.taskDescription);assert.deepEqual(stripTask(actual.parameters),stripTask(current.parameters));}
  assert.deepEqual(actual.metadata,current.metadata,'Complete teacher root metadata survives');current=actual;
 }
 return{actualCompleteNativeForm:true,actualText:true,actualImage:true,actualAV:fixture.parameters.sequenceImages.some(x=>Object.hasOwn(x,'audio')),actualRawLumiEnforcer:true,actualFileStorage:true,cycles:2,callbacks,actualChangedTask:changeTask,taskVisibleLength:decodeHTML(current.parameters.taskDescription).length,taskSerializedLength:current.parameters.taskDescription.length,allProtectedParametersMetadataAndBytesPreserved:true};
}
try{
 const baseline=await canonical(imageSequencingEditorFixture());
 await check('unmodified real Text clips quotes and retains native255input while raw SDK supports encoded2000',async()=>{
  const run=await form(baseline,{support:false});try{const field=run.fields.find(x=>x instanceof run.ns.Text&&x.field.name==='taskDescription');assert.notEqual(field.$input.val(),decodeHTML(baseline.parameters.taskDescription));assert.equal(field.$input.attr('maxlength'),'255');}finally{run.close();}
  const params=clone(baseline.parameters);params.taskDescription='&amp;'.repeat(2000);const actual=await enforce(params);assert.equal(actual.taskDescription,params.taskDescription);assert.equal(decodeHTML(actual.taskDescription).length,2000);
  return{unmodifiedQuoteClipping:true,actualNativeInputMaximum:255,rawSDKVisibleLength:2000,rawSDKSerializedLength:10000,serverSemanticsModified:false};
 });
 for(const kind of['absent','empty','single','multi'])for(const changeTask of[false,true])await check('two complete form cycles audio '+kind+' '+(changeTask?'task-only callback':'no-op'),async()=>{
  const fixture=await canonical(imageSequencingEditorFixture(0,kind));return{audioKind:kind,changeTask,...await cycles(fixture,{changeTask})};
 });
 for(const[label,token]of[['ampersands','&'],['quotes','"'],['apostrophes',"'"],['CJK','汉'],['emoji','🙂'],['NFD','e\u0301'],['literal entities and math','" & literal &amp; 中文 < 3 > 2']])await check('full2000task/255protected '+label,async()=>{
  const fixture=imageSequencingEditorFixture(),bounded=limit=>token.repeat(limit).slice(0,limit).replace(/[\ud800-\udbff]$/,'x').replace(/\s$/,'x');fixture.parameters.taskDescription=escape(bounded(2000));fixture.parameters.altTaskDescription=escape(bounded(255));for(const row of fixture.parameters.sequenceImages)row.imageDescription=escape(bounded(255));for(const key of Object.keys(fixture.parameters.l10n))fixture.parameters.l10n[key]=escape(bounded(255));return cycles(await canonical(fixture),{changeAll:true});
 });
 for(const length of[2001,2500])await check('historical task'+length+' and protected300 retained only in their existing instances',async()=>{
  const fixture=imageSequencingEditorFixture();fixture.parameters.taskDescription=escape('&'.repeat(length));fixture.parameters.altTaskDescription=escape('"'.repeat(300));fixture.parameters.sequenceImages[0].imageDescription=escape('汉'.repeat(300));fixture.parameters.l10n.checkAnswer=escape('a'.repeat(300));const result=await cycles(await canonical(fixture),{changeAll:true});return{historicalTaskLength:length,historicalProtectedLength:300,noNewServerOrImportCap:true,...result};
 });
 for(const[value,label]of[['x'.repeat(2001),'new2001'],['\u0344'.repeat(1001),'NFC-expansion'],['\ud800','lone-surrogate']])await check('new task client rejects '+label,async()=>{
  const opened=await form(baseline);try{const task=opened.fields.find(x=>x instanceof opened.ns.Text&&x.field.name==='taskDescription');assert.equal(task.$input.attr('maxlength'),'2000');task.$input.val(value).trigger('change');assert.equal(task.validate(),false);assert.equal(opened.ns.LibrarySelector.prototype.getParams.call({form:opened.form}),false);return{actualNativeValidatorsRetained:true,wholeFormRejected:true,newFieldMaximum:2000};}finally{opened.close();}
 });
 for(const support of[false,true])await check(support?'independent localization in two actual sibling Library forms':'unmodified shared localization overwrites second actual Library',async()=>{
  let current=Object.fromEntries(await Promise.all([0,1].map(async index=>{const f=await canonical(imageSequencingEditorFixture(index));return['activity'+index,{library:name,params:f.parameters,metadata:{...f.metadata,contentType:entry.descriptor.title},subContentId:`${index+1}1111111-aaaa-4bbb-8ccc-123456789abc`}];}))),expected=clone(current);
  for(let cycle=0;cycle<(support?2:1);cycle++){
   const opened=await environment({support}),{w,ns}=opened,instance=new ns.Form(name,[],'en');instance.currentLibrary=name;instance.library=name;instance.metadataForm={};instance.$form.appendTo(ns.$('#editor'));instance.params=w.JSON.parse(JSON.stringify(support?helper.prepareImageSequencingEditorParameters('synthetic siblings',current,entry.descriptor):current));
   try{ns.processSemanticsChunk(w.JSON.parse(JSON.stringify([0,1].map(i=>({name:'activity'+i,label:'Teacher activity '+i,type:'library',options:[name]})))),instance.params,instance.$form.children('.tree'),instance);assert.equal(descendants(instance).filter(x=>x instanceof ns.Library&&x.currentLibrary===name).length,2);const saved=ns.LibrarySelector.prototype.getParams.call({form:instance});assert.notEqual(saved,false);const actual=JSON.parse(JSON.stringify(saved));
    if(support){for(const key of Object.keys(actual))actual[key].params=await enforce(actual[key].params);assert.deepEqual(actual,expected);current=actual;}else{assert.equal(actual.activity1.params.l10n.checkAnswer,actual.activity0.params.l10n.checkAnswer);assert.notEqual(actual.activity1.params.l10n.checkAnswer,expected.activity1.params.l10n.checkAnswer);}
   }finally{opened.close();}
  }return{actualSiblingLibraryConstructors:2,cycles:support?2:1,independentLocalizationPreserved:support,unmodifiedOverwriteObserved:!support,qualification:'Synthetic native sibling forms, not an official supported container claim.'};
 });
 await check('deliberate native copyright edit still synchronizes all encodings',async()=>{
  const opened=await form(baseline);let saved;try{const audio=opened.fields.find(x=>x instanceof opened.ns.AV&&x.field.name==='audio');assert.equal(audio.setCopyright,opened.original.AV.prototype.setCopyright);audio.setCopyright({...clone(baseline.parameters.sequenceImages[0].audio[0].copyright),author:'Deliberate teacher edit'});saved=opened.save();}finally{opened.close();}const actual=await enforce(saved.parameters);assert.equal(actual.sequenceImages[0].audio[0].copyright.author,'Deliberate teacher edit');assert.deepEqual(actual.sequenceImages[0].audio[0].copyright,actual.sequenceImages[0].audio[1].copyright);return{actualNativeAVMethod:true,deliberateEditPreserved:true,noSilentRestoration:true};
 });
 for(const title of['Teacher "quoted"','Teacher &amp; source','Teacher &amp;amp; source','Teacher &quot;quoted&quot;','Teacher & source','教师 中文 🙂'])for(const alias of[false,true])await check('MetadataForm title '+title+' alias '+alias,async()=>{
  let current={library:name,parameters:clone(baseline.parameters),metadata:{...clone(baseline.metadata),title}};if(alias)current.metadata.extraTitle=title;else delete current.metadata.extraTitle;const original=clone(current);const changes=[];
  for(let cycle=0;cycle<2;cycle++){const opened=await form(current);let saved;try{saved=opened.save();}finally{opened.close();}const actual=await store(saved,baseline.files,String(checks.length*10+cycle+1));const expected=decodeHTML(current.metadata.title).replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('\"','&quot;');assert.equal(actual.metadata.title,expected);assert.equal(actual.metadata.extraTitle,expected);const protectedBefore=clone(current.metadata),protectedAfter=clone(actual.metadata);delete protectedBefore.title;delete protectedBefore.extraTitle;delete protectedAfter.title;delete protectedAfter.extraTitle;assert.deepEqual(protectedAfter,protectedBefore);changes.push(diff(current.metadata,actual.metadata,'/metadata'));current=actual;}
  if(!title.includes('&amp;amp;'))assert.deepEqual(changes[1],[]);return{actualMetadataForm:true,actualRawLumiEnforcer:true,actualFileStorage:true,cycles:2,sourceTitle:title,sourceExtraTitlePresent:alias,storedTitle:current.metadata.title,storedExtraTitle:current.metadata.extraTitle,firstSaveDifferences:changes[0],secondSaveDifferences:changes[1],secondSaveStable:!changes[1].length,titleStable:current.metadata.title===original.metadata.title,AIPrivateAbsenceWaiver:false};
 });
 for(const variant of['absent-defaults','non-English'])await check('actual whole form metadata and native default presence '+variant,async()=>{
  let current={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};
  if(variant==='absent-defaults'){delete current.metadata.defaultLanguage;delete current.metadata.extraTitle;delete current.metadata.license;delete current.metadata.licenseVersion;delete current.parameters.l10n;delete current.parameters.behaviour;}
  else{current.metadata.defaultLanguage='fr';current.metadata.language='ja';current.parameters.l10n.checkAnswer='教师检查';}
  const original=clone(current),differences=[];
  for(let cycle=0;cycle<2;cycle++){const opened=await form(current);let saved;try{saved=opened.save();}finally{opened.close();}const actual=await store(saved,baseline.files,String(checks.length*10+cycle+1));differences.push(diff(current,actual));current=actual;}
  assert.deepEqual(differences[1],[]);if(variant==='non-English')assert.deepEqual(current,original);return{actualCompleteNativeForm:true,actualMetadataForm:true,actualRawLumiEnforcer:true,actualFileStorage:true,cycles:2,firstSaveDifferences:differences[0],secondSaveStable:true,allExistingTeacherValuesPreserved:variant==='non-English'||differences[0].every(x=>x.kind==='added'),AIPrivateAbsenceWaiver:false};
 });
 for(const[value,label]of[['First\nsecond','LF'],['First\rsecond','CR'],['First\r\nsecond','CRLF']])await check('native single-line source admission finding '+label,async()=>{
  const source={library:name,metadata:clone(baseline.metadata),parameters:clone(baseline.parameters)};source.parameters.taskDescription=value;source.parameters.sequenceImages[0].imageDescription=value;const opened=await form(source);let saved;try{for(const field of opened.fields.filter(x=>x instanceof opened.ns.Text&&['taskDescription','imageDescription'].includes(x.field.name)))field.$input.val(field.$input.val()).trigger('change');saved=opened.save();}finally{opened.close();}const actual=await enforce(saved.parameters);assert.equal(actual.taskDescription,'Firstsecond');assert.equal(actual.sequenceImages[0].imageDescription,'Firstsecond');return{actualSingleLineText:true,original:value,storedTask:actual.taskDescription,storedCaption:actual.sequenceImages[0].imageDescription,requiresSourceAdmissionBeforeAI:true,noSilentHelperLineBreakRepair:true};
 });
 const replace=(value,map)=>Array.isArray(value)?value.map(x=>replace(x,map)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,x])=>[k,k==='path'&&map.has(x)?map.get(x):replace(x,map)])):value;
 for(const[length,imageCount]of[[2000,3],[2500,3],[2500,101]])await check('actual raw H5PEditor save and permanent bytes legal manual task'+length+' images'+imageCount,async()=>{
  const f=await canonical(imageSequencingEditorFixture(0,imageCount>3?'empty':'multi')),source=clone(f.parameters);source.taskDescription='&amp;'.repeat(length);if(imageCount>3)source.sequenceImages=Array.from({length:imageCount},(_,i)=>({...clone(source.sequenceImages[i%3]),imageDescription:'Manual item '+i,audio:[]}));const here=path.join(directory,'actual-sdk-'+length+'-'+imageCount),storage=new H5PServer.fsImplementations.FileContentStorage(path.join(here,'content')),configuration=new H5PServer.H5PConfig();configuration.sendUsageStatistics=false;
  const editor=new H5PServer.H5PEditor({load:async()=>undefined,save:async()=>{}},configuration,storageLibraries,storage,new H5PServer.fsImplementations.DirectoryTemporaryFileStorage(path.join(here,'temporary')),undefined,undefined,{permissionSystem:{checkForContent:async()=>true,checkForTemporaryFile:async()=>true,checkForGeneralAction:async()=>false}});helper.installImageSequencingEditorSemantics(editor,entry.descriptor);const paths=new Map();for(const[filename,bytes]of f.files)paths.set(filename,(await editor.temporaryFileManager.addFile(filename,Readable.from(bytes),user))+'#tmp');const saved=await editor.saveOrUpdateContentReturnMetaData(undefined,replace(source,paths),f.metadata,name,user);const actual=await editor.contentManager.getContentParameters(saved.id,user),originalPaths=[],actualPaths=[];
  const visit=(x,list)=>{if(x&&typeof x==='object')for(const[k,v]of Object.entries(x)){if(k==='path')list.push(v);else visit(v,list);}};visit(source,originalPaths);visit(actual,actualPaths);assert.equal(actualPaths.length,originalPaths.length);const back=new Map();for(let i=0;i<actualPaths.length;i++){const chunks=[];for await(const chunk of await editor.contentManager.getContentFileStream(saved.id,actualPaths[i],user))chunks.push(Buffer.from(chunk));assert.deepEqual(Buffer.concat(chunks),f.files.get(originalPaths[i]));back.set(actualPaths[i],originalPaths[i]);}assert.deepEqual(replace(actual,back),source);return{actualH5PEditorSave:true,actualRawSemanticsEnforcer:true,actualFileStorage:true,visibleTaskLength:decodeHTML(actual.taskDescription).length,serializedTaskLength:actual.taskDescription.length,imageCount:actual.sequenceImages.length,explicitEmptyAudioPreserved:imageCount>3?actual.sequenceImages.every(x=>Array.isArray(x.audio)&&!x.audio.length):null,allTeacherImageAndAudioBytesPreserved:true,noServerLimitInstalled:true};
 });
}finally{await fs.rm(directory,{recursive:true,force:true});}
const afterHashes=await hashes();assert.deepEqual(beforeHashes,afterHashes);
console.log(JSON.stringify({complete:checks.every(x=>x.passed),passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,cases:checks,beforeHashes,afterHashes,actualVendorHashesUnchanged:true,temporaryStorageRemoved:true,applicationServices:0,DBQConnections:0,providerCalls:0,realNetworkCalls:0,actualAudioPlayback:false,qualification:'Actual installed root Form/MetadataForm/Text/Image/AV/Library and raw Lumi/FileStorage. Offline JSDOM; no trusted browser input, image/audio decoding, scoring, microphone or visual-key certification. Synthetic siblings do not establish parent allowlist support.'}));
if(checks.some(x=>!x.passed))process.exitCode=1;
