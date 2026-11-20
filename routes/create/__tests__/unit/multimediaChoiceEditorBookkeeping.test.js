import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {expect,test} from '@jest/globals';

const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url)));
const result=spawnSync(process.execPath,['routes/create/__tests__/fixtures/runMultimediaChoiceEditorBookkeeping.mjs'],{
  cwd:root,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}
});
const report=result.stdout?JSON.parse(result.stdout):null;
const native=document=>document.parameters.content[0].content;
const images=document=>[native(document).params.media.type,...native(document).params.options.map(option=>option.media)];

test('separate absence probe runs actual whole root Form, nested Library/MetadataForm, raw Lumi and temporary storage',()=>{
  expect(result.error).toBeUndefined();expect(result.status).toBe(0);expect(result.stderr).toBe('');
  expect(report).toMatchObject({complete:true,actualRootLibrary:'H5P.Column 1.18',actualFullRootMetadataForm:true,
    actualNativeLibraryConstructors:true,actualRawLumiEnforcer:true,actualFileContentStorageSaveReload:true,
    rootPreparationCallsPerOpen:1,perChildPreparationCalls:0,actualMMCInstances:1,actualImageInstances:4,
    providerCalls:0,applicationServices:0,DBQConnections:0,realNetworkCalls:0,temporaryStorageRemoved:true});
});

test('the imported root, MMC and four Images actually begin without either bookkeeping field',()=>{
  expect(report.baselineDocument.metadata).not.toHaveProperty('extraTitle');
  expect(report.baselineDocument.metadata).not.toHaveProperty('contentType');
  for(const child of [native(report.baselineDocument),...images(report.baselineDocument)]){
    expect(child.metadata).not.toHaveProperty('extraTitle');expect(child.metadata).not.toHaveProperty('contentType');
  }
  expect(native(report.baselineDocument).metadata.title).toBe('Teacher visual choice question');
});

test('first construction adds only the seven exact per-library native bookkeeping values',()=>{
  expect(report.firstSaveAdditions).toHaveLength(7);
  expect(report.firstSaveAdditions).toEqual(report.stages[0].constructionChanges);
  expect([...report.firstSaveAdditions].sort((a,b)=>a.path.localeCompare(b.path)))
    .toEqual(report.expectedNativeBookkeepingAdditions);
  expect(report.firstSaveAdditions).toContainEqual({kind:'added',path:'/metadata/extraTitle',after:'Synthetic bookkeeping Column'});
  expect(report.firstSaveAdditions).toContainEqual({kind:'added',path:'/parameters/content/0/content/metadata/contentType',after:'Multimedia Choice'});
  expect(report.firstSaveAdditions).toContainEqual({kind:'added',path:'/parameters/content/0/content/metadata/extraTitle',after:'Teacher visual choice question'});
  expect(report.firstSaveAdditions.filter(item=>item.after==='Image')).toHaveLength(4);
});

test('Image disableExtraTitleField preserves absence while root Column never gets a Library contentType assignment',()=>{
  expect(report.actualImageMetadataSettings).toMatchObject({disableExtraTitleField:1});
  expect(report.imageExtraTitleRemainsAbsent).toBe(true);
  expect(report.finalReopenedDocument.metadata).not.toHaveProperty('contentType');
  for(const child of images(report.finalReopenedDocument)){
    expect(child.metadata.contentType).toBe('Image');expect(child.metadata).not.toHaveProperty('extraTitle');
  }
});

test('raw HTML serialization is recorded at each real stage rather than hidden by metadata comparison',()=>{
  const key='/parameters/content/0/content/params/question';
  expect(report.importCanonicalizationChanges).toEqual([{kind:'changed',path:key,
    before:report.originalFixtureDocument.parameters.content[0].content.params.question,
    after:report.baselineDocument.parameters.content[0].content.params.question}]);
  for(const stage of report.stages){
    expect(stage.wholeSaveChanges).toEqual([{kind:'changed',path:key,
      before:stage.beforeDocument.parameters.content[0].content.params.question,
      after:stage.afterWholeSave.parameters.content[0].content.params.question}]);
    expect(stage.rawEnforcerChanges).toEqual([{kind:'changed',path:key,
      before:stage.afterWholeSave.parameters.content[0].content.params.question,
      after:stage.afterRawEnforcer.parameters.content[0].content.params.question}]);
    expect(stage.afterWholeSave.parameters.content[0].content.params.question).toContain('<br>');
    expect(stage.afterRawEnforcer.parameters.content[0].content.params.question).toContain('<br />');
    expect(stage.storageReloadChanges).toEqual([]);
  }
});

test('two actual saves and final reopen stabilize without changing any previously supplied teacher value',()=>{
  expect(report.stages).toHaveLength(2);
  for(const stage of report.stages)expect(stage.existingTeacherChanges).toEqual([]);
  expect(report.stages[1].changes).toEqual([]);
  expect(report.stages[1].beforeDocument).toEqual(report.stages[1].afterStorageReload);
  expect(report.finalReopenedDocument).toEqual(report.stages[1].afterStorageReload);
  expect(report).toMatchObject({sourceDocumentUnchanged:true,existingTeacherFieldsUnchanged:true,twoSaveReopenCyclesStable:true});
});

test('real temporary content storage preserves all three teacher image byte hashes',()=>{
  expect(report.fileHashes).toHaveLength(3);
  for(const file of report.fileHashes){
    expect(file.sourceSHA256).toMatch(/^[a-f0-9]{64}$/);expect(file.storedSHA256).toBe(file.sourceSHA256);
  }
});

test('actual vendor constructors and the frozen nested response helper remain byte-identical',()=>{
  expect(report.actualVendorAndHelperUnchanged).toBe(true);
  expect(report.afterHashes).toEqual(report.beforeHashes);
  expect(report.sourceAttribution.contentType).toMatchObject({assignment:'that.params.metadata.contentType = library.title;',
    stage:'native Library construction before whole Save'});
  expect(report.sourceAttribution.extraTitle.stage).toBe('native MetadataForm construction before whole Save');
});
