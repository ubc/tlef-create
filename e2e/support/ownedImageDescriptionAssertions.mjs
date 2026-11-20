import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ownedDescriptionRecords, ownedDescriptionSha, projectMeasuredDescriptionSlots } from './ownedImageDescriptionFixtures.mjs';
import { assertVirtualTourCSSAssetClosure } from '../../scripts/h5p-virtual-tour-css-assets.mjs';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const safe = value => typeof value === 'string' && value.length > 0 && !value.startsWith('/')
  && !/[\\\u0000-\u001f\u007f]/u.test(value) && !/^[a-z][a-z0-9+.-]*:/iu.test(value)
  && !value.split('/').some(part => !part || part === '.' || part === '..');
const folder = value => { const m = /^(\S+) (\d+)\.(\d+)$/u.exec(value); assert.ok(m); return `${m[1]}-${+m[2]}.${+m[3]}`; };
const current = value => readFileSync(path.join(root, 'routes/create/h5p-libs', value));
const at = (value, keys) => keys.reduce((item,key) => item?.[key], value);
const dependencies = list => {
  assert.ok(Array.isArray(list),'DEPENDENCY_LIST_INVALID');
  const values=list.map(d=>{assert.deepEqual(Object.keys(d).sort(),['machineName','majorVersion','minorVersion'],'DEPENDENCY_FIELDS_INVALID');
    assert.ok(typeof d.machineName==='string'&&/^[A-Za-z][A-Za-z0-9_.-]*$/u.test(d.machineName),'DEPENDENCY_NAME_INVALID');
    for(const key of ['majorVersion','minorVersion'])assert.ok((typeof d[key]==='number'||typeof d[key]==='string'&&/^\d+$/u.test(d[key]))&&Number.isSafeInteger(Number(d[key]))&&Number(d[key])>=0,'DEPENDENCY_VERSION_INVALID');
    return `${d.machineName} ${Number(d.majorVersion)}.${Number(d.minorVersion)}`;});
  assert.equal(new Set(values).size,values.length,'DEPENDENCY_DUPLICATE');return values.sort();
};
export function assertDescriptionMetadata(actual, expected, { derivedEnvelope = false } = {}) {
  const keys = new Set([...Object.keys(actual), ...Object.keys(expected)]);
  for (const key of keys) {
    if (derivedEnvelope && ['preloadedDependencies','editorDependencies','dynamicDependencies'].includes(key)) {
      if (Object.hasOwn(expected,key)) { assert.ok(Object.hasOwn(actual,key),'METADATA_DEPENDENCY_ABSENCE_CHANGED'); assert.deepEqual(dependencies(actual[key]),dependencies(expected[key]),'METADATA_DEPENDENCIES_CHANGED'); }
      continue;
    }
    assert.equal(Object.hasOwn(actual,key), Object.hasOwn(expected,key), `METADATA_OWNPRESENCE_CHANGED:${key}`);
    assert.deepEqual(actual[key], expected[key], `METADATA_VALUE_CHANGED:${key}`);
  }
}
export function assertDescriptionParameters(actual, fixture, readBytes, reviewedParameters = fixture.params) {
  const source = ownedDescriptionRecords(fixture.type, fixture.params), reviewed = ownedDescriptionRecords(fixture.type, reviewedParameters),
    records = ownedDescriptionRecords(fixture.type, actual), normalized = structuredClone(actual), refs = [];
  assert.equal(records.length, source.length, 'IMAGE_POSITION_COUNT_CHANGED'); assert.equal(reviewed.length, source.length);
  const protectedBaseline=structuredClone(fixture.params),reviewedLocal=structuredClone(reviewedParameters);
  source.forEach((original,index)=>{
    const expected=reviewed[index];assert.deepEqual(expected.filePath,original.filePath,'REVIEWED_MEDIA_FIELD_CHANGED');
    at(reviewedLocal,expected.filePath).path=original.file.path;
    for(const kind of ['alt','title']){
      if(kind==='alt'&&original.decorative||!Object.hasOwn(original.object,kind))continue;
      const originalPlain=projectMeasuredDescriptionSlots(fixture.type,fixture.params).find(slot=>slot.kind===kind&&slot.label===`Image ${index+1} ${kind==='alt'?'alternative':'hover'} text`);
      if(!originalPlain)continue;
      assert.equal(typeof expected.object[kind],'string','REVIEWED_EXISTING_DESCRIPTION_MISSING');
      // Only a selected useful existing text surface may differ. Empty,
      // absent and decorative fields remain in the full protected comparison.
      const holder=at(protectedBaseline,original.filePath.slice(0,-1));holder[kind]=expected.object[kind];
    }
  });
  assert.deepEqual(reviewedLocal,protectedBaseline,'REVIEWED_PROTECTED_SOURCE_CHANGED');
  records.forEach((record,index) => {
    const original = source[index], expected = reviewed[index];
    assert.deepEqual(record.filePath,original.filePath,'SEMANTIC_MEDIA_FIELD_CHANGED');
    assert.ok(safe(record.file?.path),'MEDIA_PATH_INVALID');
    const bytes = readBytes(record.file.path), sourceBytes = fixture.files.get(original.file.path);
    assert.ok(Buffer.isBuffer(bytes) && Buffer.isBuffer(sourceBytes) && bytes.equals(sourceBytes),'MEDIA_ASSOCIATION_OR_BYTES_CHANGED');
    refs.push({ index, field:record.filePath, path:record.file.path, sourcePath:original.file.path,
      sha256:ownedDescriptionSha(bytes), bytes:bytes.length });
    // Only the trusted semantic image file path is substituted for comparison.
    // Metadata objects containing arbitrary `path` strings remain opaque.
    at(normalized, record.filePath).path = expected.file.path;
  });
  assert.deepEqual(normalized, reviewedParameters, 'FULL_REVIEWED_PARAMETERS_CHANGED');
  const actualSlots = projectMeasuredDescriptionSlots(fixture.type, actual), reviewedSlots = projectMeasuredDescriptionSlots(fixture.type, reviewedParameters);
  assert.deepEqual(actualSlots,reviewedSlots,'REVIEWED_DESCRIPTION_PLAIN_CHANGED');
  return { refs, actualSlots, normalized };
}
function assertGrounded(slots, fixture) {
  assert.ok(fixture.grounded && Array.isArray(fixture.originalDescriptionSlots),'GROUNDING_EXPECTATION_REQUIRED');
  assert.equal(slots.length,fixture.originalDescriptionSlots.length);
  slots.forEach((slot,index) => {
    const before = fixture.originalDescriptionSlots[index]; assert.equal(slot.kind,before.kind);assert.equal(slot.label,before.label);
    const terms = /stored sugar/iu.test(before.text) ? [fixture.grounded.organism,fixture.grounded.sugar] : [fixture.grounded.organism,fixture.grounded.energy];
    for (const term of terms) assert.ok(typeof term==='string' && slot.text.toLowerCase().includes(term.toLowerCase()),'SLOT_ORIGINAL_TOPIC_OR_COURSE_FACT_MISSING');
    assert.ok(!slot.text.includes('DECOYQA'),'FOREIGN_EVIDENCE_IN_DESCRIPTION');
  });
}
// Explicit producer contracts. Native SDK exports use runtime dependencies;
// the existing normal writer builds its package envelope from a broader BFS.
// These are independently derived from pinned seeds/current descriptors, never
// inferred from whichever dependencies the returned archive happens to contain.
const NORMAL_LEGACY_SEEDS=['FontAwesome 4.5','H5P.FontIcons 1.0','H5P.Transition 1.0','H5P.JoubelUI 1.3','H5P.Column 1.18'];
const NORMAL_CONTAINER_ROOTS={'H5P.Column':'H5P.Column 1.18','H5P.InteractiveBook':'H5P.InteractiveBook 1.11'};
function libraryProfile(fixtures,profile){
  const selected=[...new Set(fixtures.flatMap(f=>[f.library,...f.childLibraries]))];
  assert.ok(['native-sdk','normal-standalone','normal-column','normal-book'].includes(profile),'ARCHIVE_DEPENDENCY_PROFILE_INVALID');
  const seeds=profile==='native-sdk'||profile==='normal-standalone'?selected:[...new Set([...NORMAL_LEGACY_SEEDS,...selected,...(profile==='normal-book'?['H5P.InteractiveBook 1.11','H5P.QuestionSet 1.20']:[])])];
  const all=new Map(),queue=[...seeds];
  while(queue.length){const name=queue.shift(),key=folder(name);if(all.has(key))continue;const descriptor=JSON.parse(current(key+'/library.json'));
    assert.equal(`${descriptor.machineName} ${descriptor.majorVersion}.${descriptor.minorVersion}`,name,'CURRENT_DESCRIPTOR_IDENTITY_INVALID');all.set(key,descriptor);
    queue.push(...[...(descriptor.preloadedDependencies||[]),...(descriptor.editorDependencies||[])].map(d=>`${d.machineName} ${d.majorVersion}.${d.minorVersion}`));}
  let expected;
  if(profile==='native-sdk'){
    const runtime=new Set(),queue=[...selected];while(queue.length){const name=queue.shift();if(runtime.has(name))continue;runtime.add(name);const d=all.get(folder(name));queue.push(...(d.preloadedDependencies||[]).map(x=>`${x.machineName} ${x.majorVersion}.${x.minorVersion}`));}expected=[...runtime];
  }else if(profile==='normal-standalone')expected=[...all.values()].filter(d=>!d.machineName.startsWith('H5PEditor')&&!['H5P.Column','jQuery.ui'].includes(d.machineName)).map(d=>`${d.machineName} ${d.majorVersion}.${d.minorVersion}`);
  else if(profile==='normal-book')expected=[...all.values()].filter(d=>!d.machineName.startsWith('H5PEditor')).map(d=>`${d.machineName} ${d.majorVersion}.${d.minorVersion}`);
  else{const first=new Set(seeds),machines=new Set(seeds.map(n=>n.split(' ')[0]));for(const d of all.values())if(d.machineName.startsWith('H5PEditor')||machines.has(d.machineName))first.add(`${d.machineName} ${d.majorVersion}.${d.minorVersion}`);expected=[...first];}
  return{profile,seeds,all,expectedDependencies:expected.sort()};
}
function assertPackageMetadata(actual,expected,expectedDependencies){
  assert.ok(Object.hasOwn(actual,'preloadedDependencies'),'PACKAGE_DEPENDENCIES_MISSING');
  assert.deepEqual(dependencies(actual.preloadedDependencies),expectedDependencies,'PACKAGE_DEPENDENCY_PROFILE_CHANGED');
  const a=structuredClone(actual),e=structuredClone(expected);delete a.preloadedDependencies;delete e.preloadedDependencies;
  assertDescriptionMetadata(a,e); // Every author field and own-presence is exact.
}
function assertChildMetadata(actual,expected){
  const a=structuredClone(actual),e=structuredClone(expected);
  if(Object.hasOwn(a,'preloadedDependencies'))a.preloadedDependencies=dependencies(a.preloadedDependencies);
  if(Object.hasOwn(e,'preloadedDependencies'))e.preloadedDependencies=dependencies(e.preloadedDependencies);
  assertDescriptionMetadata(a,e); // Only known structural dependency order differs.
}
function checkLibraries(zip,names,expectation){
  const{all}=expectation;
  assert.deepEqual(names.filter(name=>/^[^/]+\/library\.json$/u.test(name)).map(name=>path.posix.dirname(name)).sort(),[...all.keys()].sort(),'LIBRARY_CLOSURE_CHANGED');
  for(const name of names.filter(name=>name!=='h5p.json'&&!name.startsWith('content/'))){assert.ok(all.has(name.split('/')[0]),'EXTRA_ARCHIVE_LIBRARY_OR_ROOT_FILE');const raw=zip.readFile(name);assert.ok(Buffer.isBuffer(raw)&&raw.equals(current(name)),'INCLUDED_LIBRARY_FILE_BYTES_CHANGED');}
  const runtimeAssetSHA256={},cssAssetSHA256={};for(const[key,descriptor]of all){const raw=zip.readFile(key+'/library.json');assert.ok(Buffer.isBuffer(raw)&&raw.equals(current(key+'/library.json')),'DESCRIPTOR_BYTES_CHANGED');
    for(const asset of [...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])]){assert.ok(safe(asset.path));const name=key+'/'+asset.path,bytes=zip.readFile(name);assert.ok(Buffer.isBuffer(bytes)&&bytes.equals(current(name)),'RUNTIME_BYTES_CHANGED');runtimeAssetSHA256[name]=ownedDescriptionSha(bytes);}
    for(const css of descriptor.preloadedCss||[])Object.assign(cssAssetSHA256,assertVirtualTourCSSAssetClosure({folder:key,cssPath:css.path,cssBuffer:zip.readFile(key+'/'+css.path),readArchiveFile:name=>zip.readFile(name),readCurrentFile:current}).cssAssetSHA256);}
  return{runtimeAssetSHA256,cssAssetSHA256};
}
export function assertOwnedImageDescriptionArchive(buffer, fixture, { reviewedParameters = fixture.params, requireGroundedDescriptions = false, dependencyProfile = 'native-sdk' } = {}) {
  assert.ok(Buffer.isBuffer(buffer)&&buffer.length);const zip=new AdmZip(buffer),entries=zip.getEntries(),names=entries.filter(e=>!e.isDirectory).map(e=>e.entryName);
  assert.equal(new Set(entries.map(e=>e.entryName)).size,entries.length,'DUPLICATE_ENTRY');
  for(const entry of entries){assert.ok(safe(entry.isDirectory?entry.entryName.slice(0,-1):entry.entryName),'UNSAFE_ARCHIVE_PATH');assert.notEqual((entry.header.attr>>>16)&0xf000,0xa000,'ARCHIVE_SYMLINK');}
  const manifest=JSON.parse(zip.readAsText('h5p.json')),parameters=JSON.parse(zip.readAsText('content/content.json'));
  assert.equal(manifest.mainLibrary,fixture.root,'ROOT_LIBRARY_CHANGED');
  assert.ok(dependencyProfile==='native-sdk'||dependencyProfile==='normal-standalone','ARCHIVE_DEPENDENCY_PROFILE_INVALID');
  const expectation=libraryProfile([fixture],dependencyProfile);assertPackageMetadata(manifest,fixture.metadata,expectation.expectedDependencies);
  const{refs,actualSlots}=assertDescriptionParameters(parameters,fixture,name=>zip.readFile('content/'+name),reviewedParameters);
  const paths=[...new Set(refs.map(ref=>'content/'+ref.path))];
  assert.deepEqual(names.filter(name=>name.startsWith('content/')).sort(),['content/content.json',...paths].sort(),'CONTENT_FILE_CLOSURE_CHANGED');
  assert.deepEqual([...new Set(refs.map(ref=>ref.sourcePath))].sort(),[...fixture.files.keys()].sort(),'SOURCE_FILE_REFERENCE_MISSING');
  assert.deepEqual([...new Set(refs.map(ref=>ref.sha256))].sort(),[...new Set([...fixture.files.values()].map(ownedDescriptionSha))].sort(),'SOURCE_BYTE_IDENTITIES_CHANGED');
  const libraries=checkLibraries(zip,names,expectation);
  if(requireGroundedDescriptions)assertGrounded(actualSlots,fixture);
  return {zip,parameters,descriptionSlots:actualSlots,refs,files:paths.length,uniqueByteIdentities:new Set(refs.map(ref=>ref.sha256)).size,
    rootMetadata:manifest,dependencyProfile,expectedDependencies:expectation.expectedDependencies,runtimeAssetSHA256:libraries.runtimeAssetSHA256,cssAssetSHA256:libraries.cssAssetSHA256};
}
export async function assertStrictOwnedImageDescriptionPackage(buffer) {
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'owned-description-sdk-validator-'));
  try{
    const zip=new AdmZip(buffer);for(const entry of zip.getEntries())assert.ok(safe(entry.isDirectory?entry.entryName.slice(0,-1):entry.entryName));zip.extractAllTo(directory,true);
    const config=new H5P.H5PConfig();config.coreApiVersion={...H5P_CORE_API};
    assert.equal(await new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(directory,true,true,false),true);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
}
export function assertOwnedImageDescriptionContainerArchive(buffer, fixtures, expectedRoot) {
  const zip=new AdmZip(buffer),entries=zip.getEntries(),names=entries.filter(e=>!e.isDirectory).map(e=>e.entryName);
  assert.equal(new Set(entries.map(e=>e.entryName)).size,entries.length,'DUPLICATE_ENTRY');
  for(const entry of entries){assert.ok(safe(entry.isDirectory?entry.entryName.slice(0,-1):entry.entryName),'UNSAFE_ARCHIVE_PATH');assert.notEqual((entry.header.attr>>>16)&0xf000,0xa000,'ARCHIVE_SYMLINK');}
  const manifest=JSON.parse(zip.readAsText('h5p.json')),params=JSON.parse(zip.readAsText('content/content.json'));
  assert.equal(manifest.mainLibrary,expectedRoot);const found=[];
  const visit=value=>{if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object'){if(fixtures.some(f=>f.library===value.library))found.push(value);for(const[k,v]of Object.entries(value))if(k!=='metadata'&&k!=='copyright')visit(v);}};visit(params);
  assert.equal(found.length,fixtures.length);
  const refs=[];found.forEach((child,index)=>{assert.equal(child.library,fixtures[index].library);assertChildMetadata(child.metadata,fixtures[index].metadata);refs.push(...assertDescriptionParameters(child.params,fixtures[index],name=>zip.readFile('content/'+name)).refs);});
  const paths=[...new Set(refs.map(r=>'content/'+r.path))];assert.deepEqual(zip.getEntries().filter(e=>!e.isDirectory&&e.entryName.startsWith('content/')).map(e=>e.entryName).sort(),['content/content.json',...paths].sort(),'CONTAINER_CONTENT_CLOSURE_CHANGED');
  assert.ok(Object.hasOwn(NORMAL_CONTAINER_ROOTS,expectedRoot),'UNSUPPORTED_NORMAL_CONTAINER_ROOT');
  const expectation=libraryProfile(fixtures,expectedRoot==='H5P.Column'?'normal-column':'normal-book');
  assert.deepEqual(dependencies(manifest.preloadedDependencies),expectation.expectedDependencies,'CONTAINER_DEPENDENCIES_CHANGED');
  const libraries=checkLibraries(zip,names,expectation);
  return{zip,manifest,params,refs,runtimeAssetSHA256:libraries.runtimeAssetSHA256,cssAssetSHA256:libraries.cssAssetSHA256};
}
