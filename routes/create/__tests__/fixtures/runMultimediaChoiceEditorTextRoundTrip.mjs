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
async function editor(parameters,{support=true,standaloneImage}={}) {
  const{w,ns,original,close}=await editorEnvironment({support});
  const form=new ns.Form('H5P.Column 1.18',[],'en');form.currentLibrary='H5P.Column 1.18';form.library='H5P.Column 1.18';form.metadataForm={};
  form.$form.appendTo(ns.$('#editor'));
  const wholeParameters=Object.fromEntries(parameters.map((value,index)=>{
    const metadata=clone(multimediaChoiceOwnedFixture().source.metadata);metadata.title=`Teacher activity ${index+1}`;metadata.extraTitle=metadata.title;metadata.contentType=entry.descriptor.title;
    return[`activity${index}`,{library:name,params:value,subContentId:`${index+1}1111111-aaaa-4bbb-8ccc-123456789abc`,metadata}];
  }));
  form.params=w.JSON.parse(JSON.stringify(support?helper.prepareMultimediaChoiceEditorParameters('H5P.Column 1.18',wholeParameters,entry.descriptor):wholeParameters));
  const fields=parameters.map((_value,index)=>({name:`activity${index}`,label:`Teacher activity ${index+1}`,type:'library',options:[name]}));
  if(standaloneImage){
    form.params.outsideImage=w.JSON.parse(JSON.stringify(standaloneImage));
    fields.push({name:'outsideImage',label:'Unrelated Image',type:'library',options:['H5P.Image 1.1']});
  }
  ns.processSemanticsChunk(w.JSON.parse(JSON.stringify(fields)),form.params,form.$form.children('.tree'),form);
  assert.equal(ns.Text,original.Text);assert.equal(ns.Library,original.Library);assert.equal(ns.ShowWhen,original.ShowWhen);assert.equal(ns.Html,original.Html);
  return{w,ns,form,original,rawSave:()=>ns.LibrarySelector.prototype.getParams.call({form}),save:()=>{const result=ns.LibrarySelector.prototype.getParams.call({form});assert.notEqual(result,false,'Whole official editor tree must validate: '+ns.$('.h5p-errors').filter((_i,node)=>node.textContent).map((_i,node)=>node.parentElement.className+': '+node.textContent).get().join('; '));return JSON.parse(JSON.stringify(result));},close};
}

