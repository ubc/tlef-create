import {expect,jest,test,afterEach} from '@jest/globals';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';import AdmZip from 'adm-zip';
import {createRequire} from 'node:module';
import {H5PConfig} from '@lumieducation/h5p-server';
import {H5P_CORE_API} from '../../config/h5pRuntime.js';
import {audioDictationOwnedFixture} from '../fixtures/audioDictationOwnedFixture.js';
const owner='111111111111111111111111',quizId='222222222222222222222222',versionId='333333333333333333333333';
const fixture=audioDictationOwnedFixture(),clone=structuredClone;
const version=()=>({id:versionId,library:fixture.source.library,digest:'a'.repeat(64),parameters:clone(fixture.source.parameters),metadata:clone(fixture.source.metadata),files:new Map(fixture.files),assets:[...fixture.files].map(([name,b])=>({path:name,mime:'audio/wav',bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')}))});
const actualStore=await import('../../services/h5pMediaVersionService.js'),resolve=jest.fn(async()=>version());
jest.unstable_mockModule('../../services/h5pMediaVersionService.js',()=>({...actualStore,resolveMediaActivityVersion:resolve,resolveMediaTemplate:resolve}));
const{default:Question}=await import('../../models/Question.js');const{default:Quiz}=await import('../../models/Quiz.js');
const{QUESTION_TYPES}=await import('../../config/constants.js');const{default:registry}=await import('../../config/h5pLibraryRegistry.js');
const{getH5PTypeAdapter,isH5PTypeAllowedInContainer,listH5PTypeAdapters}=await import('../../config/h5pTypeAdapterRegistry.js');
const{getQuestionTypeAvailability}=await import('../../utils/questionTypeAvailability.js');
const{questionAuthoringStrategies}=await import('../../services/questionAuthoringStrategies.js');
const{materializeMediaQuestions}=await import('../../services/h5pMediaMaterialization.js');
const{convertAudioDictationToH5P}=await import('../../services/h5pTypeAdapters/audioDictationAdapter.js');
const{buildNativeH5PDocument,createH5PPackage}=await import('../../services/h5pExportService.js');
const{assertOwnedMediaContainer}=await import('../../services/memoryGameGuards.js');
const question=()=>({_id:'444444444444444444444444',quiz:quizId,createdBy:owner,type:'audio-dictation',difficulty:'easy',questionText:'Listen to the existing teacher recordings.',content:{nativeActivityVersionId:versionId},correctAnswer:null});
const object=()=>({_id:quizId,createdBy:owner,name:'Learning Object title',questions:[question()],settings:{deliveryTarget:'h5p-package',targetFormat:'standalone'}});
const dirs=[];afterEach(async()=>{resolve.mockImplementation(async()=>version());await Promise.all(dirs.splice(0).map(p=>fs.rm(p,{recursive:true,force:true})));});
test('canonical new identity pins healthy1.3 without changing hidden legacy1.4',()=>{
 expect(QUESTION_TYPES.AUDIO_DICTATION).toBe('audio-dictation');expect(listH5PTypeAdapters({aiEnabled:true})).toHaveLength(52);
 expect(getH5PTypeAdapter('audio-dictation')).toMatchObject({mainLibrary:'H5P.Dictation 1.3',purpose:'assess',graded:true,requiresNativeTemplate:true,containers:['standalone','mixed-activity']});
 expect(getH5PTypeAdapter('dictation')).toMatchObject({mainLibrary:'H5P.Dictation 1.4',aiEnabled:false});expect(registry['H5P.Dictation'].minorVersion).toBe(4);
 expect(getQuestionTypeAvailability('audio-dictation')).toEqual({available:true});expect(questionAuthoringStrategies.resolve('audio-dictation').id).toBe('audio-dictation-owned-task-template-v1');
});
test.each(['column','interactive-book','question-set'])('unsupported %s refuses actual export and admission',async container=>{
 expect(isH5PTypeAllowedInContainer('audio-dictation',container)).toBe(false);expect(()=>assertOwnedMediaContainer('audio-dictation',container)).toThrow();
 await expect(buildNativeH5PDocument(object(),{containerMode:container})).rejects.toThrow();
});
test('actual Question roundtrip stores only reference/nullkey plus full source and six usage counts',async()=>{
 const source={materialId:versionId,materialName:'Teacher.pdf',sourceFile:'Teacher.pdf',chunkIndex:2,pageNumber:2,pageStart:2,pageEnd:2,excerpt:'Source listening instructions.',relevanceScore:0.92,section:'Listening',sectionId:'listening'};
 const usage={promptTokens:100,completionTokens:20,totalTokens:120,cachedTokens:3,cacheWriteTokens:1,reasoningTokens:2};
 const q=new Question({...question(),generationMetadata:{nativeTemplateVersionId:versionId,sourceReferences:[source],usage}});await q.validate();const restored=Question.hydrate(q.toObject());await restored.validate();
 expect(restored.toJSON()).toMatchObject({content:{nativeActivityVersionId:versionId},correctAnswer:null,generationMetadata:{usage,sourceReferences:[{...source,materialId:expect.anything()}]}});
 const quiz=new Quiz({name:'Listening',folder:quizId,createdBy:owner,settings:{deliveryTarget:'h5p-package',targetFormat:'standalone',planItems:[{type:'audio-dictation',learningObjective:null,customPrompt:'Use selected source instructions.',useCustomPromptOnly:true,count:1,nativeTemplateVersionId:versionId}]}});
 expect(quiz.settings.planItems[0].nativeTemplateVersionId).toBe(versionId);
});
test.each([undefined,'H5P.Dictation 1.4','H5P.MemoryGame 1.3','H5P.Dictation 1.3.9'])('wrong or missing exact resolved library %j is denied',async library=>{
 resolve.mockResolvedValue({...version(),library});await expect(new Question(question()).validate()).rejects.toThrow();await expect(materializeMediaQuestions(object())).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});
});
test('WeakMap authority cannot be manufactured from model params and complete actual ZIP carries healthy library/audio bytes/full teacher metadata',async()=>{
 expect(()=>convertAudioDictationToH5P({...question(),nativeParams:fixture.source.parameters})).toThrow(expect.objectContaining({code:'H5P_MEDIA_NOT_MATERIALIZED'}));
 const material=await materializeMediaQuestions(object()),r=convertAudioDictationToH5P(material.quiz.questions[0]);expect(r.library).toBe('H5P.Dictation 1.3');expect(r.metadata).toEqual(fixture.source.metadata);
 expect(()=>convertAudioDictationToH5P({...material.quiz.questions[0]})).toThrow();
 const document=await buildNativeH5PDocument(object(),{containerMode:'standalone'});expect(document.library).toBe('H5P.Dictation 1.3');
 expect(document.parameters.taskDescription).toBe(fixture.source.parameters.taskDescription);expect(document.parameters.behaviour).toEqual(fixture.source.parameters.behaviour);
 expect(document.metadata.title).toBe(fixture.source.metadata.title);for(const[k,v]of Object.entries(fixture.source.metadata))expect(document.metadata[k]).toEqual(v);
 expect([...document.packaging.allLibs.values()].some(v=>v.dirName==='H5P.Dictation-1.4')).toBe(false);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'audio-dictation-archive-'));dirs.push(dir);const filename=path.join(dir,'owned.h5p');await createH5PPackage(object(),filename,{document});const zip=new AdmZip(await fs.readFile(filename));
 const descriptor=JSON.parse(zip.readAsText('H5P.Dictation-1.3/library.json'));expect(descriptor.patchVersion).toBe(9);expect(zip.getEntry('H5P.Dictation-1.4/library.json')).toBeNull();
 expect(zip.getEntry('H5P.Dictation-1.3/LICENSE')).toBeNull();
 expect(zip.readFile('H5P.Dictation-1.3/LICENSE.txt')).toEqual(await fs.readFile(new URL('../../h5p-libs/H5P.Dictation-1.3/LICENSE',import.meta.url)));
 for(const lib of document.packaging.allLibs.values()){const entry=JSON.parse(zip.readAsText(`${lib.dirName}/library.json`));for(const asset of [...(entry.preloadedJs||[]),...(entry.preloadedCss||[])])expect(zip.getEntry(`${lib.dirName}/${asset.path}`)).not.toBeNull();}
 const content=JSON.parse(zip.readAsText('content/content.json'));content.sentences.forEach((s,i)=>{expect(s.text).toBe(fixture.source.parameters.sentences[i].text);for(const f of [...s.sample,...s.sampleAlternative]){const relative=f.path.replace(`media/${versionId}/`,'');expect(zip.readFile(`content/${f.path}`)).toEqual(fixture.files.get(relative));}});
 const extracted=path.join(dir,'validate');zip.extractAllTo(extracted,true);
 const PackageValidator=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
 const config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};
 await expect(new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(extracted,true,true,false)).resolves.toBe(true);
});
test.each([true,false])('normal package/native-editor document keeps teacher title and alias presence %j independently of the Learning Object label',async present=>{
 const saved=version();if(!present)delete saved.metadata.extraTitle;
 const before=clone(saved.metadata),quiz=object();resolve.mockResolvedValue(saved);
 const document=await buildNativeH5PDocument(quiz,{containerMode:'standalone'});
 expect(document.metadata.title).toBe(before.title);expect(document.metadata.title).not.toBe(quiz.name);
 expect(Object.hasOwn(document.metadata,'extraTitle')).toBe(present);
 if(present)expect(document.metadata.extraTitle).toBe(before.extraTitle);
 for(const[k,v]of Object.entries(before))expect(document.metadata[k]).toEqual(v);
 expect(saved.metadata).toEqual(before);expect(quiz.name).toBe('Learning Object title');
});
test.each([
 {name:'optional locale/license/alias absent',language:undefined,defaultLanguage:undefined,license:undefined,alias:false},
 {name:'non-English language and editor locale',language:'ja',defaultLanguage:'fr',license:'CC BY',alias:true},
 {name:'language without editor locale',language:'ja',defaultLanguage:undefined,license:'CC BY',alias:false},
 {name:'editor locale without language or license',language:undefined,defaultLanguage:'fr',license:undefined,alias:true}
])('actual Dictation document and validated ZIP preserve complete teacher metadata: $name',async row=>{
 const saved=version();
 for(const key of ['language','defaultLanguage','license']){
  if(row[key]===undefined)delete saved.metadata[key];else saved.metadata[key]=row[key];
 }
 if(row.license===undefined)delete saved.metadata.licenseVersion;
 if(!row.alias)delete saved.metadata.extraTitle;
 saved.metadata.embedTypes=['iframe'];
 const before=clone(saved.metadata);resolve.mockResolvedValue(saved);
 const document=await buildNativeH5PDocument(object(),{containerMode:'standalone'});
 const project=metadata=>{const result={...metadata};for(const key of ['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies'])if(!Object.hasOwn(before,key))delete result[key];return result;};
 expect(project(document.metadata)).toEqual(before);
 expect(Object.hasOwn(document.metadata,'defaultLanguage')).toBe(row.defaultLanguage!==undefined);
 expect(Object.hasOwn(document.metadata,'license')).toBe(row.license!==undefined);
 expect(document.metadata.language).toBe(row.language??'en');
 expect(document.metadata.preloadedDependencies.find(dep=>dep.machineName==='H5P.Dictation')).toEqual({machineName:'H5P.Dictation',majorVersion:1,minorVersion:3});
 expect(document.metadata.preloadedDependencies.every(dep=>Number.isInteger(dep.majorVersion)&&Number.isInteger(dep.minorVersion))).toBe(true);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'audio-dictation-metadata-'));dirs.push(dir);
 const filename=path.join(dir,'owned.h5p');await createH5PPackage(object(),filename,{document});
 const zip=new AdmZip(await fs.readFile(filename));expect(project(JSON.parse(zip.readAsText('h5p.json')))).toEqual(before);
 const extracted=path.join(dir,'validate');zip.extractAllTo(extracted,true);
 const PackageValidator=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
 const config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};
 await expect(new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(extracted,true,true,false)).resolves.toBe(true);
 expect(saved.metadata).toEqual(before);
});
