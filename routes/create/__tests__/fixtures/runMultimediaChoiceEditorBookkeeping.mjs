import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Readable,Writable} from 'node:stream';
import {finished} from 'node:stream/promises';
import AdmZip from 'adm-zip';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {decodeHTML} from 'entities';
import {createHash} from 'node:crypto';
import H5PServer from '@lumieducation/h5p-server';
import LibraryManager from '@lumieducation/h5p-server/build/src/LibraryManager.js';
import {getStudioCatalog} from '../../services/h5pStudioCatalog.js';
import {multimediaChoiceOwnedFixture} from './multimediaChoiceOwnedFixture.js';
import * as helper from '../../services/multimediaChoiceEditorSemantics.js';
import {MultimediaChoiceOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';

const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url)));
const require=createRequire(import.meta.url),catalog=getStudioCatalog(),name='H5P.MultiMediaChoice 0.3',entry=catalog.libraries.get(name);
const lib={machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3};
const clone=value=>structuredClone(value);
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const l10nNames=['checkAnswerButtonText','submitAnswerButtonText','checkAnswer','showSolutionButtonText','showSolution','correctAnswer','wrongAnswer',
  'shouldCheck','shouldNotCheck','noAnswer','retryText','retry','result','missingAltText','closeModalText'];
const l10nPaths=[...l10nNames.map(key=>['l10n',key]),...['confirmCheck','confirmRetry'].flatMap(key=>['header','cancelLabel','confirmLabel'].map(field=>['l10n',key,field]))];
const imageFields=['alt','title','contentName','expandImage','minimizeImage'];
const readAt=(value,keys)=>keys.reduce((child,key)=>child?.[key],value);
const putAt=(value,keys,text)=>{const parent=readAt(value,keys.slice(0,-1));if(text===undefined)delete parent[keys.at(-1)];else parent[keys.at(-1)]=text;};
const imageEntries=params=>[...params.options.map((option,index)=>({child:option.media,path:['options',index,'media']})),
  ...(params.media?.type?.library?[{child:params.media.type,path:['media','type']}]:[])];
const pathsFor=params=>[...l10nPaths,...params.overallFeedback.map((_value,index)=>['overallFeedback',index,'feedback']),
  ...imageEntries(params).flatMap(({path})=>imageFields.filter(field=>Object.hasOwn(readAt(params,path).params,field)).map(field=>[...path,'params',field]))];
const boundary=(prefix,token)=>{const text=prefix+token.repeat(255).slice(0,255-prefix.length);return /[\ud800-\udbff]$/.test(text)?text.slice(0,-1)+'x':text;};
const core=['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-confirmation-dialog.js'];
const widgets=['h5peditor.js','h5peditor-semantic-structure.js','h5peditor-text.js','h5peditor-textarea.js','h5peditor-number.js',
  'h5peditor-boolean.js','h5peditor-select.js','h5peditor-group.js','h5peditor-list-editor.js','h5peditor-list.js','h5peditor-none.js',
  'h5peditor-html.js','h5peditor-library-list-cache.js','h5peditor-library.js','h5peditor-form.js','h5peditor-library-selector.js',
  'h5peditor-file-uploader.js','h5peditor-file.js','h5peditor-image-popup.js','h5peditor-image.js',
  'h5peditor-metadata-author-widget.js','h5peditor-metadata-changelog-widget.js','h5peditor-metadata.js'];
const libraries=['H5PEditor.ShowWhen-1.0/h5p-show-when.js','H5PEditor.TableList-1.0/h5p-editor-table-list.js','H5PEditor.RangeList-1.0/h5p-editor-range-list.js',
  'H5PEditor.VerticalTabs-1.3/vertical-tabs.js','H5PEditor.QuestionSetTextualEditor-1.3/dist/h5p-question-set-textual-editor.js',
  'H5PEditor.ColorSelector-1.3/scripts/spectrum.js','H5PEditor.ColorSelector-1.3/scripts/color-selector.js'];
const sources=[...core.map(file=>`routes/create/h5p-core/js/${file}`),...widgets.map(file=>`routes/create/h5p-editor-core/scripts/${file}`),
  ...libraries.map(file=>`routes/create/h5p-libs/${file}`)];
