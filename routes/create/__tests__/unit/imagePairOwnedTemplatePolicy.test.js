import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { createOwnedImagePackage } from '../../../../e2e/support/ownedImagePackage.mjs';
import { IMAGE_PAIR_LIBRARY, ImagePairOwnedTemplatePolicy, validateImagePairSource, collectImagePairKinds,
  extractImagePairSlots, mergeImagePairExactPatches, stripImagePairProtectedComparison } from '../../services/ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';
const libraries = getStudioCatalog().libraries, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const clone = value => structuredClone(value), slots = params => extractImagePairSlots(params, { idFactory: () => 'server-task-slot' });
const unchanged = inventory => inventory.map(slot => ({slotId:slot.id,text:slot.text}));
const failure = work => expect(work).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test.each([true,false])('source policy preserves canonical retry %s and all flat image/match relationships/metadata', retry => {
  const fixture = imagePairOwnedFixture({retry}), before = clone(fixture.source), result = validateImagePairSource(fixture.source,libraries);
  expect(result.parameters).toEqual(before.parameters); expect(result.metadata).toEqual(before.metadata); expect(fixture.source).toEqual(before);
  expect(result.parameters.behaviour).toBe(retry); expect(result.media.size).toBe(4); expect(result.kinds.size).toBe(4);
  for (const card of before.parameters.cards) for (const file of [card.image,card.match]) {
    expect(result.media.get(file.path)).toEqual(file); expect(sha(fixture.files.get(file.path))).toMatch(/^[a-f0-9]{64}$/);
    expect(file.copyright).toMatchObject({license:'CC BY',version:'4.0',author:'Synthetic QA teacher'});
  }
  expect(result.metadata).toMatchObject({license:'CC BY',licenseVersion:'4.0',authors:[{name:'Synthetic QA teacher',role:'Author'}]});
  expect(result.parameters.cards.every(card => card.subContentId === undefined && card.image.library === undefined)).toBe(true);
});
test('native optional matching image absence preserves same-image pair semantics instead of inventing matching files/alt/child IDs', () => {
  const fixture=imagePairOwnedFixture({repeatedImages:true}), before=clone(fixture.source), result=validateImagePairSource(fixture.source,libraries);
  expect(result.parameters).toEqual(before.parameters); expect(result.media.size).toBe(2);
  for(const card of result.parameters.cards) expect(card).not.toHaveProperty('match');
  expect(mergeImagePairExactPatches(result.parameters,slots(result.parameters),unchanged(slots(result.parameters)))).toEqual(before.parameters);
});
test('actual ContentMetadata absent optionals become JSON absence while populated full license/author/change fields remain exact', () => {
  const fixture=imagePairOwnedFixture(), source=fixture.source; source.metadata=new ContentMetadata(source.metadata);
  source.parameters.cards[0].matchAlt=undefined; delete source.parameters.cards[0].match;
  expect(Object.values(source.metadata).some(value => value===undefined)).toBe(true);
  const expected=JSON.parse(JSON.stringify(source)), result=validateImagePairSource(source,libraries);
  expect(result.parameters).toEqual(expected.parameters); expect(result.metadata).toEqual(expected.metadata);
  expect(result.metadata).not.toHaveProperty('authorComments');
});
test('inventory exposes only existing bounded required task, without image alternative text/path/answer associations', () => {
  const source=imagePairOwnedFixture().source, inventory=slots(source.parameters);
  expect(inventory).toEqual([{id:'server-task-slot',kind:'description',path:['taskDescription'],text:source.parameters.taskDescription,maxLength:2000,label:'Image-pairing task instructions'}]);
  for(const card of source.parameters.cards) for(const term of [card.image.path,card.match.path,card.imageAlt,card.matchAlt,'CC BY']) expect(JSON.stringify(inventory)).not.toContain(term);
});
test('no-op preserves original escaped literal text; changed task is escaped plain native text without unsupported html-widget tags', () => {
  const source=imagePairOwnedFixture().source; source.parameters.taskDescription='Teacher &amp; original instructions.';
  const inventory=slots(source.parameters); expect(inventory[0].text).toBe('Teacher & original instructions.');
  expect(mergeImagePairExactPatches(source.parameters,inventory,unchanged(inventory))).toEqual(source.parameters);
  const text='Use course facts & keep 2 < 3.\n保留教师配对。';
  const changed=mergeImagePairExactPatches(source.parameters,inventory,[{slotId:inventory[0].id,text}]);
  expect(changed.taskDescription).toBe('Use course facts &amp; keep 2 &lt; 3. 保留教师配对。');
  expect(changed.taskDescription).not.toContain('<p>'); expect(changed.taskDescription).not.toContain('<br>');
  expect(slots(changed)[0].text).toBe('Use course facts & keep 2 < 3. 保留教师配对。'); expect(stripImagePairProtectedComparison(changed)).toEqual(stripImagePairProtectedComparison(source.parameters));
  expect(validateImagePairSource({...source,parameters:changed},libraries).parameters).toEqual(changed);
});
test('root title is mutable only via explicit comparison option; pair keys/retry/alt/license fields remain protected', () => {
  const source=imagePairOwnedFixture().source, changed=clone(source); changed.parameters.taskDescription='Allowed task'; changed.metadata.title='App title';
  expect(stripImagePairProtectedComparison(source)).not.toEqual(stripImagePairProtectedComparison(changed));
  expect(stripImagePairProtectedComparison(source,{allowMetadataTitle:true})).toEqual(stripImagePairProtectedComparison(changed,{allowMetadataTitle:true}));
  for(const mutate of [value=>value.parameters.cards.reverse(),value=>{[value.parameters.cards[0].match,value.parameters.cards[1].match]=[value.parameters.cards[1].match,value.parameters.cards[0].match];},
    value=>{value.parameters.cards[0].imageAlt='Invented alternative';},value=>{value.parameters.behaviour=false;},
    value=>{value.parameters.cards[1].match.copyright.license='U';},value=>{value.parameters.l10n.tryAgain='Changed';}]) {
    const other=clone(source);mutate(other);expect(stripImagePairProtectedComparison(other)).not.toEqual(stripImagePairProtectedComparison(source));
  }
});
test.each(['required task missing','empty task','null task','wrong retry object','retry missing','retry string','one card','101 cards','missing image','missing alt',
  'missing match alt','null match','null card','missing l10n','missing localized button','NaN width','zero height','wrong mime'])('unsupported %s source refuses without silently repairing', kind => {
  const source=imagePairOwnedFixture().source;
  if(kind==='required task missing') delete source.parameters.taskDescription;
  if(kind==='empty task') source.parameters.taskDescription=' ';
  if(kind==='null task') source.parameters.taskDescription=null;
  if(kind==='wrong retry object') source.parameters.behaviour={allowRetry:false};
  if(kind==='retry missing') delete source.parameters.behaviour;
  if(kind==='retry string') source.parameters.behaviour='false';
  if(kind==='one card') source.parameters.cards.pop();
  if(kind==='101 cards') source.parameters.cards=Array.from({length:101},()=>clone(source.parameters.cards[0]));
  if(kind==='missing image') delete source.parameters.cards[0].image;
  if(kind==='missing alt') delete source.parameters.cards[0].imageAlt;
  if(kind==='missing match alt') delete source.parameters.cards[0].matchAlt;
  if(kind==='null match') source.parameters.cards[0].match=null;
  if(kind==='null card') source.parameters.cards[0]=null;
  if(kind==='missing l10n') delete source.parameters.l10n;
  if(kind==='missing localized button') delete source.parameters.l10n.checkAnswer;
  if(kind==='NaN width') source.parameters.cards[0].image.width=NaN;
  if(kind==='zero height') source.parameters.cards[1].match.height=0;
  if(kind==='wrong mime') source.parameters.cards[1].match.mime='audio/wav';
  const before=clone(source); failure(()=>validateImagePairSource(source,libraries));expect(source).toEqual(before);
});
test.each(['root','card','file','l10n','fake child ID','audio','native library child'])('unknown %s native fields cannot be discarded or become AI authority', kind=>{
  const source=imagePairOwnedFixture().source;
  if(kind==='root') source.parameters.invented=true;
  if(kind==='card') source.parameters.cards[0].correctAnswer=true;
  if(kind==='file') source.parameters.cards[0].image.script='unsafe';
  if(kind==='l10n') source.parameters.l10n.other='Unknown';
  if(kind==='fake child ID') source.parameters.cards[0].subContentId='aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';
  if(kind==='audio') source.parameters.cards[1].audio=[{path:'audio/generated.wav',mime:'audio/wav'}];
  if(kind==='native library child') source.parameters.cards[0].image={library:'H5P.Image 1.1',params:{file:source.parameters.cards[0].image}};
  failure(()=>validateImagePairSource(source,libraries));
});
test.each(['https://example.invalid/file.png','../image.png','/image.png','images/../image.png','images//image.png','data:image/png,x','blob:asset'])('nonlocal unsafe image path %s is refused',value=>{
  const source=imagePairOwnedFixture().source;source.parameters.cards[0].image.path=value;failure(()=>validateImagePairSource(source,libraries));
});
test.each(['task html','task script','alt html','localization html','unicode','metadata function','array undefined','array property','symbol','map','unsafe key'])('sanitizer-destructive/nonJSON %s source refuses',kind=>{
  const source=imagePairOwnedFixture().source;
  if(kind==='task html') source.parameters.taskDescription='<p>Task instructions</p>';
  if(kind==='task script') source.parameters.taskDescription='Task<script>unsafe()</script>';
  if(kind==='alt html') source.parameters.cards[0].imageAlt='<b>Alt</b>';
  if(kind==='localization html') source.parameters.l10n.tryAgain='<b>Retry</b>';
  if(kind==='unicode') source.parameters.cards[0].imageAlt='\uD800';
  if(kind==='metadata function') source.metadata.extra=()=>{};
  if(kind==='array undefined') source.parameters.cards.push(undefined);
  if(kind==='array property') source.parameters.cards.toJSON=()=>[];
  if(kind==='symbol') source.metadata[Symbol('unsafe')]=true;
  if(kind==='map') source.metadata.extra=new Map();
  if(kind==='unsafe key') source.metadata.extra=JSON.parse('{"__proto__":{"x":true}}');
  failure(()=>validateImagePairSource(source,libraries));
});
test.each(['foreign ID','missing patch','duplicate patch','pair map','native path','wrong inventory path','forged inventory text','inflated bound','wrong kind','extra inventory'])('invalid %s patch/inventory cannot alter template',kind=>{
  const source=imagePairOwnedFixture().source,before=clone(source),inventory=slots(source.parameters),patches=unchanged(inventory);
  if(kind==='foreign ID') patches[0].slotId='foreign';
  if(kind==='missing patch') patches.pop();
  if(kind==='duplicate patch') patches.push(clone(patches[0]));
  if(kind==='pair map') patches[0].cards=[];
  if(kind==='native path') patches[0].path='images/unowned.png';
  if(kind==='wrong inventory path') inventory[0].path=['cards',0,'imageAlt'];
  if(kind==='forged inventory text') inventory[0].text='Forged';
  if(kind==='inflated bound') inventory[0].maxLength=999999;
  if(kind==='wrong kind') inventory[0].kind='alt';
  if(kind==='extra inventory') inventory.push(clone(inventory[0]));
  failure(()=>mergeImagePairExactPatches(source.parameters,inventory,patches));expect(source).toEqual(before);
});
test('exact 2000 limit accepts and revalidates; source or patch overflow/blank/HTML/URI/malformed Unicode never truncates',()=>{
  const source=imagePairOwnedFixture().source,inventory=slots(source.parameters),changed=mergeImagePairExactPatches(source.parameters,inventory,[{slotId:inventory[0].id,text:'字'.repeat(2000)}]);
  expect(validateImagePairSource({...source,parameters:changed},libraries).parameters).toEqual(changed);
  for(const text of ['字'.repeat(2001),' ','<b>HTML</b>','https://example.invalid','\uD800']) failure(()=>mergeImagePairExactPatches(source.parameters,inventory,[{slotId:inventory[0].id,text}]));
  source.parameters.taskDescription='字'.repeat(2001);failure(()=>validateImagePairSource(source,libraries));
});
test('exact installed patch/runtime/editor dependency closure is required by the bounded registered Pair adapter',()=>{
  const source=imagePairOwnedFixture().source,current=libraries.get(IMAGE_PAIR_LIBRARY),wrong=new Map(libraries);
  wrong.set(IMAGE_PAIR_LIBRARY,{...current,descriptor:{...current.descriptor,patchVersion:1}});failure(()=>validateImagePairSource(source,wrong));
  for(const name of ['H5P.JoubelUI 1.3','jQuery.ui 1.10','H5PEditor.VerticalTabs 1.3']) {const missing=new Map(libraries);missing.delete(name);failure(()=>validateImagePairSource(source,missing));}
  const missingAsset=new Map(libraries);missingAsset.set(IMAGE_PAIR_LIBRARY,{...current,directory:'/nonexistent-image-pair-runtime'});failure(()=>validateImagePairSource(source,missingAsset));
  expect(ImagePairOwnedTemplatePolicy).toMatchObject({library:IMAGE_PAIR_LIBRARY,graded:true,version:'image-pair-owned-task-v1'});
  expect(getH5PTypeAdapter('image-pair')).toMatchObject({ mainLibrary: IMAGE_PAIR_LIBRARY, purpose: 'gamify', graded: true,
    aiEnabled: true, requiresNativeTemplate: true, containers: ['standalone', 'mixed-activity'] });
});
test('actual owned teacher package contains exact image bytes/licenses and complete declared asset closure, with no invented child library/IDs',async()=>{
  const fixture=imagePairOwnedFixture(),originalCwd=process.cwd();let buffer;
  try{process.chdir(root);buffer=await createOwnedImagePackage({library:fixture.source.library,title:fixture.source.metadata.title,metadata:fixture.source.metadata,params:fixture.source.parameters,images:fixture.files,childLibraries:[]});}
  finally{process.chdir(originalCwd);}
  const zip=new AdmZip(buffer),manifest=JSON.parse(zip.readAsText('h5p.json')),params=JSON.parse(zip.readAsText('content/content.json'));
  expect(manifest).toMatchObject({...fixture.source.metadata,mainLibrary:'H5P.ImagePair'});expect(params).toEqual(fixture.source.parameters);
  expect(zip.getEntries().filter(entry=>entry.entryName.startsWith('content/')&&!entry.isDirectory)).toHaveLength(5);
  for(const [filename,bytes]of fixture.files) expect(sha(zip.readFile(`content/${filename}`))).toBe(sha(bytes));
  const seen=new Set(),queue=[...manifest.preloadedDependencies];let count=0;
  while(queue.length){const dep=queue.shift(),folder=`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`;if(seen.has(folder))continue;seen.add(folder);
    const descriptor=JSON.parse(zip.readAsText(`${folder}/library.json`));for(const asset of [...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])]){expect(zip.readFile(`${folder}/${asset.path}`).length).toBeGreaterThan(0);count++;}
    queue.push(...(descriptor.preloadedDependencies||[]));}
  expect(count).toBe(30);expect(JSON.parse(zip.readAsText('H5P.ImagePair-1.4/library.json')).patchVersion).toBe(0);
  expect(manifest.preloadedDependencies.some(dep=>dep.machineName==='H5P.Image')).toBe(false);
});
test('actual unmodified native/editor proof: canonical retry booleans, real completed scoring and no fabricated score/reset APIs',()=>{
  const proof=JSON.parse(execFileSync(process.execPath,['routes/create/__tests__/fixtures/runImagePairRuntime.mjs'],{cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}}));
  expect(proof).toMatchObject({realNetwork:false,scoreStateOrEventsMutated:false,physicalDragClaimed:false,
    editor:{singleChild:true,isSubContent:false,writes:[false,true],inputType:'boolean',descriptorDefault:true},
    enabled:{nativePartialScore:'1/2',nativeFullScore:'2/2',publicApis:{getScore:'undefined',getMaxScore:'undefined',resetTask:'undefined',retry:'function'}},
    disabled:{retryVisible:false,completedRaw:0,completedMax:2},missing:{retryVisible:false},noncanonicalLegacyObject:{retryVisible:true}});
  expect(proof.enabled.fullStatement.verb.id).toMatch(/completed$/);expect(proof.enabled.fullStatement.result).toMatchObject({score:{raw:2,max:2},completion:true,success:true});
});
test('both installed Column/Book-through-Column/QS/Presentation allowlists exclude Image Pair',()=>{
  for(const name of ['H5P.Column 1.18','H5P.Column 1.20','H5P.QuestionSet 1.20','H5P.QuestionSet 1.21','H5P.CoursePresentation 1.26','H5P.CoursePresentation 1.27']) {
    const values=[];const walk=value=>{if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object'){if(value.type==='library')values.push(...(value.options||[]));Object.values(value).forEach(walk);}};
    walk(libraries.get(name).semantics);expect(values).not.toContain(IMAGE_PAIR_LIBRARY);
  }
  for(const [name,column]of [['H5P.InteractiveBook 1.11','H5P.Column 1.18'],['H5P.InteractiveBook 1.13','H5P.Column 1.20']]) expect(JSON.stringify(libraries.get(name).semantics)).toContain(column);
});
