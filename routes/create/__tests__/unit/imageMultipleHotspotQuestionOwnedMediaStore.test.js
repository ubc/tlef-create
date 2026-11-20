import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {afterEach,expect,jest,test} from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import {createMediaVersionStore,mediaVersionSummary} from '../../services/h5pMediaVersionService.js';
import {ImageMultipleHotspotQuestionOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import {imageMultipleHotspotQuestionOwnedFixture} from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';
const owner='111111111111111111111111',quizId='222222222222222222222222',otherQuiz='333333333333333333333333',foreign='444444444444444444444444';
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v)),matches=(r,f)=>Object.entries(f).every(([k,v])=>String(r[k])===String(v));const fixtures=[];
afterEach(async()=>Promise.all(fixtures.splice(0).map(f=>fs.rm(f.storageRoot,{recursive:true,force:true}))));
async function fixture(options){
 const owned=imageMultipleHotspotQuestionOwnedFixture(options),source=clone(owned.source),files=new Map(owned.files),rows=[],sources=new Map([['teacher-multiple',source]]);
 const storageRoot=await fs.mkdtemp(path.join(os.tmpdir(),'find-multiple-hotspots-private-test-'));
 const Version={init:jest.fn(async()=>{}),findOne:jest.fn(async f=>{const r=rows.find(r=>matches(r,f));return r?H5PMediaVersion.hydrate(r):null;}),create:jest.fn(async v=>{
  if(rows.some(r=>matches(r,{owner:v.owner,quiz:v.quiz,operation:v.operation})))throw Object.assign(new Error('Duplicate private operation'),{code:11000});
  const document=new H5PMediaVersion(v);await document.validate();rows.push(document.toObject());return H5PMediaVersion.hydrate(rows.at(-1));})};
 const readContent=jest.fn(async(id,actor)=>{if(actor!==owner||!sources.has(id))throw Object.assign(new Error('Owned source unavailable'),{status:404});return clone(sources.get(id));});
 const readAsset=jest.fn(async(id,name,actor)=>{if(actor!==owner||!files.has(name))throw new Error('Unlisted teacher audio');return Buffer.from(files.get(name));});
 const store=createMediaVersionStore({Version,storageRoot,readContent,readAsset,ownedQuiz:async(actor,id)=>actor===owner&&[quizId,otherQuiz].includes(id)});
 const f={owned,source,files,rows,sources,storageRoot,Version,readContent,readAsset,store,pin:(change={})=>store.pinMediaTemplate({owner,quizId,type:'find-multiple-hotspots',contentId:'teacher-multiple',requestId:'pin-multiple-isolated',...change})};fixtures.push(f);return f;
}
const patches=template=>[{slotId:template.slots[0].id,text:'Find the same two original teacher-defined hazard regions.'}];
test('actual private Mongoose schema pins opaque instruction plus PNG/regionkey hashes/copyright and full root metadata',async()=>{
 const f=await fixture(),base=await f.pin();expect(base.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0');expect(base.cards).toEqual([]);expect(base.slots).toHaveLength(1);expect(base.assets).toHaveLength(1);
 expect(base.parameters).toEqual(f.source.parameters);expect(base.metadata).toEqual(f.source.metadata);expect(base.slots[0].kind).toBe('description');
 for(const asset of base.assets){expect(asset.mime).toMatch(/^(?:image|audio)\//);expect(base.files.get(asset.path)).toEqual(f.files.get(asset.path));expect(asset.sha256).toMatch(/^[a-f0-9]{64}$/);}
 const doc=H5PMediaVersion.hydrate(f.rows[0]);await doc.validate();expect(clone(doc.toObject()).parameters).toEqual(f.source.parameters);
});
test('source editing/deletion and removed mutable audio do not alter pinned replay or buy file copies again',async()=>{
 const f=await fixture(),base=await f.pin();f.source.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot.reverse();f.source.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots=1;f.files.clear();f.sources.clear();
 expect((await f.pin()).id).toBe(base.id);expect((await f.store.resolveMediaTemplate(base.id,{owner,quizId})).parameters).toEqual(base.parameters);
 expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(1);expect(f.rows).toHaveLength(1);
});
test.each([1,2])('instruction result/replay preserves native threshold=%s and full teacher metadata despite a new CREATE label',async numberHotspots=>{
 const f=await fixture({numberHotspots}),base=await f.pin(),input={owner,quizId,templateVersionId:base.id,requestId:'audio-instruction-result',title:'New CREATE display label',patches:patches(base)};
 const result=await f.store.createMediaActivityVersion(input);expect(result.title).toBe(input.title);expect(result.templateVersionId).toBe(base.id);expect(result.metadata).toEqual(base.metadata);
 expect(result.parameters.imageMultipleHotspotQuestion.backgroundImageSettings).toEqual(base.parameters.imageMultipleHotspotQuestion.backgroundImageSettings);expect(result.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot).toEqual(base.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot);expect(result.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots).toBe(numberHotspots);expect(policy.stripProtected(result.parameters)).toEqual(policy.stripProtected(base.parameters));expect(result.assets).toEqual(base.assets);
 for(const asset of result.assets)expect(result.files.get(asset.path)).toEqual(base.files.get(asset.path));
 expect((await f.store.createMediaActivityVersion(input)).id).toBe(result.id);expect(f.rows).toHaveLength(2);
 await expect(f.store.createMediaActivityVersion({...input,title:'Changed intent'})).rejects.toMatchObject({status:409});
 await expect(f.store.resolveMediaTemplate(result.id,{owner,quizId})).rejects.toMatchObject({status:404});
});
test.each([{owner:foreign},{quizId:otherQuiz}])('other teacher or quiz cannot resolve the owned media snapshot %j',async scope=>{
 const f=await fixture(),base=await f.pin();await expect(f.store.resolveMediaActivityVersion(base.id,{owner,quizId,...scope})).rejects.toMatchObject({status:404});
});
test.each(['memory-game','agamotto','image-hotspots','image-juxtaposition','image-pair','find-the-hotspot','multimedia-choice','audio-dictation','image-sequencing'])('wrong typed %s pin fails before reading any media bytes',async type=>{
 const f=await fixture();await expect(f.pin({type,requestId:'cross-type-pin-'+type})).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});expect(f.readAsset).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);
});
test.each([s=>s.parameters.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path='https://example.test/image.png',
 s=>s.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText='first\nsecond',
 s=>s.parameters.imageMultipleHotspotQuestion.hotspotSettings.taskDescription='x'.repeat(2001),
 s=>s.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots=1.5,
 s=>s.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot[0].computedSettings.x=-1,
 s=>s.metadata.title='Teacher "unstable"',s=>s.metadata.extraTitle='Different title',s=>s.library='H5P.ImageMultipleHotspotQuestion 1.1'])
