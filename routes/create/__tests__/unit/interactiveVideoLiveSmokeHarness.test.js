import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {Writable} from 'node:stream';
import {finished} from 'node:stream/promises';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import H5P from '@lumieducation/h5p-server';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { installH5PNativePackageLibraryFilter } from '../../services/h5pNativePackageLibraryFilter.js';
import {expect,jest,test} from '@jest/globals';
jest.setTimeout(120000);
import {INTERACTIVE_VIDEO_LIVE_PLAN,getInteractiveVideoLivePlan,createInteractiveVideoCallGate,createInteractiveVideoEmbeddingGate,
  interactiveVideoOwnedFixture,createOwnedInteractiveVideoPackage,assertOwnedInteractiveVideoArchive,validateInteractiveVideoPackageBuffer,
  protectedInteractiveVideoParameters,assertInteractiveVideoNativeReadingGrounded,persistAndValidateInteractiveVideoNativeArchive,
  buildInteractiveVideoLiveReviewContext,interactiveVideoLiveInstruction,runInteractiveVideoLiveSmoke,runInteractiveVideoNativeScope,
  cleanupInteractiveVideoLiveResources,assertInteractiveVideoCompletionTransport,assertInteractiveVideoAppPortsClosed,writeInteractiveVideoSyntheticFiles,syntheticSources}
  from '../../../../scripts/h5p-live-interactive-video-smoke.mjs';
import {createNativeExecutionCache,safeMemoryLiveError} from '../../../../scripts/h5p-live-memory-smoke.mjs';
import {assertVirtualTourCSSAssetClosure as assertInteractiveVideoCSSAssetClosure,virtualTourCSSAssetPath as interactiveVideoCSSAssetPath} from '../../../../scripts/h5p-virtual-tour-css-assets.mjs';
import {interactiveVideoGenerationContract,interactiveVideoRequestChangesProtectedFields,interactiveVideoWrittenContext,INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE} from '../../services/interactiveVideoActivityContracts.js';
import {InteractiveVideoOwnedTemplatePolicy as policy} from '../../services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import {generateStudioActivity} from '../../services/h5pStudioAIService.js';
import {reviewQuestionSemantics} from '../../services/questionSemanticReview.js';
import {getStudioCatalog} from '../../services/h5pStudioCatalog.js';
import OpenAIEmbeddingProvider from '../../services/openAIEmbeddingProvider.js';
import {imagePairStoreFixture,operationModel,owner,quizId,questionId,verdict} from '../fixtures/imagePairGenerationFixture.js';
const root=fileURLToPath(new URL('../../../../',import.meta.url)),script=path.join(root,'scripts/h5p-live-interactive-video-smoke.mjs');
const normalOptions={jsonSchema:{name:'interactive_video_reading_text'},maxTokens:12000},reviewOptions={jsonSchema:{name:'question_semantic_review'},maxTokens:12000};
const reading='Safety inspections reduce risks. Reporting hazards protects workers. Recall these written facts in the original teacher reading.';
// Synthetic written-course facts only; these tests make no configured-provider calls.
const sceneTopicReadings=[
  'Safety inspections reduce risks. Recall this written relationship in the original teacher inspection reading.',
  'Reporting hazards protects workers. Recall the original teacher reporting relationship.'
];
// Inflected equivalents preserve the two original teacher reading relationships.
const inflectedSceneTopicReadings=[
  'A safety inspection reduces risk. Recall the original teacher inspection reading.',
  'Report hazards promptly to protect workers. Recall the relationship between reporting hazards and worker protection.'
];
// Rebuild only disposable mutation copies: the SDK streaming ZIP uses data descriptors.
// All original returned bytes remain untouched and are read/validated directly.
const editableZip=bytes=>{const z=new AdmZip();for(const e of new AdmZip(bytes).getEntries())if(!e.isDirectory)z.addFile(e.entryName,e.getData());return z;};
const grounded=f=>{const slots=policy.extractSlots(f.params);return policy.mergeExactPatches(f.params,slots,slots.map(s=>({slotId:s.id,text:s.text+'\n'+reading})));};