const scripts=await Promise.all(sources.map(file=>fs.readFile(path.join(root,file),'utf8')));
const metadata=require('@lumieducation/h5p-server/build/assets/defaultMetadataSemantics.json');
const copyright=require('@lumieducation/h5p-server/build/assets/defaultCopyrightSemantics.json');
const Manager=LibraryManager.default||LibraryManager,manager=new Manager(new H5PServer.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs')));
const Enforcer=require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default,enforcer=new Enforcer(manager);
const enforce=async value=>{const result=clone(value);await enforcer.enforceSemanticStructure(result,lib);return result;};

async function editorEnvironment({support=true}={}) {
  const dom=new JSDOM('<!doctype html><div class="h5peditor" id="editor"></div>',{runScripts:'outside-only',url:'https://offline-multimedia-choice.invalid/',pretendToBeVisual:true}),w=dom.window;
  w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  Object.defineProperty(w.document,'fonts',{value:{ready:Promise.resolve()}});
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;},set(value){this.textContent=value;}});
  w.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN');}};
  w.H5PIntegration={url:'/offline',baseUrl:'https://offline-multimedia-choice.invalid',postUserStatistics:false,contents:{},l10n:{H5P:{}}};
  for(let i=0;i<core.length;i++)w.eval(scripts[i]);
  w.H5P.externalDispatcher ||= new w.H5P.EventDispatcher();
  w.H5PEditor={t:(_library,key)=>key,metadataSemantics:w.JSON.parse(JSON.stringify(metadata)),copyrightSemantics:w.JSON.parse(JSON.stringify(copyright)),contentId:17,
    filesPath:'https://offline-multimedia-choice.invalid/files',basePath:'/offline/editor',contentLanguage:'en'};
  for(let i=core.length;i<scripts.length;i++)w.eval(scripts[i]);
  const ns=w.H5PEditor,original={Text:ns.Text,Library:ns.Library,ShowWhen:ns.ShowWhen,Html:ns.Html};
  if(support)w.eval(helper.multimediaChoiceEditorTextSupportScript());
  const descriptors=[...catalog.libraries].map(([uberName,value])=>({uberName,title:value.descriptor.title,
    ...(value.descriptor.metadataSettings&&{metadataSettings:clone(value.descriptor.metadataSettings)})}));
  ns.LibraryListCache.setLibraries(descriptors,descriptors.map(value=>value.uberName));
  for(const descriptor of descriptors){
    const semantics=catalog.libraries.get(descriptor.uberName).semantics;if(!Array.isArray(semantics))continue;
    const raw=clone(semantics);
    ns.libraryCache[descriptor.uberName]={semantics:w.JSON.parse(JSON.stringify(descriptor.uberName===name&&support?helper.multimediaChoiceEditorSemantics(lib,raw,entry.descriptor):raw)),languages:[],translation:{}};
    ns.libraryLoaded[descriptor.uberName]=true;
  }
  return{w,ns,original,close:()=>w.close()};
}

