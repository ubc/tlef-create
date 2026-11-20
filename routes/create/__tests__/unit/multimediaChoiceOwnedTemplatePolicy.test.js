import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { expect,test } from '@jest/globals';
import { getStudioCatalog,libraryProblems } from '../../services/h5pStudioCatalog.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { createOwnedImagePackage } from '../../../../e2e/support/ownedImagePackage.mjs';
import { MULTIMEDIA_CHOICE_LIBRARY,MultimediaChoiceOwnedTemplatePolicy,validateMultimediaChoiceSource,collectMultimediaChoiceKinds,
  extractMultimediaChoiceSlots,mergeMultimediaChoiceExactPatches,stripMultimediaChoiceProtectedComparison } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { multimediaChoiceNativeReviewContext } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { buildMultimediaChoiceTeacherTaskReviewContext } from '../../services/multimediaChoiceActivityContracts.js';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
const libraries=getStudioCatalog().libraries,root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const clone=value=>structuredClone(value),inventory=params=>extractMultimediaChoiceSlots(params,{idFactory:()=> 'server-question-slot'});
const unchanged=slots=>slots.map(slot=>({slotId:slot.id,text:slot.text}));
const failure=work=>expect(work).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
test.each([true,false])('image-only source preserves native booleanretry%s, childUUID/alt/order/correct keys, files and fullroot/childlicense',retry=>{
  const fixture=multimediaChoiceOwnedFixture({retry,header:true}),before=clone(fixture.source),result=validateMultimediaChoiceSource(fixture.source,libraries);
  expect(result.parameters).toEqual(before.parameters);expect(result.metadata).toEqual(before.metadata);expect(fixture.source).toEqual(before);
  expect(result.media.size).toBe(3);expect(result.kinds.size).toBe(3);expect(result.parameters.behaviour.enableRetry).toBe(retry);
  expect(result.parameters.options.map(option=>option.correct)).toEqual([true,false,true]);
  for(const option of before.parameters.options){const child=option.media,file=child.params.file;expect(child.library).toBe('H5P.Image 1.1');
    expect(child.subContentId).toMatch(/^[a-f0-9-]{36}$/);expect(child.params.alt).toContain('Teacher');expect(result.media.get(file.path)).toEqual(file);
    expect(file.copyright).toMatchObject({license:'CC BY',version:'4.0',author:'Synthetic QA teacher'});expect(child.metadata).toMatchObject({license:'CC BY',licenseVersion:'4.0'});
    expect(sha(fixture.files.get(file.path))).toMatch(/^[a-f0-9]{64}$/);expect(option).not.toHaveProperty('id');}
  expect(result.metadata).toMatchObject({license:'CC BY',licenseVersion:'4.0',authors:[{name:'Synthetic QA teacher',role:'Author'}]});
});
test('inert optional topmedia defaults and absent childIDs/metadata remain exactlyabsent; no generatedUUID replacement',()=>{
  const source=multimediaChoiceOwnedFixture().source;delete source.parameters.options[0].media.subContentId;delete source.parameters.options[0].media.metadata;
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
  expect(source.parameters.media).toEqual({disableImageZooming:false});expect(mergeMultimediaChoiceExactPatches(source.parameters,inventory(source.parameters),unchanged(inventory(source.parameters)))).toEqual(source.parameters);
});
test('actual Lumi ContentMetadata optionalundefined is JSONabsence, while populatedroot/childauthors/license fields remain exact',()=>{
  const source=multimediaChoiceOwnedFixture({header:true}).source;source.metadata=new ContentMetadata(source.metadata);source.parameters.options[0].media.metadata=new ContentMetadata(source.parameters.options[0].media.metadata);
  const expected=JSON.parse(JSON.stringify(source)),result=validateMultimediaChoiceSource(source,libraries);
  expect(result.parameters).toEqual(expected.parameters);expect(result.metadata).toEqual(expected.metadata);
});
const plainTextPaths=[];
for(const field of libraries.get(MULTIMEDIA_CHOICE_LIBRARY).semantics.find(field=>field.name==='l10n').fields){
  if(field.type==='text'&&field.widget!=='html')plainTextPaths.push(['l10n',field.name]);
  if(field.type==='group')for(const child of field.fields)if(child.type==='text'&&child.widget!=='html')plainTextPaths.push(['l10n',field.name,child.name]);
}
plainTextPaths.push(['overallFeedback',0,'feedback']);
for(const prefix of [['options',0,'media','params'],['media','type','params']])for(const name of ['alt','title','contentName','expandImage','minimizeImage'])plainTextPaths.push([...prefix,name]);
const assign=(root,path,value)=>{const parent=path.slice(0,-1).reduce((node,key)=>node[key],root);parent[path.at(-1)]=value;};
test.each(plainTextPaths)('protected Text path %j permits normal quotes and canonical entities without changing the teacher source',(...path)=>{
  // Jest expands array rows, so reconstruct the complete native path.
  const source=multimediaChoiceOwnedFixture({header:true}).source;
  assign(source.parameters,path,'Teacher "quoted" &amp; literal &amp;amp; 中文 2 &lt; 3');const before=clone(source);
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(before.parameters);expect(source).toEqual(before);
});
test.each(['root localization','feedback','option alt','header title'])('%s protected Text uses visible raw/NFC255, not serialized entity length',name=>{
  const source=multimediaChoiceOwnedFixture({header:true}).source,path=name==='root localization'?['l10n','retryText']:name==='feedback'?['overallFeedback',0,'feedback']:
    name==='option alt'?['options',0,'media','params','alt']:['media','type','params','title'];
  assign(source.parameters,path,'&amp;'.repeat(255));expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
  for(const value of ['x'.repeat(256),'e\u0301'.repeat(255),'\u0344'.repeat(255),'Teacher\nlabel','Teacher\rlabel','Teacher&#10;label',' Teacher','Teacher ','\u0000','\u007f',null]){
    assign(source.parameters,path,value);failure(()=>validateMultimediaChoiceSource(source,libraries));
  }
  assign(source.parameters,path,'e\u0301'.repeat(120));expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
});
test('optional empty title/feedback and absent values are exact, but required labels cannot be blank or unstable',()=>{
  const source=multimediaChoiceOwnedFixture().source;source.parameters.options[0].media.params.title='';source.parameters.overallFeedback[0].feedback='';
  source.parameters.l10n.shouldCheck='';source.parameters.l10n.noAnswer='';delete source.parameters.options[1].media.params.title;
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
  for(const value of ['', ' ',null]){const invalid=clone(source);invalid.parameters.l10n.retryText=value;failure(()=>validateMultimediaChoiceSource(invalid,libraries));}
  for(const value of [' ',null]){const invalid=clone(source);invalid.parameters.options[0].media.params.title=value;failure(()=>validateMultimediaChoiceSource(invalid,libraries));}
});
test.each(['option','header'])('decorative %s Image requires absent alt, matching actual ShowWhen deletion instead of silently dropping teacher data',where=>{
  const source=multimediaChoiceOwnedFixture({header:true}).source,params=where==='option'?source.parameters.options[0].media.params:source.parameters.media.type.params;
  params.decorative=true;delete params.alt;expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
  for(const value of [null,'',' ','Teacher hidden alt']){params.alt=value;const before=clone(source);failure(()=>validateMultimediaChoiceSource(source,libraries));expect(source).toEqual(before);}
  delete params.alt;params.decorative=false;failure(()=>validateMultimediaChoiceSource(source,libraries));
});
test('slotinventory contains requiredquestionbody only; choices/keys/media/alt/copyright/UUIDs are notmodelinstructions',()=>{
  const source=multimediaChoiceOwnedFixture().source,slots=inventory(source.parameters);
  expect(slots).toEqual([{id:'server-question-slot',kind:'body',path:['question'],text:'Use the teacher-defined visual task & source context.\nPreserve the original correct image choices.',maxLength:2000,label:'Question body'}]);
  for(const option of source.parameters.options)for(const term of [option.media.params.file.path,option.media.params.alt,option.media.subContentId,'CC BY'])expect(JSON.stringify(slots)).not.toContain(term);
});
test('no-op keeps trustedrichHTML/entity/br exact; changedbody is escapedp/br and preservesallteacher fields',()=>{
  const source=multimediaChoiceOwnedFixture().source;source.parameters.question='<h2>Teacher &amp; original target</h2><p>Keep <strong>this</strong> question.<br/>Second line.</p>';
  const result=validateMultimediaChoiceSource(source,libraries),slots=inventory(result.parameters);expect(mergeMultimediaChoiceExactPatches(result.parameters,slots,unchanged(slots))).toEqual(source.parameters);
  const text='Which "teacher" image? & use 2 < 3.\r\n第二行',changed=mergeMultimediaChoiceExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]);
  expect(changed.question).toBe('<p>Which "teacher" image? &amp; use 2 &lt; 3.<br>第二行</p>');
  expect(inventory(changed)[0].text).toBe(text.replace('\r\n','\n'));expect(stripMultimediaChoiceProtectedComparison(changed)).toEqual(stripMultimediaChoiceProtectedComparison(source.parameters));
  expect(validateMultimediaChoiceSource({...source,parameters:changed},libraries).parameters).toEqual(changed);
});
test.each([
  ['<p>Select images showing:</p><ul><li>energy transfer</li><li>sugar storage</li></ul>','Select images showing:\nenergy transfer\nsugar storage'],
  ['<ol>\n <li>First target</li>\n <li>Second target</li>\n</ol>','First target\nSecond target'],
  ['<h2>Teacher heading</h2><p>Use Photo<strong>synthesis</strong> and <em>sugar</em> storage.</p>','Teacher heading\nUse Photosynthesis and sugar storage.'],
  ['<p>First paragraph</p> \n <p>Second paragraph<br><br>Third line</p>','First paragraph\nSecond paragraph\n\nThird line'],
  ['<table><tbody><tr><th>Input</th><th>Output</th></tr><tr><td>Energy</td><td>Sugar</td></tr></tbody></table>','Input\tOutput\nEnergy\tSugar'],
  ['<div>First block</div><blockquote>Second block</blockquote><p>Third block</p>','First block\nSecond block\nThird block'],
  ['<p>Teacher &amp;amp; literal entity &amp; text</p>','Teacher &amp; literal entity & text']
])('original question projection preserves structural text boundaries, not a claim of source tag admission %#',(html,text)=>{
  const source=multimediaChoiceOwnedFixture().source;source.parameters.question=html;const before=clone(source);
  const slots=inventory(source.parameters);expect(slots[0].text).toBe(text);expect(source).toEqual(before);
  expect(mergeMultimediaChoiceExactPatches(source.parameters,slots,unchanged(slots))).toEqual(before.parameters);
});
test('actual Lumi HTML enforcer removes lists/tables/blockquote, so source admission refuses rather than hiding a lossy no-op save',async()=>{
  const Enforcer=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
  const enforcer=new Enforcer({getSemantics:async name=>libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics});
  for(const html of ['<p>Select:</p><ul><li>energy transfer</li><li>sugar storage</li></ul>',
    '<table><tbody><tr><th>Input</th><th>Output</th></tr><tr><td>Energy</td><td>Sugar</td></tr></tbody></table>','<blockquote>Teacher target</blockquote>']){
    const source=multimediaChoiceOwnedFixture().source;source.parameters.question=html;const original=clone(source),saved=clone(source.parameters);
    await enforcer.enforceSemanticStructure(saved,{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3});
    expect(saved.question).not.toBe(html);failure(()=>validateMultimediaChoiceSource(source,libraries));expect(source).toEqual(original);
  }
  const source=multimediaChoiceOwnedFixture().source;source.parameters.question='<h2>Teacher target</h2><p>Use <strong>source context</strong>.<br/>Second line.</p>';
  const actual=clone(source.parameters);await enforcer.enforceSemanticStructure(actual,{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3});
  expect(actual.question).toBe(source.parameters.question.replaceAll('<br/>','<br />'));
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
});
test('all native-supported safe question and confirmation tags roundtrip instead of being silently removed by common HTML normalization',async()=>{
  const Enforcer=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
  const enforcer=new Enforcer({getSemantics:async name=>libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics});
  for(const [path,tags] of [
    [['question'],['p','br','strong','em','sub','sup','h2','h3','pre','code','div','span','b','i']],
    [['l10n','confirmCheck','body'],['p','br','strong','em','code','div','span','b','i','del','u','s']],
    [['l10n','confirmRetry','body'],['p','br','strong','em','code','div','span','b','i','del','u','s']]
  ])for(const tag of tags){
    const source=multimediaChoiceOwnedFixture().source,parent=path.slice(0,-1).reduce((node,key)=>node[key],source.parameters);
    parent[path.at(-1)]=tag==='br'?'Teacher<br/>target':`<${tag}>Teacher &amp; target</${tag}>`;
    const before=clone(source),saved=clone(source.parameters);await enforcer.enforceSemanticStructure(saved,{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3});
    expect(path.reduce((node,key)=>node[key],saved)).toBe(parent[path.at(-1)].replaceAll('<br/>','<br />'));
    expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
    expect(mergeMultimediaChoiceExactPatches(source.parameters,inventory(source.parameters),unchanged(inventory(source.parameters)))).toEqual(source.parameters);
    expect(source).toEqual(before);
  }
});
test('native review helper exposes original question text only, not image paths/alt/key/child IDs/licenses',()=>{
  const source=multimediaChoiceOwnedFixture({header:true}).source,original=clone(source);
  const context=multimediaChoiceNativeReviewContext({library:source.library,parameters:source.parameters});
  expect(context).toEqual({trustedBaselineTaskInstructions:buildMultimediaChoiceTeacherTaskReviewContext(inventory(source.parameters)[0].text)});
  const serialized=JSON.stringify(context);for(const option of source.parameters.options)for(const value of[
    option.media.params.file.path,option.media.params.alt,option.media.subContentId,'CC BY','computedSettings','correct'])expect(serialized).not.toContain(value==='correct'?'"correct":':value);
  expect(source).toEqual(original);expect(multimediaChoiceNativeReviewContext({library:'H5P.MultiChoice 1.16',parameters:{}})).toEqual({});
  expect(multimediaChoiceNativeReviewContext({library:'H5P.MultiMediaChoice 0.4',parameters:{}})).toEqual({});
  failure(()=>multimediaChoiceNativeReviewContext({library:source.library,parameters:{}}));
});
test('protectedcomparison preserveslibrarychildren/keys/options/order/layout/retry/confirmation/feedback/a11y/metadata',()=>{
  const source=multimediaChoiceOwnedFixture({header:true}).source,allowed=clone(source);allowed.parameters.question='Changedbody';allowed.metadata.title='App title';
  expect(stripMultimediaChoiceProtectedComparison(source)).not.toEqual(stripMultimediaChoiceProtectedComparison(allowed));
  expect(stripMultimediaChoiceProtectedComparison(source,{allowMetadataTitle:true})).not.toEqual(stripMultimediaChoiceProtectedComparison(allowed,{allowMetadataTitle:true}));
  for(const mutate of [v=>v.parameters.options.reverse(),v=>{v.parameters.options[1].correct=true;},v=>{v.parameters.options[0].media.params.alt='Invented';},
    v=>{v.parameters.options[0].media.subContentId='aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';},v=>{v.parameters.behaviour.enableRetry=false;},
    v=>{v.parameters.behaviour.aspectRatio='auto';},v=>{v.parameters.behaviour.passPercentage=50;},v=>{v.parameters.behaviour.confirmCheckDialog=true;},
    v=>{v.parameters.overallFeedback[0].feedback='Changed';},v=>{v.parameters.l10n.retry='Changed';},v=>{v.parameters.media.type.metadata.license='U';},
    v=>{v.parameters.options[1].media.params.file.copyright.license='U';},v=>{v.metadata.authors[0].name='Other';}]){
    const other=clone(source);mutate(other);expect(stripMultimediaChoiceProtectedComparison(other)).not.toEqual(stripMultimediaChoiceProtectedComparison(source));}
});
test.each(['T','Teacher &quot;quoted&quot;','Teacher &#039;quoted&#039;','Teacher & literal','教师 中文 🙂','文'.repeat(255),'&quot;'.repeat(42)])(
  'native-stable MMC metadata title %s preserves full metadata and matching alias exactly', title=>{
    const source=multimediaChoiceOwnedFixture({header:true}).source;source.metadata.title=title;source.metadata.extraTitle=title;
    const before=clone(source);expect(validateMultimediaChoiceSource(source,libraries).metadata).toEqual(before.metadata);expect(source).toEqual(before);
    delete source.metadata.extraTitle;expect(validateMultimediaChoiceSource(source,libraries).metadata).not.toHaveProperty('extraTitle');
  });
