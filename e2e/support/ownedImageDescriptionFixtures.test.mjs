import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { createRequire } from 'node:module';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { ownedImageDescriptionFixture, createOwnedImageDescriptionPackage, expectedRevisionFixture,
  projectMeasuredDescriptionSlots, ownedDescriptionRecords, ownedDescriptionSha } from './ownedImageDescriptionFixtures.mjs';
import { assertOwnedImageDescriptionArchive, assertStrictOwnedImageDescriptionPackage, assertDescriptionMetadata } from './ownedImageDescriptionAssertions.mjs';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
const require=createRequire(import.meta.url),H5P=require('@lumieducation/h5p-server');
const glossary={code:'RAGDESCTEST',energy:'Readlux',organism:'Readleaf',sugar:'Readsap'};
for(const type of ['collage','image-slider'])for(const variant of ['alpha','beta']){
  test(`${type}/${variant}: actual SDK source export, strict validator, Importer→two native saves→export preserve all fields/bytes`,async()=>{
    const fixture=ownedImageDescriptionFixture({type,variant}),original=structuredClone(fixture.params),source=await createOwnedImageDescriptionPackage(fixture);
    await assertStrictOwnedImageDescriptionPackage(source);const sourceProof=assertOwnedImageDescriptionArchive(source,fixture);assert.ok(sourceProof.files>0);
    const allocated=await fs.mkdtemp(path.join(os.tmpdir(),'owned-description-import-save-test-'));
    try{
      const packagePath=path.join(allocated,'teacher.h5p');await fs.writeFile(packagePath,source);
      const extracted=path.join(allocated,'package');new AdmZip(source).extractAllTo(extracted,true);
      const librariesPath=path.join(allocated,'libraries');await fs.mkdir(librariesPath);
      for(const entry of await fs.readdir(extracted,{withFileTypes:true}))if(entry.isDirectory()&&entry.name!=='content')await fs.cp(path.join(extracted,entry.name),path.join(librariesPath,entry.name),{recursive:true});
      const config=new H5P.H5PConfig();config.coreApiVersion={...H5P_CORE_API};config.sendUsageStatistics=false;
      const editor=new H5P.H5PEditor({load:async()=>undefined,save:async()=>{}},config,new H5P.fsImplementations.FileLibraryStorage(librariesPath),new H5P.fsImplementations.FileContentStorage(path.join(allocated,'content')),new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(allocated,'temp')));
      const actor={id:'synthetic-owned-description-test',type:'local'};
      const imported=await editor.packageImporter.addPackageLibrariesAndContent(packagePath,actor);
      const first=await editor.getContent(imported.id,actor);assert.deepEqual(JSON.parse(JSON.stringify(first.params.params)),fixture.params);
      const metadata=JSON.parse(JSON.stringify(first.params.metadata)),saveEvidence=[];
      for(let cycle=0;cycle<2;cycle++){
        const before=await editor.getContent(imported.id,actor);
        const saved=await editor.saveOrUpdateContentReturnMetaData(imported.id,before.params.params,before.params.metadata,fixture.library,actor);assert.equal(String(saved.id),String(imported.id));
        const after=await editor.getContent(imported.id,actor),actualMetadata=JSON.parse(JSON.stringify(after.params.metadata));
        assert.deepEqual(JSON.parse(JSON.stringify(after.params.params)),fixture.params);
        // The SDK recomputes structural runtime dependencies children-first.
        // Compare that envelope as the same typed set; every teacher metadata
        // key, own-presence and nonstructural value stays exact.
        assertDescriptionMetadata(actualMetadata,metadata,{derivedEnvelope:true});
        saveEvidence.push({cycle:cycle+1,beforeMetadata:JSON.parse(JSON.stringify(before.params.metadata)),afterMetadata:actualMetadata,
          parametersSHA256:ownedDescriptionSha(Buffer.from(JSON.stringify(after.params.params))),parametersExact:true});
      }
      const chunks=[],output=new Writable({write(chunk,_encoding,callback){chunks.push(Buffer.from(chunk));callback();}}),done=finished(output);
      await editor.exportContent(imported.id,output,actor);await done;const exported=Buffer.concat(chunks);
      await assertStrictOwnedImageDescriptionPackage(exported);assertOwnedImageDescriptionArchive(exported,fixture);
      assert.deepEqual(fixture.params,original);
      const proof=Buffer.from(JSON.stringify({type,variant,actualSDK:true,sourceArchiveSHA256:ownedDescriptionSha(source),exportArchiveSHA256:ownedDescriptionSha(exported),
        strictPackageValidator:true,saveEvidence,teacherMetadataOwnPresenceExact:true,onlyStructuralDependencyOrderNormalized:true},null,2)+'\n');
      const proofDirectory='output/h5p-ai-batch20';await fs.mkdir(proofDirectory,{recursive:true});
      const proofPath=path.join(proofDirectory,'fixture-sdk-roundtrip-proof-'+ownedDescriptionSha(proof)+'.json');
      try{await fs.writeFile(proofPath,proof,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;assert.ok((await fs.readFile(proofPath)).equals(proof));}
    }finally{await fs.rm(allocated,{recursive:true,force:true});}
  });
  test(`${type}/${variant}: topic-bound expected reading changes only eligible existing text and preserves optional absence`,()=>{
    const source=ownedImageDescriptionFixture({type,variant}),before=structuredClone(source.params),revised=expectedRevisionFixture(glossary,source);
    assert.deepEqual(source.params,before);assert.deepEqual(revised.metadata,source.metadata);
    const a=ownedDescriptionRecords(type,source.params),b=ownedDescriptionRecords(type,revised.params);
    a.forEach((record,index)=>{for(const key of ['alt','title'])assert.equal(Object.hasOwn(b[index].object,key),Object.hasOwn(record.object,key));});
    assert.deepEqual(projectMeasuredDescriptionSlots(revised).map(s=>s.text),source.descriptionSlots.map(s=>/stored sugar/iu.test(s.text)?'Readleaf produces Readsap as stored sugar.':'Readleaf uses Readlux as energy input.'));
  });
}
for(const type of ['collage','image-slider'])test(`${type}: strict archive rejects missing/extra/swapped bytes, layout, metadata absence, description and runtime/CSS changes`,async()=>{
  const fixture=ownedImageDescriptionFixture({type}),buffer=await createOwnedImageDescriptionPackage(fixture);
  const mutate=(fn)=>{const zip=new AdmZip(Buffer.from(buffer));fn(zip);return zip.toBuffer();};
  const first=fixture.media[0],second=fixture.media[1];
  const cases=[
    z=>z.deleteFile('content/'+first.path),
    z=>z.addFile('content/extra.png',Buffer.from('unreferenced')),
    z=>z.updateFile('content/'+first.path,fixture.files.get(second.path)),
    z=>{const p=JSON.parse(z.readAsText('content/content.json'));ownedDescriptionRecords(type,p)[0].object.alt='Tampered';z.updateFile('content/content.json',Buffer.from(JSON.stringify(p)));},
    z=>{const p=JSON.parse(z.readAsText('content/content.json'));if(type==='collage')p.collage.options.frame=!p.collage.options.frame;else p.imageSlides[0].params.image.params.decorative=true;z.updateFile('content/content.json',Buffer.from(JSON.stringify(p)));},
    z=>{const m=JSON.parse(z.readAsText('h5p.json'));delete m.extraTitle;z.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));},
    z=>{const name=z.getEntries().find(e=>!e.isDirectory&&/\.js$/u.test(e.entryName)).entryName;z.updateFile(name,Buffer.from('tampered'));},
    z=>{const name=z.getEntries().find(e=>!e.isDirectory&&/\.css$/u.test(e.entryName)).entryName;z.deleteFile(name);}
  ];
  for(const fn of cases)assert.throws(()=>assertOwnedImageDescriptionArchive(mutate(fn),fixture));
  const reviewedTamper=structuredClone(fixture.params);if(type==='collage')reviewedTamper.collage.options.frame=!reviewedTamper.collage.options.frame;else reviewedTamper.aspectRatio='1:1';
  assert.throws(()=>assertOwnedImageDescriptionArchive(buffer,fixture,{reviewedParameters:reviewedTamper}),/REVIEWED_PROTECTED_SOURCE_CHANGED/);
  assertOwnedImageDescriptionArchive(buffer,fixture);
});