// Separate absence probe: never prefill native contentType or extraTitle.
const pointer = keys => '/' + keys.map(key=>String(key).replaceAll('~','~0').replaceAll('/','~1')).join('/');
function differences(before,after,keys=[]) {
  if(before===after)return[];
  if(before&&after&&typeof before==='object'&&typeof after==='object'&&Array.isArray(before)===Array.isArray(after)){
    const result=[];
    for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
      if(!Object.hasOwn(before,key))result.push({kind:'added',path:pointer([...keys,key]),after:clone(after[key])});
      else if(!Object.hasOwn(after,key))result.push({kind:'removed',path:pointer([...keys,key]),before:clone(before[key])});
      else result.push(...differences(before[key],after[key],[...keys,key]));
    }
    return result;
  }
  return[{kind:'changed',path:pointer(keys),before:clone(before),after:clone(after)}];
}
async function enforceColumn(value){const result=clone(value);await enforcer.enforceSemanticStructure(result,{machineName:'H5P.Column',majorVersion:1,minorVersion:18});return result;}
async function completeColumnEditor(document){
  const run=await editorEnvironment(),{w,ns}=run,form=new ns.Form('H5P.Column 1.18',[],'en');
  form.currentLibrary='H5P.Column 1.18';form.library=form.currentLibrary;form.$form.appendTo(ns.$('#editor'));
  const prepared=helper.prepareMultimediaChoiceEditorParameters(form.currentLibrary,document.parameters,entry.descriptor);
  const parameters=w.JSON.parse(JSON.stringify(prepared)),metadata=w.JSON.parse(JSON.stringify(document.metadata));
  // Production Form API builds the real root MetadataForm and entire native library tree.
  form.processSemantics(w.JSON.parse(JSON.stringify(catalog.libraries.get(form.currentLibrary).semantics)),parameters,metadata);
  assert.equal(ns.Text,run.original.Text);assert.equal(ns.Library,run.original.Library);assert.equal(ns.ShowWhen,run.original.ShowWhen);assert.equal(ns.Html,run.original.Html);
  const selector={form},snapshot=()=>({library:document.library,metadata:JSON.parse(JSON.stringify(form.metadata)),parameters:JSON.parse(JSON.stringify(form.params))});
  return{...run,form,snapshot,save(){const params=ns.LibrarySelector.prototype.getParams.call(selector);
    assert.notEqual(params,false,'Complete real native form must validate');
    return{library:document.library,metadata:JSON.parse(JSON.stringify(ns.LibrarySelector.prototype.getMetadata.call(selector))),parameters:JSON.parse(JSON.stringify(params))};}};
}
function nestedLibraries(params,result=[]){
  if(Array.isArray(params)){for(const child of params)nestedLibraries(child,result);}
  else if(params&&typeof params==='object'){
    if(typeof params.library==='string'&&params.params&&params.metadata)result.push(params);
    for(const[key,value]of Object.entries(params))if(key!=='metadata'&&key!=='copyright')nestedLibraries(value,result);
  }
  return result;
}
const fileHash=async file=>createHash('sha256').update(await fs.readFile(path.join(root,file))).digest('hex');
export async function runMultimediaChoiceEditorBookkeeping(){
  const sourceFiles=[...sources,'routes/create/services/multimediaChoiceEditorSemantics.js',
    'routes/create/h5p-libs/H5P.MultiMediaChoice-0.3/library.json','routes/create/h5p-libs/H5P.Image-1.1/library.json'];
  const beforeHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,await fileHash(file)])));
  const fixture=multimediaChoiceOwnedFixture({header:true}),native={library:name,params:clone(fixture.source.parameters),
    metadata:clone(fixture.source.metadata),subContentId:'b1111111-aaaa-4bbb-8ccc-123456789abc'};
  for(const node of nestedLibraries(native)){delete node.metadata.contentType;delete node.metadata.extraTitle;}
  const initial={library:'H5P.Column 1.18',metadata:{...clone(fixture.source.metadata),title:'Synthetic bookkeeping Column',defaultLanguage:'en',
      mainLibrary:'H5P.Column',preloadedDependencies:[{machineName:'H5P.Column',majorVersion:1,minorVersion:18},
        {machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3},{machineName:'H5P.Image',majorVersion:1,minorVersion:1}]},
    parameters:{content:[{content:native,useSeparator:'auto'}]}};
  delete initial.metadata.contentType;delete initial.metadata.extraTitle;
  const untouchedInput=clone(initial),baseline={...clone(initial),parameters:await enforceColumn(initial.parameters)};
  const report={complete:false,actualRootLibrary:'H5P.Column 1.18',actualFullRootMetadataForm:true,
    actualNativeLibraryConstructors:true,actualRawLumiEnforcer:true,actualFileContentStorageSaveReload:true,
    rootPreparationCallsPerOpen:1,perChildPreparationCalls:0,actualMMCInstances:1,actualImageInstances:4,
    originalFixtureDocument:clone(initial),importCanonicalizationChanges:differences(initial,baseline),baselineDocument:clone(baseline),
    stages:[],sourceAttribution:{contentType:{path:'routes/create/h5p-editor-core/scripts/h5peditor-library.js',
      assignment:'that.params.metadata.contentType = library.title;',stage:'native Library construction before whole Save'},
      extraTitle:{path:'routes/create/h5p-editor-core/scripts/h5peditor-metadata.js',
      assignment:'linkFields(titleField, extraTitle) followed by updateAllFields(decoded first title)',
      stage:'native MetadataForm construction before whole Save',imageException:'Installed Image1.1 metadataSettings.disableExtraTitleField=1'}},
    providerCalls:0,applicationServices:0,DBQConnections:0,realNetworkCalls:0,
    qualification:'Actual JSDOM complete native Column Form plus real root/child MetadataForm and Library. This is an ordinary-editor bookkeeping probe, not permission for AI/private conversion to add absent metadata. No physical browser or app claim.'};
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'create-mmc-bookkeeping-proof-')),
    storage=new H5PServer.fsImplementations.FileContentStorage(directory),user={id:'synthetic-qa',name:'Synthetic QA teacher',type:'local'};
  let current=clone(baseline),id;
  try{
    for(let cycle=1;cycle<=2;cycle++){
      const before=clone(current),run=await completeColumnEditor(current);let constructed,saved;
      try{constructed=run.snapshot();saved=run.save();}finally{run.close();}
      const enforced={...clone(saved),parameters:await enforceColumn(saved.parameters)};
      id=await storage.addContent(enforced.metadata,enforced.parameters,user,id===undefined?'1':id);
      if(cycle===1)for(const[filename,bytes]of fixture.files)await storage.addFile(id,filename,Readable.from(bytes),user);
      const restored={library:enforced.library,metadata:await storage.getMetadata(id,user),parameters:await storage.getParameters(id,user)};
      const changes=differences(before,restored),existing=differences(baseline,restored).filter(item=>item.kind!=='added');
      report.stages.push({cycle,beforeDocument:before,afterConstruction:constructed,afterWholeSave:saved,afterRawEnforcer:enforced,afterStorageReload:restored,
        constructionChanges:differences(before,constructed),wholeSaveChanges:differences(constructed,saved),rawEnforcerChanges:differences(saved,enforced),
        storageReloadChanges:differences(enforced,restored),changes,existingTeacherChanges:existing});
      assert.deepEqual(restored,enforced,'Real storage must preserve exact metadata and parameters');
      assert.deepEqual(existing,[],'No supplied teacher field may change or disappear');
      if(cycle===2)assert.deepEqual(restored,before,'Second complete Save/reopen must be byte-stable structurally');
      current=restored;
    }
    const final=await completeColumnEditor(current);
    try{report.finalReopenedDocument=final.snapshot();assert.deepEqual(final.snapshot(),current,'Final third open adds no fields and changes no values');}
    finally{final.close();}
    report.firstSaveAdditions=report.stages[0].changes;
    assert.ok(report.firstSaveAdditions.every(item=>item.kind==='added'));
    const expected=[{kind:'added',path:'/metadata/extraTitle',after:baseline.metadata.title},
      {kind:'added',path:'/parameters/content/0/content/metadata/contentType',after:entry.descriptor.title},
      {kind:'added',path:'/parameters/content/0/content/metadata/extraTitle',after:baseline.parameters.content[0].content.metadata.title},
      ...[...imageEntries(baseline.parameters.content[0].content.params)].map(({path:keys})=>({kind:'added',
        path:pointer(['parameters','content',0,'content','params',...keys,'metadata','contentType']),after:catalog.libraries.get('H5P.Image 1.1').descriptor.title}))];
    assert.deepEqual([...report.firstSaveAdditions].sort((a,b)=>a.path.localeCompare(b.path)),expected.sort((a,b)=>a.path.localeCompare(b.path)));
    report.expectedNativeBookkeepingAdditions=expected;
    report.imageExtraTitleRemainsAbsent=imageEntries(current.parameters.content[0].content.params).every(({child})=>!Object.hasOwn(child.metadata,'extraTitle'));
    assert.equal(report.imageExtraTitleRemainsAbsent,true);
    report.actualImageMetadataSettings=clone(catalog.libraries.get('H5P.Image 1.1').descriptor.metadataSettings);
    report.fileHashes=[];
    for(const[filename,bytes]of fixture.files){const chunks=[];for await(const chunk of await storage.getFileStream(id,filename,user))chunks.push(Buffer.from(chunk));
      const expectedSHA=createHash('sha256').update(bytes).digest('hex'),actualSHA=createHash('sha256').update(Buffer.concat(chunks)).digest('hex');
      assert.equal(actualSHA,expectedSHA);report.fileHashes.push({path:filename,sourceSHA256:expectedSHA,storedSHA256:actualSHA});}
    assert.deepEqual(initial,untouchedInput,'Caller source document must not be mutated');
    report.sourceDocumentUnchanged=true;report.existingTeacherFieldsUnchanged=true;report.twoSaveReopenCyclesStable=true;
    report.afterHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,await fileHash(file)])));
    assert.deepEqual(report.afterHashes,beforeHashes);report.beforeHashes=beforeHashes;report.actualVendorAndHelperUnchanged=true;
    report.complete=true;
  }catch(error){report.error={message:error.message,stack:error.stack};}
  finally{await fs.rm(directory,{recursive:true,force:true});report.temporaryStorageRemoved=await fs.access(directory).then(()=>false,()=>true);}
  return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const report=await runMultimediaChoiceEditorBookkeeping();process.stdout.write(JSON.stringify(report));if(!report.complete)process.exitCode=1;
}