test.each([undefined,null,'',' ',' Teacher ','Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal',
  'Teacher\ntext','Teacher\rtext','Teacher\u0000text','文'.repeat(256),'&quot;'.repeat(43),'e\u0301'.repeat(128),'\u0344'.repeat(128),'\uD800']) (
  'unstable or out-of-range root metadata title %j requires teacher official Save/reload/repin',title=>{
    const source=multimediaChoiceOwnedFixture().source;source.metadata.title=title;
    expect(()=>validateMultimediaChoiceSource(source,libraries)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
  });
test.each([null,'','Different teacher title','Teacher &amp; title'])(
  'a present extraTitle %j cannot disagree with title or be silently synchronized',extraTitle=>{
    const source=multimediaChoiceOwnedFixture().source;source.metadata.extraTitle=extraTitle;failure(()=>validateMultimediaChoiceSource(source,libraries));
  });
test.each(['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal','Teacher &quot;quoted&quot;','Teacher & literal','教师 中文 🙂'])(
  'the root-only stability boundary does not reject preserved Image child metadata %s',title=>{
    const source=multimediaChoiceOwnedFixture({header:true}).source;
    for(const child of [source.parameters.media.type,...source.parameters.options.map(option=>option.media)]){child.metadata.title=title;child.metadata.extraTitle=title;}
    expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
  });
test('canonical2–20imageoptions and booleanRetry/solutions/confirm modes preservevalues withoutPair-styleflattening',()=>{
  const source=multimediaChoiceOwnedFixture().source;source.parameters.options=Array.from({length:20},(_,i)=>({...clone(source.parameters.options[i%3]),correct:i%2===0}));
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);source.parameters.options=source.parameters.options.slice(0,2);
  source.parameters.behaviour.enableSolutionsButton=false;source.parameters.behaviour.confirmCheckDialog=true;source.parameters.behaviour.confirmRetryDialog=true;
  expect(validateMultimediaChoiceSource(source,libraries).parameters).toEqual(source.parameters);
});
test.each(['missing body','empty body','null body','one option','21 options','no correct','wrong correcttype','flat image','audio option','video option','poster',
  'audio header','flat header','missing file','zero width','wrong MIME','missing feedback','empty feedback','backwardrange','missingpass','zeropass','negativepass','above100pass','radio2correct','Pairbooleanbehaviour','numberlayout'])
