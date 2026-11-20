import test from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import { EventEmitter } from 'node:events';
import { inspectPCM, inspectPackage, assertQualifiedV2, safeAssetPath, rangeFor,
  allowedRequest, pausedForward, probePage, sha, createCancellationScope, cancellableLifecycle,
  closeTrackedProcesses } from '../support/audio-native-export-probe.mjs';

function pcm() {
  const bytes = Buffer.alloc(44 + 480); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(480, 40); return bytes;
}
function fixture() {
  const wave = pcm(), zip = new AdmZip(), parameters = { files: [{ path: 'audio/exact.wav', mime: 'audio/wav' }], playerMode: 'full', controls: true, autoplay: false };
  const add = (name, bytes) => zip.addFile(name, Buffer.from(typeof bytes === 'string' ? bytes : JSON.stringify(bytes)));
  add('h5p.json', { mainLibrary: 'H5P.Audio' }); add('content/content.json', parameters); zip.addFile('content/audio/exact.wav', wave);
  add('H5P.Audio-1.5/library.json', { machineName: 'H5P.Audio', patchVersion: 28, preloadedJs: [{ path: 'audio.js' }] }); add('H5P.Audio-1.5/audio.js', '/* actual frozen library fixture */');
  return { zip, wave, parameters, add };
}
test('PCM inspection derives frame duration rather than trusting report metadata', () => {
  const wave = pcm(); assert.deepEqual(inspectPCM(wave), { sha256: sha(wave), bytes: 524, channels: 1, sampleRate: 24000, bitsPerSample: 16, frames: 240, durationSeconds: 0.01 });
  for (const change of [b => b.writeUInt16LE(3, 20), b => b.writeUInt16LE(2, 22), b => b.writeUInt32LE(44100, 24), b => b.writeUInt32LE(9999, 40)]) {
    const malformed = Buffer.from(wave); change(malformed); assert.throws(() => inspectPCM(malformed));
  }
});
test('H5P extraction requires exact WAV, native full controls and declared real runtime assets', () => {
  const f = fixture(), result = inspectPackage(f.zip.toBuffer(), f.wave);
  assert.equal(result.audioPath, '/package/content/audio/exact.wav'); assert.deepEqual(result.scripts, ['/package/H5P.Audio-1.5/audio.js']);
  const other = Buffer.from(f.wave); other[other.length - 1] = 1; assert.throws(() => inspectPackage(f.zip.toBuffer(), other), /PACKAGE_WAV_CHANGED/);
  f.zip.deleteFile('H5P.Audio-1.5/audio.js'); assert.throws(() => inspectPackage(f.zip.toBuffer(), f.wave), /MISSING_RUNTIME_ASSET/);
});
for (const [field, selected] of [['controls', false], ['autoplay', true], ['playerMode', 'minimalistic']]) test(`wrong native ${field} configuration is rejected`, () => {
  const f = fixture(); f.parameters[field] = selected; f.add('content/content.json', f.parameters); assert.throws(() => inspectPackage(f.zip.toBuffer(), f.wave));
});
test('static URL admission rejects foreign ports, credentials, arbitrary query strings, methods and paths', () => {
  const origin = 'http://127.0.0.1:50000', paths = new Set(['/','/audio.wav','/package/FontAwesome-4.5/fonts/a.woff2']);
  assert.ok(allowedRequest(origin + '/audio.wav', origin, paths));
  assert.ok(allowedRequest(origin + '/package/FontAwesome-4.5/fonts/a.woff2?v=4.5.0', origin, paths));
  for (const url of ['https://api.openai.com/audio.wav','http://127.0.0.1:50001/audio.wav',origin+'/unknown',origin+'/audio.wav?x=1',origin+'/audio.wav#x','http://name:password@127.0.0.1:50000/audio.wav']) assert.equal(allowedRequest(url, origin, paths), false);
  assert.equal(allowedRequest(origin + '/audio.wav', origin, paths, 'POST'), false);
  for (const name of ['../x','/x','a//b','a/./b','https://x','a\\b','a/%2e%2e/b']) assert.equal(safeAssetPath(name), false);
});
test('only bounded single ranges are served; paused seeking requires positive native advancement', () => {
  assert.deepEqual(rangeFor('bytes=3-', 10), { status:206, start:3, end:9 }); assert.deepEqual(rangeFor(undefined, 10), { status:200, start:0, end:9 });
  for (const range of ['bytes=-5','bytes=0-100','bytes=8-3','bytes=0-1,3-4']) assert.throws(() => rangeFor(range,10));
  const before={paused:true,currentTime:0.5,duration:25.25}, after={...before,currentTime:0.7525}; assert.ok(pausedForward(before,after));
  for (const change of [{paused:false},{currentTime:0.5},{currentTime:26},{duration:99},{currentTime:NaN}]) assert.equal(pausedForward(before,{...after,...change}),false);
});
test('v2 qualification cannot be supplied by a legacy, failed or unrelated report', () => {
  const report = {version:'audio-native-live-material-acceptance-v2',success:true,nativeOnly:true,syntheticOnly:true,runId:'real',calls:{tts:1,nativeTts:1,normal:0,lo:0,native:5,embeddings:7},cleanup:{workersDrained:true,loopbackClosed:true,ownDatabaseDropped:true,ownCollectionDropped:true,ownTemporaryRemoved:true,artifactPreservation:{complete:true}}};
  const qualified={version:'native-audio-fifth-provider-qualification-v1',actualRunId:'real',decision:'CLEAR_REAL_PROVIDER_NATIVE_HTTP_SCOPE',actualReport:{sha256:'fixed'},realNativeProviderAccepted:true,readyForNativePlaybackProbe:true,noBrowserClaim:true,wholeAudioWorkflowAccepted:false,blockingFindings:[]};
  assertQualifiedV2(report,qualified,'fixed');
  for (const change of [{version:'audio-native-live-material-acceptance-v1'},{success:false},{calls:{...report.calls,tts:2}},{firstFailure:{code:'failed'}}]) assert.throws(()=>assertQualifiedV2({...report,...change},qualified,'fixed'));
  for (const change of [{actualRunId:'other'},{realNativeProviderAccepted:false},{wholeAudioWorkflowAccepted:true},{blockingFindings:['failure']}]) assert.throws(()=>assertQualifiedV2(report,{...qualified,...change},'fixed'));
});
test('the host uses unmodified package parameters and safely shows exact text without media overrides', () => {
  const f=fixture(), archive=inspectPackage(f.zip.toBuffer(),f.wave), original=JSON.stringify(archive.parameters);
  const rendered=probePage({origin:'http://127.0.0.1:50000',archive,narration:{questionText:'Listen',content:{narrationText:'Literal <script>alert(1)</script>'},explanation:'Notes'},coreScripts:['js/h5p.js'],coreStyles:[],translations:{}});
  assert.equal(JSON.stringify(archive.parameters),original); assert.ok(rendered.html.toString().includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.bootstrap.toString().includes('"saveFreq":false')); assert.ok(rendered.html.toString().includes('/package/H5P.Audio-1.5/audio.js'));
  assert.doesNotMatch(rendered.bootstrap.toString(), /\.play\(|currentTime\s*=/u);
});
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const ticks = async () => { for (let i=0;i<5;i++) await Promise.resolve(); };
for (const kind of ['browser','context']) test(`cancelled late ${kind} allocation must close and settle before boundary cleanup`, async () => {
  const scope=createCancellationScope(), allocation=deferred(), closing=deferred(), signals=new EventEmitter();
  let closeStarted=false, boundaryReleased=false, nextAllocation=false;
  const life=cancellableLifecycle({scope,signals,task:async current=>{
    await current.allocate(()=>allocation.promise,async()=>{closeStarted=true;await closing.promise;}); current.check();
    await current.allocate(async()=>{nextAllocation=true;return {};},async()=>{});
  },cleanup:async()=>{boundaryReleased=true;}});
  await ticks(); scope.cancel(new Error('TEST_CANCEL')); allocation.resolve({ownHandle:true}); await ticks();
  assert.ok(closeStarted); assert.equal(boundaryReleased,false); assert.equal(nextAllocation,false);
  assert.equal(scope.proof().pendingAllocations,1); closing.resolve(); await assert.rejects(life,/TEST_CANCEL/);
  assert.equal(boundaryReleased,true); assert.equal(scope.proof().pendingAllocations,0); assert.equal(signals.listenerCount('SIGTERM'),0);
});
test('an unconfirmed late handle close quarantines cleanup for the supervising parent', async () => {
  const scope=createCancellationScope(), allocation=deferred(); let released=false;
  const life=cancellableLifecycle({scope,signals:new EventEmitter(),task:current=>current.allocate(()=>allocation.promise,async()=>{throw new Error('CLOSE_UNCONFIRMED');}),cleanup:async()=>{released=true;}});
  life.catch(()=>{}); await ticks(); scope.cancel(new Error('TEST_CANCEL')); allocation.resolve({ownHandle:true}); await ticks();
  assert.equal(released,false); assert.equal(scope.proof().quarantinedDisposals,1); assert.equal(scope.proof().pendingAllocations,1);
});
function fakeTracked() {
  let live=true, closed=false; const exit=deferred(), signals=[];
  return {signals,exit,closed:()=>closed,tracker:{scan:async()=>live?[{pid:7},{pid:8}]:[],signalAll:async signal=>{
    signals.push(signal); if(signal==='SIGKILL'){live=false;closed=true;exit.resolve();}
  }}};
}
test('a parent exception still TERM/KILLs live descendants and awaits positive process/stdio proof', async () => {
  const own=fakeTracked(), signals=new EventEmitter(); let proof;
  await assert.rejects(cancellableLifecycle({signals,task:async()=>{throw new Error('AFTER_SPAWN');},cleanup:async()=>{
    proof=await closeTrackedProcesses({tracker:own.tracker,closed:own.closed,waitForClose:own.exit.promise,delay:async()=>{}});
  }}),/AFTER_SPAWN/);
  assert.deepEqual(own.signals,['SIGTERM','SIGKILL']); assert.deepEqual(proof.remainingOwnedProcesses,[]); assert.equal(proof.stdioClosed,true);
  assert.equal(signals.listenerCount('SIGINT'),0);
});
test('a parent SIGTERM cancellation prevents new allocation and still runs tracked teardown', async () => {
  const own=fakeTracked(), signals=new EventEmitter(); let allocated=false, proof;
  const life=cancellableLifecycle({signals,task:async scope=>{
    queueMicrotask(()=>signals.emit('SIGTERM')); await scope.cancellation; scope.check();
    await scope.allocate(async()=>{allocated=true;return {};},async()=>{});
  },cleanup:async()=>{proof=await closeTrackedProcesses({tracker:own.tracker,closed:own.closed,waitForClose:own.exit.promise,delay:async()=>{}});}});
  await assert.rejects(life,/PROBE_SIGTERM/); assert.equal(allocated,false); assert.equal(proof.stdioClosed,true);
  assert.deepEqual(proof.remainingOwnedProcesses,[]); assert.deepEqual(own.signals,['SIGTERM','SIGKILL']); assert.equal(signals.listenerCount('SIGTERM'),0);
});
