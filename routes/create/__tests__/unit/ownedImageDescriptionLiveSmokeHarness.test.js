import {fileURLToPath} from 'node:url';
// All transports below are injected mocks. No live services or allocation.
import {test} from '@jest/globals';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createNativeExecutionCache} from '../../../../scripts/h5p-live-memory-smoke.mjs';
import {OpenAIEmbeddingProvider} from '../../services/openAIEmbeddingProvider.js';
import {parseDescriptionLiveArguments,getDescriptionLivePlan,createDescriptionCallGate,descriptionLiveNamespace,assertDescriptionGrounding,initializeDescriptionRAG,persistAndValidateDescriptionArchive,runDescriptionNativeScope,buildDescriptionLiveReviewContext,buildDescriptionPinInput,assertDescriptionCompletionTransport,markDescriptionLiveFailure,descriptionLiveCLIError} from '../../../../scripts/h5p-live-owned-image-description-smoke.mjs';
const smokeScript=fileURLToPath(new URL('../../../../scripts/h5p-live-owned-image-description-smoke.mjs',import.meta.url));
const repositoryRoot=fileURLToPath(new URL('../../../../',import.meta.url));
const source=[{kind:'alt',label:'Image1 alternative',text:'Energy input supports the organism.'},{kind:'title',label:'Image2 hover',text:'The organism produces stored sugar.'}];
const grounded=[{...source[0],text:'Glideleaf uses Glidelux as energy input.'},{...source[1],text:'Glideleaf produces Glidesap as stored sugar.'}];
const schemas=type=>[`${type.replaceAll('-','_')}_descriptions`,'question_semantic_review',`studio_${type.replaceAll('-','_')}_descriptions`,'question_semantic_review'];
for(const type of ['collage','image-slider']){
 test(`${type} exact plan4calls/16physical; independent namespace and no inherited types`,()=>{const plan=getDescriptionLivePlan({type});assert.equal(plan.maximumModelCalls,4);assert.equal(plan.maximumEmbeddingCalls,16);const namespace=descriptionLiveNamespace(type,'a'.repeat(32));assert.ok(Buffer.byteLength(namespace.database)<=63);assert.notEqual(namespace.collection,descriptionLiveNamespace(type==='collage'?'image-slider':'collage','a'.repeat(32)).collection);});
 test(`${type} all4mock phases capped beforeinvoke, retry adds0`,async()=>{let invoked=0;const records=[];const gate=createDescriptionCallGate({type,write:record=>records.push(structuredClone(record)),invoke:async options=>{assert.equal(options.maxRetries,0);assert.equal(options.maxTokens,4000);assert.ok(options.signal instanceof AbortSignal);invoked++;return{content:'{}'};}});const names=schemas(type);for(let n=0;n<4;n++)await gate.complete(n<2?'normal':'native',{jsonSchema:{name:names[n]},maxTokens:99999});assert.equal(invoked,4);assert.equal(gate.total(),4);await assert.rejects(gate.complete('normal',{jsonSchema:{name:names[0]}}),{code:'IMPLICIT_MODEL_RETRY_BLOCKED'});assert.equal(invoked,4);assert.equal(records.filter(r=>r.outcome==='started').length,4);});
 test(`${type} disabled native scope cannot enter transport`,async()=>{let calls=0;const gate=createDescriptionCallGate({type,normalOnly:true,invoke:async()=>{calls++;return{content:'{}'};}});await assert.rejects(async()=>gate.complete('native',{jsonSchema:{name:`studio_${type.replaceAll('-','_')}_descriptions`}}),{code:'DESCRIPTION_SCOPE_DISABLED'});assert.equal(calls,0);});
}
test('default CLI plan is zero-paid and execute requires explicit type; malformed/duplicate flags reject',()=>{
 assert.equal(parseDescriptionLiveArguments([]).execute,false);assert.equal(parseDescriptionLiveArguments(['--type','image-slider','--plan']).type,'image-slider');
 for(const args of [['--execute'],['--type','__proto__'],['--type'],['--type','collage','--type','collage'],['--plan','--execute','--type','collage'],['--normal-only','--native-only'],['--all'],['--type','toString']])assert.throws(()=>parseDescriptionLiveArguments(args));
 const child=spawnSync(process.execPath,[smokeScript,'--plan','--type','image-slider'],{cwd:repositoryRoot,encoding:'utf8',env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}});assert.equal(child.status,0);assert.equal(JSON.parse(child.stdout).maximumModelCalls,4);
});
test('per-source topic grounding includes all3glossaryfacts acrossslots without requiring unrelatedfacts eachslot',()=>assert.doesNotThrow(()=>assertDescriptionGrounding(grounded,source)));
for(const [name,mutate]of Object.entries({missing:slots=>slots.pop(),swapped:slots=>slots.reverse(),foreign:slots=>slots[0].text+=' SECRETDECOY',lostEnergy:slots=>slots[0].text='Glideleaf uses energy input.',lostSugar:slots=>slots[1].text='Glideleaf produces stored sugar.',long:slots=>slots[0].text+='x'.repeat(256),html:slots=>slots[0].text='<b>'+slots[0].text+'</b>',newline:slots=>slots[0].text+='\n',unicode:slots=>slots[0].text+='\ud800',url:slots=>slots[0].text+=' https://foreign.invalid'}))test(`grounding rejects ${name} while preserving original arrays`,()=>{const slots=structuredClone(grounded);mutate(slots);assert.throws(()=>assertDescriptionGrounding(slots,source));assert.equal(source[0].text,'Energy input supports the organism.');});
test('raw archive is preserved BEFORE any strict metadata/bytes/SDK check',async()=>{
 const buffer=Buffer.from('synthetic ZIP sentinel'),events=[];await assert.rejects(persistAndValidateDescriptionArchive({buffer,source:{params:{},descriptionSlots:source},writeArchive:async bytes=>{assert.ok(bytes.equals(buffer));events.push('retained');},validateArchive:()=>{events.push('strict');throw Object.assign(new Error('no'),{code:'METADATA_OWNPRESENCE_CHANGED'});},validatePackage:()=>{events.push('SDK');}}),{code:'METADATA_OWNPRESENCE_CHANGED'});assert.deepEqual(events,['retained','strict']);
});
test('strict archive and SDK negatives remain fatal, no success replacement',async()=>{
 const args={buffer:Buffer.from('ZIP'),source:{params:{},descriptionSlots:source},writeArchive:async()=>{},validateArchive:()=>({descriptionSlots:grounded}),validatePackage:async()=>{throw Object.assign(new Error('no'),{code:'PACKAGE_VALIDATION_FAILED'});}};await assert.rejects(persistAndValidateDescriptionArchive(args),{code:'PACKAGE_VALIDATION_FAILED'});
});