('inadmissible source refuses before bytes or private write %#',async mutate=>{const f=await fixture();mutate(f.source);await expect(f.pin()).rejects.toMatchObject({status:expect.any(Number)});expect(f.readAsset).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);expect(await fs.readdir(f.storageRoot)).toEqual([]);});
test.each(['title','name','feedback'])('native-unstable %s refused before files/private version',async kind=>{
 const f=await fixture(),root=f.source.parameters.imageMultipleHotspotQuestion;
 if(kind==='title')root.backgroundImageSettings.questionTitle='Teacher &quot;words&quot;';
 if(kind==='name')root.hotspotSettings.hotspotName='Teacher &#34;regions&#34;';
 if(kind==='feedback')root.hotspotSettings.hotspot[0].userSettings.feedbackText='Teacher &quot;feedback&quot;';
 const before=clone(f.source);await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400,message:expect.stringMatching(/Save.*reload.*pin a new copy/i)});
 expect(f.readAsset).not.toHaveBeenCalled();expect(f.Version.create).not.toHaveBeenCalled();expect(f.source).toEqual(before);
});
test('actual file bytes must sniff as supported media; filename/mime alone is insufficient',async()=>{
 const f=await fixture();f.files.set('images/teacher-multiple-hotspots.png',Buffer.from('not an image file'));await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_FILE_TYPE',status:422});expect(f.rows).toHaveLength(0);
});
test('private byte tampering or absent media fails closed on result resolution',async()=>{
 const f=await fixture(),base=await f.pin(),asset=base.assets[0],filename=path.join(f.storageRoot,base.id,asset.storageFile);
 const bytes=await fs.readFile(filename);bytes[bytes.length-1]^=1;await fs.writeFile(filename,bytes);
 await expect(f.store.resolveMediaActivityVersion(base.id,{owner,quizId})).rejects.toMatchObject({code:'H5P_MEDIA_INTEGRITY',status:409});
});
test('no-op task and missing title alias are retained exactly; teacher feedback and key never become editable slots',async()=>{
 const f=await fixture();delete f.source.metadata.extraTitle;const base=await f.pin();const result=await f.store.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'audio-no-op',title:'Display only',patches:[{slotId:base.slots[0].id,text:base.slots[0].text}]});
 expect(result.parameters).toEqual(base.parameters);expect(result.metadata).toEqual(base.metadata);expect(result.metadata).not.toHaveProperty('extraTitle');
 await expect(f.store.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'audio-illegal-key',title:'Invalid',patches:[{slotId:base.slots[0].id,text:'Listen',path:['imageMultipleHotspotQuestion','hotspotSettings','hotspot',0,'userSettings','feedbackText']}]})).rejects.toMatchObject({status:400});
});

test('public typed summary gives counts/effective max without key, coordinates, paths or private native fields',async()=>{
 const f=await fixture(),base=await f.pin(),summary=mediaVersionSummary(f.rows[0]);
 expect(summary).toMatchObject({library:'H5P.ImageMultipleHotspotQuestion 1.0',cardCount:0,slotCount:1,hotspotCount:3,imageCount:1,effectiveRequiredCount:2});
 for(const key of ['parameters','hotspot','correct','computedSettings','numberHotspots','metadata','assets','files','cards','slots'])expect(summary).not.toHaveProperty(key);
 expect(JSON.stringify(summary)).not.toContain('teacher-multiple-hotspots.png');expect(base.slots).toHaveLength(1);
});