test('default/plan CLI is zero dotenv/network/database/disk mutation despite hostile endpoints',()=>{
  const preload=`import {createRequire} from 'node:module';const require=createRequire(${JSON.stringify(path.join(root,'package.json'))});require('dotenv').config=()=>{throw Error('ENV_READ')};require('mongoose').connect=()=>{throw Error('DB_CONNECT')};globalThis.fetch=()=>{throw Error('NETWORK')};require('node:net').Socket.prototype.connect=()=>{throw Error('SOCKET')};const disk=await import('node:fs/promises');for(const name of ['mkdir','mkdtemp','writeFile','rm'])disk.default[name]=()=>{throw Error('MUTATION')};`;
  for(const args of [[],['--plan'],['--plan','--local-mongo'],['--normal-only'],['--native-only']]){
    const p=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(preload)}`,script,...args],{cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true',MONGODB_URI:'invalid-password-endpoint',QDRANT_URL:'invalid-endpoint'}});
    expect(p.status).toBe(0);expect(p.stderr).toBe('');expect(JSON.parse(p.stdout)).toEqual(getInteractiveVideoLivePlan({normalOnly:args.includes('--normal-only'),nativeOnly:args.includes('--native-only')}));
  }
  expect(INTERACTIVE_VIDEO_LIVE_PLAN).toMatchObject({maximumModelCalls:4,maximumEmbeddingCalls:16,maxRetries:0,scoringMode:'source-native',textSlots:2,teacherMediaFiles:4,selectedNativeActionKinds:2});
});
test.each([['--run'],['--execute','--plan'],['--normal-only','--native-only'],['--execute','--unexpected'],['--plan','--plan']])('invalid flags%j stop without env/execution',args=>{
  const p=spawnSync(process.execPath,[script,...args],{cwd:root,encoding:'utf8',timeout:10000});expect(p.status).toBe(1);expect(JSON.parse(p.stdout)).toEqual({code:'UNKNOWN_ARGUMENT',paidCalls:0});
});
test('conflicting programmatic scopes stop before dotenv or stdout replacement',async()=>{
  const env=jest.spyOn(dotenv,'config'),stdout=process.stdout.write;
  try{await expect(runInteractiveVideoLiveSmoke({normalOnly:true,nativeOnly:true})).rejects.toMatchObject({code:'CONFLICTING_SCOPE_FLAGS'});expect(env).not.toHaveBeenCalled();expect(process.stdout.write).toBe(stdout);}finally{env.mockRestore();}
});
test('exact instruction allows reading revisions while preserving all child keys; full original context uses production helper',async()=>{
  expect(interactiveVideoRequestChangesProtectedFields(interactiveVideoLiveInstruction)).toBe(false);const f=await interactiveVideoOwnedFixture();
  const c=JSON.parse(buildInteractiveVideoLiveReviewContext({library:f.library,parameters:f.params,metadata:f.metadata}));expect(c.trustedBaselineTaskInstructions).toEqual(interactiveVideoWrittenContext(f.params));expect(c.trustedBaselineActivityTitle).toBe(f.metadata.title);expect(c.trustedBaselineActivityTitle).not.toBe(c.trustedBaselineTaskInstructions.originalTeacherVideoTitle);expect(JSON.stringify(c).length).toBeLessThanOrEqual(16000);
  expect(JSON.stringify(c)).toContain('Safety inspections reduce risks.');expect(JSON.stringify(c)).toContain('Reporting hazards protects workers.');expect(JSON.stringify(c)).not.toContain('video/teacher-tour.mp4');
});
test('caller and run cancellation are both preserved by imported plan gate',async()=>{
  const run=new AbortController(),caller=new AbortController(),invoke=jest.fn(async()=>({content:'{}'}));caller.abort(Object.assign(Error('Caller stopped'),{code:'CALLER_STOP'}));
  const gate=createInteractiveVideoCallGate({signal:run.signal,invoke});await expect(gate.complete('normal',{...normalOptions,signal:caller.signal})).rejects.toMatchObject({code:'CALLER_STOP'});expect(invoke).not.toHaveBeenCalled();expect(gate.total()).toBe(0);
});
test.each(['caller','run','timeout'])('in-flight%s abort reaches SDK and consumes only one reserved model phase',async kind=>{
  const run=new AbortController(),caller=new AbortController();let options;const invoke=jest.fn(request=>{options=request;return new Promise((resolve,reject)=>request.signal.addEventListener('abort',()=>reject(request.signal.reason),{once:true}));});
  const gate=createInteractiveVideoCallGate({signal:run.signal,invoke,requestTimeoutMs:kind==='timeout'?20:500});const p=gate.complete('normal',{...normalOptions,signal:caller.signal});
  await new Promise(resolve=>setTimeout(resolve,5));if(kind!=='timeout')(kind==='caller'?caller:run).abort(Object.assign(Error('Stopped'),{code:'ABORT_TEST'}));
  await expect(p).rejects.toMatchObject({code:kind==='timeout'?'MODEL_REQUEST_TIMEOUT':'ABORT_TEST'});expect(options.signal.aborted).toBe(true);expect(options.maxRetries).toBe(0);expect(gate.total()).toBe(1);
});
function embeddingProvider({batchSize=2,create}={}){
  const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic-key',model:'offline',dimensions:2,batchSize});const transport=create||jest.fn(async body=>({data:body.input.map((_,index)=>({index,embedding:[0.1,0.2]}))}));provider.client.embeddings.create=transport;
  const gate=createInteractiveVideoEmbeddingGate({client:provider.client,embed:provider.embed.bind(provider)});provider.embed=gate.embed;return{provider,transport,gate};
}
test('actual provider17th partial batch is blocked before SDK invoke; logical counters cannot reset physical16 budget',async()=>{
  const{provider,transport,gate}=embeddingProvider();await expect(provider.embed(Array.from({length:33},(_,i)=>'text'+i))).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});expect(transport).toHaveBeenCalledTimes(16);expect(gate.total()).toBe(16);expect(gate.logicalTotal()).toBe(1);
  expect(transport.mock.calls.flatMap(([body])=>body.input)).toEqual(Array.from({length:32},(_,i)=>'text'+i));expect(provider.client.maxRetries).toBe(0);await expect(provider.embed(['extra'])).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});expect(transport).toHaveBeenCalledTimes(16);
});
test('actual SDK retryable failure is one mocked fetch under physical gate',async()=>{
  const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic-key',endpoint:'http://synthetic.invalid/v1',model:'offline',dimensions:2,batchSize:1}),fetch=jest.fn(async()=>new Response(JSON.stringify({error:{message:'Synthetic error'}}),{status:503,headers:{'content-type':'application/json'}}));provider.client.fetch=fetch;
  const gate=createInteractiveVideoEmbeddingGate({client:provider.client,embed:provider.embed.bind(provider)});await expect(gate.embed(['first','second'])).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('unsupported completion transport fails closed instead of claiming uncancellable Ollama proof',()=>{
  expect(()=>assertInteractiveVideoCompletionTransport({provider:'ollama'},()=>{})).toThrow('COMPLETION_TRANSPORT_UNSUPPORTED');expect(()=>assertInteractiveVideoCompletionTransport({provider:'openai'},()=>{})).toThrow('SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
  expect(()=>assertInteractiveVideoCompletionTransport({provider:'openai'},function complete(){return {maxRetries:0};})).not.toThrow();
});
async function normalFixture({negative,uncertain=false}={}){
  const base=await imagePairStoreFixture(),f=await interactiveVideoOwnedFixture();base.sources.set('teacher-video-live',{library:f.library,parameters:f.params,metadata:f.metadata});for(const[name,b]of f.files)base.files.set(name,b);
  try{const template=await base.privateStore.pinMediaTemplate({owner,quizId,type:'interactive-video',contentId:'teacher-video-live',requestId:'pin-video-live-fixture'}),receipts=operationModel();
    const draft={questionText:'Read the teacher safety video using selected source facts.',explanation:'The selected text supplies safety relationships; media, routes and practice keys remain teacher-owned.',content:{textPatches:template.slots.map((s,index)=>({slotId:s.id,text:inflectedSceneTopicReadings[index]}))}};
    const invoke=jest.fn(async options=>{if(uncertain)throw Object.assign(Error('Unknown outcome'),{code:'NETWORK_INTERRUPTED'});const v={...verdict,...(negative?{[negative]:false,issues:['Synthetic rejected verdict']}: {})};return{content:JSON.stringify(options.jsonSchema.name==='question_semantic_review'?v:draft),usage:{promptTokens:50,completionTokens:10,totalTokens:60,cachedTokens:3,cacheWriteTokens:1,reasoningTokens:2},model:'mock-configured-provider'};});
    const gate=createInteractiveVideoCallGate({invoke}),llm={resolveUserLLMConfig:async()=>({provider:'openai',model:'mock-configured-provider'}),streamCompletion:(o,c)=>gate.complete('normal',o,c)};
    const{createMemoryGameGenerator}=await import('../../services/memoryGameGenerationService.js'),generator=createMemoryGameGenerator({Model:receipts.Model,resolveTemplate:base.privateStore.resolveMediaTemplate,resolveActivity:base.privateStore.resolveMediaActivityVersion,createActivity:base.privateStore.createMediaActivityVersion,pending:new Map(),contract:interactiveVideoGenerationContract});
    const config={userId:owner,quizId,questionId,questionType:'interactive-video',requestId:'interactive-video-stable-live-offline-request',nativeTemplateVersionId:template.id,learningObjective:'Recall the original workplace safety relationships.',customPrompt:interactiveVideoLiveInstruction,relevantContent:[{content:'Safety inspections reduce risks. Reporting hazards protects workers.'}],difficulty:'easy'};
    return{...base,f,template,receipts,draft,invoke,gate,run:()=>generator({questionConfig:config,llmService:llm})};
  }catch(e){await base.dispose();throw e;}
}
test('production normal generator durable receipt replay buys0 calls, preserves private ref/full metadata and all six usage counts',async()=>{
  const f=await normalFixture();try{const first=await f.run(),calls=f.gate.total(),second=await f.run();expect(second).toEqual(first);expect(calls).toBe(2);expect(f.gate.total()).toBe(2);expect(f.receipts.rows[0].phase).toBe('completed');expect(f.invoke.mock.calls[1][0].prompt).not.toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');
    expect(Object.keys(first.questionData.content)).toEqual(['nativeActivityVersionId']);expect(first.questionData.correctAnswer).toBeNull();expect(first.questionData.generationMetadata.usage).toEqual({promptTokens:100,completionTokens:20,totalTokens:120,cachedTokens:6,cacheWriteTokens:2,reasoningTokens:4});
    const version=await f.privateStore.resolveMediaActivityVersion(first.questionData.content.nativeActivityVersionId,{owner,quizId});expect(version.metadata).toEqual(f.template.metadata);expect(protectedInteractiveVideoParameters(version.parameters)).toEqual(protectedInteractiveVideoParameters(f.template.parameters));assertInteractiveVideoNativeReadingGrounded(version.parameters);
  }finally{await f.dispose();}
});
test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'])('known false%s remains fatal, leaves no artifact and does not rebuy on durable replay',async negative=>{
  const f=await normalFixture({negative});try{await expect(f.run()).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW'});expect(f.gate.total()).toBe(2);expect(f.receipts.rows[0].phase).toBe('failed');expect(f.receipts.rows[0].resultVersionId).toBeUndefined();await expect(f.run()).rejects.toThrow();expect(f.gate.total()).toBe(2);}finally{await f.dispose();}
});
test('uncertain paid draft has no automatic rebuy through production durable receipt',async()=>{const f=await normalFixture({uncertain:true});try{await expect(f.run()).rejects.toMatchObject({code:'NETWORK_INTERRUPTED'});await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_OUTCOME_UNCERTAIN'});expect(f.gate.total()).toBe(1);expect(f.receipts.rows[0].phase).toBe('draft-started');}finally{await f.dispose();}});
test('native local cache qualification stays false for application durability on success and negative outcome',async()=>{
  for(const failed of [false,true]){const gate=createInteractiveVideoCallGate({invoke:async()=>({content:'{}'})}),work=async()=>{await gate.complete('native',{jsonSchema:{name:'studio_interactive_video_reading_text'}});if(failed)throw Object.assign(Error('No'),{code:'NEGATIVE_TEST'});return{success:true};};
    const result=await runInteractiveVideoNativeScope({execute:createNativeExecutionCache(),requestId:'native-cache-local',signature:'same-source',work,gate});expect(result.applicationReplayVerified).toBe(false);expect(result.localReplayModelCallsAdded).toBe(0);expect(gate.total()).toBe(1);expect(result.success).toBe(!failed);}
});

function slotsFor(params){let n=0;return policy.extractSlots(params,{idFactory:()=>`interactive-video-reading-slot-${++n}`});}
async function nativeDraft(f,contentId='owned-content-123'){
  const complete=jest.fn(async()=>({content:JSON.stringify({title:'CREATE separate planning label',params:{textPatches:slotsFor(f.params).map((s,index)=>({slotId:s.id,text:inflectedSceneTopicReadings[index]}))}}),model:'offline'}));
  const generated=await generateStudioActivity({library:f.library,instructions:interactiveVideoLiveInstruction,template:{library:f.library,params:{params:f.params,metadata:f.metadata}},templateContentId:contentId,context:syntheticSources.text,userId:owner,complete});return{generated,complete};
}
test('production native draft revises both compact slots with valid transient paths; scalar grounding never relaxes source admission',async()=>{
  const f=await interactiveVideoOwnedFixture(),{generated,complete}=await nativeDraft(f);
  expect(complete).toHaveBeenCalledTimes(1);expect(generated.provenance.attempts).toBe(1);expect(generated.document.parameters.interactiveVideo.video.files[0].path).toBe('../content/owned-content-123/video/teacher-tour.mp4');expect(generated.document.metadata).toEqual(f.metadata);
  expect(()=>policy.validateSource({library:f.library,parameters:generated.document.parameters,metadata:f.metadata},getStudioCatalog().libraries)).toThrow();expect(()=>assertInteractiveVideoNativeReadingGrounded(generated.document.parameters)).not.toThrow();
  expect(protectedInteractiveVideoParameters(generated.document.parameters)).toEqual(protectedInteractiveVideoParameters(f.params));
  const prompt=complete.mock.calls[0][0].prompt;expect(prompt).toContain('trustedBaselineTaskInstructions');expect(prompt).toContain('Safety inspections reduce risks.');expect(prompt).toContain('Reporting hazards protects workers.');
  const checked=jest.fn(async()=>({content:JSON.stringify(verdict)}));await reviewQuestionSemantics({questionText:f.metadata.title,content:generated.document.parameters},{questionType:f.library,scope:'activity',relevantContent:[{content:syntheticSources.text}],instructorRequest:interactiveVideoLiveInstruction,instructorContext:buildInteractiveVideoLiveReviewContext({library:f.library,parameters:f.params,metadata:f.metadata}),complete:checked});
  expect(checked.mock.calls[0][0].prompt).toContain(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE);expect(checked.mock.calls[0][0].prompt).toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');expect(checked.mock.calls[0][0].prompt).toContain(generated.document.parameters.interactiveVideo.assets.interactions[0].action.params.text);
});
async function readingParameters(texts=sceneTopicReadings){const f=await interactiveVideoOwnedFixture(),p=structuredClone(f.params),slots=slotsFor(p);texts.forEach((text,index)=>{let at=p;for(const key of slots[index].path.slice(0,-1))at=at[key];at[slots[index].path.at(-1)]='<p>'+text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br />')+'</p>';});return p;}
test('grounding checks two original reading topics, narrow inflections and exact UTF16 boundaries without media extraction',async()=>{
  for(const values of [sceneTopicReadings,inflectedSceneTopicReadings,['Inspect equipment, reducing risks.','Reports of hazards protect a worker.'],sceneTopicReadings.map(t=>t+'x'.repeat(2000-t.length))]){const p=await readingParameters(values);expect(()=>assertInteractiveVideoNativeReadingGrounded(p)).not.toThrow();}
  for(const [index,text] of [[0,'An inspector supports risk reduction.'],[0,'Inspection reduces riskier outcomes.'],[1,'Reporters identify hazards for worker protection.'],[1,'Reporting hazardous work protects workers.'],[1,'Reporting hazards protects workloads.'],[0,''],[0,sceneTopicReadings[0]+'x'.repeat(2001-sceneTopicReadings[0].length)],[0,sceneTopicReadings[0]+'e\u0301'.repeat(1000)],[0,sceneTopicReadings[0]+'\ud800'],[0,sceneTopicReadings[0]+'\u0000'],[0,sceneTopicReadings[0]+' https://invalid.example'],[0,sceneTopicReadings[0]+' <b>extra</b>'],[0,sceneTopicReadings[0]+' SECRETDECOY']]){const texts=[...sceneTopicReadings];texts[index]=text;const p=await readingParameters(texts);expect(()=>assertInteractiveVideoNativeReadingGrounded(p)).toThrow();}
  const swapped=await readingParameters([...sceneTopicReadings].reverse());expect(()=>assertInteractiveVideoNativeReadingGrounded(swapped)).toThrow();
});
test('one or three Text slots cannot qualify as the two reviewed source readings',async()=>{
  const p=await readingParameters();p.interactiveVideo.assets.interactions=p.interactiveVideo.assets.interactions.filter((_,i)=>i!==0);expect(()=>assertInteractiveVideoNativeReadingGrounded(p)).toThrow('READING_SLOT_COUNT_CHANGED');
  const q=await readingParameters();q.interactiveVideo.assets.interactions.push(structuredClone(q.interactiveVideo.assets.interactions[0]));expect(()=>assertInteractiveVideoNativeReadingGrounded(q)).toThrow('READING_SLOT_COUNT_CHANGED');
});
test('scope/phase budget caps four actual invocations and4000 tokens; failed phases cannot buy retries',async()=>{
  const invoke=jest.fn(async()=>({content:'{}'})),gate=createInteractiveVideoCallGate({invoke});
  for(const scope of ['normal','native'])for(const name of [scope==='normal'?'interactive_video_reading_text':'studio_interactive_video_reading_text','question_semantic_review'])await gate.complete(scope,{jsonSchema:{name},maxTokens:9000});
  expect(gate.total()).toBe(4);expect(invoke.mock.calls.every(([r])=>r.maxTokens===4000&&r.maxRetries===0&&r.timeout===120000)).toBe(true);
  await expect(gate.complete('native',reviewOptions)).rejects.toMatchObject({code:'IMPLICIT_MODEL_RETRY_BLOCKED'});expect(invoke).toHaveBeenCalledTimes(4);
  const one=createInteractiveVideoCallGate({normalOnly:true,invoke});expect(()=>one.complete('native',reviewOptions)).toThrow('MODEL_SCOPE_DISABLED');expect(()=>one.complete('normal',{jsonSchema:{name:'invented'}})).toThrow('MODEL_SCHEMA_NOT_APPROVED');
});
let archiveFixture;
async function sourceArchive(){if(!archiveFixture){const f=await interactiveVideoOwnedFixture(),bytes=await createOwnedInteractiveVideoPackage(f);archiveFixture={f,bytes};}return archiveFixture;}
test('actual SDK source archive covers two timed Texts, one protected SCS, four exact media identities and strict PackageValidator',async()=>{
  const{f,bytes}=await sourceArchive();expect(policy.validateSource({library:f.library,parameters:f.params,metadata:f.metadata},getStudioCatalog().libraries).parameters).toEqual(f.params);
  const proof=assertOwnedInteractiveVideoArchive(bytes,f);expect(proof).toMatchObject({interactionCount:3,selectedActionKinds:2,mediaReferences:4,files:4,uniqueMediaByteIdentities:4,scoringMode:'source-native',runtimeScoringExecuted:false,teacherMediaAndChildKeyCertified:false,reviewedReadingVerified:true});
  expect(await validateInteractiveVideoPackageBuffer(bytes)).toEqual({installedLumiPackageValidator:true});
  expect(proof.cssLocalAssetChecks).toBeGreaterThan(0);expect(Object.keys(proof.cssAssetSHA256).some(f=>f.endsWith('.svg'))).toBe(true);expect(Object.keys(proof.cssAssetSHA256).some(f=>/\.(?:eot|woff2?|ttf)$/.test(f))).toBe(true);
});
test.each(['missing-svg','tampered-svg','missing-font','tampered-font'])('strict CSS-local closure refuses%s while keeping all original declared JS/CSS checks',async kind=>{
  const{f,bytes}=await sourceArchive(),proof=assertOwnedInteractiveVideoArchive(bytes,f),extension=kind.endsWith('svg')?/\.svg$/:/\.(?:eot|woff2?|ttf)$/;
  const filename=Object.keys(proof.cssAssetSHA256).find(f=>extension.test(f));expect(filename).toBeDefined();const zip=editableZip(bytes);if(kind.startsWith('missing'))zip.deleteFile(filename);else zip.updateFile(filename,Buffer.from('changed CSS resource'));
  expect(()=>assertOwnedInteractiveVideoArchive(zip.toBuffer(),f)).toThrow(kind.startsWith('missing')?'ARCHIVE_CSS_ASSET_MISSING':'ARCHIVE_CSS_ASSET_BYTES_CHANGED');
});
test.each(['metadata','alias','child-key','timing','copyright','media','extra-file','runtime','descriptor','reading'])('strict archive rejects%s without a teacher protection waiver',async kind=>{
  const{f,bytes}=await sourceArchive(),zip=editableZip(bytes),p=JSON.parse(zip.readAsText('content/content.json')),m=JSON.parse(zip.readAsText('h5p.json'));
  if(kind==='metadata')m.defaultLanguage='invented';if(kind==='alias')m.extraTitle='changed';if(kind==='child-key')p.interactiveVideo.assets.interactions[1].action.params.choices[0].answers.reverse();if(kind==='timing')p.interactiveVideo.assets.interactions[0].duration.to=1.4;if(kind==='copyright')p.interactiveVideo.video.files[0].copyright.author='Changed teacher';if(kind==='reading')p.interactiveVideo.assets.interactions[0].action.params.text='<p>Changed reading</p>';
  zip.updateFile('h5p.json',Buffer.from(JSON.stringify(m)));zip.updateFile('content/content.json',Buffer.from(JSON.stringify(p)));
  if(kind==='media')zip.updateFile(f.params.interactiveVideo.video.files[0].path.replace(/^/,'content/'),Buffer.from('changed media'));
  if(kind==='extra-file')zip.addFile('content/unreferenced.txt',Buffer.from('extra'));if(kind==='runtime')zip.updateFile('H5P.InteractiveVideo-1.28/dist/h5p-interactive-video.js',Buffer.from('changed runtime'));
  if(kind==='descriptor'){const d=JSON.parse(zip.readAsText('H5P.InteractiveVideo-1.28/library.json'));d.description='changed descriptor';zip.updateFile('H5P.InteractiveVideo-1.28/library.json',Buffer.from(JSON.stringify(d)));}
  expect(()=>assertOwnedInteractiveVideoArchive(zip.toBuffer(),f)).toThrow();
});
test('returned native raw ZIP is written before protection checks so a failed run retains actual bytes',async()=>{
  const{f,bytes}=await sourceArchive(),events=[];await expect(persistAndValidateInteractiveVideoNativeArchive({buffer:bytes,source:f,writeArchive:async b=>{expect(b).toEqual(bytes);events.push('raw-written');},validateArchive:()=>{events.push('guard');throw Object.assign(Error('Mismatch'),{code:'TEACHER_PARAMETERS_CHANGED'});}})).rejects.toMatchObject({code:'TEACHER_PARAMETERS_CHANGED'});expect(events).toEqual(['raw-written','guard']);
});
async function sdkRoundTrip({generated=false}={}){
  const{f,bytes}=await sourceArchive(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'interactive-video-live-native-sdk-')),actor={id:owner,name:'Synthetic teacher',type:'local'};
  try{
    const storage=new H5P.fsImplementations.FileContentStorage(path.join(directory,'content')),config=new H5P.H5PConfig();config.coreApiVersion={...H5P_CORE_API};config.sendUsageStatistics=false;
    const editor=new H5P.H5PEditor({load:async()=>undefined,save:async()=>{}},config,new H5P.fsImplementations.FileLibraryStorage(path.join(root,'routes/create/h5p-libs')),storage,new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory,'temp')),undefined,undefined,{permissionSystem:{checkForContent:async()=>true,checkForTemporaryFile:async()=>true,checkForGeneralAction:async()=>false}});
    installH5PNativePackageLibraryFilter(editor.packageExporter,config);
    const sourcePath=path.join(directory,'source.h5p');await fs.writeFile(sourcePath,bytes);const imported=await editor.packageImporter.addPackageLibrariesAndContent(sourcePath,actor);
    const parameters=generated?(await nativeDraft(f,String(imported.id))).generated.document.parameters:grounded(f),metadata=await storage.getMetadata(imported.id,actor);
    const saved=await editor.saveOrUpdateContentReturnMetaData(generated?undefined:imported.id,structuredClone(parameters),metadata,f.library,actor),parts=[],sink=new Writable({write(chunk,_e,done){parts.push(Buffer.from(chunk));done();}}),done=finished(sink);await editor.exportContent(saved.id,sink,actor);await done;
    const archive=Buffer.concat(parts),proof=assertOwnedInteractiveVideoArchive(archive,f,{reviewedParameters:parameters,nativeReading:true,requireGroundedReading:true});expect(await validateInteractiveVideoPackageBuffer(archive)).toEqual({installedLumiPackageValidator:true});
    expect(proof).toMatchObject({interactionCount:3,mediaReferences:4,sourceFiles:4,uniqueMediaByteIdentities:4,selectedActionKinds:2,scoringMode:'source-native',runtimeScoringExecuted:false});expect(proof.files).toBeGreaterThanOrEqual(4);
    const refs=JSON.parse(new AdmZip(archive).readAsText('content/content.json')).interactiveVideo.video;
    for(const mutation of ['extra-alias','tampered-byte','missing-media','wrong-field-file']){
      const zip=editableZip(archive);if(mutation==='extra-alias')zip.addFile('content/unreferenced.mp4',zip.readFile(`content/${refs.files[0].path}`));if(mutation==='tampered-byte')zip.updateFile(`content/${refs.files[0].path}`,Buffer.from('changed bytes'));if(mutation==='missing-media')zip.deleteFile(`content/${refs.files[0].path}`);
      if(mutation==='wrong-field-file'){const p=JSON.parse(zip.readAsText('content/content.json'));p.interactiveVideo.video.files[0].path=p.interactiveVideo.video.files[1].path;zip.updateFile('content/content.json',Buffer.from(JSON.stringify(p)));}
      expect(()=>assertOwnedInteractiveVideoArchive(zip.toBuffer(),f,{reviewedParameters:parameters,nativeReading:true,requireGroundedReading:true})).toThrow();
    }
    return proof;
  }finally{await fs.rm(directory,{recursive:true,force:true});}
}
test('actual SDK import/save/export retains protected timed source and both reviewed reading bodies',async()=>{await sdkRoundTrip();});
test('actual production native draft remapped paths survive raw SDK promotion/export with exact per-reference bytes and ZIP closure',async()=>{await sdkRoundTrip({generated:true});});
test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'])('native production reviewer retains fatal%s instead of overriding to success',async negative=>{
  const f=await interactiveVideoOwnedFixture();await expect(reviewQuestionSemantics({questionText:f.metadata.title,content:grounded(f)},{questionType:f.library,scope:'activity',instructorRequest:interactiveVideoLiveInstruction,instructorContext:buildInteractiveVideoLiveReviewContext({library:f.library,parameters:f.params,metadata:f.metadata}),complete:async()=>({content:JSON.stringify({...verdict,[negative]:false,issues:['Synthetic negative verdict']})})})).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW'});
});
test('shared source builder supports native source shape, preserves own metadata/opaque fields and leaves no temporary storage',async()=>{
  const f=await interactiveVideoOwnedFixture(),directory=await fs.mkdtemp(path.join(os.tmpdir(),'interactive-video-shared-builder-'));
  try{const before=structuredClone(f.metadata),buffer=await createOwnedInteractiveVideoPackage({source:{library:f.library,parameters:f.params,metadata:f.metadata},files:f.files},{temporaryDirectory:directory});expect(f.metadata).toEqual(before);expect(await fs.readdir(directory)).toEqual([]);expect(assertOwnedInteractiveVideoArchive(buffer,f).files).toBe(4);
    await expect(createOwnedInteractiveVideoPackage({source:{library:'H5P.InteractiveVideo 1.27',parameters:f.params,metadata:f.metadata},files:f.files},{temporaryDirectory:directory})).rejects.toMatchObject({code:'SOURCE_FIXTURE_INVALID'});expect(await fs.readdir(directory)).toEqual([]);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('strict cleanup deletes only receipt-owned UUID resources and verifies complete original name snapshots',async()=>{
  const runId='a'.repeat(32),namespace=`create_live_interactive_video_${runId}`,collection=`create-live-interactive-video-${runId}`,temporaryDirectory=os.tmpdir(),uploads=path.join(temporaryDirectory,`create-live-interactive-video-${runId}-AbCd12`),expected={runId,namespace,collection,type:'interactive-video',syntheticOnly:true};
  let deleted=false;const remove=jest.fn(),dropDatabase=jest.fn(),disconnect=jest.fn(),initialCollections=['prior-one','prior-two'],initialDatabaseNames=['prior-db'];
  const qrequest=jest.fn(async(url,options={})=>{if(options.method==='DELETE'){deleted=true;return{ok:true};}if(url==='/collections')return{ok:true,json:async()=>({result:{collections:initialCollections.map(name=>({name}))}})};return{ok:!deleted,status:deleted?404:200};});
  const db={databaseName:namespace,dropDatabase,collection:()=>({findOne:async()=>({_id:runId,...expected})}),admin:()=>({listDatabases:async()=>({databases:initialDatabaseNames.map(name=>({name}))})})};
  const result=await cleanupInteractiveVideoLiveResources({runId,namespace,collection,connected:true,freshDatabase:true,freshCollection:true,vectorPreflightVerified:true,uploadsAllocated:true,uploads,initialCollections,initialDatabaseNames},{db,qrequest,remove,disconnect,readAllocation:async()=>expected,temporaryDirectory});
  expect(result.cleanup).toMatchObject({mongoDatabaseDropped:true,databaseSnapshotUnchanged:true,vectorCollectionDropped:true,collectionSnapshotUnchanged:true,allocatedUploadsAndPrivateMediaRemoved:true});expect(dropDatabase).toHaveBeenCalledTimes(1);expect(disconnect).toHaveBeenCalledTimes(1);expect(remove).toHaveBeenCalledWith(uploads);expect(qrequest.mock.calls.filter(([,o])=>o?.method==='DELETE')).toEqual([[`/collections/${collection}`,{method:'DELETE'}]]);
});

test('pure CSS closure resolves quoted/query/fragment/percent paths, recursive imports and hash-bound data only',()=>{
  const folder='H5P.InteractiveVideo-1.28',cssPath='dist/main.css',cssBuffer=Buffer.from(`/* url(https://comment.invalid/a) */ .x{content:"url(https://literal.invalid/a)";background:URL('../icons/check%20mark.svg?cache=1#part');src:url(../fonts/test.woff2?#iefix),url(data:font/woff2;base64,AAAA)} @import "theme.css";`);
  const resources=new Map([[`${folder}/${cssPath}`,cssBuffer],[`${folder}/icons/check mark.svg`,Buffer.from('<svg/>')],
    [`${folder}/fonts/test.woff2`,Buffer.from('font')],[`${folder}/dist/theme.css`,Buffer.from('.theme{background:url("../icons/check%20mark.svg#reuse")}')]]);
  const read=filename=>resources.get(filename),result=assertInteractiveVideoCSSAssetClosure({folder,cssPath,cssBuffer,readArchiveFile:read,readCurrentFile:read});
  expect(Object.keys(result.cssAssetSHA256).sort()).toEqual([`${folder}/icons/check mark.svg`,`${folder}/fonts/test.woff2`,`${folder}/dist/theme.css`].sort());
  expect(result.cssLocalAssetChecks).toBe(3);
  expect(()=>assertInteractiveVideoCSSAssetClosure({folder,cssPath,cssBuffer:Buffer.from('a{background:url(data:image/png;base64,AAAA)}'),readArchiveFile:read,readCurrentFile:read})).toThrow('ARCHIVE_CSS_ASSET_BYTES_CHANGED');
});
test.each(['../../outside.svg','%2e%2e/%2e%2e/outside.svg','/absolute.svg','//remote.invalid/a.svg','https://remote.invalid/a.svg',
  'file:///private/secret','javascript:alert','%2fprivate/secret','%5cprivate%5csecret','bad%zz.svg','a\u0000.svg'])('CSS local path rejects unsafe reference %j',reference=>{
  expect(()=>interactiveVideoCSSAssetPath('H5P.InteractiveVideo-1.28','dist/main.css',reference)).toThrow('ARCHIVE_CSS_ASSET_PATH_INVALID');
});
test('CSS-escaped traversal or remote URLs are refused after token decoding',()=>{
  for(const reference of ['\\2e\\2e /\\2e\\2e /outside.svg','h\\74tps://remote.invalid/a.svg']){
    const cssBuffer=Buffer.from(`.x{background:url("${reference}")}`),read=()=>cssBuffer;
    expect(()=>assertInteractiveVideoCSSAssetClosure({folder:'H5P.InteractiveVideo-1.28',cssPath:'dist/main.css',cssBuffer,readArchiveFile:read,readCurrentFile:read})).toThrow('ARCHIVE_CSS_ASSET_PATH_INVALID');
  }
});

test('synthetic PDF/DOCX writer uses only disposable files and contains both separate source pages',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'interactive-video-source-formats-'));try{const files=await writeInteractiveVideoSyntheticFiles(directory);expect((await fs.readFile(files.pdfPath)).subarray(0,4).toString()).toBe('%PDF');const docx=new AdmZip(await fs.readFile(files.docxPath));expect(docx.readAsText('word/document.xml')).toContain('INTERACTIVEVIDEOLIVEDOCXONLY');expect(syntheticSources.pdf).toHaveLength(2);}finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('app ports preflight uses only explicit probes and safe error output hides provider/private text',async()=>{
  const probe=jest.fn(async()=>true);await expect(assertInteractiveVideoAppPortsClosed({probe})).resolves.toBeUndefined();expect(probe.mock.calls).toEqual([[8051],[8092]]);await expect(assertInteractiveVideoAppPortsClosed({probe:async()=>false})).rejects.toMatchObject({code:'APPLICATION_PORTS_NOT_CLOSED'});
  const safe=safeMemoryLiveError(Object.assign(Error('SECRET credential body'),{code:'ERR_INVALID_URL',input:'SECRET',stack:'SECRET'}));expect(JSON.stringify(safe)).not.toContain('SECRET');
});
test('cleanup refuses foreign sentinels/namespaces and never deletes them',async()=>{
  const runId='a'.repeat(32),remove=jest.fn(),dropDatabase=jest.fn(),qrequest=jest.fn();const result=await cleanupInteractiveVideoLiveResources({runId,namespace:'foreign',collection:'foreign',connected:true,freshDatabase:true,freshCollection:true,vectorPreflightVerified:true,uploadsAllocated:true,uploads:'/tmp/foreign',initialCollections:[],initialDatabaseNames:[]},{db:{databaseName:'foreign',dropDatabase,collection:()=>({findOne:async()=>null})},qrequest,remove,readAllocation:async()=>({foreign:true})});
  expect(dropDatabase).not.toHaveBeenCalled();expect(qrequest).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled();expect(result.cleanup.mongoError).toBeDefined();expect(result.cleanup.vectorError).toBeDefined();expect(result.cleanup.uploadError).toBeDefined();
});