('unsupported/nativehazard %s source refusesbefore futurepaidcalls',kind=>{
  const source=multimediaChoiceOwnedFixture().source,p=source.parameters;
  if(kind==='missing body')delete p.question;if(kind==='empty body')p.question=' ';if(kind==='null body')p.question=null;
  if(kind==='one option')p.options.pop(),p.options.pop();if(kind==='21 options')p.options=Array.from({length:21},()=>clone(p.options[0]));
  if(kind==='no correct')p.options.forEach(option=>{option.correct=false;});if(kind==='wrong correcttype')p.options[0].correct='true';
  if(kind==='flat image')p.options[0].media=p.options[0].media.params.file;if(kind==='audio option')p.options[0].media.library='H5P.Audio 1.5';if(kind==='video option')p.options[0].media.library='H5P.Video 1.6';
  if(kind==='poster')p.options[0].poster=clone(p.options[0].media.params.file);if(kind==='audio header')p.media.type={library:'H5P.Audio 1.5',params:{}};if(kind==='flat header')p.media.type=clone(p.options[0].media.params.file);
  if(kind==='missing file')delete p.options[0].media.params.file;if(kind==='zero width')p.options[0].media.params.file.width=0;if(kind==='wrong MIME')p.options[0].media.params.file.mime='image/svg+xml';
  if(kind==='missing feedback')delete p.overallFeedback;if(kind==='empty feedback')p.overallFeedback=[];if(kind==='backwardrange')p.overallFeedback[0].from=101;
  if(kind==='missingpass')delete p.behaviour.passPercentage;if(kind==='zeropass')p.behaviour.passPercentage=0;if(kind==='negativepass')p.behaviour.passPercentage=-1;if(kind==='above100pass')p.behaviour.passPercentage=101;
  if(kind==='radio2correct')p.behaviour.questionType='single';if(kind==='Pairbooleanbehaviour')p.behaviour=true;if(kind==='numberlayout')p.behaviour.maxAlternativesPerRow=3;
  const before=clone(source);failure(()=>validateMultimediaChoiceSource(source,libraries));expect(source).toEqual(before);
});
test.each(['root','optionID','optionquestion','child unknown','file unknown','childparams unknown','badUUID','l10n unknown','behaviour unknown'])
('unknown %s authoredfield refuses instead of silentlydroppingteacherdata',kind=>{
  const source=multimediaChoiceOwnedFixture().source,p=source.parameters;
  if(kind==='root')p.invented=true;if(kind==='optionID')p.options[0].id='Invented';if(kind==='optionquestion')p.options[0].text='Invented';
  if(kind==='child unknown')p.options[0].media.key='Invented';if(kind==='file unknown')p.options[0].media.params.file.script='Unsafe';
  if(kind==='childparams unknown')p.options[0].media.params.question='Invented';if(kind==='badUUID')p.options[0].media.subContentId='wrong-id';
  if(kind==='l10n unknown')p.l10n.invented='Unknown';if(kind==='behaviour unknown')p.behaviour.randomAnswers=true;failure(()=>validateMultimediaChoiceSource(source,libraries));
});
test.each(['https://example.invalid/image.png','../image.png','/image.png','images/../image.png','images//image.png','data:image/png,x','blob:asset'])
('unsafeimagepath %s refuses',value=>{const source=multimediaChoiceOwnedFixture().source;source.parameters.options[0].media.params.file.path=value;failure(()=>validateMultimediaChoiceSource(source,libraries));});
test.each(['script','unsafeattribute','unsupportedsection','alt HTML','l10n HTML','invalidunicode','function','symbol','arrayundefined','arrayproperty','map','unsafekey'])
('sanitizerdestructive/nonJSON %s source refuses without editing',kind=>{
  const source=multimediaChoiceOwnedFixture().source,p=source.parameters;
  if(kind==='script')p.question='<p>Question<script>unsafe()</script></p>';if(kind==='unsafeattribute')p.question='<p onclick="unsafe()">Question</p>';
  if(kind==='unsupportedsection')p.question='<section>Teacher question</section>';if(kind==='alt HTML')p.options[0].media.params.alt='<b>Alt</b>';if(kind==='l10n HTML')p.l10n.retryText='<b>Retry</b>';
  if(kind==='invalidunicode')p.question='\uD800';if(kind==='function')source.metadata.extra=()=>{};if(kind==='symbol')source.metadata[Symbol('unsafe')]=true;
  if(kind==='arrayundefined')p.options.push(undefined);if(kind==='arrayproperty')p.options.toJSON=()=>[];if(kind==='map')source.metadata.extra=new Map();
  if(kind==='unsafekey')source.metadata.extra=JSON.parse('{"__proto__":{"x":true}}');failure(()=>validateMultimediaChoiceSource(source,libraries));
});
test.each(['foreignID','missing','duplicate','nativepath','key','wrongpath','wrongtext','wronglimit','wrongkind','extraslot'])
('forged %s patch/inventory cannot authorize image/key updates',kind=>{
  const source=multimediaChoiceOwnedFixture().source,before=clone(source),slots=inventory(source.parameters),patches=unchanged(slots);
  if(kind==='foreignID')patches[0].slotId='foreign';if(kind==='missing')patches.pop();if(kind==='duplicate')patches.push(clone(patches[0]));
  if(kind==='nativepath')patches[0].path='images/foreign.png';if(kind==='key')patches[0].correct=true;if(kind==='wrongpath')slots[0].path=['options',0,'media','params','alt'];
  if(kind==='wrongtext')slots[0].text='Invented';if(kind==='wronglimit')slots[0].maxLength=999999;if(kind==='wrongkind')slots[0].kind='alt';if(kind==='extraslot')slots.push(clone(slots[0]));
  failure(()=>mergeMultimediaChoiceExactPatches(source.parameters,slots,patches));expect(source).toEqual(before);
});
test('actualLumiEnforcer preserves2000plain/math/entity/quote/newline body plusprotectedteacherfields; no serializedmax clipping',async()=>{
  const require=createRequire(import.meta.url),SemanticsEnforcer=require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
  const source=multimediaChoiceOwnedFixture().source,slots=inventory(source.parameters);
  for(const text of ['字'.repeat(2000),'&'.repeat(2000),'<'.repeat(2000),'Which "teacher" image? & use 2 < 3.\n第二行']){
    const changed=mergeMultimediaChoiceExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]),actual=clone(changed);
    await new SemanticsEnforcer({getSemantics:async name=>libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics})
      .enforceSemanticStructure(actual,{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3});
    // Only the actual native HTML enforcer's br serialization is accepted;
    // do not strip markup or excuse any text/key/protected-field differences.
    expect(actual.question).toBe(changed.question.replaceAll('<br>','<br />'));expect(inventory(actual)[0].text).toBe(text);
    expect(validateMultimediaChoiceSource({...source,parameters:actual},libraries).parameters).toEqual(actual);
    expect(actual.options.map(option=>option.correct)).toEqual(source.parameters.options.map(option=>option.correct));
  }
  for(const text of ['字'.repeat(2001),'','<img src=x>','https://example.invalid','\uD800'])failure(()=>mergeMultimediaChoiceExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]));
});
test('registered template lane requires exact healthy0.3.44 root/Image/editor dependencies and originalsemantics',()=>{
  const source=multimediaChoiceOwnedFixture().source,current=libraries.get(MULTIMEDIA_CHOICE_LIBRARY),before=JSON.stringify(current.semantics),wrong=new Map(libraries);
  wrong.set(MULTIMEDIA_CHOICE_LIBRARY,{...current,descriptor:{...current.descriptor,patchVersion:43}});failure(()=>validateMultimediaChoiceSource(source,wrong));
  for(const name of ['H5P.Image 1.1','H5P.Question 1.5','H5PEditor.RangeList 1.0','H5PEditor.ShowWhen 1.0']){const missing=new Map(libraries);missing.delete(name);failure(()=>validateMultimediaChoiceSource(source,missing));}
  const missing=new Map(libraries);missing.set(MULTIMEDIA_CHOICE_LIBRARY,{...current,directory:'/nonexistent-multimedia-choice'});failure(()=>validateMultimediaChoiceSource(source,missing));
  expect(MultimediaChoiceOwnedTemplatePolicy).toMatchObject({library:'H5P.MultiMediaChoice 0.3',graded:true,version:'multimedia-choice-owned-question-v2'});
  expect(getH5PTypeAdapter('multimedia-choice')).toMatchObject({mainLibrary:'H5P.MultiMediaChoice 0.3',graded:true,requiresNativeTemplate:true});expect(JSON.stringify(current.semantics)).toBe(before);
});
test('actuallicensed3PNGpackage passesLumiPackageValidator withfullmetadata/childUUID/keys/assets; zero modelmedia',async()=>{
  const fixture=multimediaChoiceOwnedFixture({header:true}),cwd=process.cwd();let buffer;
  try{process.chdir(root);buffer=await createOwnedImagePackage({library:fixture.source.library,title:fixture.source.metadata.title,metadata:fixture.source.metadata,params:fixture.source.parameters,images:fixture.files,childLibraries:['H5P.Image 1.1']});}finally{process.chdir(cwd);}
  const zip=new AdmZip(buffer),manifest=JSON.parse(zip.readAsText('h5p.json'));expect(manifest).toMatchObject({...fixture.source.metadata,mainLibrary:'H5P.MultiMediaChoice'});
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(fixture.source.parameters);expect(zip.getEntries().filter(entry=>entry.entryName.startsWith('content/')&&!entry.isDirectory)).toHaveLength(4);
  for(const[filename,bytes]of fixture.files){expect(sha(zip.readFile(`content/${filename}`))).toBe(sha(bytes));expect(bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));}
  const queue=[...manifest.preloadedDependencies],seen=new Set();let count=0;
  while(queue.length){const dep=queue.shift(),folder=`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`;if(seen.has(folder))continue;seen.add(folder);const descriptor=JSON.parse(zip.readAsText(`${folder}/library.json`));
    for(const asset of[...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])]){expect(zip.readFile(`${folder}/${asset.path}`).length).toBeGreaterThan(0);count++;}queue.push(...(descriptor.preloadedDependencies||[]));}
  expect(count).toBeGreaterThan(10);expect(JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json')).patchVersion).toBe(44);
  const css=zip.readAsText('H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.css');
  for(const match of css.matchAll(/url\(([^)]+)\)/g))expect(zip.readFile('H5P.MultiMediaChoice-0.3/dist/'+match[1]).length).toBeGreaterThan(0);
  const require=createRequire(import.meta.url),PackageValidator=require('@lumieducation/h5p-server/build/src/PackageValidator.js').default,{H5PConfig}=require('@lumieducation/h5p-server'),config=new H5PConfig();config.coreApiVersion={...H5P_CORE_API};
  const directory=await mkdtemp(path.join(os.tmpdir(),'owned-multimedia-choice-package-'));try{zip.extractAllTo(directory,true);expect(await new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(directory,true,true,false)).toBe(true);}finally{await rm(directory,{recursive:true,force:true});}
});
test('actualunmodifiednative/editor: wrong0/2→Retry→partial1/2→Retry→keyboardfull2/2; snapshotandanswered areconsistent',()=>{
  const proof=JSON.parse(execFileSync(process.execPath,['routes/create/__tests__/fixtures/runMultimediaChoiceRuntime.mjs'],{cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}}));
  expect(proof).toMatchObject({realNetwork:false,scoreStateOrEventsMutated:false,physicalPointerClaimed:false,fullCKEditorClaimed:false,
    native:{roles:['checkbox','checkbox','checkbox'],tabIndexes:[0,0,0],wrong:{score:0,max:2},partial:{score:1,max:2},full:{score:2,max:2},afterRetry:{score:0,given:false}},
    retryfalse:{retryClass:null},retrytrue:{arrowRightFocusedIndex:1},editor:{fieldType:'text',widget:'html',nativeMaxLength:null,bodyPath:['question']},
    missingFeedback:{checkError:"Cannot read properties of undefined (reading 'length')"}});
  expect(proof.native.full.trace.map(statement=>[statement.verb.id.split('/').at(-1),statement.result.score.raw,statement.result.score.max,statement.result.success])).toEqual([['answered',0,2,false],['answered',1,2,false],['answered',2,2,true]]);
  expect(proof.native.wrong.snapshot.result).toMatchObject({score:{raw:0,max:2},success:false});expect(proof.native.full.snapshot.result).toMatchObject({score:{raw:2,max:2},success:true});
  expect(proof.editor.cases.find(item=>item.name==='amp2000')).toMatchObject({inputLength:10007,initialTextLength:2000,savedLength:10007,hasMaxlength:null});
  expect(proof.editor.optionGroup).toMatchObject({singleChild:false,isSubContent:false,saved:multimediaChoiceOwnedFixture().source.parameters.options[0]});
  expect(proof.singlePoint).toMatchObject({partial:{score:0,max:1},full:{score:1,max:1},passPercentage:100});
  expect(proof.native.publicApis).toMatchObject({getScore:'function',getMaxScore:'function',resetTask:'function',getXAPIData:'function'});
});
test('actual2Columns/2QuestionSets/2Presentations allow0.3; Books inherit them but1.13compiledassets unavailable',()=>{
  for(const name of ['H5P.Column 1.18','H5P.Column 1.20','H5P.QuestionSet 1.20','H5P.QuestionSet 1.21','H5P.CoursePresentation 1.26','H5P.CoursePresentation 1.27'])expect(JSON.stringify(libraries.get(name).semantics)).toContain(MULTIMEDIA_CHOICE_LIBRARY);
  for(const[name,column]of [['H5P.InteractiveBook 1.11','H5P.Column 1.18'],['H5P.InteractiveBook 1.13','H5P.Column 1.20']])expect(JSON.stringify(libraries.get(name).semantics)).toContain(column);
  expect(libraryProblems('H5P.InteractiveBook 1.11',libraries)).toEqual([]);expect(libraryProblems('H5P.InteractiveBook 1.13',libraries).some(problem=>problem.includes('Missing runtime asset'))).toBe(true);
});
