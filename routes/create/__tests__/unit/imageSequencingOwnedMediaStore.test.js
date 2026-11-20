import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {afterEach,expect,jest,test} from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import {createMediaVersionStore} from '../../services/h5pMediaVersionService.js';
import {ImageSequencingOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import {imageSequencingOwnedFixture} from '../fixtures/imageSequencingOwnedFixture.js';
const owner='111111111111111111111111',quizId='222222222222222222222222',otherQuiz='333333333333333333333333',foreign='444444444444444444444444';
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v)),matches=(r,f)=>Object.entries(f).every(([k,v])=>String(r[k])===String(v));const fixtures=[];
afterEach(async()=>Promise.all(fixtures.splice(0).map(f=>fs.rm(f.storageRoot,{recursive:true,force:true}))));
async function fixture(options){
 const owned=imageSequencingOwnedFixture(options),source=clone(owned.source),files=new Map(owned.files),rows=[],sources=new Map([['teacher-audio',source]]);
 const storageRoot=await fs.mkdtemp(path.join(os.tmpdir(),'image-sequencing-private-test-'));
 const Version={init:jest.fn(async()=>{}),findOne:jest.fn(async f=>{const r=rows.find(r=>matches(r,f));return r?H5PMediaVersion.hydrate(r):null;}),create:jest.fn(async v=>{
  if(rows.some(r=>matches(r,{owner:v.owner,quiz:v.quiz,operation:v.operation})))throw Object.assign(new Error('Duplicate private operation'),{code:11000});
  const document=new H5PMediaVersion(v);await document.validate();rows.push(document.toObject());return H5PMediaVersion.hydrate(rows.at(-1));})};
 const readContent=jest.fn(async(id,actor)=>{if(actor!==owner||!sources.has(id))throw Object.assign(new Error('Owned source unavailable'),{status:404});return clone(sources.get(id));});
 const readAsset=jest.fn(async(id,name,actor)=>{if(actor!==owner||!files.has(name))throw new Error('Unlisted teacher audio');return Buffer.from(files.get(name));});
 const store=createMediaVersionStore({Version,storageRoot,readContent,readAsset,ownedQuiz:async(actor,id)=>actor===owner&&[quizId,otherQuiz].includes(id)});
 const f={owned,source,files,rows,sources,storageRoot,Version,readContent,readAsset,store,pin:(change={})=>store.pinMediaTemplate({owner,quizId,type:'image-sequencing',contentId:'teacher-audio',requestId:'pin-audio-isolated',...change})};fixtures.push(f);return f;
}
const patches=template=>[{slotId:template.slots[0].id,text:'Arrange the same teacher images according to the original task.'}];
test('actual private Mongoose schema pins opaque instruction plus all PNG/audio hashes/copyright and full root metadata',async()=>{
 const f=await fixture(),base=await f.pin();expect(base.library).toBe('H5P.ImageSequencing 1.1');expect(base.cards).toEqual([]);expect(base.slots).toHaveLength(1);expect(base.assets).toHaveLength(4);
 expect(base.parameters).toEqual(f.source.parameters);expect(base.metadata).toEqual(f.source.metadata);expect(base.slots[0].kind).toBe('description');
 for(const asset of base.assets){expect(asset.mime).toMatch(/^(?:image|audio)\//);expect(base.files.get(asset.path)).toEqual(f.files.get(asset.path));expect(asset.sha256).toMatch(/^[a-f0-9]{64}$/);}
 const doc=H5PMediaVersion.hydrate(f.rows[0]);await doc.validate();expect(clone(doc.toObject()).parameters).toEqual(f.source.parameters);
});
test('source editing/deletion and removed mutable audio do not alter pinned replay or buy file copies again',async()=>{
 const f=await fixture(),base=await f.pin();f.source.parameters.sequenceImages.reverse();f.source.parameters.behaviour.enableRetry=false;f.files.clear();f.sources.clear();
 expect((await f.pin()).id).toBe(base.id);expect((await f.store.resolveMediaTemplate(base.id,{owner,quizId})).parameters).toEqual(base.parameters);
 expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(4);expect(f.rows).toHaveLength(1);
});
test.each([true,false])('instruction result/replay preserves native retry=%s and full teacher metadata despite a new CREATE label',async retry=>{
 const f=await fixture({retry}),base=await f.pin(),input={owner,quizId,templateVersionId:base.id,requestId:'audio-instruction-result',title:'New CREATE display label',patches:patches(base)};
 const result=await f.store.createMediaActivityVersion(input);expect(result.title).toBe(input.title);expect(result.templateVersionId).toBe(base.id);expect(result.metadata).toEqual(base.metadata);
 expect(result.parameters.sequenceImages).toEqual(base.parameters.sequenceImages);expect(result.parameters.behaviour).toEqual(base.parameters.behaviour);expect(policy.stripProtected(result.parameters)).toEqual(policy.stripProtected(base.parameters));expect(result.assets).toEqual(base.assets);
 for(const asset of result.assets)expect(result.files.get(asset.path)).toEqual(base.files.get(asset.path));
 expect((await f.store.createMediaActivityVersion(input)).id).toBe(result.id);expect(f.rows).toHaveLength(2);
 await expect(f.store.createMediaActivityVersion({...input,title:'Changed intent'})).rejects.toMatchObject({status:409});
 await expect(f.store.resolveMediaTemplate(result.id,{owner,quizId})).rejects.toMatchObject({status:404});
});
test.each([{owner:foreign},{quizId:otherQuiz}])('other teacher or quiz cannot resolve the owned media snapshot %j',async scope=>{
 const f=await fixture(),base=await f.pin();await expect(f.store.resolveMediaActivityVersion(base.id,{owner,quizId,...scope})).rejects.toMatchObject({status:404});
});
test.each(['memory-game','agamotto','image-hotspots','image-juxtaposition','image-pair','find-the-hotspot','multimedia-choice','audio-dictation'])('wrong typed %s pin fails before reading any media bytes',async type=>{
 const f=await fixture();await expect(f.pin({type,requestId:'cross-type-pin-'+type})).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});expect(f.readAsset).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);
});
test.each([s=>s.parameters.sequenceImages[0].image.path='https://example.test/image.png',s=>s.parameters.sequenceImages[0].imageDescription='first\nsecond',s=>s.parameters.taskDescription='x'.repeat(2001),s=>s.parameters.sequenceImages[0].hint='invented',s=>s.metadata.title='Teacher "unstable"',s=>s.metadata.extraTitle='Different title',s=>s.library='H5P.ImageSequencing 1.0'])('inadmissible source refuses before byte copies/private version creation %#',async mutate=>{
 const f=await fixture();mutate(f.source);await expect(f.pin()).rejects.toMatchObject({status:expect.any(Number)});expect(f.readAsset).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);expect(await fs.readdir(f.storageRoot)).toEqual([]);
});
test.each(['caption','l10n','alt'])('native-unstable %s source is refused before file lookup, version creation or private copies',async kind=>{
 const f=await fixture();
 if(kind==='caption')f.source.parameters.sequenceImages[0].imageDescription='Teacher &quot;words&quot;';
 if(kind==='l10n')f.source.parameters.l10n={checkAnswer:'Check &quot;words&quot;'};
 if(kind==='alt')f.source.parameters.altTaskDescription='Use &#34;Space&#34;';
 const before=clone(f.source);
 await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400,message:expect.stringMatching(/Save.*reload.*pin a new copy/i)});
 expect(f.readAsset).not.toHaveBeenCalled();expect(f.Version.create).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);
 expect(await fs.readdir(f.storageRoot)).toEqual([]);expect(f.source).toEqual(before);
});
test('actual file bytes must sniff as supported media; filename/mime alone is insufficient',async()=>{
 const f=await fixture();f.files.set('images/sequence-1.png',Buffer.from('not an image file'));await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_FILE_TYPE',status:422});expect(f.rows).toHaveLength(0);
});
test('private byte tampering or absent media fails closed on result resolution',async()=>{
 const f=await fixture(),base=await f.pin(),asset=base.assets[0],filename=path.join(f.storageRoot,base.id,asset.storageFile);
 const bytes=await fs.readFile(filename);bytes[bytes.length-1]^=1;await fs.writeFile(filename,bytes);
 await expect(f.store.resolveMediaActivityVersion(base.id,{owner,quizId})).rejects.toMatchObject({code:'H5P_MEDIA_INTEGRITY',status:409});
});
test('no-op task and missing title alias are retained exactly; teacher captions and key never become editable slots',async()=>{
 const f=await fixture();delete f.source.metadata.extraTitle;const base=await f.pin();const result=await f.store.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'audio-no-op',title:'Display only',patches:[{slotId:base.slots[0].id,text:base.slots[0].text}]});
 expect(result.parameters).toEqual(base.parameters);expect(result.metadata).toEqual(base.metadata);expect(result.metadata).not.toHaveProperty('extraTitle');
 await expect(f.store.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'audio-illegal-key',title:'Invalid',patches:[{slotId:base.slots[0].id,text:'Listen',path:['sequenceImages',0,'imageDescription']}]})).rejects.toMatchObject({status:400});
});
