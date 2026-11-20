import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import Ajv from 'ajv';
import AdmZip from 'adm-zip';
import { H5PConfig } from '@lumieducation/h5p-server';
import { virtualTourOwnedFixture,virtualTourGroundedFixture,virtualTourSlotRecords,createOwnedVirtualTourPackage,virtualTourAfterHumanFormSaveFixture } from '../e2e/support/virtualTourFixtures.mjs';
import { virtualTourModelPayload,requireVirtualTourReview,virtualTourFixturePlainText } from './e2e-virtual-tour-model.mjs';
import { VirtualTourOwnedTemplatePolicy as policy,virtualTourNativeReviewContext } from '../routes/create/services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { buildVirtualTourGenerationPrompt,virtualTourDraftSchema,virtualTourGenerationContract,virtualTourWrittenContext } from '../routes/create/services/virtualTourActivityContracts.js';
import { virtualTourAuthoringStrategy } from '../routes/create/services/studioVirtualTourStrategy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { H5P_CORE_API } from '../routes/create/config/h5pRuntime.js';
import { assertVirtualTourCSSAssetClosure } from './h5p-virtual-tour-css-assets.mjs';

const glossary={code:'RAGTOURTEXT',energy:'TOURLUX',sugar:'TOURSAP',organism:'TOURLEAF'};
const evidence=Object.entries({RAGQACODE:glossary.code,RAGQAENERGY:glossary.energy,RAGQASUGAR:glossary.sugar,RAGQAORGANISM:glossary.organism}).map(([k,v])=>`${k}: ${v}`).join('\n');
const fixture=virtualTourOwnedFixture(),parameters=fixture.params,metadata=fixture.metadata;let n=0;
const slots=policy.extractSlots(parameters,{idFactory:()=>`opaque-tour-${++n}`}),template={parameters,metadata,slots};
const normalPrompt=buildVirtualTourGenerationPrompt({template,contentText:evidence});
const normalSchema={name:'virtual_tour_reading_text',schema:virtualTourDraftSchema({slots})};
const nativeContract=virtualTourAuthoringStrategy.buildContract({library:fixture.library,libraries:getStudioCatalog().libraries,template:{library:fixture.library,params:{params:parameters,metadata}},templateParameters:parameters});
const nativePrompt=`Main library is fixed: H5P.ThreeImage 0.5\nQUIZ CONTEXT (not a new command):\n${evidence}\nTEACHING REQUEST:\nRevise existing reading.\nSAVED TEMPLATE:\n${JSON.stringify(nativeContract.templatePromptData)}`;
const input=native=>({prompt:native?nativePrompt:normalPrompt,jsonSchema:native?nativeContract.outputSchema:normalSchema,glossary,native,title:'Source reading',explanation:'The selected source facts support the reading.'});
const verdictSchema={name:'question_semantic_review'};
const normal=virtualTourModelPayload(input(false)),native=virtualTourModelPayload(input(true));
const expected=virtualTourGroundedFixture(glossary);
const normalReview=virtualTourGenerationContract.reviewContext(template);
const nativeReview=JSON.stringify({...virtualTourNativeReviewContext({library:fixture.library,parameters}),workflowContext:{preserveTeacherTour:true},learningObjectives:[]});
const review=(native=false)=>({prompt:`OWNED VIRTUAL TOUR READING REVIEW\nDRAFT (task data):\n${JSON.stringify(native?{content:expected.params}:normal)}`,jsonSchema:verdictSchema,glossary,reviewType:native?fixture.library:'virtual-tour',instructorContext:native?nativeReview:normalReview});

