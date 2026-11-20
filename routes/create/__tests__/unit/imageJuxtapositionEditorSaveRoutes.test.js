import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { imageJuxtapositionOwnedFixture } from '../../../../e2e/support/imageJuxtapositionFixtures.mjs';
const owner='507f1f77bcf86cd799439011',foreign='507f1f77bcf86cd799439012';
const fixture=imageJuxtapositionOwnedFixture(),findOne=jest.fn(),create=jest.fn(),complete=jest.fn(),finalize=jest.fn(),saveVersion=jest.fn();
const editor={saveOrUpdateContentReturnMetaData:jest.fn(async(id,params,metadata,library,user)=>({id:id||'new-owned-comparison',metadata:{...metadata,mainLibrary:library.split(' ')[0]}})),deleteContent:jest.fn()};
jest.unstable_mockModule('../../middleware/auth.js',()=>({authenticateToken:(req,res,next)=>{const id=req.get('x-test-owner');if(![owner,foreign].includes(id))return res.status(401).json({success:false});req.user={id};next();}}));
jest.unstable_mockModule('../../models/H5PContent.js',()=>({default:{findOne,create}}));
jest.unstable_mockModule('../../models/Quiz.js',()=>({default:{findOne:jest.fn()}}));
jest.unstable_mockModule('../../services/llmService.js',()=>({default:{streamCompletion:complete}}));
jest.unstable_mockModule('../../services/h5pExportService.js',()=>({buildNativeH5PDocument:jest.fn()}));
jest.unstable_mockModule('../../services/studioGenerationJobs.js',()=>({default:{},serializeStudioJob:value=>value}));
jest.unstable_mockModule('../../services/authoring/artifactVersionService.js',()=>({saveManualVersion:saveVersion}));
jest.unstable_mockModule('../../services/lumiService.js',()=>({getEditor:()=>editor,toLumiUser:user=>user,getSystemUser:()=>({id:'system'}),finalizeContentOwnership:finalize,
  getH5PExpressRouter:jest.fn(),importH5PContent:jest.fn(),renderContent:jest.fn()}));
const {default:router}=await import('../../controllers/h5pEditorController.js');
const app=express();app.use(express.json());app.use('/api/create/h5p-editor',router);app.use((error,_req,res,_next)=>res.status(500).json({error:{code:error.code||'UNEXPECTED'}}));
const body=()=>({library:fixture.library,params:{metadata:structuredClone(fixture.metadata),params:structuredClone(fixture.params)}});
let record;
beforeEach(()=>{jest.clearAllMocks();record={_id:'507f1f77bcf86cd799439013',lumiContentId:'owned-comparison',owner,title:fixture.title,mainLibrary:'H5P.ImageJuxtaposition',source:'editor',save:jest.fn(async()=>{})};
  findOne.mockImplementation(async query=>query.owner===owner&&query.lumiContentId==='owned-comparison'?record:null);
  create.mockImplementation(async input=>({...input,_id:'507f1f77bcf86cd799439014'}));
});
test.each(['POST','PATCH'])('actual %s editor route accepts absent None Dummy and forwards original images/UUIDs/licenses/start0 unchanged',async method=>{
  const input=body(),before=structuredClone(input);const endpoint='/api/create/h5p-editor/contents';
  const response=await (method==='POST'?request(app).post(endpoint):request(app).patch(endpoint+'/owned-comparison')).set('x-test-owner',owner).send(input);
  expect(response.status).toBe(method==='POST'?201:200);expect(response.body.success).toBe(true);
  const [id,params,metadata,library,user]=editor.saveOrUpdateContentReturnMetaData.mock.calls[0];
  expect(id).toBe(method==='POST'?undefined:'owned-comparison');expect(library).toBe(fixture.library);expect(user).toEqual({id:owner});
  expect(params).toEqual(before.params.params);expect(metadata).toEqual(before.params.metadata);expect(params.a11y).not.toHaveProperty('Dummy');
  expect(params.behavior.startingPosition).toBe(0);expect(params.imageBefore.imageBefore.subContentId).toBe(fixture.params.imageBefore.imageBefore.subContentId);
  expect(params.imageAfter.imageAfter).toEqual(fixture.params.imageAfter.imageAfter);expect(input).toEqual(before);
  expect(complete).not.toHaveBeenCalled();expect(saveVersion).not.toHaveBeenCalled();
  if(method==='POST'){expect(create).toHaveBeenCalledTimes(1);expect(finalize).toHaveBeenCalledWith('new-owned-comparison');}
  else{expect(findOne).toHaveBeenCalledWith({lumiContentId:'owned-comparison',owner});expect(record.save).toHaveBeenCalledTimes(1);expect(create).not.toHaveBeenCalled();}
});
test.each(['POST','PATCH'])('actual %s retains populated valid Dummy verbatim',async method=>{
  const input=body();input.params.params.a11y.Dummy='Teacher hidden wording & symbols';
  const response=await(method==='POST'?request(app).post('/api/create/h5p-editor/contents'):request(app).patch('/api/create/h5p-editor/contents/owned-comparison')).set('x-test-owner',owner).send(input);
  expect(response.status).toBe(method==='POST'?201:200);expect(editor.saveOrUpdateContentReturnMetaData.mock.calls[0][1]).toEqual(input.params.params);
});
test.each(['invalid Dummy','missing image','wrong child','bad start','bad orientation'])('POST/PATCH %s fails before save or record replacement',async kind=>{
  const input=body();if(kind==='invalid Dummy')input.params.params.a11y.Dummy=true;
  if(kind==='missing image')delete input.params.params.imageBefore;
  if(kind==='wrong child')input.params.params.imageAfter.imageAfter.library='H5P.Text 1.1';
  if(kind==='bad start')input.params.params.behavior.startingPosition=101;
  if(kind==='bad orientation')input.params.params.behavior.sliderOrientation='invented';
  for(const response of [await request(app).post('/api/create/h5p-editor/contents').set('x-test-owner',owner).send(input),
    await request(app).patch('/api/create/h5p-editor/contents/owned-comparison').set('x-test-owner',owner).send(input)]){
    expect(response.status).toBe(400);expect(response.body.success).toBe(false);expect(response.body.error.code).toBe('H5P_AI_INVALID');}
  expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();expect(create).not.toHaveBeenCalled();expect(record.save).not.toHaveBeenCalled();expect(saveVersion).not.toHaveBeenCalled();
});
test('ordinary protected authoring-session PATCH still creates a manual version after compatible validation',async()=>{
  record.authoringSessionId='507f1f77bcf86cd799439015';saveVersion.mockResolvedValueOnce({result:{id:'new-version',metadata:fixture.metadata},record:{...record,lumiContentId:'new-version'}});
  const input=body(),response=await request(app).patch('/api/create/h5p-editor/contents/owned-comparison').set('x-test-owner',owner).send(input);
  expect(response.status).toBe(200);expect(saveVersion).toHaveBeenCalledWith(record,{library:fixture.library,parameters:input.params.params,metadata:input.params.metadata,title:input.params.metadata.title},{id:owner});
  expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();expect(record.save).not.toHaveBeenCalled();
});
test.each([undefined,foreign])('unauthorized/cross-owner PATCH remains denied before saving %#',async actor=>{
  const operation=request(app).patch('/api/create/h5p-editor/contents/owned-comparison');if(actor)operation.set('x-test-owner',actor);
  const response=await operation.send(body());expect(response.status).toBe(actor?404:401);expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();expect(saveVersion).not.toHaveBeenCalled();
});
