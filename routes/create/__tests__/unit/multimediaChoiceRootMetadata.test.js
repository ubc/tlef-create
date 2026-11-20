import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {test,expect} from '@jest/globals';
import {getStudioCatalog} from '../../services/h5pStudioCatalog.js';
import {MultimediaChoiceOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import {multimediaChoiceOwnedFixture} from '../fixtures/multimediaChoiceOwnedFixture.js';
const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url)));
const report=JSON.parse(execFileSync(process.execPath,[path.join(root,'routes/create/__tests__/fixtures/runMultimediaChoiceRootMetadata.mjs')],
  {cwd:root,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'},encoding:'utf8'}));
const libraries=getStudioCatalog().libraries;
test('the actual unmodified MetadataForm reproduces three unstable source serializations without changing authors',()=>{
  expect(report).toMatchObject({actualUnmodifiedMetadataForm:true,fullEditorSaveClaimed:false,realNetwork:false,services:false});
  for(const label of ['raw-quotes','amp-entity','double-amp-entity']){
    const row=report.cases.find(item=>item.label===label);expect(row).toMatchObject({titleStable:false,aliasStable:false,authorsUnchanged:true});
    const source=multimediaChoiceOwnedFixture({rootTitle:row.sourceTitle,rootExtraTitle:row.sourceExtraTitle}).source;
    expect(()=>policy.validateSource(source,libraries)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
  }
});
test.each(['canonical-quote','plain-amp','Unicode','one-character','255 CJK','252 serialized canonical quotes'])(
  'actual MetadataForm stable boundary %s is admitted without metadata normalization',label=>{
    const row=report.cases.find(item=>item.label===label);expect(row).toMatchObject({titleStable:true,aliasStable:true,titleValid:true,extraValid:true,authorsUnchanged:true,inputMax:'255'});
    const source=multimediaChoiceOwnedFixture({rootTitle:row.sourceTitle,rootExtraTitle:row.sourceExtraTitle}).source;
    expect(policy.validateSource(source,libraries).metadata).toEqual(source.metadata);
  });
test.each(['256 CJK','NFD pre-NFC over255','NFC expansion beyond255','258 serialized canonical quotes','255 visible canonical quotes'])(
  'source %s exceeds the explicit raw-visible/NFC admission limit even though native Text validate does not enforce its implicit maxlength',label=>{
    const row=report.cases.find(item=>item.label===label);expect(row.inputMax).toBe('255');expect(row.titleValid).toBe(true);
    expect(()=>policy.validateSource(multimediaChoiceOwnedFixture({rootTitle:row.sourceTitle,rootExtraTitle:row.sourceExtraTitle}).source,libraries)).toThrow();
  });
test('the official form adds its missing alias bookkeeping; AI/private no-op still preserves the original absence',()=>{
  const row=report.cases.find(item=>item.label==='missing-alias');expect(row).toMatchObject({sourceAliasPresent:false,savedAliasPresent:true,titleStable:true,aliasStable:false});
  expect(row.savedExtraTitle).toBe(row.sourceTitle);
  const source=multimediaChoiceOwnedFixture({rootTitle:row.sourceTitle}).source;
  expect(policy.validateSource(source,libraries).metadata).toEqual(source.metadata);expect(source.metadata).not.toHaveProperty('extraTitle');
});
test.each(['h5p-schema.json','save-metadata.json'])('installed %s root title schema and policy reject serialized258 while admitting252',file=>{
  const require=createRequire(import.meta.url),Ajv=require('ajv').default,schema=require('@lumieducation/h5p-server/build/src/schemas/'+file);
  expect(schema.properties.title.pattern).toBe('^.{1,255}$');const validate=new Ajv().compile(schema.properties.title);
  for(const[count,accepted]of [[42,true],[43,false]]){
    const title='&quot;'.repeat(count),source=multimediaChoiceOwnedFixture({rootTitle:title,rootExtraTitle:title}).source;
    expect(validate(title)).toBe(accepted);if(accepted)expect(policy.validateSource(source,libraries).metadata).toEqual(source.metadata);
    else expect(()=>policy.validateSource(source,libraries)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
  }
});