test('archive producer profile is exact and explicit while default remains native SDK; raw and every strict guard retain order',async()=>{
 const fixture={params:{teacher:'protected'},descriptionSlots:source},reviewedParameters={teacher:'protected',revised:true},buffer=Buffer.from('retained ZIP');
 for(const dependencyProfile of [undefined,'native-sdk','normal-standalone']){
  const expected=dependencyProfile??'native-sdk',events=[];
  const result=await persistAndValidateDescriptionArchive({buffer,source:fixture,reviewedParameters,...(dependencyProfile===undefined?{}:{dependencyProfile}),
   writeArchive:async value=>{assert.ok(value.equals(buffer));events.push('retained');},
   validateArchive:(value,actualFixture,options)=>{assert.ok(value.equals(buffer));assert.equal(actualFixture.originalDescriptionSlots,source);assert.equal(actualFixture.params,fixture.params);
    assert.deepEqual(options,{reviewedParameters,requireGroundedDescriptions:true,dependencyProfile:expected});events.push('strict:'+expected);return{descriptionSlots:grounded,dependencyProfile:options.dependencyProfile};},
   validatePackage:async value=>{assert.ok(value.equals(buffer));events.push('SDK');}});
  assert.deepEqual(events,['retained','strict:'+expected,'SDK']);assert.equal(result.dependencyProfile,expected);assert.equal(result.installedLumiPackageValidator,true);
 }
});
test('unknown or container-only archive profiles fail after raw retention before any guard/SDK, without fallback',async()=>{
 for(const dependencyProfile of ['unknown','normal-column','normal-book',null]){
  const events=[];await assert.rejects(persistAndValidateDescriptionArchive({buffer:Buffer.from('retained invalid-profile ZIP'),source:{params:{},descriptionSlots:source},dependencyProfile,
   writeArchive:async()=>events.push('retained'),validateArchive:()=>events.push('strict'),validatePackage:async()=>events.push('SDK')}),{code:'ARCHIVE_DEPENDENCY_PROFILE_INVALID'});
  assert.deepEqual(events,['retained']);
 }
});

