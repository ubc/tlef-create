import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, expect, jest, test } from '@jest/globals';
import { stripImageHotspotQuestionProtectedComparison } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
const actualStore = await import('../../services/h5pMediaVersionService.js');
let activeStore;
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: (id, scope) => activeStore.resolveMediaActivityVersion(id, scope) }));
const { imageHotspotQuestionStoreFixture, owner, quizId, secondQuizId, clone } = await import('../fixtures/imageHotspotQuestionGenerationFixture.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');
const { convertImageHotspotQuestionToH5P } = await import('../../services/h5pTypeAdapters/imageHotspotQuestionAdapter.js');
const fixtures = [], hash = value => createHash('sha256').update(value).digest('hex');
const task = params => params.imageHotspotQuestion.hotspotSettings;
async function fixture(options) { const f = await imageHotspotQuestionStoreFixture(options); fixtures.push(f); activeStore = f.privateStore; return f; }
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); activeStore = undefined; jest.clearAllMocks(); });
const patch = base => [{ slotId: base.slots[0].id, text: 'Recall source energy & sugar.\nLocate the original teacher target.' }];

test.each([true,false])('typed private pin and revision retain popup=%s, geometry0, native visual key, feedback and licensed background bytes',async popup=>{
  const f=await fixture({popup}),base=await f.pin();
  expect(base.library).toBe('H5P.ImageHotspotQuestion 1.8');expect(base.cards).toEqual([]);expect(base.parameters).toEqual(f.source.parameters);
  expect(base.metadata).toEqual(f.source.metadata);expect(base.slots).toHaveLength(1);expect(base.slots[0].path).toEqual(['imageHotspotQuestion','hotspotSettings','taskDescription']);
  expect(base.assets).toHaveLength(1);const asset=base.assets[0];
  expect(asset.mime).toBe('image/png');expect(asset.sha256).toBe(hash(f.teacherFiles.get(asset.path)));
  expect(await fs.readFile(path.join(f.storageRoot,base.id,asset.storageFile))).toEqual(f.teacherFiles.get(asset.path));
  const input={owner,quizId,templateVersionId:base.id,requestId:'source-task-revision',title:'Source visual task',patches:patch(base)};
  const result=await f.privateStore.createMediaActivityVersion(input);
  expect(result.slots[0].text).toBe('Recall source energy & sugar. Locate the original teacher target.');
  expect(stripImageHotspotQuestionProtectedComparison(result.parameters)).toEqual(stripImageHotspotQuestionProtectedComparison(base.parameters));
  expect(result.metadata).toEqual({...base.metadata,title:input.title});expect(result.assets).toEqual(base.assets);
  expect(task(result.parameters).showFeedbackAsPopup).toBe(popup);expect(task(result.parameters).hotspot[0].computedSettings.x).toBe(0);
  expect((await f.privateStore.createMediaActivityVersion(input)).id).toBe(result.id);expect(f.versions).toHaveLength(2);
  await expect(f.privateStore.createMediaActivityVersion({...input,title:'Changed intent'})).rejects.toMatchObject({status:409});
  const summary=actualStore.mediaVersionSummary(result);
  expect(summary).toMatchObject({cardCount:0,hotspotCount:2,imageCount:1,slotCount:1});
  for(const key of ['parameters','slots','assets','files','digest'])expect(summary).not.toHaveProperty(key);
  expect(JSON.stringify(summary)).not.toMatch(/correct|computedSettings|images\//);
});

test('frozen teacher background and answer regions survive original deletion/source edits and pin replay without another file read',async()=>{
  const f=await fixture(),base=await f.pin(),original=clone(base.parameters);
  task(f.source.parameters).hotspot.reverse();task(f.source.parameters).hotspot[0].userSettings.correct=true;
  f.sources.delete('teacher-hotspot-question');f.files.clear();
  expect((await f.pin()).id).toBe(base.id);
  expect((await f.privateStore.resolveMediaTemplate(base.id,{owner,quizId})).parameters).toEqual(original);
  expect(f.readContent).toHaveBeenCalledTimes(1);expect(f.readAsset).toHaveBeenCalledTimes(1);
});

test.each(['missing-task','newline-feedback','mixed-key-overlap','missing-image','unknown-behaviour'])('%s cannot enter private storage or read media bytes',async invalid=>{
  const f=await fixture(),h=task(f.source.parameters);
  if(invalid==='missing-task')delete h.taskDescription;
  if(invalid==='newline-feedback')h.hotspot[0].userSettings.feedbackText='First\nSecond';
  if(invalid==='mixed-key-overlap')h.hotspot[1].computedSettings={x:0,y:0,width:100,height:100,figure:'rectangle'};
  if(invalid==='missing-image')delete f.source.parameters.imageHotspotQuestion.backgroundImageSettings;
  if(invalid==='unknown-behaviour')f.source.parameters.behaviour={enableRetry:false};
  await expect(f.pin()).rejects.toMatchObject({status:400});expect(f.readAsset).not.toHaveBeenCalled();expect(f.versions).toHaveLength(0);
  expect(await fs.readdir(f.storageRoot)).toEqual([]);
});

test.each([{owner:'222222222222222222222222',quizId},{owner,quizId:secondQuizId}])('private template/activity references enforce owner and quiz scope %j',async scope=>{
  const f=await fixture(),base=await f.pin();
  await expect(f.privateStore.resolveMediaTemplate(base.id,scope)).rejects.toMatchObject({status:404});
  await expect(f.privateStore.createMediaActivityVersion({...scope,templateVersionId:base.id,requestId:'foreign-task',title:'Foreign',patches:patch(base)})).rejects.toMatchObject({status:404});
  expect(f.versions).toHaveLength(1);
});

test('cross-type template binding rejects the other registered native activity before reading any teacher bytes',async()=>{
  const f=await fixture();
  await expect(f.pin({contentId:'teacher-pairing'})).rejects.toMatchObject({status:404,code:'H5P_MEDIA_TYPE'});
  await expect(f.pin({type:'image-pair'})).rejects.toMatchObject({status:404,code:'H5P_MEDIA_TYPE'});
  expect(f.readAsset).not.toHaveBeenCalled();expect(f.versions).toHaveLength(0);
});

test.each(['correct-region','geometry','feedback','metadata','bytes'])('tampered private %s cannot regain native authority',async field=>{
  const f=await fixture(),base=await f.pin(),record=f.versions[0];
  if(field==='correct-region')task(record.parameters).hotspot[0].userSettings.correct=false;
  if(field==='geometry')task(record.parameters).hotspot[0].computedSettings.x=1;
  if(field==='feedback')task(record.parameters).hotspot[0].userSettings.feedbackText='Forged';
  if(field==='metadata')record.metadata.licenseExtras='Forged';
  if(field==='bytes')await fs.writeFile(path.join(f.storageRoot,base.id,record.assets[0].storageFile),Buffer.from('fake PNG'));
  await expect(f.privateStore.resolveMediaTemplate(base.id,{owner,quizId})).rejects.toMatchObject({status:409});
});

test('only a server-resolved materialized object can convert to native parameters; copied or raw JSON has no authority',async()=>{
  const f=await fixture(),base=await f.pin();
  const result=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,requestId:'materialized-task',title:'Source task',patches:patch(base)});
  const raw={_id:'666666666666666666666666',type:'find-the-hotspot',questionText:'Use the original target.',content:{nativeActivityVersionId:result.id},correctAnswer:null};
  expect(()=>convertImageHotspotQuestionToH5P(raw)).toThrow();
  const output=await materializeMediaQuestions({_id:quizId,createdBy:owner,questions:[raw]});
  const trusted=output.quiz.questions[0],native=convertImageHotspotQuestionToH5P(trusted),expected=clone(result.parameters);
  expected.imageHotspotQuestion.backgroundImageSettings.path=`media/${result.id}/${result.assets[0].path}`;
  expect(native.library).toBe('H5P.ImageHotspotQuestion 1.8');expect(native.params).toEqual(expected);expect(native.metadata).toEqual(result.metadata);
  expect(output.assets[0].bytes).toEqual(f.teacherFiles.get(result.assets[0].path));
  expect(()=>convertImageHotspotQuestionToH5P(clone(trusted))).toThrow();
});
