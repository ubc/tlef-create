import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { describe,test,expect,jest,afterEach } from '@jest/globals';
import AdmZip from 'adm-zip';
import { H5PConfig } from '@lumieducation/h5p-server';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
const owner='11'.repeat(12),quizId='22'.repeat(12),versionId='33'.repeat(12),questionId='44'.repeat(12),clone=structuredClone;
const hash=b=>createHash('sha256').update(b).digest('hex');
// Reused only by the two new description activities. No accepted type's tests
// or production behavior is routed through this helper.
export async function installOwnedImageDescriptionCanonicalCases({type,fixture,adapterModule,convertName,policyModule,policyName}) {
  const source=fixture(),native=source.source;
  const saved=(input=source)=>({id:versionId,library:input.source.library,digest:'a'.repeat(64),parameters:clone(input.source.parameters),metadata:clone(input.source.metadata),files:new Map(input.files),
    assets:[...input.files].map(([name,bytes])=>({path:name,bytes:bytes.length,sha256:hash(bytes),mime:'image/png'}))});
  const actualStore=await import('../../services/h5pMediaVersionService.js'),resolve=jest.fn(async()=>saved());
  jest.unstable_mockModule('../../services/h5pMediaVersionService.js',()=>({...actualStore,resolveMediaActivityVersion:resolve,resolveMediaTemplate:resolve}));
  const{default:Question}=await import('../../models/Question.js'),{default:Quiz}=await import('../../models/Quiz.js');
  const{getH5PTypeAdapter,listH5PTypeAdapters,getH5PTypesForContainer}=await import('../../config/h5pTypeAdapterRegistry.js');
  const{normalizeOwnedMediaBinding,validateOwnedMediaPlanBindings}=await import('../../services/memoryGameGuards.js');
  const{materializeMediaQuestions}=await import('../../services/h5pMediaMaterialization.js');
  const{isUngradedOwnedMediaActivityType}=await import('../../services/ownedMediaActivityContracts.js');
  const{blueprintTypeConstraints}=await import('../../services/blueprintTypeConstraints.js');
  const{getStudioCatalog}=await import('../../services/h5pStudioCatalog.js');
  const{getQuestionTypeAvailability}=await import('../../utils/questionTypeAvailability.js');
  const{buildNativeH5PDocument,createH5PPackage}=await import('../../services/h5pExportService.js');
  const{mediaVersionSummary}=actualStore,convert=(await import(adapterModule))[convertName],policy=(await import(policyModule))[policyName];
  const question=()=>({_id:questionId,quiz:quizId,createdBy:owner,type,difficulty:'easy',questionText:'Refine the existing teacher image descriptions.',explanation:'Use the selected course evidence.',content:{nativeActivityVersionId:versionId},correctAnswer:null});
  const object=()=>({_id:quizId,createdBy:owner,name:'Outer Learning Object title',questions:[question()],settings:{deliveryTarget:'h5p-package',targetFormat:'standalone'}});
  const dirs=[];afterEach(async()=>{resolve.mockClear();resolve.mockImplementation(async()=>saved());for(const d of dirs.splice(0))await fs.rm(d,{recursive:true,force:true});});
  describe(`${type} actual canonical owned-description integration`,()=>{
    test('the normal type is registered, template-backed and ungraded',()=>{
      expect(listH5PTypeAdapters({aiEnabled:true})).toEqual(expect.arrayContaining([expect.objectContaining({type})]));expect(getH5PTypeAdapter(type)).toMatchObject({mainLibrary:native.library,purpose:'support',graded:false,requiresNativeTemplate:true,convertible:true,directStandaloneExport:true,containers:['column','interactive-book','standalone','mixed-activity']});
      expect(isUngradedOwnedMediaActivityType(type)).toBe(true);expect(getQuestionTypeAvailability(type)).toEqual({available:true});expect(getStudioCatalog().types.find(t=>t.library===native.library).mode).toBe('template');
    });
    test.each(['column','interactive-book','standalone','mixed-activity'])('exact4 format %s requires scoped immutable teacher pin',async container=>{
      expect(getH5PTypesForContainer(container)).toContain(type);
      const row={type,nativeTemplateVersionId:versionId,learningObjective:null,customPrompt:'Refine descriptions without inspecting images.',count:1};
      expect(await validateOwnedMediaPlanBindings([row],{owner,quizId,container,resolveTemplate:resolve})).toEqual([row]);expect(resolve).toHaveBeenCalledWith(versionId,{owner,quizId});
    });
    test('Question Set refuses before file/version lookup; automatic planning never invents pins',async()=>{
      await expect(validateOwnedMediaPlanBindings([{type,nativeTemplateVersionId:versionId}],{owner,quizId,container:'question-set',resolveTemplate:resolve})).rejects.toThrow('delivery format');expect(resolve).not.toHaveBeenCalled();
      for(const targetFormat of ['column','interactive-book','standalone','mixed-activity'])expect(blueprintTypeConstraints({targetFormat,approach:'support',allowedTypes:[type,'timeline'],customRules:true}).types).not.toContain(type);
    });
    test.each(['collage','clips','imageSlides','alt','title','decorative','metadata','descriptionSlots'])('Blueprint cannot author native %s',field=>{
      expect(()=>normalizeOwnedMediaBinding({type,nativeTemplateVersionId:versionId,[field]:[]})).toThrow();
    });
    test('real schemas retain reference/nullkey and owned custom-prompt row',async()=>{
      const q=new Question(question());await q.validate();expect(q.toJSON().content).toEqual({nativeActivityVersionId:versionId});expect(q.toJSON().correctAnswer).toBeNull();
      const quiz=new Quiz({name:'Teacher descriptions',folder:quizId,createdBy:owner,settings:{targetFormat:'standalone',planItems:[{type,learningObjective:null,count:1,customPrompt:'Refine descriptions.',useCustomPromptOnly:true,nativeTemplateVersionId:versionId}]}});
      expect(quiz.settings.planItems[0].nativeTemplateVersionId).toBe(versionId);expect(quiz.settings.planItems[0].learningObjective).toBeNull();
    });
    test('only materialized object identity can convert; complete metadata is protected',async()=>{
      expect(()=>convert({...question(),nativeParams:native.parameters})).toThrow();const prepared=await materializeMediaQuestions(object()),runnable=convert(prepared.quiz.questions[0]);
      expect(runnable.metadata).toEqual(native.metadata);expect(()=>convert({...prepared.quiz.questions[0]})).toThrow();
    });
    test('actual candidate-version owner summary shows B rather than original A and has no paths/IDs',()=>{
      const p=clone(native.parameters);if(type==='collage')p.collage.clips[0].alt='Candidate B';else p.imageSlides[0].params.image.params.alt='Candidate B';
      const actual=mediaVersionSummary({_id:versionId,title:'Candidate',library:native.library,cards:[],slots:policy.extractSlots(p),parameters:p});
      expect(actual.descriptionSlots[0].text).toBe('Candidate B');for(const s of actual.descriptionSlots)expect(Object.keys(s).sort()).toEqual(['kind','label','text']);expect(JSON.stringify(actual.descriptionSlots)).not.toContain('images/');
    });
    test.each(['column','interactive-book','standalone'])('actual normal %s document/ZIP preserves fullparams/meta/media and passes SDK validator',async containerMode=>{
      const directory=await fs.mkdtemp(path.join(os.tmpdir(),type+'-canonical-'));dirs.push(directory);const filename=path.join(directory,'resource.h5p');
      const doc=await buildNativeH5PDocument(object(),{containerMode});await createH5PPackage(object(),filename,{containerMode});
      const zip=new AdmZip(filename),pkg=JSON.parse(zip.readAsText('h5p.json')),content=JSON.parse(zip.readAsText('content/content.json'));
      const runnable=containerMode==='standalone'?{params:content,metadata:pkg}:containerMode==='column'?content.content[0].content:content.chapters[0].params.content[0].content;
      const restore=value=>Array.isArray(value)?value.map(restore):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='metadata'||k==='copyright'?clone(v):k==='path'&&typeof v==='string'&&v.startsWith(`media/${versionId}/`)?v.slice(`media/${versionId}/`.length):restore(v)])):value;
      expect(restore(runnable.params)).toEqual(native.parameters);
      const structural=new Set(['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies']);
      const teacherProjection=metadata=>Object.fromEntries(Object.entries(metadata).filter(([k])=>!structural.has(k)||Object.hasOwn(native.metadata,k)));
      expect(teacherProjection(runnable.metadata)).toEqual(native.metadata);
      if(containerMode==='standalone'){expect(pkg.mainLibrary).toBe(native.library.split(' ')[0]);expect(zip.getEntry('H5P.Column-1.18/library.json')).toBeNull();}
      else expect(pkg.title).toBe('Outer Learning Object title');
      const expectedFiles=[...source.files].map(([name])=>`content/media/${versionId}/${name}`).sort();expect(zip.getEntries().filter(e=>!e.isDirectory&&e.entryName.startsWith('content/')&&e.entryName!=='content/content.json').map(e=>e.entryName).sort()).toEqual(expectedFiles);
      for(const[name,bytes]of source.files)expect(zip.readFile(`content/media/${versionId}/${name}`).equals(bytes)).toBe(true);
      for(const library of type==='image-slider'?['H5P.ImageSlider-1.1','H5P.ImageSlide-1.1','H5P.Image-1.1','H5P.Components-1.0']:['H5P.Collage-0.3']){
        const descriptor=JSON.parse(zip.readAsText(library+'/library.json'));
        for(const asset of [...descriptor.preloadedJs||[],...descriptor.preloadedCss||[]])expect(hash(zip.readFile(library+'/'+asset.path))).toBe(hash(await fs.readFile(new URL('../../h5p-libs/'+library+'/'+asset.path,import.meta.url))));
      }
      const require=createRequire(import.meta.url),Validator=require('@lumieducation/h5p-server/build/src/PackageValidator.js').default,config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};const extracted=path.join(directory,'validate');zip.extractAllTo(extracted,true);
      await expect(new Validator(config,{libraryExists:async()=>false}).validateExtractedPackage(extracted,true,true,false)).resolves.toBe(true);
      expect(doc.library).toBe(containerMode==='standalone'?native.library:containerMode==='column'?'H5P.Column 1.18':'H5P.InteractiveBook 1.11');
    },60000);
  });
}
