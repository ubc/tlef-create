import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { expect, test } from '@jest/globals';
import { getStudioCatalog, libraryProblems } from '../../services/h5pStudioCatalog.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { createOwnedImagePackage } from '../../../../e2e/support/ownedImagePackage.mjs';
import { IMAGE_HOTSPOT_QUESTION_LIBRARY, ImageHotspotQuestionOwnedTemplatePolicy, validateImageHotspotQuestionSource,
  collectImageHotspotQuestionKinds, extractImageHotspotQuestionSlots, mergeImageHotspotQuestionExactPatches,
  stripImageHotspotQuestionProtectedComparison, imageHotspotQuestionNativeReviewContext } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
const libraries = getStudioCatalog().libraries, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const clone = value => structuredClone(value), task = params => params.imageHotspotQuestion.hotspotSettings;
const inventory = params => extractImageHotspotQuestionSlots(params, { idFactory: () => 'server-task-slot' });
const unchanged = slots => slots.map(slot => ({slotId:slot.id,text:slot.text}));
const failure = work => expect(work).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test.each([true,false])('source validation preserves teacher popup %s, coordinate0, visual key, feedback and full licensed flat PNG', popup => {
  const fixture=imageHotspotQuestionOwnedFixture({popup}),before=clone(fixture.source),result=validateImageHotspotQuestionSource(fixture.source,libraries);
  expect(result.parameters).toEqual(before.parameters);expect(result.metadata).toEqual(before.metadata);expect(fixture.source).toEqual(before);
  expect(result.media.size).toBe(1);expect(result.kinds.size).toBe(1);const file=before.parameters.imageHotspotQuestion.backgroundImageSettings;
  expect(result.media.get(file.path)).toEqual(file);expect(sha(fixture.files.get(file.path))).toMatch(/^[a-f0-9]{64}$/);
  expect(file.copyright).toMatchObject({license:'CC BY',version:'4.0',author:'Synthetic QA teacher'});
  expect(before.metadata).toMatchObject({license:'CC BY',licenseVersion:'4.0',authors:[{name:'Synthetic QA teacher',role:'Author'}]});
  expect(task(result.parameters).hotspot[0].computedSettings).toMatchObject({x:0,y:0});
  expect(file).not.toHaveProperty('library');expect(file).not.toHaveProperty('alt');expect(task(result.parameters).hotspot[0]).not.toHaveProperty('subContentId');
});
test('actual ContentMetadata undefined optionals map to JSON absence without dropping copyright, author/change metadata or optional native fields',()=>{
  const source=imageHotspotQuestionOwnedFixture().source;source.metadata=new ContentMetadata(source.metadata);task(source.parameters).noneSelectedFeedback=undefined;
  const expected=JSON.parse(JSON.stringify(source)),result=validateImageHotspotQuestionSource(source,libraries);
  expect(result.parameters).toEqual(expected.parameters);expect(result.metadata).toEqual(expected.metadata);expect(result.metadata).not.toHaveProperty('authorComments');
});
test.each(['absent','null','empty','space'])('native optional task %s is ineligible for AI until the teacher writes its visual task',kind=>{
  const source=imageHotspotQuestionOwnedFixture().source;
  if(kind==='absent')delete task(source.parameters).taskDescription;else task(source.parameters).taskDescription=kind==='null'?null:kind==='space'?' ':'';
  const before=clone(source);failure(()=>validateImageHotspotQuestionSource(source,libraries));expect(source).toEqual(before);
  const eligible=imageHotspotQuestionOwnedFixture().source,slots=inventory(eligible.parameters);
  failure(()=>mergeImageHotspotQuestionExactPatches(eligible.parameters,slots,[{slotId:slots[0].id,text:''}]));
});
test('inventory exposes one bounded required AI task only, never visual key, coordinates, files, feedback or license authority',()=>{
  const source=imageHotspotQuestionOwnedFixture().source,slots=inventory(source.parameters);
  expect(slots).toEqual([{id:'server-task-slot',kind:'description',path:['imageHotspotQuestion','hotspotSettings','taskDescription'],
    text:task(source.parameters).taskDescription,maxLength:255,label:'Teacher hotspot task instructions'}]);
  for(const term of [source.parameters.imageHotspotQuestion.backgroundImageSettings.path,'correct','figure','computedSettings','CC BY',task(source.parameters).hotspot[0].userSettings.feedbackText])
    expect(JSON.stringify(slots)).not.toContain(term);
});
test('unchanged entity-spelling is exact; changed text is escaped for native HTML sink with no authored HTML wrapper',()=>{
  const source=imageHotspotQuestionOwnedFixture().source;task(source.parameters).taskDescription='Teacher &amp; original task.';
  const slots=inventory(source.parameters);expect(slots[0].text).toBe('Teacher & original task.');
  expect(mergeImageHotspotQuestionExactPatches(source.parameters,slots,unchanged(slots))).toEqual(source.parameters);
  const text='Use course facts & keep 2 < 3. 保留教师目标。',changed=mergeImageHotspotQuestionExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]);
  expect(task(changed).taskDescription).toBe('Use course facts &amp; keep 2 &lt; 3. 保留教师目标。');
  expect(task(changed).taskDescription).not.toContain('<p>');expect(inventory(changed)[0].text).toBe(text);
  expect(validateImageHotspotQuestionSource({...source,parameters:changed},libraries).parameters).toEqual(changed);
  expect(stripImageHotspotQuestionProtectedComparison(changed)).toEqual(stripImageHotspotQuestionProtectedComparison(source.parameters));
});
test('protected comparison retains correct flags/order/coordinates/feedback/popup/a11y/copyright and all root metadata',()=>{
  const source=imageHotspotQuestionOwnedFixture().source,changed=clone(source);task(changed.parameters).taskDescription='Allowed task';changed.metadata.title='App title';
  expect(stripImageHotspotQuestionProtectedComparison(source)).not.toEqual(stripImageHotspotQuestionProtectedComparison(changed));
  expect(stripImageHotspotQuestionProtectedComparison(source,{allowMetadataTitle:true})).toEqual(stripImageHotspotQuestionProtectedComparison(changed,{allowMetadataTitle:true}));
  for(const mutate of [value=>task(value.parameters).hotspot.reverse(),value=>{task(value.parameters).hotspot[1].userSettings.correct=true;},
    value=>{task(value.parameters).hotspot[0].computedSettings.x=1;},value=>{task(value.parameters).hotspot[1].userSettings.feedbackText='Invented';},
    value=>{task(value.parameters).showFeedbackAsPopup=true;},value=>{value.parameters.a11yRetry='Invented';},
    value=>{task(value.parameters).l10n.retryText='Changed';},value=>{value.parameters.imageHotspotQuestion.backgroundImageSettings.copyright.license='U';},
    value=>{value.metadata.licenseVersion='3.0';}]) {const other=clone(source);mutate(other);expect(stripImageHotspotQuestionProtectedComparison(other)).not.toEqual(stripImageHotspotQuestionProtectedComparison(source));}
});
test('1–20 existing hotspots and multiple correct regions are admitted without inventing a hotspot-count score maximum',()=>{
  const source=imageHotspotQuestionOwnedFixture().source;
  task(source.parameters).hotspot=Array.from({length:20},()=>clone(task(source.parameters).hotspot[0]));
  expect(validateImageHotspotQuestionSource(source,libraries).parameters).toEqual(source.parameters);
  task(source.parameters).hotspot=task(source.parameters).hotspot.slice(0,1);expect(validateImageHotspotQuestionSource(source,libraries).parameters).toEqual(source.parameters);
});
test.each(['missing root','invented image wrapper','missing background','missing task group','zero hotspots','21 hotspots','no correct region','correct number',
  'null hotspot','missing geometry','wrong figure','NaN x','negative y','zero width','negative height','horizontal overflow','vertical overflow','null image','zero image width','wrong image MIME'])
