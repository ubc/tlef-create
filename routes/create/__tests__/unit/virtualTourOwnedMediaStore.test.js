import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {afterEach,expect,jest,test} from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import {createMediaVersionStore,mediaVersionSummary} from '../../services/h5pMediaVersionService.js';
import {VirtualTourOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import {virtualTourOwnedFixture} from '../fixtures/virtualTourOwnedFixture.js';

const owner='111111111111111111111111',quizId='222222222222222222222222',otherQuiz='333333333333333333333333',foreign='444444444444444444444444';
const clone=value=>structuredClone(value),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const matches=(record,filter)=>Object.entries(filter).every(([key,value])=>String(record[key])===String(value));
const allocated=[];
afterEach(async()=>{for(const f of allocated.splice(0))await fs.rm(f.storageRoot,{recursive:true,force:true});});
async function fixture(options={actions:'all',audio:true}){
  const owned=virtualTourOwnedFixture(options),source=clone(owned.source),files=new Map(owned.files),rows=[],sources=new Map([['teacher-tour',source]]);
  const storageRoot=await fs.mkdtemp(path.join(os.tmpdir(),'virtual-tour-private-test-'));
  const Version={init:jest.fn(async()=>{}),findOne:jest.fn(async filter=>{const record=rows.find(row=>matches(row,filter));return record?H5PMediaVersion.hydrate(record):null;}),
    create:jest.fn(async value=>{if(rows.some(row=>matches(row,{owner:value.owner,quiz:value.quiz,operation:value.operation})))throw Object.assign(new Error('Duplicate private operation'),{code:11000});
      const document=new H5PMediaVersion(value);await document.validate();rows.push(document.toObject());return H5PMediaVersion.hydrate(rows.at(-1));})};
  const readContent=jest.fn(async(id,actor)=>{if(actor!==owner||!sources.has(id))throw Object.assign(new Error('Owned source unavailable'),{status:404});return clone(sources.get(id));});
  // Only persistence transport is simulated. Typed native policy, real Mongoose
  // validation, private FileStorage, all media sniffing and digests are real.
  const readAsset=jest.fn(async(id,name,actor,maxBytes)=>{if(actor!==owner||!sources.has(id)||!files.has(name))throw Object.assign(new Error('Owned file unavailable'),{status:404});return Buffer.from(files.get(name));});
  const store=createMediaVersionStore({Version,storageRoot,readContent,readAsset,ownedQuiz:async(actor,id)=>actor===owner&&[quizId,otherQuiz].includes(id)});
  const f={owned,source,files,rows,sources,storageRoot,Version,readContent,readAsset,store,pin:(change={})=>store.pinMediaTemplate({owner,quizId,type:'virtual-tour',contentId:'teacher-tour',requestId:'pin-tour-isolated',...change})};
  allocated.push(f);return f;
}
const patches=template=>template.slots.map(slot=>({slotId:slot.id,text:slot.text}));
const resultInput=base=>({owner,quizId,templateVersionId:base.id,requestId:'tour-reading-result',title:'CREATE learning-object display label',patches:patches(base)});

test('actual Mongoose private document pins all7 action kinds, four media kinds and complete teacher title/licenses',async()=>{
  const f=await fixture(),base=await f.pin();expect(base.library).toBe('H5P.ThreeImage 0.5');expect(base.cards).toEqual([]);expect(base.slots).toHaveLength(4);
  expect(base.slots.map(slot=>slot.kind)).toEqual(['description','body','description','body']);expect(new Set(base.slots.map(slot=>slot.id)).size).toBe(4);
  expect(base.parameters).toEqual(f.source.parameters);expect(base.metadata).toEqual(f.source.metadata);expect(base.assets).toHaveLength(6);
  expect(new Set(base.assets.map(asset=>asset.mime.split('/')[0]))).toEqual(new Set(['image','audio','video','text']));
  for(const asset of base.assets){expect(base.files.get(asset.path)).toEqual(f.files.get(asset.path));expect(asset.sha256).toBe(sha(f.files.get(asset.path)));expect(asset.bytes).toBe(f.files.get(asset.path).length);}
  const document=H5PMediaVersion.hydrate(f.rows[0]);await document.validate();expect(document.toObject().parameters).toEqual(f.source.parameters);
  expect(new Set(base.parameters.threeImage.scenes.flatMap(scene=>scene.interactions.map(item=>item.action.library))).size).toBe(7);
});
test('public summary exposes scene and unique-file counts but no routing, text, teacher question keys or metadata',async()=>{
  // Keep the detached JSON record in one realm: Node structuredClone and Jest
  // VM Mongoose objects otherwise have different Object prototypes. The real
  // Node22 Mongoose/toObject/hydrate path is independently probed unchanged.
  const f=await fixture();await f.pin();const summary=mediaVersionSummary(clone(f.rows[0]));expect(summary).toMatchObject({library:'H5P.ThreeImage 0.5',cardCount:0,slotCount:4,sceneCount:2,imageCount:2,audioCount:1,videoCount:2,textTrackCount:1});
  for(const key of ['parameters','metadata','scenes','sceneId','interactions','choices','answers','summaries','assets','files','slots','cards'])expect(summary).not.toHaveProperty(key);
  expect(JSON.stringify(summary)).not.toMatch(/teacher-tour\.(?:wav|mp4|webm|vtt)|Teacher correct answer|nextSceneId/);
});
test('result revises all descriptions/bodies, preserves complete routing/key/settings/media/metadata and replays without source reads',async()=>{
  const f=await fixture(),base=await f.pin(),input=resultInput(base);input.patches=base.slots.map(slot=>({slotId:slot.id,text:'Recall the selected course glossary.\nKeep the existing teacher scene topic.'}));
  const result=await f.store.createMediaActivityVersion(input);expect(result.title).toBe(input.title);expect(result.metadata).toEqual(base.metadata);expect(result.templateVersionId).toBe(base.id);
  expect(result.slots.map(slot=>slot.id)).toEqual(base.slots.map(slot=>slot.id));expect(result.parameters).not.toEqual(base.parameters);expect(policy.stripProtected(result.parameters)).toEqual(policy.stripProtected(base.parameters));
  expect(result.assets).toEqual(base.assets);for(const asset of base.assets)expect(result.files.get(asset.path)).toEqual(base.files.get(asset.path));
  f.sources.clear();f.files.clear();expect((await f.store.createMediaActivityVersion(input)).id).toBe(result.id);expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(6);expect(f.rows).toHaveLength(2);
  await expect(f.store.createMediaActivityVersion({...input,title:'Changed same-request intent'})).rejects.toMatchObject({status:409});
  await expect(f.store.resolveMediaTemplate(result.id,{owner,quizId})).rejects.toMatchObject({status:404});
});
test('pinned snapshot remains exact after mutable original source edit/delete and replays without copying media again',async()=>{
  const f=await fixture(),base=await f.pin();f.source.parameters.threeImage.scenes.reverse();f.source.metadata.title='Mutable teacher edit';f.sources.clear();f.files.clear();
  expect((await f.pin()).id).toBe(base.id);const reopened=await f.store.resolveMediaTemplate(base.id,{owner,quizId});expect(reopened.parameters).toEqual(base.parameters);expect(reopened.metadata).toEqual(base.metadata);
  expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(6);expect(f.rows).toHaveLength(1);
});
test('optional absent metadata alias, scene description and explicit empty audio/track arrays stay exact on private no-op',async()=>{
  const f=await fixture();delete f.source.metadata.extraTitle;delete f.source.parameters.threeImage.scenes[0].scenedescription;
  f.source.parameters.threeImage.scenes[1].audio=[];f.source.parameters.threeImage.audio=[];f.source.parameters.behaviour.audio=[];
  const video=f.source.parameters.threeImage.scenes[0].interactions.find(item=>item.action.library==='H5P.Video 1.6');video.action.params.a11y=[];
  const base=await f.pin(),result=await f.store.createMediaActivityVersion(resultInput(base));expect(result.parameters).toEqual(base.parameters);expect(result.metadata).toEqual(base.metadata);expect(result.metadata).not.toHaveProperty('extraTitle');
  expect(result.parameters.threeImage.scenes[0]).not.toHaveProperty('scenedescription');expect(result.parameters.threeImage.scenes[1].audio).toEqual([]);expect(result.assets.some(asset=>asset.path==='tracks/teacher-tour.vtt')).toBe(false);
});
test('opaque root/child metadata and copyright path keys are private data, never additional assets or rewrite authority',async()=>{
  const f=await fixture(),first=f.source.parameters.threeImage.scenes[0],filename=first.scenesrc.path;
  f.source.metadata.path=filename;f.source.metadata.copyright={path:filename};first.interactions.find(item=>item.action.library==='H5P.AdvancedText 1.1').action.metadata.path=filename;
  f.source.parameters.threeImage.scenes[1].scenesrc.copyright.path=filename;
  const base=await f.pin(),result=await f.store.createMediaActivityVersion(resultInput(base));expect(result.metadata).toEqual(f.source.metadata);expect(result.parameters).toEqual(f.source.parameters);expect(base.assets).toHaveLength(6);
  expect(result.parameters.threeImage.scenes[1].scenesrc.copyright.path).toBe(filename);
});
test.each([{owner:foreign},{quizId:otherQuiz}])('wrong owner/quiz cannot resolve template or result %j',async scope=>{
  const f=await fixture(),base=await f.pin(),result=await f.store.createMediaActivityVersion(resultInput(base));
  for(const id of [base.id,result.id])await expect(f.store.resolveMediaActivityVersion(id,{owner,quizId,...scope})).rejects.toMatchObject({status:404});
});
test('unowned quiz pin is rejected before reading source or media',async()=>{const f=await fixture();await expect(f.pin({owner:foreign})).rejects.toMatchObject({status:404});expect(f.readContent).not.toHaveBeenCalled();expect(f.readAsset).not.toHaveBeenCalled();expect(f.rows).toHaveLength(0);});
test.each(['memory-game','agamotto','image-hotspots','image-juxtaposition','image-pair','find-the-hotspot','multimedia-choice','audio-dictation','image-sequencing','find-multiple-hotspots'])('wrong typed %s pin is rejected before reading media',async type=>{
  const f=await fixture();await expect(f.pin({type,requestId:'cross-type-'+type})).rejects.toMatchObject({code:'H5P_MEDIA_TYPE',status:404});expect(f.readAsset).not.toHaveBeenCalled();expect(f.Version.create).not.toHaveBeenCalled();
});
test.each([source=>source.library='H5P.ThreeImage 0.6',source=>source.parameters.threeImage.scenes[0].scenesrc.path='https://example.test/unowned.png',
  source=>source.parameters.threeImage.scenes[0].interactions[0].action.params.nextSceneId=99,
  source=>source.metadata.title='Teacher "unstable title"',source=>source.metadata.extraTitle='Another title',
  source=>source.parameters.threeImage.scenes[0].interactions.find(item=>item.action.library==='H5P.AdvancedText 1.1').action.params.text='<script>unsafe</script>'])
('inadmissible source refuses before byte reads/private writes %#',async mutate=>{
  const f=await fixture();mutate(f.source);await expect(f.pin()).rejects.toMatchObject({status:expect.any(Number)});expect(f.readAsset).not.toHaveBeenCalled();expect(f.Version.create).not.toHaveBeenCalled();expect(await fs.readdir(f.storageRoot)).toEqual([]);
});
test.each(['audio/teacher-tour.wav','video/teacher-tour.mp4','tracks/teacher-tour.vtt'])('selected %s must have real matching container/VTT bytes',async filename=>{
  const f=await fixture();f.files.set(filename,Buffer.from('not native media'));await expect(f.pin()).rejects.toMatchObject({code:'H5P_MEDIA_FILE_TYPE',status:422});expect(f.rows).toHaveLength(0);
});
test('unknown patch authority or omitted body refuses without producing an activity version',async()=>{
  const f=await fixture(),base=await f.pin(),input=resultInput(base);input.patches[0].path=['threeImage','startSceneId'];await expect(f.store.createMediaActivityVersion(input)).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
  input.patches=patches(base).slice(1);await expect(f.store.createMediaActivityVersion({...input,requestId:'omit-tour-body'})).rejects.toMatchObject({status:400});expect(f.rows).toHaveLength(1);
});
test.each(['bytes','metadata'])('private %s tampering fails closed instead of reusing a changed snapshot',async kind=>{
  const f=await fixture(),base=await f.pin();if(kind==='metadata')f.rows[0].metadata.licenseExtras='Changed private teacher data';
  else{const file=path.join(f.storageRoot,base.id,base.assets[0].storageFile),bytes=await fs.readFile(file);bytes[bytes.length-1]^=1;await fs.writeFile(file,bytes);}
  await expect(f.store.resolveMediaActivityVersion(base.id,{owner,quizId})).rejects.toMatchObject({code:'H5P_MEDIA_INTEGRITY',status:409});
});
const MiB=1024*1024,padded=(bytes,length)=>{const result=Buffer.alloc(length);bytes.copy(result);return result;};
test('real private store admits video exactly50MiB and rejects50MiB+1 while image/audio limits remain10MiB',async()=>{
  const f=await fixture(),filename='video/teacher-tour.mp4';f.files.set(filename,padded(f.files.get(filename),50*MiB));const base=await f.pin();expect(base.assets.find(asset=>asset.path===filename).bytes).toBe(50*MiB);
  expect(f.readAsset).toHaveBeenCalledWith('teacher-tour',filename,owner,50*MiB);
  const bad=await fixture();bad.files.set(filename,padded(bad.files.get(filename),50*MiB+1));await expect(bad.pin()).rejects.toMatchObject({status:422});expect(bad.rows).toHaveLength(0);
  for(const name of ['images/teacher-scene-1.png','audio/teacher-tour.wav']){const over=await fixture();over.files.set(name,padded(over.files.get(name),10*MiB+1));await expect(over.pin()).rejects.toMatchObject({status:422});expect(over.rows).toHaveLength(0);}
},30000);
test('real private aggregate exactly100MiB succeeds;100MiB+1 fails with individually legal videos',async()=>{
  for(const extra of [0,1]){const f=await fixture(),names=['video/teacher-tour.mp4','video/teacher-tour.webm'];
    const others=[...f.files].filter(([name])=>!names.includes(name)).reduce((sum,[,bytes])=>sum+bytes.length,0);
    f.files.set(names[0],padded(f.files.get(names[0]),50*MiB));f.files.set(names[1],padded(f.files.get(names[1]),50*MiB-others+extra));
    expect([...f.files.values()].reduce((sum,bytes)=>sum+bytes.length,0)).toBe(100*MiB+extra);
    if(extra){await expect(f.pin()).rejects.toMatchObject({status:422});expect(f.rows).toHaveLength(0);}
    else{const base=await f.pin();expect(base.assets.reduce((sum,asset)=>sum+asset.bytes,0)).toBe(100*MiB);expect(base.files.get(names[0])).toHaveLength(50*MiB);}
  }
},30000);
