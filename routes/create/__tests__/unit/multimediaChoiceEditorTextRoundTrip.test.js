import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {expect,test} from '@jest/globals';

const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url)));
const result=spawnSync(process.execPath,['routes/create/__tests__/fixtures/runMultimediaChoiceEditorTextRoundTrip.mjs'],{
  cwd:root,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}
});
const report=result.stdout?JSON.parse(result.stdout):null;
test('actual complete editor trees and raw Lumi enforcement run without external services or global vendor changes',()=>{
  expect(result.error).toBeUndefined();expect(result.status).toBe(0);expect(result.stderr).toBe('');
  expect(report).toMatchObject({complete:true,passed:38,failed:0,controllerEquivalentRootPreparation:true,
    actualVendorHashesUnchanged:true,providerCalls:0,applicationServices:0,DBQConnections:0});
  expect(report.afterHashes).toEqual(report.beforeHashes);
  expect(report.cases).toHaveLength(38);
});
test.each(report?.cases||[{name:'runner did not return any cases',passed:false}])('$name',item=>{
  expect(item.passed).toBe(true);expect(item.error).toBeUndefined();
  if(item.kind==='roundtrip'){
    expect(item).toMatchObject({actualWholeForm:true,actualMMCInstances:2,actualTextConstructor:true,actualShowWhen:true,
      actualLumiEnforcer:true,fullProtectedParametersAndChildMetadataPreserved:true,fullRootMetadataAndLicensesPreserved:true,
      independentLocalizationAndImageCommonValues:true,wholeSaveReopenCycles:2,richHTMLBodiesAbove255Preserved:true,CKEditorFocusEditingClaimed:false});
    expect([6,8]).toContain(item.actualImageLibraryInstances);expect(item.callbacks).toBeGreaterThan(120);expect(item.finalReopenedTextFields).toBeGreaterThan(70);
    if(item.name.includes('ampersands')||item.name.includes('quotes')||item.name.includes('apostrophes'))expect(item.maximumSerializedLength).toBeGreaterThan(255);
  }
  if(item.kind==='container-roundtrip')expect(item).toMatchObject({actualWholeContainerForm:true,actualRootLibrary:expect.stringMatching(/^H5P\.(Column 1\.18|QuestionSet 1\.20|InteractiveBook 1\.11)$/),
    rootPreparationCallsPerOpen:1,perChildPreparationCalls:0,actualMMCInstances:2,actualImageLibraryInstances:8,actualLumiEnforcer:true,
    wholeSaveReopenCycles:2,fullContainerAndChildMetadataPreserved:true,sourceParametersUnchanged:true,allProtectedTextPreserved:true});
  if(item.kind==='unmodified')expect(item.actualUnmodifiedOverwriteObserved).toBe(true);
  if(item.kind==='isolation')expect(item).toMatchObject({actualUnrelatedImageLibrary:true,globalImageWidgetsUnchanged:true,globalImageCommonSemanticsUnchanged:true});
  if(item.kind==='input-bound')expect(item).toMatchObject({actualTextValidatorRefused:true,wholeSaveRefused:true});
  if(item.kind==='clear'||item.kind==='toggle')expect(item.actualOfficialClearOrHideCallback).toBe(true);
  if(item.kind.startsWith('source-'))expect(item.actualSourceAdmissionChecked).toBe(true);
});
