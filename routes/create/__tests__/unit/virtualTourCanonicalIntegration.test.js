import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {afterEach,expect,jest,test} from '@jest/globals';
import AdmZip from 'adm-zip';
import {H5PConfig} from '@lumieducation/h5p-server';
import {H5P_CORE_API} from '../../config/h5pRuntime.js';
import {VirtualTourOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import {VIRTUAL_TOUR_TYPE as type,VIRTUAL_TOUR_DEFINITION,virtualTourDraftSchema} from '../../services/virtualTourActivityContracts.js';
import {virtualTourOwnedFixture} from '../fixtures/virtualTourOwnedFixture.js';

const owner='11'.repeat(12),quizId='22'.repeat(12),versionId='33'.repeat(12),clone=structuredClone;
const fixture=virtualTourOwnedFixture({actions:'all',audio:true}),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const mime=name=>name.endsWith('.png')?'image/png':name.endsWith('.wav')?'audio/wav':name.endsWith('.mp4')?'video/mp4':name.endsWith('.webm')?'video/webm':'text/vtt';
const version=(owned=fixture)=>({id:versionId,library:owned.source.library,digest:'a'.repeat(64),parameters:clone(owned.source.parameters),metadata:clone(owned.source.metadata),files:new Map(owned.files),
  assets:[...owned.files].map(([name,bytes])=>({path:name,mime:mime(name),bytes:bytes.length,sha256:sha(bytes)}))});
// Private version lookup is the only simulated transport. Native schemas,
// conversion, WeakMap sealing, preview, archive writer and SDK validator are real.
const actualStore=await import('../../services/h5pMediaVersionService.js');
const resolve=jest.fn(async()=>version());
jest.unstable_mockModule('../../services/h5pMediaVersionService.js',()=>({...actualStore,resolveMediaActivityVersion:resolve,resolveMediaTemplate:resolve}));
const {default:Question}=await import('../../models/Question.js');
const {default:Quiz}=await import('../../models/Quiz.js');
const {QUESTION_TYPES}=await import('../../config/constants.js');
const {getH5PTypeAdapter,listH5PTypeAdapters,getH5PTypesForContainer}=await import('../../config/h5pTypeAdapterRegistry.js');
const {getQuestionTypeAvailability}=await import('../../utils/questionTypeAvailability.js');
const {getStudioCatalog}=await import('../../services/h5pStudioCatalog.js');
const {questionAuthoringStrategies}=await import('../../services/questionAuthoringStrategies.js');
const {authoringActivityCapabilities}=await import('../../services/authoring/authoringActivityCapabilities.js');
const {materializeMediaQuestions}=await import('../../services/h5pMediaMaterialization.js');
const {convertVirtualTourToH5P}=await import('../../services/h5pTypeAdapters/virtualTourAdapter.js');
const {buildNativeH5PDocument,createH5PPackage}=await import('../../services/h5pExportService.js');
const {renderNativeH5PPreview,renderMixedActivityPreview}=await import('../../services/h5pNativePreviewService.js');
const {validateStudioMediaTemplate}=await import('../../services/h5pStudioSemantics.js');
const {assertOwnedMediaContainer,normalizeOwnedMediaBinding,validateOwnedMediaPlanBindings}=await import('../../services/memoryGameGuards.js');
const {OWNED_MEDIA_ACTIVITY_TYPES,isUngradedOwnedMediaActivityType,normalizeOwnedMediaActivityContent}=await import('../../services/ownedMediaActivityContracts.js');
const {blueprintTypeConstraints}=await import('../../services/blueprintTypeConstraints.js');
const question=()=>({_id:'44'.repeat(12),quiz:quizId,createdBy:owner,type,difficulty:'easy',questionText:'Read the existing teacher scene topics using selected course facts.',content:{nativeActivityVersionId:versionId},correctAnswer:null});
const object=()=>({_id:quizId,createdBy:owner,name:'CREATE outer learning object label',questions:[question()],settings:{deliveryTarget:'h5p-package',targetFormat:'standalone'}});
const directories=[];
afterEach(async()=>{resolve.mockImplementation(async()=>version());for(const directory of directories.splice(0))await fs.rm(directory,{recursive:true,force:true});});

// Follow real semantic file fields, not arbitrary path-looking keys. Metadata
// and attribution objects are deliberately outside this expected rewrite.
function expectedMappedParameters(parameters){
  const result=clone(parameters),libraries=getStudioCatalog().libraries,visitedFiles=new WeakSet();
  function walk(field,value,root=false){if(value==null)return;
    if(['image','audio','video','file'].includes(field.type)){for(const file of Array.isArray(value)?value:[value]){if(visitedFiles.has(file))continue;visitedFiles.add(file);file.path=`media/${versionId}/${file.path}`;}return;}
    if(field.type==='group'){if(!root&&field.fields?.length===1&&!field.isSubContent)walk(field.fields[0],value);else for(const child of field.fields||[])walk(child,value[child.name]);}
    else if(field.type==='list'&&Array.isArray(value))for(const item of value)walk(field.field,item);
    else if(field.type==='library')walk({type:'group',fields:libraries.get(value.library).semantics},value.params,true);
  }
  walk({type:'group',fields:libraries.get(VIRTUAL_TOUR_DEFINITION.library).semantics},result,true);return result;
}

test('canonical48 identity is exact healthy owned-template SUPPORT/ungraded with null authored key',()=>{
  expect(QUESTION_TYPES.VIRTUAL_TOUR).toBe(type);expect(listH5PTypeAdapters({aiEnabled:true})).toHaveLength(52);
  expect(getH5PTypeAdapter(type)).toMatchObject({mainLibrary:'H5P.ThreeImage 0.5',label:'Virtual Tour (360)',purpose:'support',graded:false,requiresNativeTemplate:true,dependencies:['H5P.ThreeImage'],containers:['standalone','mixed-activity']});
  expect(OWNED_MEDIA_ACTIVITY_TYPES).toHaveLength(14);expect(OWNED_MEDIA_ACTIVITY_TYPES.at(-1)).toBe(type);expect(isUngradedOwnedMediaActivityType(type)).toBe(true);
  expect(getQuestionTypeAvailability(type)).toEqual({available:true});expect(getStudioCatalog().libraries.get(VIRTUAL_TOUR_DEFINITION.library).descriptor.patchVersion).toBe(8);
  expect(getStudioCatalog().types.find(item=>item.library===VIRTUAL_TOUR_DEFINITION.library)).toMatchObject({mode:'template',category:'Media activities'});
  expect(questionAuthoringStrategies.resolve(type).id).toBe('virtual-tour-owned-reading-template-v1');
});
test.each(['standalone','mixed-activity'])('only explicit owned binding permits%s and automatic plans cannot invent the pin',async container=>{
  expect(getH5PTypesForContainer(container)).toContain(type);expect(()=>assertOwnedMediaContainer(type,container)).not.toThrow();
  expect(authoringActivityCapabilities.resolve({questionType:type,container})).toMatchObject({available:true,needsTemplate:true,mode:'template'});
  const plan={type,learningObjective:null,customPrompt:'Revise the existing scene reading.',count:1,nativeTemplateVersionId:versionId};
  expect(await validateOwnedMediaPlanBindings([plan],{owner,quizId,container,resolveTemplate:resolve})).toEqual([plan]);
  expect(resolve).toHaveBeenCalledWith(versionId,{owner,quizId});
  expect(()=>blueprintTypeConstraints({targetFormat:container,approach:'support',allowedTypes:[type],customRules:true})).toThrow('no compatible activity');
});
test.each(['column','interactive-book','question-set'])('unsupported%s rejects binding before version reads and actual export',async container=>{
  resolve.mockClear();expect(()=>assertOwnedMediaContainer(type,container)).toThrow();
  await expect(validateOwnedMediaPlanBindings([{type,nativeTemplateVersionId:versionId}],{owner,quizId,container,resolveTemplate:resolve})).rejects.toThrow('delivery format');expect(resolve).not.toHaveBeenCalled();
  await expect(buildNativeH5PDocument(object(),{containerMode:container})).rejects.toThrow();
});
const parentLibraries=['H5P.Column 1.18','H5P.Column 1.20','H5P.InteractiveBook 1.11','H5P.InteractiveBook 1.13','H5P.QuestionSet 1.20','H5P.QuestionSet 1.21','H5P.CoursePresentation 1.26','H5P.CoursePresentation 1.27'];
const libraryOptions=fields=>fields.flatMap(field=>[...(field.type==='library'?field.options||[]:[]),...libraryOptions(field.fields||[]),...(field.field?libraryOptions([field.field]):[])]);
test.each(parentLibraries)('actual installed%s allowlists exclude ThreeImage without pretending an H5P parent is Mixed',parent=>{
  const libraries=getStudioCatalog().libraries,options=libraryOptions(libraries.get(parent).semantics);expect(options).not.toContain(VIRTUAL_TOUR_DEFINITION.library);
  if(parent.startsWith('H5P.InteractiveBook')){const column=parent.endsWith('1.11')?'H5P.Column 1.18':'H5P.Column 1.20';expect(options).toContain(column);expect(libraryOptions(libraries.get(column).semantics)).not.toContain(VIRTUAL_TOUR_DEFINITION.library);}
});
test.each(['threeImage','scenes','sceneId','sceneType','scenename','scenedescription','startSceneId','scenesrc','interactions','interactionpos','cameraStartPosition','showBackButton','action','nextSceneId','labelText','questions','answers','correctAnswer','feedback','audio','video','metadata','copyright','parameters','textPatches'])(
  'Blueprint cannot grant native%s authority',field=>expect(()=>normalizeOwnedMediaBinding({type,nativeTemplateVersionId:versionId,[field]:[]})).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400})));