for(const type of ['collage','image-slider'])test(`${type}: explicit normal/native dependency profiles preserve author metadata and reject wrong/missing/extra/tampered closure`,async()=>{
  const fixture=ownedImageDescriptionFixture({type}),native=await createOwnedImageDescriptionPackage(fixture),originalSHA=ownedDescriptionSha(native),originalZip=new AdmZip(Buffer.from(native)),zip=new AdmZip();
  // QA-only alternate envelope: rebuild verified entry bytes to avoid AdmZip
  // mutating the actual SDK streaming data-descriptor headers. Real returned
  // archive guards never rewrite or normalize their input buffer.
  for(const entry of originalZip.getEntries())if(!entry.isDirectory)zip.addFile(entry.entryName,entry.getData());
  const manifest=JSON.parse(zip.readAsText('h5p.json'));
  manifest.preloadedDependencies=zip.getEntries().filter(e=>!e.isDirectory&&/^[^/]+\/library\.json$/u.test(e.entryName))
    .map(e=>JSON.parse(e.getData().toString())).filter(d=>!d.machineName.startsWith('H5PEditor')&&!['H5P.Column','jQuery.ui'].includes(d.machineName))
    .map(d=>({machineName:d.machineName,majorVersion:d.majorVersion,minorVersion:d.minorVersion}));
  zip.updateFile('h5p.json',Buffer.from(JSON.stringify(manifest)));const normal=zip.toBuffer();
  assertOwnedImageDescriptionArchive(native,fixture);assertOwnedImageDescriptionArchive(normal,fixture,{dependencyProfile:'normal-standalone'});
  assert.throws(()=>assertOwnedImageDescriptionArchive(native,fixture,{dependencyProfile:'normal-standalone'}));assert.throws(()=>assertOwnedImageDescriptionArchive(normal,fixture));
  for(const dependencyProfile of ['normal-column','normal-book','unknown',{},['native-sdk']])assert.throws(()=>assertOwnedImageDescriptionArchive(native,fixture,{dependencyProfile}),/ARCHIVE_DEPENDENCY_PROFILE_INVALID/);
  const changes=[
    ['PACKAGE_DEPENDENCY_PROFILE_CHANGED',z=>{const m=JSON.parse(z.readAsText('h5p.json'));m.preloadedDependencies.pop();z.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));}],
    ['PACKAGE_DEPENDENCY_PROFILE_CHANGED',z=>{const m=JSON.parse(z.readAsText('h5p.json'));m.preloadedDependencies.push({machineName:'H5P.Unrequested',majorVersion:1,minorVersion:0});z.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));}],
    ['INCLUDED_LIBRARY_FILE_BYTES_CHANGED',z=>{const name=z.getEntries().find(e=>!e.isDirectory&&/\.js$/u.test(e.entryName)).entryName;z.updateFile(name,Buffer.from('tampered runtime'));}],
    ['METADATA_VALUE_CHANGED:license',z=>{const m=JSON.parse(z.readAsText('h5p.json'));m.license='U';z.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));}],
    ['METADATA_OWNPRESENCE_CHANGED:extraTitle',z=>{const m=JSON.parse(z.readAsText('h5p.json'));delete m.extraTitle;z.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));}]
  ];
  for(const[code,mutate]of changes){const changed=new AdmZip(Buffer.from(normal));mutate(changed);assert.throws(()=>assertOwnedImageDescriptionArchive(changed.toBuffer(),fixture,{dependencyProfile:'normal-standalone'}),new RegExp(code));}
  assert.equal(ownedDescriptionSha(native),originalSHA);assertOwnedImageDescriptionArchive(normal,fixture,{dependencyProfile:'normal-standalone'});
  await assertStrictOwnedImageDescriptionPackage(normal);
});

for(const variant of ['alpha','beta'])test(`image-slider/${variant} capitalized existing third hover keeps its stored-sugar topic; it never becomes an energy description`,()=>{
  const original=ownedImageDescriptionFixture({type:'image-slider',variant}),revised=expectedRevisionFixture(glossary,original);
  const before=original.descriptionSlots.find(s=>s.label==='Image 3 hover text'),after=revised.descriptionSlots.find(s=>s.label==='Image 3 hover text');
  assert.equal(before.text,'Stored sugar is produced by the organism.');assert.equal(after.text,'Readleaf produces Readsap as stored sugar.');assert.ok(!after.text.includes('Readlux'));
  assert.equal(original.params.imageSlides[2].params.image.params.title,before.text);
});