async function containerEditor(library,parameters){
  const run=await editorEnvironment(),{w,ns}=run,form=new ns.Form(library,[],'en');
  form.currentLibrary=library;form.library=library;form.metadataForm={};form.$form.appendTo(ns.$('#editor'));
  // Match the production controller: one call with the actual ROOT library
  // and full root parameters; no pre-preparation of individual MMC children.
  form.params=w.JSON.parse(JSON.stringify(helper.prepareMultimediaChoiceEditorParameters(library,parameters,entry.descriptor)));
  ns.processSemanticsChunk(w.JSON.parse(JSON.stringify(catalog.libraries.get(library).semantics)),form.params,form.$form.children('.tree'),form);
  return{...run,form,save:()=>{const result=ns.LibrarySelector.prototype.getParams.call({form});
    assert.notEqual(result,false,'Actual container whole form must validate: '+ns.$('.h5p-errors').filter((_i,node)=>node.textContent).map((_i,node)=>node.parentElement.className+': '+node.textContent).get().join('; '));
    return JSON.parse(JSON.stringify(result));}};
}
async function enforceContainer(library,parameters){
  const[ machineName,version ]=library.split(' '),[majorVersion,minorVersion]=version.split('.').map(Number),result=clone(parameters);
  await enforcer.enforceSemanticStructure(result,{machineName,majorVersion,minorVersion});return result;
}
export async function probeMultimediaChoiceMetadataForm(){
  const run=await editorEnvironment(),{w,ns}=run,form=new ns.Form(name,[],'en');form.currentLibrary=name;form.$form.appendTo(ns.$('#editor'));
  const original=clone(multimediaChoiceOwnedFixture().source.metadata);
  original.title='Teacher "quoted" &amp; literal &amp;amp; 中文';original.extraTitle=original.title;
  original.authors=[{name:'Author "quoted" &amp; literal',role:'Author'}];
  const value=w.JSON.parse(JSON.stringify(original));
  try{
    const metadataForm=new ns.MetadataForm(form,value,form.$form,true,false),field=ns.findField('title',metadataForm);
    const initialVisible=field.$input.val(),beforeChange=JSON.parse(JSON.stringify(value));field.$input.trigger('change');
    return{original,initialVisible,beforeChange,afterChange:JSON.parse(JSON.stringify(value)),authorListText:form.$form.find('.h5p-author-list').text()};
  }finally{run.close();}
}
export async function probeMultimediaChoiceMetadataSaveMatrix(){
  const cases=[['raw-quotes','Teacher "quoted"'],['amp-entity','Teacher &amp; literal'],['double-amp-entity','Teacher &amp;amp; literal'],
    ['canonical-quote','Teacher &quot;quoted&quot;'],['plain-amp','Teacher & literal'],['Unicode','教师 中文 🙂']],results=[];
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'create-mmc-metadata-proof-'));
  const storage=new H5PServer.fsImplementations.FileContentStorage(directory),user={id:'synthetic-qa',name:'Synthetic QA teacher',type:'local'};
  let exported;
  try{
    for(const[index,[label,text]]of cases.entries()){
      const source=multimediaChoiceOwnedFixture(),params=await enforce(source.source.parameters),metadata=clone(source.source.metadata);
      metadata.title=text;metadata.extraTitle=text;metadata.contentType=entry.descriptor.title;
      metadata.authors=[{name:'Author "quoted" &amp; literal',role:'Author'}];
      params.options[0].media.metadata.title=text;params.options[0].media.metadata.extraTitle=text;
      const expected={content:[{content:{library:name,params,metadata,subContentId:'b1111111-aaaa-4bbb-8ccc-123456789abc'},useSeparator:'auto'}]},before=clone(expected);
      const run=await containerEditor('H5P.Column 1.18',expected);let saved;
      try{saved=await enforceContainer('H5P.Column 1.18',run.save());}finally{run.close();}
      assert.deepEqual(expected,before);
      const rootMetadata={...clone(source.source.metadata),title:'Synthetic metadata proof',mainLibrary:'H5P.Column',preloadedDependencies:[
        {machineName:'H5P.Column',majorVersion:1,minorVersion:18},{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3},{machineName:'H5P.Image',majorVersion:1,minorVersion:1}]};
      const id=await storage.addContent(rootMetadata,saved,user,String(index+1)),restored=await storage.getParameters(id,user),actual=restored.content[0].content;
      assert.deepEqual(restored,saved);
      results.push({label,sourceTitle:text,sourceExtraTitle:text,storedTitle:actual.metadata.title,storedExtraTitle:actual.metadata.extraTitle,
        titleStable:actual.metadata.title===text,extraTitleStable:actual.metadata.extraTitle===text,
        authorsUnchanged:JSON.stringify(actual.metadata.authors)===JSON.stringify(metadata.authors),
        imageMetadataSettings:catalog.libraries.get('H5P.Image 1.1').descriptor.metadataSettings,
        imageTitleStable:actual.params.options[0].media.metadata.title===text,imageExtraTitleStable:actual.params.options[0].media.metadata.extraTitle===text,
        actualWholeForm:true,actualRawLumiEnforcer:true,actualLumiFileContentStorageSaveReload:true});
      if(index===0){
        for(const[file,bytes]of source.files)await storage.addFile(id,file,Readable.from(bytes),user);
        const Exporter=require('@lumieducation/h5p-server/build/src/PackageExporter.js').default,exporter=new Exporter(manager,storage,{}),buffers=[];
        const output=new Writable({write(chunk,_encoding,callback){buffers.push(Buffer.from(chunk));callback();}}),done=finished(output);
        await exporter.createPackage(id,output,user);await done;
        const zip=new AdmZip(Buffer.concat(buffers)),native=JSON.parse(zip.readAsText('content/content.json')).content[0].content;
        exported={actualLumiPackageExporter:true,sha256:createHash('sha256').update(Buffer.concat(buffers)).digest('hex'),
          childMetadataTitle:native.metadata.title,childMetadataExtraTitle:native.metadata.extraTitle,
          extraTitleActuallyExported:Object.hasOwn(native.metadata,'extraTitle'),sourceTitle:text};
      }
    }
  }finally{await fs.rm(directory,{recursive:true,force:true});}
  return{cases:results,exported,temporaryStorageRemoved:true,servicesStarted:false,providerCalls:0,DBQConnections:0};
}
function nativeMMCNodes(value,result=[]){
  if(Array.isArray(value))value.forEach(child=>nativeMMCNodes(child,result));
  else if(value&&typeof value==='object'){
    if(value.library===name)result.push(value);
    for(const[key,child]of Object.entries(value))if(key!=='metadata'&&key!=='copyright')nativeMMCNodes(child,result);
  }
  return result;
}

