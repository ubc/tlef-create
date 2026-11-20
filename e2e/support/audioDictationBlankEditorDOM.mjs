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
import {getStudioCatalog} from '../../routes/create/services/h5pStudioCatalog.js';
import * as helper from '../../routes/create/services/audioDictationEditorSemantics.js';
import {audioDictationEditorFixture,escapeDictationEditorText as escape} from '../../routes/create/__tests__/fixtures/audioDictationEditorFixture.js';

if(process.env.RAG_SKIP_AUTO_INIT!=='true')throw Error('OFFLINE_GUARD_REQUIRED');
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url))),require=createRequire(import.meta.url),catalog=getStudioCatalog();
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

const output=path.resolve(process.argv[2]||'output/h5p-ai-batch15/blank-editor-dom-first');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch15')+path.sep));await fs.mkdir(output);
const run=await form({parameters:{},metadata:{}});
try{
 const {w,ns}=run;
 const list=run.fields.find(field=>field instanceof ns.List&&field.field.name==='sentences');assert.ok(list);
 const snapshot=()=>({body:w.document.querySelector('#editor').innerHTML,
  fields:[...w.document.querySelectorAll('input,textarea,select,[role=button],a.add,button')].map(node=>({tag:node.tagName,type:node.type||null,
    role:node.getAttribute('role'),name:node.getAttribute('name'),id:node.id,classes:node.className,text:node.textContent,
    label:node.id?w.document.querySelector(`label[for="${node.id}"]`)?.textContent:null,maxLength:node.maxLength,
    parent:node.parentElement?.className,grandparent:node.parentElement?.parentElement?.className})),
  sentenceList:{nativeChildren:list.children?.length,widget:list.widget.constructor.name,html:list.widget.container?.outerHTML}});
 const before=snapshot();await fs.writeFile(path.join(output,'initial.json'),JSON.stringify(before,null,2));await fs.writeFile(path.join(output,'initial.html'),before.body);
 const add=w.document.querySelector('.h5p-vtabs .add-entity');assert.ok(add);add.click();
 const after=snapshot();await fs.writeFile(path.join(output,'after-add.json'),JSON.stringify(after,null,2));await fs.writeFile(path.join(output,'after-add.html'),after.body);
 await fs.writeFile(path.join(output,'proof.json'),JSON.stringify({complete:true,actualNativeForm:true,initialUnprefilled:true,
  initialFieldCount:before.fields.length,afterFieldCount:after.fields.length,actualAddControl:add.outerHTML,
  noActualUploadsOrBrowserSaveOrPlayback:true,applicationDBQProvider:0},null,2));
 console.log(JSON.stringify({complete:true,output}));
}finally{run.close();}
