import assert from 'node:assert/strict';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {createRequire}from'node:module';import{test}from'node:test';
import AdmZip from 'adm-zip';
import {H5P_CORE_API}from'../../routes/create/config/h5pRuntime.js';
import{imageMultipleHotspotQuestionOwnedFixture,imageMultipleHotspotQuestionLumiSaveFixture,imageMultipleHotspotQuestionNativeTaskText,imageMultipleHotspotQuestionSha,createOwnedImageMultipleHotspotQuestionPackage}from'./imageMultipleHotspotQuestionFixtures.mjs';
const require=createRequire(import.meta.url),PackageValidator=require('@lumieducation/h5p-server/build/src/PackageValidator.js').default,
 SemanticsEnforcer=require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default,{H5PConfig}=require('@lumieducation/h5p-server');
for(const variant of['alpha','beta'])for(const alias of[true,false])test(`real licensedPNG ${variant}/alias${alias} exactnative serialization+strictPackageValidator`,async()=>{
 const f=imageMultipleHotspotQuestionOwnedFixture({variant});if(!alias)delete f.metadata.extraTitle;
 const before=structuredClone(f.params),metadata=structuredClone(f.metadata),actual=structuredClone(f.params);
 await new SemanticsEnforcer({getSemantics:async n=>JSON.parse(await readFile(path.resolve(`routes/create/h5p-libs/${n.machineName}-${n.majorVersion}.${n.minorVersion}/semantics.json`),'utf8'))})
  .enforceSemanticStructure(actual,{machineName:'H5P.ImageMultipleHotspotQuestion',majorVersion:1,minorVersion:0});
 assert.deepEqual(actual,imageMultipleHotspotQuestionLumiSaveFixture(f).params);assert.deepEqual(f.params,before);assert.deepEqual(f.metadata,metadata);
 const bytes=await createOwnedImageMultipleHotspotQuestionPackage(f),zip=new AdmZip(bytes),dir=await mkdtemp(path.join(os.tmpdir(),'multiple-hotspot-package-'));
 try{zip.extractAllTo(dir,true);const config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};assert.equal(await new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(dir,true,true,false),true);
  assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')),before);const envelope=JSON.parse(zip.readAsText('h5p.json'));for(const[key,value]of Object.entries(metadata))assert.deepEqual(envelope[key],value);assert.equal(Object.hasOwn(envelope,'extraTitle'),alias);
  assert.equal(JSON.parse(zip.readAsText('H5P.ImageMultipleHotspotQuestion-1.0/library.json')).patchVersion,1);assert.ok(zip.getEntry('H5P.Question-1.4/library.json'));assert.equal(zip.getEntry('H5P.Question-1.5/library.json'),null);
  const settings=before.imageMultipleHotspotQuestion.hotspotSettings;assert.deepEqual(settings.hotspot.map(h=>h.userSettings.correct),[false,true,true]);assert.equal(settings.numberHotspots,2);
  for(const[filename,file]of f.files){assert.deepEqual(zip.readFile(`content/${filename}`),file);assert.equal(imageMultipleHotspotQuestionSha(zip.readFile(`content/${filename}`)),f.image.sha256);}
  assert.deepEqual(zip.readFile('H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js'),await readFile('routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js'));
  for(const entry of zip.getEntries().filter(e=>/\/library\.json$/.test(e.entryName))){const descriptor=JSON.parse(entry.getData().toString()),folder=entry.entryName.replace(/\/library\.json$/,'');for(const asset of[...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])])assert.ok(zip.getEntry(`${folder}/${asset.path}`));}
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('alpha/beta use distinct bytes under same owned filename without source-order/key switching',()=>{const a=imageMultipleHotspotQuestionOwnedFixture(),b=imageMultipleHotspotQuestionOwnedFixture({variant:'beta'});assert.equal(a.image.path,b.image.path);assert.notEqual(a.image.sha256,b.image.sha256);assert.deepEqual(a.regions,b.regions);assert.equal(a.maxScore,2);assert.equal(b.maxScore,2);assert.notDeepEqual(a.files.get(a.image.path),b.files.get(b.image.path));});
test('changed plain task uses actual stable native&<> encoding; literal quotes/entities remain visible and original source not mutated',async()=>{const f=imageMultipleHotspotQuestionOwnedFixture(),before=structuredClone(f.params),text='Find the two original teacher hazard regions. Recall "course" & literal &quot; 中文 2 < 3.';const next=imageMultipleHotspotQuestionLumiSaveFixture(f);next.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription=imageMultipleHotspotQuestionNativeTaskText(text);const parent={taskDescription:next.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription};new SemanticsEnforcer({}).enforceTextSemantics({name:'taskDescription',type:'text',optional:true},parent.taskDescription,parent,['params','taskDescription']);assert.equal(parent.taskDescription,next.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription);assert.equal(parent.taskDescription.includes('&amp;quot;'),true);assert.deepEqual(f.params,before);});