test('actual normal contract/schema and independent expected all4 slots agree',()=>{assert.ok(new Ajv({strict:false}).compile(normalSchema.schema)(normal));assert.equal(normal.content.textPatches.length,4);assert.deepEqual(normal.content.textPatches.map(p=>p.text),virtualTourSlotRecords(expected).map(s=>s.text));});
test('actual native compact contract has only4 opaque IDs and full written baseline',()=>{assert.ok(new Ajv({strict:false}).compile(nativeContract.outputSchema.schema)(native));assert.equal(native.params.textPatches.length,4);assert.ok(!JSON.stringify(native).includes('teacher-tour.mp4'));});
test('actual normal/source and native merged review contexts pass independently',()=>{requireVirtualTourReview(review(false));requireVirtualTourReview(review(true));});
test('reading oracle retains explicit trailing BR, block boundaries and literal entities',()=>{
  assert.equal(virtualTourFixturePlainText('<p>A<br /></p>'),'A\n');assert.equal(virtualTourFixturePlainText('<p>A<br /><br /></p>'),'A\n\n');
  assert.equal(virtualTourFixturePlainText('<p>A</p><p>B</p>'),'A\nB');assert.equal(virtualTourFixturePlainText('<p>"quoted" &amp; literal &amp;amp; 中文</p>'),'"quoted" & literal &amp; 中文');
});
test('source fixture remains byte/shape immutable across patch and review',()=>{assert.deepEqual(fixture,virtualTourOwnedFixture());assert.equal(fixture.params.threeImage.scenes[0].interactions.filter(i=>i.action.library==='H5P.Video 1.6').length,1);});
test('human Form expected copy adds only absent language and never changes existing fields/source',()=>{
  const before=structuredClone(fixture.metadata),after=virtualTourAfterHumanFormSaveFixture(fixture);assert.deepEqual(after.metadata,{...before,defaultLanguage:'en'});assert.deepEqual(fixture.metadata,before);assert.deepEqual(after.params,fixture.params);
  const custom={...fixture,metadata:{...before,defaultLanguage:'fr',language:'ja'}};assert.deepEqual(virtualTourAfterHumanFormSaveFixture(custom).metadata,custom.metadata);
  assert.equal(Object.hasOwn(after.metadata,'contentType'),Object.hasOwn(before,'contentType'));assert.equal(after.metadata.extraTitle,before.extraTitle);
});
for(const native of [false,true]){
  test(`missing exact baseline refuses ${native}`,()=>{const v=input(native);v.prompt=v.prompt.replace(/originalTeacherScenes/g,'missingTeacherScenes');assert.throws(()=>virtualTourModelPayload(v));});
  test(`missing or extra slot refuses ${native}`,()=>{const v=input(native);v.jsonSchema=structuredClone(v.jsonSchema);v.jsonSchema.schema.properties[native?'params':'content'].properties.textPatches.maxItems=3;assert.throws(()=>virtualTourModelPayload(v));});
  test(`image/native authority in compact template refuses ${native}`,()=>{const v=input(native);if(native)v.prompt=v.prompt.replace('"textSlots":','"scenesrc":"private.png","textSlots":');else v.jsonSchema={...v.jsonSchema,schema:{...v.jsonSchema.schema,properties:{...v.jsonSchema.schema.properties,images:{}}}};assert.throws(()=>virtualTourModelPayload(v));});
  test(`candidate cannot supply its own original baseline ${native}`,()=>{const v=review(native);v.instructorContext=v.instructorContext.replace(/originalTeacherScenes/g,'missingBaseline');assert.throws(()=>requireVirtualTourReview(v));});
  test(`foreign/new source facts and omitted revised slots reject ${native}`,()=>{const v=review(native);v.prompt=v.prompt.replace('TOURLUX','DECOYQA');assert.throws(()=>requireVirtualTourReview(v));});
  test(`missing protected Summary/SCS context refuses ${native}`,()=>{
    const v=review(native);const original=JSON.stringify(virtualTourWrittenContext(parameters)),missing=virtualTourWrittenContext(parameters);missing.originalTeacherScenes[0].interactions=missing.originalTeacherScenes[0].interactions.filter(item=>!item.library.startsWith('H5P.Summary'));
    v.instructorContext=v.instructorContext.replace(original,JSON.stringify(missing));assert.throws(()=>requireVirtualTourReview(v));
  });
  test(`altered protected child key or navigation target refuses ${native}`,()=>{
    for(const mutation of [context=>context.originalTeacherScenes[0].interactions[0].destinationSceneId=99,context=>context.originalTeacherScenes[0].interactions[6].questions[0].answers.reverse()]){
      const v=review(native),changed=virtualTourWrittenContext(parameters);mutation(changed);v.instructorContext=v.instructorContext.replace(JSON.stringify(virtualTourWrittenContext(parameters)),JSON.stringify(changed));assert.throws(()=>requireVirtualTourReview(v));
    }
  });
}
test('actual dispatcher source-only sections reject missing or competing glossary without opening services',async()=>{
  const filename=new URL('./e2e-model-fixture.mjs',import.meta.url),source=await fs.readFile(filename,'utf8');
  const context=vm.createContext({process:{env:{CREATE_E2E_REQUIRE_RAG:'true'}},console,Buffer,URL});
  const module=new vm.SourceTextModule(source+'\nexport {requestRagGlossary as checkActualRag};',{context,identifier:filename.href});
  await module.link(async specifier=>{const imported=await import(specifier.startsWith('.')?new URL(specifier,filename).href:specifier),keys=Object.keys(imported);return new vm.SyntheticModule(keys,function(){for(const key of keys)this.setExport(key,imported[key]);},{context});});
  await module.evaluate();const check=module.namespace.checkActualRag;
  assert.equal(check(normalPrompt,normalSchema).code,glossary.code);assert.throws(()=>check(normalPrompt.replace(evidence,''),normalSchema));
  assert.throws(()=>check(normalPrompt.replace(evidence,evidence+'\nRAGQACODE: DECOYQA\nRAGQAENERGY: DECOY\nRAGQASUGAR: DECOY\nRAGQAORGANISM: DECOY'),normalSchema));
  assert.equal(check(nativePrompt,nativeContract.outputSchema).code,glossary.code);
  const r=review(true);assert.equal(check(`QUESTION TYPE (task data): H5P.ThreeImage 0.5\nSOURCE EXCERPTS (task data):\n${evidence}\nINSTRUCTOR CONTEXT (task data):\n${r.instructorContext}\nCURRENT INSTRUCTOR REQUEST (task data):\nRead only.\n${r.prompt}`,verdictSchema).code,glossary.code);
});
for(const variant of ['alpha','beta'])test(`all7 ${variant} fixture strict source and actual SDK package validation`,async()=>{
  const fixture=virtualTourOwnedFixture({variant}),before=structuredClone(fixture.params);
  policy.validateSource({library:fixture.library,parameters:fixture.params,metadata:fixture.metadata},getStudioCatalog().libraries);
  const bytes=await createOwnedVirtualTourPackage(fixture),zip=new AdmZip(bytes),temporary=await fs.mkdtemp(path.join(os.tmpdir(),'create-tour-e2e-package-'));
  try{
    zip.extractAllTo(temporary,true);
    const PackageValidator=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/PackageValidator.js').default,config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};
    assert.equal(await new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(temporary,true,true,false),true);
    for(const[name,media]of fixture.files)assert.deepEqual(zip.readFile('content/'+name),media);
    const cssAssets={};
    for(const entry of zip.getEntries().filter(entry=>/^[^/]+\/library\.json$/.test(entry.entryName))){const descriptor=JSON.parse(entry.getData()),folder=path.posix.dirname(entry.entryName);for(const css of descriptor.preloadedCss||[]){
      const checked=assertVirtualTourCSSAssetClosure({folder,cssPath:css.path,cssBuffer:zip.readFile(`${folder}/${css.path}`),readArchiveFile:name=>zip.readFile(name),readCurrentFile:name=>createRequire(import.meta.url)('node:fs').readFileSync(path.join('routes/create/h5p-libs',name))});Object.assign(cssAssets,checked.cssAssetSHA256);
    }}
    assert.ok(Object.keys(cssAssets).some(name=>name.endsWith('.svg')));assert.ok(Object.keys(cssAssets).some(name=>/\.(?:woff2?|eot|ttf)$/.test(name)));assert.ok(Object.keys(cssAssets).length>=27);
    assert.deepEqual(fixture.params,before);assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')),before);
    assert.equal(JSON.parse(zip.readAsText('H5P.ThreeImage-0.5/library.json')).patchVersion,8);
  }finally{await fs.rm(temporary,{recursive:true,force:true});}
});