test('native local-cache replay is qualified and preserves actual false failures',async()=>{
 let calls=0,workCalls=0;const execute=createNativeExecutionCache(),gate={total:()=>calls},result=await runDescriptionNativeScope({execute,requestId:'mock',signature:'fixed',gate,work:async()=>{workCalls++;calls+=2;throw Object.assign(new Error('review veto'),{code:'H5P_SEMANTIC_REVIEW_FAILED'});}});assert.equal(result.success,false);assert.equal(result.applicationReplayVerified,false);assert.equal(result.localReplayModelCallsAdded,0);assert.equal(workCalls,1);assert.equal(calls,2);
});
test('RAG instance assignment receives physical SDK gate BEFORE initializer can call embed',async()=>{
 const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic',model:'synthetic',dimensions:2,batchSize:1});let physical=0;
 provider.client.embeddings.create=async(body,options)=>{physical++;assert.equal(options.maxRetries,0);assert.ok(options.signal instanceof AbortSignal);return{data:body.input.map((_,index)=>({index,embedding:[1,2]}))};};
 const rag={embeddingConfig:{provider:'openai'},async initialize(){this.embeddings=provider;await this.embeddings.embed(['one','two']);this.ragModule={};this.isInitialized=true;}};
 const{gate}=await initializeDescriptionRAG(rag);assert.equal(physical,2);assert.equal(gate.total(),2);assert.equal(provider.client.maxRetries,0);
 await assert.rejects(provider.embed(Array(15).fill('batch')),{code:'EMBEDDING_CALL_BUDGET'});assert.equal(physical,16);assert.equal(gate.total(),16);
});
test('inflight embedding abort propagates through actual provider, not a new retry',async()=>{
 const controller=new AbortController();let calls=0;const provider=new OpenAIEmbeddingProvider({apiKey:'unused-synthetic',model:'synthetic',dimensions:2,batchSize:1});
 provider.client.embeddings.create=async(_body,options)=>{calls++;return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));};
 const rag={embeddingConfig:{provider:'openai'},async initialize(){this.embeddings=provider;this.ragModule={};this.isInitialized=true;}};const{gate}=await initializeDescriptionRAG(rag,{signal:controller.signal});const pending=provider.embed('one');controller.abort(Object.assign(new Error('stop'),{code:'TEST_ABORT'}));await assert.rejects(pending,{code:'TEST_ABORT'});assert.equal(calls,1);assert.equal(gate.total(),1);
});
test('trusted review context requires independent rootmetadata and boundedfullcontext; pin scope excludes foreign/coercible type',()=>{
 const context=JSON.parse(buildDescriptionLiveReviewContext({library:'H5P.Collage 0.3',parameters:{},metadata:{title:'Root &quot;title&quot;'},nativeReviewContext:({metadata})=>({trustedBaselineActivityTitle:metadata.title,originalTeacherDescriptions:source})}));assert.equal(context.trustedBaselineActivityTitle,'Root &quot;title&quot;');
 assert.throws(()=>buildDescriptionLiveReviewContext({nativeReviewContext:()=>({full:'x'.repeat(16000)})}));assert.throws(()=>buildDescriptionPinInput({type:'__proto__'}));
 assert.throws(()=>assertDescriptionCompletionTransport({provider:'ollama'},()=>{}),{code:'COMPLETION_TRANSPORT_UNSUPPORTED'});
});

test('post-success finalguard failure makes overall false while retaining scope evidence',()=>{const report={success:true,normal:{success:true},native:{success:true}};markDescriptionLiveFailure(report,'MODEL_CALL_COUNT_CHANGED',Object.assign(Error('mismatch'),{code:'MODEL_CALL_COUNT_CHANGED'}));assert.equal(report.success,false);assert.equal(report.normal.success,true);assert.equal(report.native.success,true);assert.equal(report.failure.code,'MODEL_CALL_COUNT_CHANGED');});
test('CLI catch never claims0paid after live entry began, even if cleanup/report failed',()=>{const error=Object.assign(Error('write fail'),{code:'REPORT_WRITE_FAILED'});assert.equal(descriptionLiveCLIError(error,{runStarted:false}).paidCalls,0);const after=descriptionLiveCLIError(error,{runStarted:true});assert.equal(Object.hasOwn(after,'paidCalls'),false);assert.equal(after.paidCallsUnknown,true);});

test('default plan blocks dotenv/network/database/file mutation even with hostile configured endpoints',()=>{
 const preload=`import {createRequire} from 'node:module';const require=createRequire(${JSON.stringify(new URL('../../../../package.json',import.meta.url).pathname)});require('dotenv').config=()=>{throw Error('ENV_READ')};require('mongoose').connect=()=>{throw Error('DB_CONNECT')};globalThis.fetch=()=>{throw Error('NETWORK')};require('node:net').Socket.prototype.connect=()=>{throw Error('SOCKET')};const disk=await import('node:fs/promises');for(const name of ['mkdir','mkdtemp','writeFile','rm'])disk.default[name]=()=>{throw Error('MUTATION')};`;
 for(const type of ['collage','image-slider']){const child=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(preload)}`,smokeScript,'--type',type,'--plan'],{cwd:repositoryRoot,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true',MONGODB_URI:'invalid-private-endpoint',QDRANT_URL:'invalid-endpoint'}});assert.equal(child.status,0,child.stderr);assert.equal(JSON.parse(child.stdout).type,type);}
});