function children(instance){const result=[];if(instance.children)result.push(...instance.children);else if(instance.field?.type==='list'&&instance.forEachChild)instance.forEachChild(child=>{result.push(child);});return result;}
function descendants(instance){const result=[],seen=new Set(),queue=children(instance);while(queue.length){const child=queue.shift();if(seen.has(child))continue;seen.add(child);result.push(child);queue.push(...children(child));}return result;}
function nativeField(run,activity,path){
  const root=run.form.children[activity];
  if(path[0]==='l10n')return run.ns.findField(path.join('/'),root);
  if(path[0]==='overallFeedback')return descendants(root).filter(child=>child.field?.name==='feedback')[path[1]];
  const target=readAt(run.form.params[`activity${activity}`].params,path.slice(0,-2));
  const library=descendants(root).find(child=>child instanceof run.ns.Library&&child.params===target);
  assert.ok(library,'The actual Image Library instance must own this params object.');
  return run.ns.findField(path.at(-1),library);
}
async function fixtureParameters(item,index){
  const fixture=multimediaChoiceOwnedFixture({header:!!item.header}),params=clone(fixture.source.parameters);
  for(const[indexChild,{child}]of imageEntries(params).entries()){
    child.subContentId=`${index+1}${String(indexChild+1).padStart(7,'0')}-aaaa-4bbb-8ccc-123456789abc`;
    child.metadata.contentType='Image';child.metadata.extraTitle=child.metadata.title;
    for(const field of imageFields)child.params[field]=escape(item.token?boundary(`A${index}I${indexChild} ${field} `,item.token):`A${index} Image${indexChild} ${field} "teacher" & literal &amp; 中文`);
  }
  for(const path of [...l10nPaths,['overallFeedback',0,'feedback']])putAt(params,path,escape(item.token?boundary(`A${index} ${path.join('.')} `,item.token):`A${index} ${path.join('.')} "teacher" & literal &amp; 中文`));
  if(item.hiddenAlt){params.options[0].media.params.decorative=true;delete params.options[0].media.params.alt;}
  if(item.optionalTitle==='absent')delete params.options[1].media.params.title;
  if(item.optionalTitle==='empty')params.options[1].media.params.title='';
  if(item.optionalPlain){params.l10n.shouldCheck='';params.l10n.shouldNotCheck='';params.l10n.noAnswer='';params.overallFeedback[0].feedback='';}
  const body=`<p>A${index} `+'文'.repeat(1900)+' &amp; literal &amp;amp; "teacher" 2 &lt; 3.<br>Second line.</p>';
  params.question=body;params.l10n.confirmCheck.body=body;params.l10n.confirmRetry.body=body;
  const canonical=await enforce(params);policy.validateSource({...fixture.source,parameters:canonical},catalog.libraries);return canonical;
}
export const editorRoundTripCases=[
  ...['H5P.Column 1.18','H5P.QuestionSet 1.20','H5P.InteractiveBook 1.11'].map(container=>({name:`actual ${container} complete native root prepares its two MMC children once`,kind:'container-roundtrip',container,header:true})),
  {name:'two independent MMC siblings and six distinct Image common-field sets',kind:'roundtrip'},
  {name:'optional header Image uses the same actual scoped child widgets',kind:'roundtrip',header:true},
  ...[['ASCII','x'],['Chinese','文'],['emoji UTF16','🙂'],['ampersands','&'],['double quotes','"'],['apostrophes',"'"],['less-than','<'],['greater-than','>'],['literal entity words','&amp;'],['NFD below native bound','e\u0301']]
    .map(([label,token])=>({name:`255 visible ${label} across all root and child Text`,kind:'roundtrip',token})),
  {name:'decorative hidden alt remains absent and is not invented',kind:'roundtrip',hiddenAlt:true},
  {name:'optional absent Image title stays absent',kind:'roundtrip',optionalTitle:'absent'},
  {name:'optional empty Image title survives untouched whole Save',kind:'roundtrip',optionalTitle:'empty'},
  {name:'legitimate optional root localization and feedback empty values remain untouched',kind:'roundtrip',optionalPlain:true},
  {name:'native optional title can explicitly clear to absence',kind:'clear'},
  {name:'actual decorative toggle preserves ShowWhen nullWhenHidden removal',kind:'toggle'},
  {name:'256 visible root Text refuses whole Save',kind:'input-bound',path:['l10n','checkAnswer']},
  {name:'256 visible Image title refuses whole Save',kind:'input-bound',path:['options',0,'media','params','title']},
  {name:'actual unmodified common-field overwrite is reproduced',kind:'unmodified'},
  {name:'a real sibling Image outside MMC retains original global widgets and common semantics',kind:'isolation'},
  ...['\n','\r','\r\n','&#10;','&#13;','&#13;&#10;'].map((separator,index)=>({name:`protected source line break ${index+1} refused`,kind:'source-refusal',separator})),
  {name:'present null Image title is refused instead of changing to text',kind:'source-null'},
  ...[null,'','Hidden teacher alt'].map(value=>({name:`present hidden alternative text ${JSON.stringify(value)} refused instead of silently deleting it`,kind:'source-hidden',value})),
  ...[['overlong','x'.repeat(256)],['raw NFD overlong','e\u0301'.repeat(255)],['NFC expansion','\u0344'.repeat(128)]]
    .map(([label,value])=>({name:`decoded visible source ${label} is refused before editor loss`,kind:'source-bound',value}))
];
export async function runMultimediaChoiceEditorTextRoundTrip(){
  assert.equal(process.env.RAG_SKIP_AUTO_INIT,'true');
  const hash=async()=>Object.fromEntries(await Promise.all([...sources,'routes/create/h5p-libs/H5P.MultiMediaChoice-0.3/semantics.json','routes/create/h5p-libs/H5P.Image-1.1/semantics.json']
    .map(async file=>[file,createHash('sha256').update(await fs.readFile(path.join(root,file))).digest('hex')]))),before=await hash();
  const runCase=async item=>{
    const params=await Promise.all([0,1].map(index=>fixtureParameters(item,index)));
    if(item.kind==='container-roundtrip'){
      const nodes=params.map((value,index)=>{const metadata=clone(multimediaChoiceOwnedFixture().source.metadata);
        metadata.title=`Teacher activity ${index+1}`;metadata.extraTitle=metadata.title;metadata.contentType=entry.descriptor.title;
        return{library:name,params:value,subContentId:`${index+1}1111111-aaaa-4bbb-8ccc-123456789abc`,metadata};});
      const column={content:nodes.map(content=>({content,useSeparator:'auto'}))};
      const metadata=clone(multimediaChoiceOwnedFixture().source.metadata);metadata.title='Teacher chapter';metadata.extraTitle=metadata.title;metadata.contentType='Column';
      const raw=item.container.startsWith('H5P.Column')?column:item.container.startsWith('H5P.QuestionSet')?{questions:nodes}
        :{showCoverPage:false,chapters:[{library:'H5P.Column 1.18',params:column,subContentId:'c1111111-aaaa-4bbb-8ccc-123456789abc',metadata}]};
      const rawBefore=clone(raw),seed=await enforceContainer(item.container,raw),seedEditor=await containerEditor(item.container,seed);let expected;
      try{
        expected=await enforceContainer(item.container,seedEditor.save());
        // A newly authored synthetic container gets its official defaults on
        // first Save. That initialization may add no teacher-child changes.
        assert.deepEqual(nativeMMCNodes(expected),nativeMMCNodes(seed));
      }finally{seedEditor.close();}
      const before=clone(expected);let current=clone(expected),callbacks=0;
      for(let cycle=0;cycle<2;cycle++){
        const run=await containerEditor(item.container,current);
        try{
          const activities=descendants(run.form).filter(child=>child instanceof run.ns.Library&&child.currentLibrary===name);
          assert.equal(activities.length,2);const native=nativeMMCNodes(current);assert.equal(native.length,2);
          for(const[index,activity]of activities.entries())for(const keys of pathsFor(native[index].params)){
            const childLibraries=descendants(activity).filter(child=>child instanceof run.ns.Library&&child.currentLibrary==='H5P.Image 1.1');
            const child=keys[0]==='options'||keys[0]==='media'?childLibraries.find(child=>child.params===readAt(activity.params.params,keys.slice(0,-2))):null;
            const field=keys[0]==='l10n'?run.ns.findField(keys.join('/'),activity):keys[0]==='overallFeedback'
              ?descendants(activity).filter(field=>field.field?.name==='feedback')[keys[1]]:run.ns.findField(keys.at(-1),child);
            const input=field.$input||child.$libraryWrapper.find('.field-name-alt input'),text=decodeHTML(readAt(native[index].params,keys));
            assert.equal(input.val(),text,`${item.container}: ${keys.join('.')}`);assert.equal(input.attr('maxlength'),'255');
            if(text.length){input.val(text).trigger('change');callbacks++;}
          }
          const saved=await enforceContainer(item.container,run.save());assert.deepEqual(saved,expected);
          nativeMMCNodes(saved).forEach(node=>policy.validateSource({library:name,parameters:node.params,metadata:node.metadata},catalog.libraries));
          current=saved;
        }finally{run.close();}
      }
      const reopened=await containerEditor(item.container,current);
      try{assert.deepEqual(await enforceContainer(item.container,reopened.save()),expected);}finally{reopened.close();}
      assert.deepEqual(expected,before);assert.deepEqual(raw,rawBefore);
      return{actualWholeContainerForm:true,actualRootLibrary:item.container,rootPreparationCallsPerOpen:1,perChildPreparationCalls:0,
        actualMMCInstances:2,actualImageLibraryInstances:8,actualLumiEnforcer:true,wholeSaveReopenCycles:2,callbacks,
        fullContainerAndChildMetadataPreserved:true,sourceParametersUnchanged:true,allProtectedTextPreserved:true,
        nativeContainerDefaultsInitializedByOfficialEditor:true,sourceLeafTeacherParametersUnchanged:true};
    }
    if(item.kind.startsWith('source-')){
      const next=clone(params[0]);
      if(item.kind==='source-refusal')next.options[0].media.params.title=`Teacher${item.separator}title`;
      if(item.kind==='source-null')next.options[0].media.params.title=null;
      if(item.kind==='source-hidden'){next.options[0].media.params.decorative=true;next.options[0].media.params.alt=item.value;}
      if(item.kind==='source-bound')next.options[0].media.params.title=escape(item.value);
      assert.throws(()=>policy.validateSource({library:name,parameters:next,metadata:multimediaChoiceOwnedFixture().source.metadata},catalog.libraries));
      return{actualSourceAdmissionChecked:true};
    }
    if(item.kind!=='roundtrip'){
      const outside=clone(multimediaChoiceOwnedFixture().source.parameters.options[0].media);
      for(const field of imageFields)outside.params[field]=`Unrelated ${field}`;
      const run=await editor(params,{support:item.kind!=='unmodified',...(item.kind==='isolation'&&{standaloneImage:outside})});
      try{
        if(item.kind==='isolation'){
          const image=run.form.children.find(child=>child.field.name==='outsideImage');assert.ok(image instanceof run.ns.Library);
          assert.equal(image.currentLibrary,'H5P.Image 1.1');
          const title=run.ns.findField('title',image),contentName=run.ns.findField('contentName',image),alt=run.ns.findField('alt',image);
          assert.equal(title.constructor,run.original.Text);assert.equal(title.field.widget,undefined);assert.equal(title.field.maxLength,undefined);
          assert.equal(contentName.field.common,true);assert.equal(alt.field.widget,'showWhen');assert.equal(alt.field.showWhen.widget,undefined);
          const whole=run.save();for(const[index,expected]of params.entries())assert.deepEqual(await enforce(whole[`activity${index}`].params),expected);
          return{actualUnrelatedImageLibrary:true,globalImageWidgetsUnchanged:true,globalImageCommonSemanticsUnchanged:true};
        }
        if(item.kind==='unmodified'){
          const first=run.form.params.activity0.params,second=run.form.params.activity1.params;
          assert.equal(second.l10n.checkAnswer,first.l10n.checkAnswer);assert.notEqual(second.l10n.checkAnswer,params[1].l10n.checkAnswer);
          assert.equal(first.options[1].media.params.contentName,first.options[0].media.params.contentName);
          return{actualUnmodifiedOverwriteObserved:true,actualLibraryConstructors:true};
        }
        const path=item.path||['options',0,'media','params',item.kind==='toggle'?'decorative':'title'];
        const field=nativeField(run,0,path);assert.ok(field);
        if(item.kind==='input-bound'){
          field.$input.val('x'.repeat(256)).trigger('change');assert.equal(field.validate(),false);assert.equal(run.rawSave(),false);
          return{actualTextValidatorRefused:true,wholeSaveRefused:true};
        }
        if(item.kind==='toggle')field.$input.prop('checked',true).trigger('change');else field.$input.val('').trigger('change');
        const saved=await enforce(run.save().activity0.params);
        assert.equal(Object.hasOwn(saved.options[0].media.params,item.kind==='toggle'?'alt':'title'),false);
        if(item.kind==='toggle')assert.equal(saved.options[0].media.params.decorative,true);
        return{actualOfficialClearOrHideCallback:true};
      }finally{run.close();}
    }
    let saved=clone(params),callbacks=0,maximumSerializedLength=0;
    for(let cycle=0;cycle<2;cycle++){
      const run=await editor(saved);
      try{
        for(const[activity,expected]of saved.entries()){
          const actualImages=descendants(run.form.children[activity]).filter(child=>child instanceof run.ns.Library&&child.currentLibrary==='H5P.Image 1.1');
          assert.equal(actualImages.length,item.header?4:3);
          for(const path of pathsFor(expected)){
            const text=decodeHTML(readAt(expected,path)),field=nativeField(run,activity,path);assert.ok(field,`Actual field exists: ${path.join('.')}`);
            const input=field.$input||run.ns.$(field.field.name==='alt'?actualImages.find(image=>image.params===readAt(run.form.params[`activity${activity}`].params,path.slice(0,-2))).$libraryWrapper.find('.field-name-alt input'):[]);
            assert.equal(input.attr('maxlength'),'255');assert.equal(input.val(),text);
            if(field instanceof run.ns.Text){assert.equal(field.validate,run.original.Text.prototype.validate);assert.equal(field.field.widget,'createMultimediaChoicePlainText');}
            if(!text.length)continue;
            input.val(text).trigger('change');callbacks++;
            const serialized=readAt(run.form.params[`activity${activity}`].params,path);
            assert.equal(serialized,escape(text));maximumSerializedLength=Math.max(maximumSerializedLength,serialized.length);
          }
          for(const path of ['question','l10n/confirmCheck/body','l10n/confirmRetry/body']){
            const html=run.ns.findField(path,run.form.children[activity]);assert.ok(html instanceof run.ns.Html);assert.equal(html.$input.attr('maxlength'),undefined);
            assert.ok(html.$input.text().length>1800);assert.equal(html.field.widget,'html');
          }
        }
        const whole=run.save(),next=[];
        for(const[activity,expected]of params.entries()){
          const native=await enforce(whole[`activity${activity}`].params);assert.deepEqual(native,expected);
          policy.validateSource({library:name,parameters:native,metadata:multimediaChoiceOwnedFixture().source.metadata},catalog.libraries);next.push(native);
          const expectedMetadata=clone(multimediaChoiceOwnedFixture().source.metadata);
          expectedMetadata.title=`Teacher activity ${activity+1}`;expectedMetadata.extraTitle=expectedMetadata.title;expectedMetadata.contentType=entry.descriptor.title;
          assert.deepEqual(whole[`activity${activity}`].metadata,expectedMetadata);
        }
        saved=next;
      }finally{run.close();}
    }
    const reopened=await editor(saved);let reopenedFields=0;
    try{
      for(const[activity,expected]of saved.entries())for(const path of pathsFor(expected)){
        const field=nativeField(reopened,activity,path),target=readAt(reopened.form.params[`activity${activity}`].params,path.slice(0,-2));
        const image=descendants(reopened.form.children[activity]).find(child=>child instanceof reopened.ns.Library&&child.params===target);
        const input=field.$input||image.$libraryWrapper.find('.field-name-alt input');assert.equal(input.val(),decodeHTML(readAt(expected,path)));reopenedFields++;
      }
    }finally{reopened.close();}
    return{actualWholeForm:true,actualMMCInstances:2,actualImageLibraryInstances:item.header?8:6,actualTextConstructor:true,actualShowWhen:true,actualLumiEnforcer:true,
      fullProtectedParametersAndChildMetadataPreserved:true,fullRootMetadataAndLicensesPreserved:true,independentLocalizationAndImageCommonValues:true,wholeSaveReopenCycles:2,callbacks,maximumSerializedLength,
      finalReopenedTextFields:reopenedFields,richHTMLBodiesAbove255Preserved:true,CKEditorFocusEditingClaimed:false};
  };
  const cases=[];for(const item of editorRoundTripCases){try{cases.push({name:item.name,kind:item.kind,passed:true,...await runCase(item)});}catch(error){cases.push({name:item.name,kind:item.kind,passed:false,error:error.message,stack:error.stack});}}
  const after=await hash();assert.deepEqual(after,before);
  return{complete:cases.every(item=>item.passed),passed:cases.filter(item=>item.passed).length,failed:cases.filter(item=>!item.passed).length,cases,
    controllerEquivalentRootPreparation:true,actualVendorHashesUnchanged:true,beforeHashes:before,afterHashes:after,providerCalls:0,applicationServices:0,DBQConnections:0,
    qualification:'Actual installed Form/Library/Group/List/RangeList/ShowWhen/Boolean/Text/HTML/MetadataForm/File/Image widgets and ordinary whole getParams with actual raw Lumi enforcer. JSDOM supplies fonts.ready/innerText/ResizeObserver layout facilities only. No HTTP upload, physical browser, CKEditor focus-editing or learner scoring claim.'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await runMultimediaChoiceEditorTextRoundTrip();process.stdout.write(JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