test('actual Mongoose Question/Blueprint roundtrips retain reference-only content, null LO custom instructions and complete evidence/usage',async()=>{
  const source={materialId:versionId,materialName:'Scenes.pdf',sourceFile:'Scenes.pdf',chunkIndex:2,pageNumber:2,pageStart:2,pageEnd:2,excerpt:'Selected course scene terminology.',relevanceScore:0.91,section:'Scene reading',sectionId:'scene-reading'};
  const usage={promptTokens:100,completionTokens:20,totalTokens:120,cachedTokens:3,cacheWriteTokens:1,reasoningTokens:2};
  const q=new Question({...question(),generationMetadata:{nativeTemplateVersionId:versionId,sourceReferences:[source],usage}});await q.validate();const restored=Question.hydrate(q.toObject());await restored.validate();
  expect(restored.toJSON()).toMatchObject({type,content:{nativeActivityVersionId:versionId},correctAnswer:null,generationMetadata:{usage,sourceReferences:[{...source,materialId:expect.anything()}]}});
  const quiz=new Quiz({name:'Tour reading',folder:quizId,createdBy:owner,settings:{deliveryTarget:'h5p-package',targetFormat:'standalone',planItems:[{type,learningObjective:null,customPrompt:'Use selected course reading.',useCustomPromptOnly:true,count:1,nativeTemplateVersionId:versionId}]}});
  expect(quiz.settings.planItems[0]).toMatchObject({type,learningObjective:null,customPrompt:'Use selected course reading.',useCustomPromptOnly:true,nativeTemplateVersionId:versionId});
  expect(()=>normalizeOwnedMediaActivityContent(type,{nativeActivityVersionId:versionId,parameters:fixture.source.parameters})).toThrow();
  expect(()=>normalizeOwnedMediaBinding({type,nativeTemplateVersionId:versionId,content:{nativeActivityVersionId:versionId}})).toThrow();
});
test.each([undefined,'H5P.ThreeImage 0.6','H5P.ThreeImage 0.5.8','H5P.MultiMediaChoice 0.3'])('missing or wrong exact saved library%j cannot validate/publish',async library=>{
  resolve.mockResolvedValue({...version(),library});await expect(new Question(question()).validate()).rejects.toThrow();await expect(materializeMediaQuestions(object())).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});
});
test('native manual validation keeps historical text/list capacity separate from new AI source admission',()=>{
  const parameters=clone(fixture.source.parameters);parameters.threeImage.scenes[0].scenedescription='<p>'+'x'.repeat(51000)+'</p>';
  expect(validateStudioMediaTemplate(VIRTUAL_TOUR_DEFINITION.library,parameters,getStudioCatalog())).toBe(parameters);
  expect(()=>policy.validateSource({...fixture.source,parameters},getStudioCatalog().libraries)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT'}));
  expect(parameters.threeImage.scenes[0].scenedescription).toHaveLength(51007);
});
test('normal strategy consumes every trusted opaque reading slot without native parameters or a fabricated answer key',()=>{
  const template={...clone(fixture.source),slots:policy.extractSlots(fixture.source.parameters)},strategy=questionAuthoringStrategies.resolve(type);
  const draft={questionText:'Read the existing teacher tour using selected course terminology.',explanation:'The source supplies reading facts and the teacher retains routes, media and child questions.',content:{textPatches:template.slots.map(slot=>({slotId:slot.id,text:slot.text}))}};
  expect(strategy.prompt({template})).toContain('FULL OUTER RESPONSE JSON SCHEMA');expect(virtualTourDraftSchema({slots:template.slots}).properties.content).toBeDefined();
  expect(strategy.validateNormalize({responseContent:JSON.stringify(draft),template})).toEqual({...draft,correctAnswer:null});
  expect(()=>strategy.validateNormalize({responseContent:JSON.stringify({...draft,correctAnswer:'New child key'}),template})).toThrow();
  expect(()=>strategy.validateNormalize({responseContent:JSON.stringify({...draft,content:{...draft.content,threeImage:{}}}),template})).toThrow();
});

test.each([true,false])('actual all7 selected-child normal ZIP passes strict SDK validation with exact teacher media/meta;alias=%s',async alias=>{
  const saved=version();if(!alias)delete saved.metadata.extraTitle;else{saved.metadata.language='ja';saved.metadata.defaultLanguage='fr';}
  // Opaque paths are legitimate teacher data even when equal to an image path.
  saved.metadata.path='images/teacher-scene-1.png';saved.parameters.threeImage.scenes[1].scenesrc.copyright.path='images/teacher-scene-1.png';
  saved.parameters.threeImage.scenes[0].interactions.find(item=>item.action.library==='H5P.AdvancedText 1.1').action.metadata.path='images/teacher-scene-1.png';
  resolve.mockResolvedValue(saved);expect(()=>convertVirtualTourToH5P({...question(),nativeParams:saved.parameters})).toThrow(expect.objectContaining({code:'H5P_MEDIA_NOT_MATERIALIZED'}));
  const sealed=await materializeMediaQuestions(object()),runnable=convertVirtualTourToH5P(sealed.quiz.questions[0]);expect(runnable.metadata).toEqual(saved.metadata);
  expect(()=>convertVirtualTourToH5P({...sealed.quiz.questions[0]})).toThrow();
  const document=await buildNativeH5PDocument(object(),{containerMode:'standalone'});expect(document.library).toBe(saved.library);expect(document.parameters).toEqual(expectedMappedParameters(saved.parameters));
  expect(document.metadata.title).toBe(saved.metadata.title);expect(document.metadata.title).not.toBe(object().name);expect(Object.hasOwn(document.metadata,'extraTitle')).toBe(alias);
  const structural=new Set(['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies']);
  expect(Object.fromEntries(Object.entries(document.metadata).filter(([key])=>!structural.has(key)))).toEqual(Object.fromEntries(Object.entries(saved.metadata).filter(([key])=>!structural.has(key))));
  if(alias){expect(document.metadata.language).toBe('ja');expect(document.metadata.defaultLanguage).toBe('fr');}else expect(document.metadata).not.toHaveProperty('defaultLanguage');
  const allLibs=[...document.packaging.allLibs.values()],selected=[...new Set(saved.parameters.threeImage.scenes.flatMap(scene=>scene.interactions.map(item=>item.action.library)))];
  for(const library of selected){const[machineName,minor]=library.split(' '),[majorVersion,minorVersion]=minor.split('.').map(Number);expect(allLibs).toEqual(expect.arrayContaining([expect.objectContaining({machineName,majorVersion,minorVersion})]));expect(document.metadata.preloadedDependencies).toContainEqual({machineName,majorVersion,minorVersion});}
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'virtual-tour-normal-package-'));directories.push(directory);const filename=path.join(directory,'tour.h5p');await createH5PPackage(object(),filename,{document});const zip=new AdmZip(await fs.readFile(filename));
  expect(JSON.parse(zip.readAsText('H5P.ThreeImage-0.5/library.json')).patchVersion).toBe(8);expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);expect(JSON.parse(zip.readAsText('h5p.json'))).toEqual(document.metadata);
  for(const lib of allLibs){const descriptor=JSON.parse(zip.readAsText(`${lib.dirName}/library.json`));for(const asset of [...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])])expect(zip.readFile(`${lib.dirName}/${asset.path}`)).toEqual(await fs.readFile(path.join(document.packaging.libraryPath,lib.dirName,asset.path)));}
  for(const[name,bytes]of saved.files)expect(zip.readFile(`content/media/${versionId}/${name}`)).toEqual(bytes);
  const extracted=path.join(directory,'validate');zip.extractAllTo(extracted,true);const PackageValidator=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/PackageValidator.js').default,config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};
  await expect(new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(extracted,true,true,false)).resolves.toBe(true);
});
test('selected action dependency seeding does not import unselected Video/Summary/SCS from opaque metadata or latest registry',async()=>{
  const saved=version(virtualTourOwnedFixture({actions:'reading',audio:false}));saved.metadata.library='H5P.Video 1.6';resolve.mockResolvedValue(saved);
  const document=await buildNativeH5PDocument(object(),{containerMode:'standalone'}),names=[...document.packaging.allLibs.values()].map(lib=>lib.machineName);
  expect(names).toContain('H5P.AdvancedText');expect(names).toContain('H5P.GoToScene');for(const library of ['H5P.Video','H5P.Summary','H5P.SingleChoiceSet'])expect(names).not.toContain(library);
});