('unsupported native %s source refuses instead of changing the visual task',kind=>{
  const source=imageHotspotQuestionOwnedFixture().source,p=source.parameters,h=task(p),box=h.hotspot[0].computedSettings;
  if(kind==='missing root')delete p.imageHotspotQuestion;if(kind==='invented image wrapper')p.imageHotspotQuestion.backgroundImageSettings={backgroundImage:p.imageHotspotQuestion.backgroundImageSettings};
  if(kind==='missing background')delete p.imageHotspotQuestion.backgroundImageSettings;if(kind==='missing task group')delete p.imageHotspotQuestion.hotspotSettings;
  if(kind==='zero hotspots')h.hotspot=[];if(kind==='21 hotspots')h.hotspot=Array.from({length:21},()=>clone(h.hotspot[0]));
  if(kind==='no correct region')h.hotspot.forEach(row=>{row.userSettings.correct=false;});if(kind==='correct number')h.hotspot[0].userSettings.correct=1;
  if(kind==='null hotspot')h.hotspot[0]=null;if(kind==='missing geometry')delete h.hotspot[0].computedSettings;if(kind==='wrong figure')box.figure='triangle';
  if(kind==='NaN x')box.x=NaN;if(kind==='negative y')box.y=-1;if(kind==='zero width')box.width=0;if(kind==='negative height')box.height=-1;
  if(kind==='horizontal overflow')box.x=90;if(kind==='vertical overflow')box.height=101;if(kind==='null image')p.imageHotspotQuestion.backgroundImageSettings=null;
  if(kind==='zero image width')p.imageHotspotQuestion.backgroundImageSettings.width=0;if(kind==='wrong image MIME')p.imageHotspotQuestion.backgroundImageSettings.mime='audio/wav';
  const before=clone(source);failure(()=>validateImageHotspotQuestionSource(source,libraries));expect(source).toEqual(before);
});
test.each(['root','background alt','image wrapper','file','hotspot','user','computed','l10n','native behaviour','fake child ID','audio'])
('unknown %s native field is refused without stripping trusted teacher data',kind=>{
  const source=imageHotspotQuestionOwnedFixture().source,p=source.parameters,h=task(p);
  if(kind==='root')p.invented=true;if(kind==='background alt')p.imageHotspotQuestion.backgroundImageSettings.alt='Invented';
  if(kind==='image wrapper')p.imageHotspotQuestion.backgroundImageSettings.library='H5P.Image 1.1';if(kind==='file')p.imageHotspotQuestion.backgroundImageSettings.script='unsafe';
  if(kind==='hotspot')h.hotspot[0].imageAlt='Invented';if(kind==='user')h.hotspot[0].userSettings.invented='Unknown';if(kind==='computed')h.hotspot[0].computedSettings.rotation=45;
  if(kind==='l10n')h.l10n.invented='Unknown';if(kind==='native behaviour')p.behaviour={enableRetry:false};if(kind==='fake child ID')h.hotspot[0].subContentId='aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';
  if(kind==='audio')p.audio=[{path:'audio/generated.wav',mime:'audio/wav'}];failure(()=>validateImageHotspotQuestionSource(source,libraries));
});
test.each(['https://example.invalid/image.png','../image.png','/image.png','images/../image.png','images//image.png','data:image/png,x','blob:asset'])
('unsafe external/local-path %s cannot become a teacher background',value=>{const source=imageHotspotQuestionOwnedFixture().source;source.parameters.imageHotspotQuestion.backgroundImageSettings.path=value;failure(()=>validateImageHotspotQuestionSource(source,libraries));});
test.each(['image/svg+xml','image/x-invented','application/javascript','image/'])('unsupported/executable declared MIME %s refuses before future private byte-sniffing',mime=>{
  const source=imageHotspotQuestionOwnedFixture().source;source.parameters.imageHotspotQuestion.backgroundImageSettings.mime=mime;
  failure(()=>collectImageHotspotQuestionKinds(source.parameters));failure(()=>validateImageHotspotQuestionSource(source,libraries));
});
test.each(['task HTML','task script','feedback HTML','localization HTML','unicode','metadata function','array undefined','array property','symbol','map','unsafe key'])
('sanitizer-destructive/nonJSON %s refuses a source',kind=>{
  const source=imageHotspotQuestionOwnedFixture().source,h=task(source.parameters);
  if(kind==='task HTML')h.taskDescription='<p>Task</p>';if(kind==='task script')h.taskDescription='Task<script>unsafe()</script>';
  if(kind==='feedback HTML')h.hotspot[0].userSettings.feedbackText='<b>Feedback</b>';if(kind==='localization HTML')h.l10n.retryText='<b>Retry</b>';
  if(kind==='unicode')h.taskDescription='\uD800';if(kind==='metadata function')source.metadata.extra=()=>{};if(kind==='array undefined')h.hotspot.push(undefined);
  if(kind==='array property')h.hotspot.toJSON=()=>[];if(kind==='symbol')source.metadata[Symbol('unsafe')]=true;if(kind==='map')source.metadata.extra=new Map();
  if(kind==='unsafe key')source.metadata.extra=JSON.parse('{"__proto__":{"x":true}}');failure(()=>validateImageHotspotQuestionSource(source,libraries));
});
test.each(['foreign ID','missing patch','duplicate patch','correct flag','native path','wrong inventory path','forged inventory text','inflated bound','wrong kind','extra inventory'])
('invalid %s patch cannot change protected geometry/key/media',kind=>{
  const source=imageHotspotQuestionOwnedFixture().source,before=clone(source),slots=inventory(source.parameters),patches=unchanged(slots);
  if(kind==='foreign ID')patches[0].slotId='foreign';if(kind==='missing patch')patches.pop();if(kind==='duplicate patch')patches.push(clone(patches[0]));
  if(kind==='correct flag')patches[0].correct=true;if(kind==='native path')patches[0].path='images/foreign.png';if(kind==='wrong inventory path')slots[0].path=['imageHotspotQuestion','hotspotSettings','hotspot',0,'userSettings','feedbackText'];
  if(kind==='forged inventory text')slots[0].text='Forged';if(kind==='inflated bound')slots[0].maxLength=2000;if(kind==='wrong kind')slots[0].kind='alt';if(kind==='extra inventory')slots.push(clone(slots[0]));
  failure(()=>mergeImageHotspotQuestionExactPatches(source.parameters,slots,patches));expect(source).toEqual(before);
});
test('decoded255 text is accepted without clipping including expanded entities; overflow/plain guards failclosed',async()=>{
  const source=imageHotspotQuestionOwnedFixture().source,slots=inventory(source.parameters);
  for(const text of ['字'.repeat(255),'&'.repeat(255)]){
    const changed=mergeImageHotspotQuestionExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]);
    expect(inventory(changed)[0].text).toBe(text);expect(validateImageHotspotQuestionSource({...source,parameters:changed},libraries).parameters).toEqual(changed);
    const SemanticsEnforcerModule=await import('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js'),SemanticsEnforcer=SemanticsEnforcerModule.default.default||SemanticsEnforcerModule.default,actual=clone(changed);
    await new SemanticsEnforcer({getSemantics:async name=>libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics})
      .enforceSemanticStructure(actual,{machineName:'H5P.ImageHotspotQuestion',majorVersion:1,minorVersion:8});
    expect(task(actual).taskDescription).toBe(task(changed).taskDescription);
  }
  for(const text of ['字'.repeat(256),'<b>HTML</b>','https://example.invalid','\uD800'])failure(()=>mergeImageHotspotQuestionExactPatches(source.parameters,slots,[{slotId:slots[0].id,text}]));
  task(source.parameters).taskDescription='字'.repeat(256);failure(()=>validateImageHotspotQuestionSource(source,libraries));
});
test('registered adapter retains the exact installed patch/assets/editor closure and original semantics map',()=>{
  const source=imageHotspotQuestionOwnedFixture().source,current=libraries.get(IMAGE_HOTSPOT_QUESTION_LIBRARY),before=JSON.stringify(current.semantics),wrong=new Map(libraries);
  wrong.set(IMAGE_HOTSPOT_QUESTION_LIBRARY,{...current,descriptor:{...current.descriptor,patchVersion:21}});failure(()=>validateImageHotspotQuestionSource(source,wrong));
  for(const name of ['H5P.Question 1.5','H5PEditor.Wizard 1.2','H5PEditor.ImageHotspotQuestion 1.8']){const missing=new Map(libraries);missing.delete(name);failure(()=>validateImageHotspotQuestionSource(source,missing));}
  const missingAsset=new Map(libraries);missingAsset.set(IMAGE_HOTSPOT_QUESTION_LIBRARY,{...current,directory:'/nonexistent-hotspot-question'});failure(()=>validateImageHotspotQuestionSource(source,missingAsset));
  expect(ImageHotspotQuestionOwnedTemplatePolicy).toMatchObject({library:IMAGE_HOTSPOT_QUESTION_LIBRARY,graded:true,version:'find-the-hotspot-owned-task-v1'});
  expect(getH5PTypeAdapter('find-the-hotspot')).toMatchObject({mainLibrary:IMAGE_HOTSPOT_QUESTION_LIBRARY,requiresNativeTemplate:true,graded:true});
  expect(JSON.stringify(current.semantics)).toBe(before);
});
test('actual licensed teacher package preserves flat background bytes, full metadata/key and every declared asset',async()=>{
  const fixture=imageHotspotQuestionOwnedFixture(),originalCwd=process.cwd();let buffer;
  try{process.chdir(root);buffer=await createOwnedImagePackage({library:fixture.source.library,title:fixture.source.metadata.title,metadata:fixture.source.metadata,params:fixture.source.parameters,images:fixture.files,childLibraries:[]});}
  finally{process.chdir(originalCwd);}
  const zip=new AdmZip(buffer),manifest=JSON.parse(zip.readAsText('h5p.json')),params=JSON.parse(zip.readAsText('content/content.json'));
  expect(manifest).toMatchObject({...fixture.source.metadata,mainLibrary:'H5P.ImageHotspotQuestion'});expect(params).toEqual(fixture.source.parameters);
  expect(zip.getEntries().filter(entry=>entry.entryName.startsWith('content/')&&!entry.isDirectory)).toHaveLength(2);
  for(const [filename,bytes]of fixture.files)expect(sha(zip.readFile(`content/${filename}`))).toBe(sha(bytes));
  const file=fixture.source.parameters.imageHotspotQuestion.backgroundImageSettings,bytes=fixture.files.get(file.path);
  expect(bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));expect(bytes.readUInt32BE(16)).toBe(file.width);expect(bytes.readUInt32BE(20)).toBe(file.height);
  const seen=new Set(),queue=[...manifest.preloadedDependencies];let count=0;
  while(queue.length){const dep=queue.shift(),folder=`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`;if(seen.has(folder))continue;seen.add(folder);
    const descriptor=JSON.parse(zip.readAsText(`${folder}/library.json`));for(const asset of [...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])]){expect(zip.readFile(`${folder}/${asset.path}`).length).toBeGreaterThan(0);count++;}
    queue.push(...(descriptor.preloadedDependencies||[]));}
  expect(count).toBeGreaterThan(10);expect(JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json')).patchVersion).toBe(22);
  expect(zip.readFile('H5P.ImageHotspotQuestion-1.8/h5p.svg').length).toBeGreaterThan(0);
  expect(manifest.preloadedDependencies.some(dep=>dep.machineName==='H5P.Image')).toBe(false);
  const require=createRequire(import.meta.url),PackageValidator=require('@lumieducation/h5p-server/build/src/PackageValidator.js').default,
    {H5PConfig}=require('@lumieducation/h5p-server'),config=new H5PConfig(),directory=await mkdtemp(path.join(os.tmpdir(),'owned-hotspot-question-package-'));
  try{zip.extractAllTo(directory,true);config.coreApiVersion={...H5P_CORE_API};
    expect(await new PackageValidator(config,{libraryExists:async()=>false}).validateExtractedPackage(directory,true,true,false)).toBe(true);
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('unmodified native/editor proof exposes genuine wrong0/1→Retry→correct1/1 and honest keyboard/getXAPIData limits',()=>{
  const proof=JSON.parse(execFileSync(process.execPath,['routes/create/__tests__/fixtures/runImageHotspotQuestionRuntime.mjs'],{cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}}));
  expect(proof).toMatchObject({realNetwork:false,scoreStateOrEventsMutated:false,physicalPointerClaimed:false,
    keyboard:{answered:false,score:0,eventsAdded:0,roles:[null,null],tabIndices:[-1,-1]},
    native:{getScore:1,getMaxScore:1,getAnswerGiven:true,resetState:{},emittedVerbs:['answered','answered'],backgroundAlt:null},
    editorBackground:{singleChild:true,isSubContent:false,taskWidget:'plain text',taskOptional:true,nativeTaskMaxLength:null,officialDefaultInputMaxLength:255}});
  expect(proof.editorBackground.saved).toEqual(imageHotspotQuestionOwnedFixture().source.parameters.imageHotspotQuestion.backgroundImageSettings);
  expect(proof.native.wrongStatement.result).toMatchObject({score:{raw:0,max:1},completion:true,success:false});
  expect(proof.native.rightStatement.result).toMatchObject({score:{raw:1,max:1},completion:true,success:true});
  expect(proof.native.wrongGetXAPIData.result).toMatchObject({score:{raw:0,max:1},success:true});
  expect(proof.native.wrongStatement.verb.id).toMatch(/answered$/);expect(proof.native.rightStatement.verb.id).toMatch(/answered$/);
});
test('both Columns allow exact1.8; Books inherit them but Book1.13 currently lacks compiled assets; QS and Presentation exclude',()=>{
  for(const name of ['H5P.Column 1.18','H5P.Column 1.20'])expect(JSON.stringify(libraries.get(name).semantics)).toContain(IMAGE_HOTSPOT_QUESTION_LIBRARY);
  for(const name of ['H5P.QuestionSet 1.20','H5P.QuestionSet 1.21','H5P.CoursePresentation 1.26','H5P.CoursePresentation 1.27'])expect(JSON.stringify(libraries.get(name).semantics)).not.toContain(IMAGE_HOTSPOT_QUESTION_LIBRARY);
  for(const [name,column]of [['H5P.InteractiveBook 1.11','H5P.Column 1.18'],['H5P.InteractiveBook 1.13','H5P.Column 1.20']])expect(JSON.stringify(libraries.get(name).semantics)).toContain(column);
  expect(libraryProblems('H5P.InteractiveBook 1.11',libraries)).toEqual([]);
  expect(libraryProblems('H5P.InteractiveBook 1.13',libraries).some(problem=>problem.includes('Missing runtime asset in H5P.InteractiveBook 1.13'))).toBe(true);
  expect(normalizeStudioParameters(IMAGE_HOTSPOT_QUESTION_LIBRARY,imageHotspotQuestionOwnedFixture().source.parameters,libraries,
    validateImageHotspotQuestionSource(imageHotspotQuestionOwnedFixture().source,libraries).media).imageHotspotQuestion.backgroundImageSettings.path).toBe('images/teacher-hotspot-question.png');
});

test.each(['task','feedback','empty-feedback','retry','close','score','a11y'])('non-roundtrippable %s plain text is refused before immutable pinning',kind=>{
  for(const text of ['First\nSecond','First\r\nSecond','First&#10;Second','First&#13;Second',' Leading','Trailing ','中'.repeat(256),'e\u0301'.repeat(255),'',null]){
    const source=imageHotspotQuestionOwnedFixture().source,h=task(source.parameters);
    if(kind==='task')h.taskDescription=text;if(kind==='feedback')h.hotspot[0].userSettings.feedbackText=text;
    if(kind==='empty-feedback')h.noneSelectedFeedback=text;if(kind==='retry')h.l10n.retryText=text;if(kind==='close')h.l10n.closeText=text;
    if(kind==='score')source.parameters.scoreBarLabel=text;if(kind==='a11y')source.parameters.a11yRetry=text;
    const before=clone(source);failure(()=>validateImageHotspotQuestionSource(source,libraries));expect(source).toEqual(before);
  }
});
test('a generated description folds line breaks without changing protected teacher text or its raw input bound',()=>{
  const source=imageHotspotQuestionOwnedFixture().source,slots=inventory(source.parameters),changed=mergeImageHotspotQuestionExactPatches(source.parameters,slots,[{slotId:slots[0].id,text:'First\r\nSecond\rThird\nFourth'}]);
  expect(task(changed).taskDescription).toBe('First Second Third Fourth');
  expect(stripImageHotspotQuestionProtectedComparison(changed)).toEqual(stripImageHotspotQuestionProtectedComparison(source.parameters));
  failure(()=>mergeImageHotspotQuestionExactPatches(source.parameters,slots,[{slotId:slots[0].id,text:'x'.repeat(254)+'\r\n'}]));
});
test('conservative geometry admission rejects mixed-key overlap including fully occluded targets without moving or reordering them',()=>{
  for(const reverse of [false,true]){
    const source=imageHotspotQuestionOwnedFixture().source,h=task(source.parameters);
    h.hotspot[0].computedSettings={x:20,y:20,width:30,height:30,figure:'circle'};
    h.hotspot[1].computedSettings={x:10,y:10,width:60,height:60,figure:'rectangle'};
    if(reverse)h.hotspot.reverse();const before=clone(source);
    failure(()=>validateImageHotspotQuestionSource(source,libraries));expect(source).toEqual(before);
  }
  const source=imageHotspotQuestionOwnedFixture().source,h=task(source.parameters);
  h.hotspot[1].computedSettings={x:30,y:0,width:20,height:20,figure:'rectangle'};
  expect(validateImageHotspotQuestionSource(source,libraries).parameters).toEqual(source.parameters);
  h.hotspot[1].computedSettings={x:10,y:10,width:20,height:10,figure:'circle'};h.hotspot[1].userSettings.correct=true;
  expect(validateImageHotspotQuestionSource(source,libraries).parameters).toEqual(source.parameters);
});
test('native review baseline exposes only the exact original teacher task and no image, geometry, key or protected feedback authority',()=>{
  const source=imageHotspotQuestionOwnedFixture().source,before=clone(source);
  const context=imageHotspotQuestionNativeReviewContext(source);
  expect(context.trustedBaselineTaskInstructions.originalTeacherTask).toBe(task(source.parameters).taskDescription);
  expect(context.trustedBaselineTaskInstructions.reviewTask).toContain('same teacher-defined visual target');
  const text=JSON.stringify(context);
  for(const value of ['images/teacher-hotspot-question.png','computedSettings','feedbackText','correct":','Teacher correct region & original feedback','CC BY'])expect(text).not.toContain(value);
  expect(imageHotspotQuestionNativeReviewContext({library:'H5P.ImageHotspots 1.10'})).toEqual({});expect(source).toEqual(before);
});
