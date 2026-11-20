import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {Writable} from 'node:stream';
import {finished} from 'node:stream/promises';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import H5P from '@lumieducation/h5p-server';
import {expect,jest,test} from '@jest/globals';
import {VIRTUAL_TOUR_LIVE_PLAN,getVirtualTourLivePlan,createVirtualTourCallGate,createVirtualTourEmbeddingGate,
  virtualTourOwnedFixture,createOwnedVirtualTourPackage,assertOwnedVirtualTourArchive,validateVirtualTourPackageBuffer,
  protectedVirtualTourParameters,assertVirtualTourNativeReadingGrounded,persistAndValidateVirtualTourNativeArchive,
  buildVirtualTourLiveReviewContext,virtualTourLiveInstruction,runVirtualTourLiveSmoke,runVirtualTourNativeScope,
  cleanupVirtualTourLiveResources,assertVirtualTourCompletionTransport,assertVirtualTourAppPortsClosed,writeVirtualTourSyntheticFiles,syntheticSources}
  from '../../../../scripts/h5p-live-virtual-tour-smoke.mjs';
import {createNativeExecutionCache,safeMemoryLiveError} from '../../../../scripts/h5p-live-memory-smoke.mjs';
import {assertVirtualTourCSSAssetClosure,virtualTourCSSAssetPath} from '../../../../scripts/h5p-virtual-tour-css-assets.mjs';
import {virtualTourGenerationContract,virtualTourRequestChangesProtectedFields,virtualTourWrittenContext,VIRTUAL_TOUR_NATIVE_REVIEW_GUIDANCE} from '../../services/virtualTourActivityContracts.js';
import {VirtualTourOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import {generateStudioActivity} from '../../services/h5pStudioAIService.js';
import {reviewQuestionSemantics} from '../../services/questionSemanticReview.js';
import {getStudioCatalog} from '../../services/h5pStudioCatalog.js';
import OpenAIEmbeddingProvider from '../../services/openAIEmbeddingProvider.js';
import {imagePairStoreFixture,operationModel,owner,quizId,questionId,verdict} from '../fixtures/imagePairGenerationFixture.js';
const root=fileURLToPath(new URL('../../../../',import.meta.url)),script=path.join(root,'scripts/h5p-live-virtual-tour-smoke.mjs');
const normalOptions={jsonSchema:{name:'virtual_tour_reading_text'},maxTokens:12000},reviewOptions={jsonSchema:{name:'question_semantic_review'},maxTokens:12000};
const reading='Safety inspections reduce risks. Reporting hazards protects workers. Recall these written facts in the original teacher scene.';
// Synthetic equivalent of the valid first configured response; unit tests do not read output/provider artifacts.
const sceneTopicReadings=[
  'Teacher scene 1: safety inspections reduce risks. Recall this written relationship in the teacher safety scene.',
  'Inspect safety equipment before use. Safety inspections reduce risks; recall the written course relationship.',
  'Teacher scene 2: reporting hazards protects workers. Recall the original hazard-reporting scene.',
  'Report hazards promptly. Reporting hazards protects workers; recall this relationship as you read.'
];
// Inflected equivalents preserve the two original source-scene relationships.
const inflectedSceneTopicReadings=[
  'A safety inspection reduces risk. Recall the original teacher safety scene.',
  'Inspect safety equipment before use. Inspections support risk reduction.',
  'Reporting a hazard protects workers. Recall the original teacher reporting scene.',
  'Report hazards promptly to protect workers. Recall the relationship between reporting hazards and worker protection.'
];
const grounded=f=>{const slots=policy.extractSlots(f.params);return policy.mergeExactPatches(f.params,slots,slots.map(s=>({slotId:s.id,text:s.text+'\n'+reading})));};

test('default/plan CLI is zero dotenv/network/database/disk mutation despite hostile endpoints',()=>{
  const preload=`import {createRequire} from 'node:module';const require=createRequire(${JSON.stringify(path.join(root,'package.json'))});require('dotenv').config=()=>{throw Error('ENV_READ')};require('mongoose').connect=()=>{throw Error('DB_CONNECT')};globalThis.fetch=()=>{throw Error('NETWORK')};require('node:net').Socket.prototype.connect=()=>{throw Error('SOCKET')};const disk=await import('node:fs/promises');for(const name of ['mkdir','mkdtemp','writeFile','rm'])disk.default[name]=()=>{throw Error('MUTATION')};`;
  for(const args of [[],['--plan'],['--plan','--local-mongo'],['--normal-only'],['--native-only']]){
    const p=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(preload)}`,script,...args],{cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true',MONGODB_URI:'invalid-password-endpoint',QDRANT_URL:'invalid-endpoint'}});
    expect(p.status).toBe(0);expect(p.stderr).toBe('');expect(JSON.parse(p.stdout)).toEqual(getVirtualTourLivePlan({normalOnly:args.includes('--normal-only'),nativeOnly:args.includes('--native-only')}));
  }
  expect(VIRTUAL_TOUR_LIVE_PLAN).toMatchObject({maximumModelCalls:4,maximumEmbeddingCalls:16,maxRetries:0,graded:false,textSlots:4,teacherMediaFiles:6,selectedNativeActionKinds:7});
});
test.each([['--run'],['--execute','--plan'],['--normal-only','--native-only'],['--execute','--unexpected'],['--plan','--plan']])('invalid flags%j stop without env/execution',args=>{
  const p=spawnSync(process.execPath,[script,...args],{cwd:root,encoding:'utf8',timeout:10000});expect(p.status).toBe(1);expect(JSON.parse(p.stdout)).toEqual({code:'UNKNOWN_ARGUMENT',paidCalls:0});
});
test('conflicting programmatic scopes stop before dotenv or stdout replacement',async()=>{
  const env=jest.spyOn(dotenv,'config'),stdout=process.stdout.write;
  try{await expect(runVirtualTourLiveSmoke({normalOnly:true,nativeOnly:true})).rejects.toMatchObject({code:'CONFLICTING_SCOPE_FLAGS'});expect(env).not.toHaveBeenCalled();expect(process.stdout.write).toBe(stdout);}finally{env.mockRestore();}
});
test('exact instruction allows reading revisions while preserving all child keys; full original context uses production helper',async()=>{
  expect(virtualTourRequestChangesProtectedFields(virtualTourLiveInstruction)).toBe(false);const f=await virtualTourOwnedFixture();
  const c=JSON.parse(buildVirtualTourLiveReviewContext({library:f.library,parameters:f.params}));expect(c.trustedBaselineTaskInstructions).toEqual(virtualTourWrittenContext(f.params));expect(JSON.stringify(c).length).toBeLessThanOrEqual(16000);
  expect(JSON.stringify(c)).toContain('Safety inspections reduce risks.');expect(JSON.stringify(c)).toContain('Reporting hazards protects workers.');expect(JSON.stringify(c)).not.toContain('video/teacher-tour.mp4');
});
test('caller and run cancellation are both preserved by imported plan gate',async()=>{
  const run=new AbortController(),caller=new AbortController(),invoke=jest.fn(async()=>({content:'{}'}));caller.abort(Object.assign(Error('Caller stopped'),{code:'CALLER_STOP'}));
  const gate=createVirtualTourCallGate({signal:run.signal,invoke});await expect(gate.complete('normal',{...normalOptions,signal:caller.signal})).rejects.toMatchObject({code:'CALLER_STOP'});expect(invoke).not.toHaveBeenCalled();expect(gate.total()).toBe(0);
});
test.each(['caller','run','timeout'])('in-flight%s abort reaches SDK and consumes only one reserved model phase',async kind=>{
  const run=new AbortController(),caller=new AbortController();let options;const invoke=jest.fn(request=>{options=request;return new Promise((resolve,reject)=>request.signal.addEventListener('abort',()=>reject(request.signal.reason),{once:true}));});
  const gate=createVirtualTourCallGate({signal:run.signal,invoke,requestTimeoutMs:kind==='timeout'?20:500});const p=gate.complete('normal',{...normalOptions,signal:caller.signal});
  await new Promise(resolve=>setTimeout(resolve,5));if(kind!=='timeout')(kind==='caller'?caller:run).abort(Object.assign(Error('Stopped'),{code:'ABORT_TEST'}));
  await expect(p).rejects.toMatchObject({code:kind==='timeout'?'MODEL_REQUEST_TIMEOUT':'ABORT_TEST'});expect(options.signal.aborted).toBe(true);expect(options.maxRetries).toBe(0);expect(gate.total()).toBe(1);
});
function embeddingProvider({batchSize=2,create}={}){
  const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic-key',model:'offline',dimensions:2,batchSize});const transport=create||jest.fn(async body=>({data:body.input.map((_,index)=>({index,embedding:[0.1,0.2]}))}));provider.client.embeddings.create=transport;
  const gate=createVirtualTourEmbeddingGate({client:provider.client,embed:provider.embed.bind(provider)});provider.embed=gate.embed;return{provider,transport,gate};
}
test('actual provider17th partial batch is blocked before SDK invoke; logical counters cannot reset physical16 budget',async()=>{
  const{provider,transport,gate}=embeddingProvider();await expect(provider.embed(Array.from({length:33},(_,i)=>'text'+i))).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});expect(transport).toHaveBeenCalledTimes(16);expect(gate.total()).toBe(16);expect(gate.logicalTotal()).toBe(1);
  expect(transport.mock.calls.flatMap(([body])=>body.input)).toEqual(Array.from({length:32},(_,i)=>'text'+i));expect(provider.client.maxRetries).toBe(0);await expect(provider.embed(['extra'])).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});expect(transport).toHaveBeenCalledTimes(16);
});
test('actual SDK retryable failure is one mocked fetch under physical gate',async()=>{
  const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic-key',endpoint:'http://synthetic.invalid/v1',model:'offline',dimensions:2,batchSize:1}),fetch=jest.fn(async()=>new Response(JSON.stringify({error:{message:'Synthetic error'}}),{status:503,headers:{'content-type':'application/json'}}));provider.client.fetch=fetch;
  const gate=createVirtualTourEmbeddingGate({client:provider.client,embed:provider.embed.bind(provider)});await expect(gate.embed(['first','second'])).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('unsupported completion transport fails closed instead of claiming uncancellable Ollama proof',()=>{
  expect(()=>assertVirtualTourCompletionTransport({provider:'ollama'},()=>{})).toThrow('COMPLETION_TRANSPORT_UNSUPPORTED');expect(()=>assertVirtualTourCompletionTransport({provider:'openai'},()=>{})).toThrow('SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
  expect(()=>assertVirtualTourCompletionTransport({provider:'openai'},function complete(){return {maxRetries:0};})).not.toThrow();
});
async function normalFixture({negative,uncertain=false}={}){
  const base=await imagePairStoreFixture(),f=await virtualTourOwnedFixture();base.sources.set('teacher-tour-live',{library:f.library,parameters:f.params,metadata:f.metadata});for(const[name,b]of f.files)base.files.set(name,b);
  try{const template=await base.privateStore.pinMediaTemplate({owner,quizId,type:'virtual-tour',contentId:'teacher-tour-live',requestId:'pin-tour-live-fixture'}),receipts=operationModel();
    const draft={questionText:'Read the teacher safety tour using selected source facts.',explanation:'The selected text supplies safety relationships; media, routes and practice keys remain teacher-owned.',content:{textPatches:template.slots.map((s,index)=>({slotId:s.id,text:inflectedSceneTopicReadings[index]}))}};
    const invoke=jest.fn(async options=>{if(uncertain)throw Object.assign(Error('Unknown outcome'),{code:'NETWORK_INTERRUPTED'});const v={...verdict,...(negative?{[negative]:false,issues:['Synthetic rejected verdict']}: {})};return{content:JSON.stringify(options.jsonSchema.name==='question_semantic_review'?v:draft),usage:{promptTokens:50,completionTokens:10,totalTokens:60,cachedTokens:3,cacheWriteTokens:1,reasoningTokens:2},model:'mock-configured-provider'};});
    const gate=createVirtualTourCallGate({invoke}),llm={resolveUserLLMConfig:async()=>({provider:'openai',model:'mock-configured-provider'}),streamCompletion:(o,c)=>gate.complete('normal',o,c)};
    const{createMemoryGameGenerator}=await import('../../services/memoryGameGenerationService.js'),generator=createMemoryGameGenerator({Model:receipts.Model,resolveTemplate:base.privateStore.resolveMediaTemplate,resolveActivity:base.privateStore.resolveMediaActivityVersion,createActivity:base.privateStore.createMediaActivityVersion,pending:new Map(),contract:virtualTourGenerationContract});
    const config={userId:owner,quizId,questionId,questionType:'virtual-tour',requestId:'virtual-tour-stable-live-offline-request',nativeTemplateVersionId:template.id,learningObjective:'Recall the original workplace safety relationships.',customPrompt:virtualTourLiveInstruction,relevantContent:[{content:'Safety inspections reduce risks. Reporting hazards protects workers.'}],difficulty:'easy'};
    return{...base,f,template,receipts,draft,invoke,gate,run:()=>generator({questionConfig:config,llmService:llm})};
  }catch(e){await base.dispose();throw e;}
}
test('production normal generator durable receipt replay buys0 calls, preserves private ref/full metadata and all six usage counts',async()=>{
  const f=await normalFixture();try{const first=await f.run(),calls=f.gate.total(),second=await f.run();expect(second).toEqual(first);expect(calls).toBe(2);expect(f.gate.total()).toBe(2);expect(f.receipts.rows[0].phase).toBe('completed');expect(f.invoke.mock.calls[1][0].prompt).not.toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');
    expect(Object.keys(first.questionData.content)).toEqual(['nativeActivityVersionId']);expect(first.questionData.correctAnswer).toBeNull();expect(first.questionData.generationMetadata.usage).toEqual({promptTokens:100,completionTokens:20,totalTokens:120,cachedTokens:6,cacheWriteTokens:2,reasoningTokens:4});
    const version=await f.privateStore.resolveMediaActivityVersion(first.questionData.content.nativeActivityVersionId,{owner,quizId});expect(version.metadata).toEqual(f.template.metadata);expect(protectedVirtualTourParameters(version.parameters)).toEqual(protectedVirtualTourParameters(f.template.parameters));assertVirtualTourNativeReadingGrounded(version.parameters);
  }finally{await f.dispose();}
});
test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'])('known false%s remains fatal, leaves no artifact and does not rebuy on durable replay',async negative=>{
  const f=await normalFixture({negative});try{await expect(f.run()).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW'});expect(f.gate.total()).toBe(2);expect(f.receipts.rows[0].phase).toBe('failed');expect(f.receipts.rows[0].resultVersionId).toBeUndefined();await expect(f.run()).rejects.toThrow();expect(f.gate.total()).toBe(2);}finally{await f.dispose();}
});
test('uncertain paid draft has no automatic rebuy through production durable receipt',async()=>{const f=await normalFixture({uncertain:true});try{await expect(f.run()).rejects.toMatchObject({code:'NETWORK_INTERRUPTED'});await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_OUTCOME_UNCERTAIN'});expect(f.gate.total()).toBe(1);expect(f.receipts.rows[0].phase).toBe('draft-started');}finally{await f.dispose();}});
test('native local cache qualification stays false for application durability on success and negative outcome',async()=>{
  for(const failed of [false,true]){const gate=createVirtualTourCallGate({invoke:async()=>({content:'{}'})}),work=async()=>{await gate.complete('native',{jsonSchema:{name:'studio_virtual_tour_reading_text'}});if(failed)throw Object.assign(Error('No'),{code:'NEGATIVE_TEST'});return{success:true};};
    const result=await runVirtualTourNativeScope({execute:createNativeExecutionCache(),requestId:'native-cache-local',signature:'same-source',work,gate});expect(result.applicationReplayVerified).toBe(false);expect(result.localReplayModelCallsAdded).toBe(0);expect(gate.total()).toBe(1);expect(result.success).toBe(!failed);}
});

test('real native generator uses all4 compact slots with remapped media paths; scalar grounding does not weaken source admission',async()=>{
  const f=await virtualTourOwnedFixture(),template={library:f.library,params:{params:f.params,metadata:f.metadata}},complete=jest.fn(async()=>({content:JSON.stringify({title:'CREATE planning label',params:{textPatches:policy.extractSlots(f.params,{idFactory:(()=>{let n=0;return()=>`virtual-tour-reading-slot-${++n}`;})()}).map((s,index)=>({slotId:s.id,text:inflectedSceneTopicReadings[index]}))}}),model:'offline'}));
  const generated=await generateStudioActivity({library:f.library,instructions:virtualTourLiveInstruction,template,templateContentId:'owned-content-123',context:syntheticSources.text,userId:owner,complete});
  expect(complete).toHaveBeenCalledTimes(1);expect(generated.document.parameters.threeImage.scenes[0].scenesrc.path).toBe('../content/owned-content-123/images/teacher-scene-1.png');expect(generated.document.metadata).toEqual(f.metadata);
  expect(()=>policy.validateSource({library:f.library,parameters:generated.document.parameters,metadata:f.metadata},getStudioCatalog().libraries)).toThrow();expect(()=>assertVirtualTourNativeReadingGrounded(generated.document.parameters)).not.toThrow();
  const prompt=complete.mock.calls[0][0].prompt;expect(prompt).toContain('trustedBaselineTaskInstructions');expect(prompt).toContain('Safety inspections reduce risks.');expect(prompt).toContain('Reporting hazards protects workers.');
  const reviewComplete=jest.fn(async()=>({content:JSON.stringify(verdict)}));await reviewQuestionSemantics({questionText:f.metadata.title,content:generated.document.parameters},{questionType:f.library,scope:'activity',relevantContent:[{content:syntheticSources.text}],instructorRequest:virtualTourLiveInstruction,instructorContext:buildVirtualTourLiveReviewContext({library:f.library,parameters:f.params}),complete:reviewComplete});
  expect(reviewComplete.mock.calls[0][0].prompt).toContain('OWNED VIRTUAL TOUR READING REVIEW');
  const actualReviewPrompt=reviewComplete.mock.calls[0][0].prompt,rawNativeReading=generated.document.parameters.threeImage.scenes[0].scenedescription;
  expect(actualReviewPrompt).toContain(VIRTUAL_TOUR_NATIVE_REVIEW_GUIDANCE);expect(actualReviewPrompt).toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');
  expect(rawNativeReading).toMatch(/^<p>.*<\/p>$/u);expect(actualReviewPrompt).toContain(rawNativeReading);
});
test('native scalar ground/bounds guard rejects malformed or missing facts without media extraction',async()=>{
  const f=await virtualTourOwnedFixture(),parameters=grounded(f);expect(()=>assertVirtualTourNativeReadingGrounded(parameters)).not.toThrow();
  for(const text of ['Missing facts','<script>Bad</script>','x'.repeat(2001),'\ud800']){const p=structuredClone(parameters);p.threeImage.scenes[0].scenedescription='<p>'+text+'</p>';expect(()=>assertVirtualTourNativeReadingGrounded(p)).toThrow();}
});

// This scalar oracle checks the known four source slots. Media/key/metadata and
// actual source admission are independent production guards above and below.
async function sceneReadingParameters(texts=sceneTopicReadings){
  const f=await virtualTourOwnedFixture(),params=structuredClone(f.params),slots=policy.extractSlots(params);
  const html=text=>'<p>'+text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br />')+'</p>';
  texts.forEach((text,index)=>{let at=params;for(const key of slots[index].path.slice(0,-1))at=at[key];at[slots[index].path.at(-1)]=html(text);});return params;
}
test('each scene keeps its own selected relationship across all four actual slot paths',async()=>{
  const p=await sceneReadingParameters();expect(()=>assertVirtualTourNativeReadingGrounded(p)).not.toThrow();
  for(let index=0;index<4;index++){
    for(const text of ['Recall the existing teacher text without selected facts.',sceneTopicReadings[index<2?2:0]]){
      const values=[...sceneTopicReadings];values[index]=text;const q=await sceneReadingParameters(values);expect(()=>assertVirtualTourNativeReadingGrounded(q)).toThrow();
    }
  }
  const swapped=[...sceneTopicReadings.slice(2),...sceneTopicReadings.slice(0,2)];const q=await sceneReadingParameters(swapped);expect(()=>assertVirtualTourNativeReadingGrounded(q)).toThrow();
});
test('exact2000 scene-specific visible characters pass while2001,rawNFD,Unicode,control,URL,HTML and decoy still reject',async()=>{
  const p=await sceneReadingParameters(sceneTopicReadings.map(text=>text+'x'.repeat(2000-text.length)));expect(()=>assertVirtualTourNativeReadingGrounded(p)).not.toThrow();
  for(const text of ['',sceneTopicReadings[0]+'x'.repeat(2001-sceneTopicReadings[0].length),sceneTopicReadings[0]+'e\u0301'.repeat(1000),sceneTopicReadings[0]+'\ud800',sceneTopicReadings[0]+'\u0000',sceneTopicReadings[0]+' https://invalid.example',sceneTopicReadings[0]+' <b>extra</b>',sceneTopicReadings[0]+' SECRETDECOY']){
    const values=[...sceneTopicReadings];values[0]=text;const q=await sceneReadingParameters(values);expect(()=>assertVirtualTourNativeReadingGrounded(q)).toThrow();
  }
});
test('fixture grounding recognizes grammatical source-word inflections without forcing exact wording',async()=>{
  for(const texts of [inflectedSceneTopicReadings,
    ['An inspection reduced risks.','Inspecting equipment supports risk reduction.','Reported hazards protect workers.','Reporting hazards supports worker protection.'],
    ['Inspect equipment, reducing risks.','Inspection provides risk reductions.','Reports of hazards protect a worker.','Report each hazard for the protection of workers.']]){
    const params=await sceneReadingParameters(texts);expect(()=>assertVirtualTourNativeReadingGrounded(params)).not.toThrow();
  }
});
test('unrelated near-stems cannot replace the corresponding scene relationship',async()=>{
  for(const[index,text]of [[0,'An inspector supports risk reduction.'],[0,'Inspection has reductions in riskier outcomes.'],[2,'Reporters identify hazards for worker protection.'],[2,'Reports about hazardous work protect workers.'],[2,'Reporting hazards protects workloads.']]){
    const values=[...inflectedSceneTopicReadings];values[index]=text;const params=await sceneReadingParameters(values);expect(()=>assertVirtualTourNativeReadingGrounded(params)).toThrow('SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  }
});
test('three or five actual reading slots remain invalid even when each retained relationship is grounded',async()=>{
  const p=await sceneReadingParameters();p.threeImage.scenes[1].interactions=p.threeImage.scenes[1].interactions.filter(item=>item.action.library!=='H5P.AdvancedText 1.1');expect(()=>assertVirtualTourNativeReadingGrounded(p)).toThrow('READING_SLOT_COUNT_CHANGED');
  const q=await sceneReadingParameters(),extra=structuredClone(q.threeImage.scenes[1].interactions.find(item=>item.action.library==='H5P.AdvancedText 1.1'));extra.action.subContentId='18000000-0000-4000-8000-000000000099';q.threeImage.scenes[1].interactions.push(extra);expect(()=>assertVirtualTourNativeReadingGrounded(q)).toThrow('READING_SLOT_COUNT_CHANGED');
});

let archiveFixture;
async function sourceArchive(){if(!archiveFixture){const f=await virtualTourOwnedFixture(),bytes=await createOwnedVirtualTourPackage(f);archiveFixture={f,bytes};}return archiveFixture;}
test('source fixture and strict archive guard cover all7 actions/6files and installed PackageValidator',async()=>{const{f,bytes}=await sourceArchive();expect(policy.validateSource({library:f.library,parameters:f.params,metadata:f.metadata},getStudioCatalog().libraries).parameters).toEqual(f.params);const a=assertOwnedVirtualTourArchive(bytes,f);expect(a).toMatchObject({selectedActionKinds:7,scenes:2,files:6,graded:false,runtimeScoringExecuted:false,reviewedReadingVerified:true});expect(await validateVirtualTourPackageBuffer(bytes)).toEqual({installedLumiPackageValidator:true});});
test('actual source ZIP CSS closes all installed SVG/font/image resources with exact current bytes',async()=>{
  const{f,bytes}=await sourceArchive(),result=assertOwnedVirtualTourArchive(bytes,f);
  expect(result.cssLocalAssetChecks).toBeGreaterThan(20);
  expect(result.cssAssetSHA256['H5P.ThreeImage-0.5/dist/0523b21db4fb141802eb.svg']).toMatch(/^[a-f0-9]{64}$/);
  expect(result.cssAssetSHA256['H5P.ThreeImage-0.5/dist/420cee8f32733c114464.woff']).toMatch(/^[a-f0-9]{64}$/);
  expect(result.cssAssetSHA256['FontAwesome-4.5/fontawesome-webfont.eot']).toMatch(/^[a-f0-9]{64}$/);
});
test.each(['H5P.ThreeImage-0.5/dist/0523b21db4fb141802eb.svg','H5P.ThreeImage-0.5/dist/420cee8f32733c114464.woff',
  'FontAwesome-4.5/fontawesome-webfont.eot','H5P.Question-1.5/images/plus-one.svg'].flatMap(filename=>['missing','tampered'].map(change=>({filename,change}))))('CSS-local asset $change fails for $filename without loosening JS/CSS checks',async({filename,change})=>{
  const{f,bytes}=await sourceArchive(),zip=new AdmZip(bytes);expect(zip.getEntry(filename)).not.toBeNull();
  if(change==='missing')zip.deleteFile(filename);else zip.updateFile(filename,Buffer.from('changed CSS asset bytes'));
  expect(()=>assertOwnedVirtualTourArchive(zip.toBuffer(),f)).toThrow(change==='missing'?'ARCHIVE_CSS_ASSET_MISSING':'ARCHIVE_CSS_ASSET_BYTES_CHANGED');
});
test('pure CSS closure resolves quoted/query/fragment/percent paths, recursive imports and hash-bound data only',()=>{
  const folder='H5P.ThreeImage-0.5',cssPath='dist/main.css',cssBuffer=Buffer.from(`/* url(https://comment.invalid/a) */ .x{content:"url(https://literal.invalid/a)";background:URL('../icons/check%20mark.svg?cache=1#part');src:url(../fonts/test.woff2?#iefix),url(data:font/woff2;base64,AAAA)} @import "theme.css";`);
  const resources=new Map([[`${folder}/${cssPath}`,cssBuffer],[`${folder}/icons/check mark.svg`,Buffer.from('<svg/>')],
    [`${folder}/fonts/test.woff2`,Buffer.from('font')],[`${folder}/dist/theme.css`,Buffer.from('.theme{background:url("../icons/check%20mark.svg#reuse")}')]]);
  const read=filename=>resources.get(filename),result=assertVirtualTourCSSAssetClosure({folder,cssPath,cssBuffer,readArchiveFile:read,readCurrentFile:read});
  expect(Object.keys(result.cssAssetSHA256).sort()).toEqual([`${folder}/icons/check mark.svg`,`${folder}/fonts/test.woff2`,`${folder}/dist/theme.css`].sort());
  expect(result.cssLocalAssetChecks).toBe(3);
  expect(()=>assertVirtualTourCSSAssetClosure({folder,cssPath,cssBuffer:Buffer.from('a{background:url(data:image/png;base64,AAAA)}'),readArchiveFile:read,readCurrentFile:read})).toThrow('ARCHIVE_CSS_ASSET_BYTES_CHANGED');
});
test.each(['../../outside.svg','%2e%2e/%2e%2e/outside.svg','/absolute.svg','//remote.invalid/a.svg','https://remote.invalid/a.svg',
  'file:///private/secret','javascript:alert','%2fprivate/secret','%5cprivate%5csecret','bad%zz.svg','a\u0000.svg'])('CSS local path rejects unsafe reference %j',reference=>{
  expect(()=>virtualTourCSSAssetPath('H5P.ThreeImage-0.5','dist/main.css',reference)).toThrow('ARCHIVE_CSS_ASSET_PATH_INVALID');
});
test('CSS-escaped traversal or remote URLs are refused after token decoding',()=>{
  for(const reference of ['\\2e\\2e /\\2e\\2e /outside.svg','h\\74tps://remote.invalid/a.svg']){
    const cssBuffer=Buffer.from(`.x{background:url("${reference}")}`),read=()=>cssBuffer;
    expect(()=>assertVirtualTourCSSAssetClosure({folder:'H5P.ThreeImage-0.5',cssPath:'dist/main.css',cssBuffer,readArchiveFile:read,readCurrentFile:read})).toThrow('ARCHIVE_CSS_ASSET_PATH_INVALID');
  }
});
test.each(['metadata','alias','child-key','route','copyright','media','extra-file','runtime','reading'])('strict archive rejects%s mutation with no protection exemption',async kind=>{
  const{f,bytes}=await sourceArchive(),zip=new AdmZip(bytes),params=JSON.parse(zip.readAsText('content/content.json')),metadata=JSON.parse(zip.readAsText('h5p.json'));
  if(kind==='metadata')metadata.defaultLanguage='invented';if(kind==='alias')metadata.extraTitle='changed';if(kind==='child-key')params.threeImage.scenes[0].interactions.find(i=>i.action.library==='H5P.SingleChoiceSet 1.11').action.params.choices[0].answers.reverse();
  if(kind==='route')params.threeImage.scenes[0].interactions[0].action.params.nextSceneId=0;if(kind==='copyright')params.threeImage.scenes[1].scenesrc.copyright.author='Changed author';
  if(kind==='reading')params.threeImage.scenes[0].scenedescription='<p>Changed reviewed reading</p>';
  zip.updateFile('h5p.json',Buffer.from(JSON.stringify(metadata)));zip.updateFile('content/content.json',Buffer.from(JSON.stringify(params)));
  if(kind==='media')zip.updateFile('content/video/teacher-tour.mp4',Buffer.from('wrong bytes'));if(kind==='extra-file')zip.addFile('content/extra.txt',Buffer.from('unrequested'));if(kind==='runtime')zip.updateFile('H5P.ThreeImage-0.5/dist/h5p-three-image.js',Buffer.from('changed runtime'));
  expect(()=>assertOwnedVirtualTourArchive(zip.toBuffer(),f)).toThrow();
});
test('native archive raw bytes persist before any failed protection check',async()=>{
  const{f,bytes}=await sourceArchive(),events=[];await expect(persistAndValidateVirtualTourNativeArchive({buffer:bytes,source:f,writeArchive:async b=>{expect(b).toEqual(bytes);events.push('raw-written');},validateArchive:()=>{events.push('guard');throw Object.assign(Error('Mismatch'),{code:'TEACHER_PARAMETERS_CHANGED'});}})).rejects.toMatchObject({code:'TEACHER_PARAMETERS_CHANGED'});expect(events).toEqual(['raw-written','guard']);
});
test('actual SDK import/private Save/export preserves full all-action teacher source and grounded reviewed reading',async()=>{
  const{f,bytes}=await sourceArchive(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'virtual-tour-live-native-sdk-')),actor={id:owner,name:'Synthetic',type:'local'};
  try{const storage=new H5P.fsImplementations.FileContentStorage(path.join(directory,'content')),config=new H5P.H5PConfig();config.sendUsageStatistics=false;
    const editor=new H5P.H5PEditor({load:async()=>undefined,save:async()=>{}},config,new H5P.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs')),storage,new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory,'temp')),undefined,undefined,{permissionSystem:{checkForContent:async()=>true,checkForTemporaryFile:async()=>true,checkForGeneralAction:async()=>false}});
    const sourcePath=path.join(directory,'source.h5p');await fs.writeFile(sourcePath,bytes);const imported=await editor.packageImporter.addPackageLibrariesAndContent(sourcePath,actor),metadata=await storage.getMetadata(imported.id,actor),parameters=grounded(f);
    const saved=await editor.saveOrUpdateContentReturnMetaData(imported.id,parameters,metadata,f.library,actor),parts=[],sink=new Writable({write(chunk,_e,done){parts.push(Buffer.from(chunk));done();}}),done=finished(sink);await editor.exportContent(saved.id,sink,actor);await done;
    const archive=Buffer.concat(parts);expect(await validateVirtualTourPackageBuffer(archive)).toEqual({installedLumiPackageValidator:true});expect(assertOwnedVirtualTourArchive(archive,f,{reviewedParameters:parameters,nativeReading:true,requireGroundedReading:true})).toMatchObject({files:6,selectedActionKinds:7,graded:false});
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('actual native generated relative references save as12 owned aliases with6 byte identities; association and exact closure stay strict',async()=>{
  const{f,bytes}=await sourceArchive(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'virtual-tour-live-native-pasted-sdk-')),actor={id:owner,name:'Synthetic',type:'local'};
  try{const storage=new H5P.fsImplementations.FileContentStorage(path.join(directory,'content')),config=new H5P.H5PConfig();config.sendUsageStatistics=false;
    const editor=new H5P.H5PEditor({load:async()=>undefined,save:async()=>{}},config,new H5P.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs')),storage,new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory,'temp')),undefined,undefined,{permissionSystem:{checkForContent:async()=>true,checkForTemporaryFile:async()=>true,checkForGeneralAction:async()=>false}});
    const sourcePath=path.join(directory,'source.h5p');await fs.writeFile(sourcePath,bytes);const imported=await editor.packageImporter.addPackageLibrariesAndContent(sourcePath,actor),template={library:f.library,params:{params:f.params,metadata:f.metadata}};
    const slots=policy.extractSlots(f.params,{idFactory:(()=>{let n=0;return()=>`virtual-tour-reading-slot-${++n}`;})()}),complete=jest.fn(async()=>({content:JSON.stringify({title:'CREATE separate planning label',params:{textPatches:slots.map((slot,index)=>({slotId:slot.id,text:inflectedSceneTopicReadings[index]}))}})}));
    const generated=await generateStudioActivity({library:f.library,instructions:virtualTourLiveInstruction,template,templateContentId:String(imported.id),context:syntheticSources.text,userId:owner,complete});expect(complete).toHaveBeenCalledTimes(1);
    const references=[];const scan=(value,at=[])=>{if(Array.isArray(value))return value.forEach((v,i)=>scan(v,[...at,i]));if(value&&typeof value==='object')for(const[k,v]of Object.entries(value)){if(k==='metadata'||k==='copyright')continue;if(k==='path'&&typeof v==='string')references.push({path:v,field:[...at,k]});else scan(v,[...at,k]);}};scan(generated.document.parameters);
    expect(references).toHaveLength(12);expect(new Set(references.map(r=>r.path)).size).toBe(6);expect(references.every(r=>r.path.startsWith(`../content/${imported.id}/`))).toBe(true);
    const saved=await editor.saveOrUpdateContentReturnMetaData(undefined,structuredClone(generated.document.parameters),structuredClone(generated.document.metadata),f.library,actor),parts=[],sink=new Writable({write(chunk,_e,done){parts.push(Buffer.from(chunk));done();}}),done=finished(sink);await editor.exportContent(saved.id,sink,actor);await done;
    const archive=Buffer.concat(parts),proof=assertOwnedVirtualTourArchive(archive,f,{reviewedParameters:generated.document.parameters,nativeReading:true,requireGroundedReading:true});
    expect(proof).toMatchObject({mediaReferences:12,files:12,sourceFiles:6,uniqueMediaByteIdentities:6,mediaAliasTopologyPreserved:false,selectedActionKinds:7,graded:false,reviewedReadingVerified:true});expect(await validateVirtualTourPackageBuffer(archive)).toEqual({installedLumiPackageValidator:true});
    const originalZip=new AdmZip(archive),stored=JSON.parse(originalZip.readAsText('content/content.json')),storedRefs=[];const scanStored=value=>{if(Array.isArray(value))return value.forEach(scanStored);if(value&&typeof value==='object')for(const[k,v]of Object.entries(value)){if(k==='metadata'||k==='copyright')continue;if(k==='path'&&typeof v==='string')storedRefs.push(v);else scanStored(v);}};scanStored(stored);
    expect(storedRefs).toHaveLength(12);expect(new Set(storedRefs).size).toBe(12);expect(new Set(storedRefs.map(filename=>originalZip.readFile(`content/${filename}`).toString('base64'))).size).toBe(6);
    for(const mutation of ['unreferenced-alias','tampered-alias-byte','missing-alias','wrong-field-alias']){const zip=new AdmZip(archive);
      if(mutation==='unreferenced-alias')zip.addFile('content/unreferenced-extra.png',zip.readFile(`content/${storedRefs[0]}`));
      if(mutation==='tampered-alias-byte')zip.updateFile(`content/${storedRefs[0]}`,Buffer.from('changed source bytes'));
      if(mutation==='missing-alias')zip.deleteFile(`content/${storedRefs[0]}`);
      if(mutation==='wrong-field-alias'){const params=JSON.parse(zip.readAsText('content/content.json'));params.threeImage.scenes[0].scenesrc.path=storedRefs.find(filename=>!zip.readFile(`content/${filename}`).equals(zip.readFile(`content/${storedRefs[0]}`)));zip.updateFile('content/content.json',Buffer.from(JSON.stringify(params)));}
      expect(()=>assertOwnedVirtualTourArchive(zip.toBuffer(),f,{reviewedParameters:generated.document.parameters,nativeReading:true,requireGroundedReading:true})).toThrow();
    }
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('synthetic PDF/DOCX writer uses only disposable files and contains both separate source pages',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'virtual-tour-source-formats-'));try{const files=await writeVirtualTourSyntheticFiles(directory);expect((await fs.readFile(files.pdfPath)).subarray(0,4).toString()).toBe('%PDF');const docx=new AdmZip(await fs.readFile(files.docxPath));expect(docx.readAsText('word/document.xml')).toContain('VIRTUALTOURLIVEDOCXONLY');expect(syntheticSources.pdf).toHaveLength(2);}finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('app ports preflight uses only explicit probes and safe error output hides provider/private text',async()=>{
  const probe=jest.fn(async()=>true);await expect(assertVirtualTourAppPortsClosed({probe})).resolves.toBeUndefined();expect(probe.mock.calls).toEqual([[8051],[8092]]);await expect(assertVirtualTourAppPortsClosed({probe:async()=>false})).rejects.toMatchObject({code:'APPLICATION_PORTS_NOT_CLOSED'});
  const safe=safeMemoryLiveError(Object.assign(Error('SECRET credential body'),{code:'ERR_INVALID_URL',input:'SECRET',stack:'SECRET'}));expect(JSON.stringify(safe)).not.toContain('SECRET');
});
test('cleanup refuses foreign sentinels/namespaces and never deletes them',async()=>{
  const runId='a'.repeat(32),remove=jest.fn(),dropDatabase=jest.fn(),qrequest=jest.fn();const result=await cleanupVirtualTourLiveResources({runId,namespace:'foreign',collection:'foreign',connected:true,freshDatabase:true,freshCollection:true,vectorPreflightVerified:true,uploadsAllocated:true,uploads:'/tmp/foreign',initialCollections:[],initialDatabaseNames:[]},{db:{databaseName:'foreign',dropDatabase,collection:()=>({findOne:async()=>null})},qrequest,remove,readAllocation:async()=>({foreign:true})});
  expect(dropDatabase).not.toHaveBeenCalled();expect(qrequest).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled();expect(result.cleanup.mongoError).toBeDefined();expect(result.cleanup.vectorError).toBeDefined();expect(result.cleanup.uploadError).toBeDefined();
});