test('actual generated preview bridge suppresses Summary/SCS child grades while retaining root tour/media identity',async()=>{
  const document=await buildNativeH5PDocument(object(),{containerMode:'standalone'}),html=await renderNativeH5PPreview(document,{contentId:'owned-tour-preview',xapiBridge:{questionId:question()._id}});
  expect(html).toContain('H5P.ThreeImage-0.5/dist/h5p-three-image.js');expect(html).toContain('H5P.SingleChoiceSet-1.11');expect(html).toContain('H5P.Summary-1.10');expect(html).toContain('"ungradedActivity":true');
  const callbacks=[],postMessage=jest.fn(),nativeDocument={createElement:()=>({}),getElementById:()=>null};
  const H5P={jQuery:()=>({ready:fn=>fn()}),init(){},newRunnable:()=>({}),instances:[],externalDispatcher:{on:(name,fn)=>{if(name==='xAPI')callbacks.push(fn);}}};
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];vm.runInNewContext(script,{H5P,document:nativeDocument,window:{parent:{postMessage},setTimeout(){}}});
  expect(callbacks).toHaveLength(1);
  for(const verb of ['answered','completed'])callbacks[0]({data:{statement:{verb:{id:`http://adlnet.gov/expapi/verbs/${verb}`},object:{definition:{extensions:{'http://h5p.org/x-api/h5p-subContentId':'teacher-child'}}},result:{score:{raw:1,max:1}}}}});
  expect(postMessage).not.toHaveBeenCalled();
});
test('real Mixed shell excludes an ungraded tour and rejects foreign-window score messages without losing a genuine scored companion',()=>{
  const html=renderMixedActivityPreview({items:[{title:'Teacher tour',url:'/tour',scored:false},{title:'Memory companion',url:'/memory',scored:true}],scoreEndpoint:'/score'});expect(html).toContain('data-scored="false"');expect(html).toContain('sandbox="allow-scripts"');expect(html).not.toContain('allow-same-origin');
  const frames=[false,true].map((scored,index)=>({dataset:{scored:String(scored),src:`/item-${index}`},contentWindow:{},addEventListener(){},closest:()=>({dataset:{}})}));let listener;const fetch=jest.fn();
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{querySelectorAll:()=>frames,body:{scrollHeight:260},documentElement:{scrollHeight:260}},window:{parent:{postMessage(){}},addEventListener:(name,fn)=>{if(name==='message')listener=fn;},setInterval:()=>1},fetch});
  const message=(source,raw,max)=>listener({source,data:{type:'tlef:h5p-xapi',questionId:'untrusted-authored-id',statement:{verb:{id:'http://adlnet.gov/expapi/verbs/answered'},result:{score:{raw,max}}}}});
  message(frames[0].contentWindow,99,100);message({},99,100);expect(fetch).not.toHaveBeenCalled();message(frames[1].contentWindow,1,1);expect(fetch).toHaveBeenCalledTimes(1);expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({score:1,maxScore:1});
  // Transport fixture events test the bridge only; they do not fabricate a
  // ThreeImage/native scoring API or replace real Chrome child-practice proof.
});
