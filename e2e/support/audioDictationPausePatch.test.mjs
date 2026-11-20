// Actual compiled Dictation/Audio API lifecycle regression in JSDOM. The media
// transport is deliberately simulated here; separate Chrome proof plays WAVs.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { audioDictationOwnedFixture } from '../../routes/create/__tests__/fixtures/audioDictationOwnedFixture.js';
import { audioDictationSha } from './audioDictationFixtures.mjs';
const root=process.cwd(),stockPath='routes/create/h5p-libs/H5P.Dictation-1.3/dist/h5p-dictation.js';
const installed=await readFile(stockPath,'utf8'),installedSha=audioDictationSha(Buffer.from(installed));
let stock=installed;
if(installedSha==='c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f'){
 for(const [before,after] of [
  ['s.disablePause&&this.audioInstance.disableToggleButton()','s.disablePause&&this.audioInstance.$audioButton.get(0).classList.add("h5p-audio-disabled")'],
  ['this.params.disablePause&&this.audio.enableToggleButton()','this.params.disablePause&&this.audio.$audioButton.get(0).classList.remove("h5p-audio-disabled")']
 ]){assert.equal(stock.split(before).length,2);stock=stock.replace(before,after);}
}
assert.equal(audioDictationSha(Buffer.from(stock)),'c413771d987ce72bb762a1cb4201f57fceb01db94c9ab5208f2427bc7580efa9');
// Generate the reviewed candidate in memory through the production patcher;
// this test needs neither generated output fixtures nor installed vendor edits.
const candidate=execFileSync('python3',['-c',
 'import importlib.util,sys; s=importlib.util.spec_from_file_location("pause_patch",sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); sys.stdout.buffer.write(m.patch_bytes(sys.stdin.buffer.read()))',
 path.join(root,'scripts/h5p/patches/dictation-disable-pause-toggle.py')],{input:Buffer.from(stock)}).toString('utf8');
assert.equal(audioDictationSha(Buffer.from(candidate)),'c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f');
const sharedAudioPath='routes/create/h5p-libs/H5P.Audio-1.5/scripts/audio.js',sharedAudioBefore=audioDictationSha(await readFile(sharedAudioPath));
const completed=[];
async function player({patched=true,disablePause=true,tries=Infinity}={}){
 const fixture=audioDictationOwnedFixture(),before=JSON.stringify(fixture.source),params=structuredClone(fixture.source.parameters);
 params.behaviour.disablePause=disablePause;if(Number.isFinite(tries)){params.behaviour.tries=tries;params.behaviour.triesAlternative=tries;}
 const dom=new JSDOM('<!doctype html><div id="player"></div>',{runScripts:'outside-only',url:'https://offline-dictation-patch.invalid/',pretendToBeVisual:true}),w=dom.window;
 w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};w.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}};
 w.fetch=()=>{throw Error('NETWORK_FORBIDDEN')};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN')}};
 const states=new WeakMap(),state=node=>{if(!states.has(node))states.set(node,{paused:true,ended:false,playCalls:0,loadCalls:0});return states.get(node)};
 Object.defineProperty(w.HTMLMediaElement.prototype,'paused',{get(){return state(this).paused;}});
 Object.defineProperty(w.HTMLMediaElement.prototype,'ended',{get(){return state(this).ended;}});
 w.HTMLMediaElement.prototype.canPlayType=()=> 'probably';
 w.HTMLMediaElement.prototype.play=function(){const s=state(this);s.paused=false;s.ended=false;s.playCalls++;this.dispatchEvent(new w.Event('play'));return Promise.resolve();};
 w.HTMLMediaElement.prototype.pause=function(){const s=state(this);if(!s.paused){s.paused=true;this.dispatchEvent(new w.Event('pause'));}};
 w.HTMLMediaElement.prototype.load=function(){const s=state(this);s.loadCalls++;this.currentTime=0;this.pause();s.ended=false;};
 w.H5PIntegration={url:'/offline',baseUrl:'https://offline-dictation-patch.invalid',postUserStatistics:false,l10n:{H5P:{}},contents:{'cid-1':{library:'H5P.Dictation 1.3',metadata:fixture.source.metadata,jsonContent:JSON.stringify(params)}}};
 for(const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js'])w.eval(await readFile(path.join(root,'routes/create/h5p-core/js',file),'utf8'));
 const loaded=new Set();async function load(name){if(loaded.has(name))return;const folder=path.join(root,'routes/create/h5p-libs',name.replace(' ','-')),d=JSON.parse(await readFile(path.join(folder,'library.json'),'utf8'));for(const dep of d.preloadedDependencies||[])await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);for(const asset of d.preloadedJs||[])w.eval(name==='H5P.Dictation 1.3'?(patched?candidate:stock):await readFile(path.join(folder,asset.path),'utf8'));loaded.add(name);}
 await load('H5P.Dictation 1.3');const instance=w.H5P.newRunnable({library:'H5P.Dictation 1.3',params:w.JSON.parse(JSON.stringify(params)),metadata:fixture.source.metadata},1),events=[];
 instance.on('xAPI',event=>events.push(JSON.parse(JSON.stringify(event.data.statement))));instance.attach(w.H5P.jQuery(w.document.querySelector('#player')));
 for(let attempt=0;attempt<40&&!w.document.querySelector('.h5p-question-check-answer');attempt++)await new Promise(resolve=>w.setTimeout(resolve,10));
 assert.ok(w.document.querySelector('.h5p-question-check-answer'),'Native Check control must finish construction');
 const normal=instance.sentences[0].buttonPlayNormal,slow=instance.sentences[0].buttonPlaySlow,other=instance.sentences[1].buttonPlayNormal;
 const end=button=>{const audio=button.audioInstance.audio,s=state(audio);s.paused=true;s.ended=true;audio.dispatchEvent(new w.Event('ended'));};
 const click=async name=>{const selector=`.h5p-question-${name}`;for(let attempt=0;attempt<40&&!w.document.querySelector(selector);attempt++)await new Promise(resolve=>w.setTimeout(resolve,10));const node=w.document.querySelector(selector);assert.ok(node,`Native ${name} control must finish construction`);node.click();};
 return{w,instance,events,normal,slow,other,state,end,click,close(){assert.equal(JSON.stringify(fixture.source),before);w.close();}};
}
async function scenario(name,options,check){const p=await player(options);try{await check(p);completed.push(name);}finally{p.close();}}
await scenario('unmodified CSS-only keyboard/click bypass reproduced',{patched:false},async p=>{
 p.normal.button.click();assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);assert.equal(p.normal.button.classList.contains('h5p-audio-disabled'),true);
 p.normal.button.click();assert.equal(p.normal.audioInstance.audio.paused,true);
});
await scenario('candidate true uses existing instance API to block activation while playing',{},async p=>{
 p.normal.button.click();assert.equal(p.normal.audioInstance.isEnabledToggleButton(),false);p.normal.button.click();
 assert.equal(p.normal.audioInstance.audio.paused,false);assert.equal(p.state(p.normal.audioInstance.audio).playCalls,1);
 p.end(p.normal);assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);p.normal.button.click();assert.equal(p.state(p.normal.audioInstance.audio).playCalls,2);
});
await scenario('false preserves native pause and resume',{disablePause:false},async p=>{
 p.normal.button.click();assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);p.normal.button.click();assert.equal(p.normal.audioInstance.audio.paused,true);
 p.normal.button.click();assert.equal(p.normal.audioInstance.audio.paused,false);
});
await scenario('normal finite quota ends disabled and native Retry restores one try',{tries:1},async p=>{
 p.normal.button.click();p.end(p.normal);assert.equal(p.normal.triesLeft,0);assert.equal(p.normal.audioInstance.isEnabledToggleButton(),false);
 p.normal.button.click();assert.equal(p.state(p.normal.audioInstance.audio).playCalls,1);
 await p.click('check-answer');assert.equal(p.events.filter(e=>e.result?.score).at(-1).result.score.raw,0);await p.click('try-again');
 assert.equal(p.normal.triesLeft,1);assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);p.normal.button.click();assert.equal(p.state(p.normal.audioInstance.audio).playCalls,2);
});
await scenario('slow finite quota ends disabled and native Retry restores one try',{tries:1},async p=>{
 p.slow.button.click();assert.equal(p.slow.audioInstance.isEnabledToggleButton(),false);p.end(p.slow);assert.equal(p.slow.triesLeft,0);assert.equal(p.slow.audioInstance.isEnabledToggleButton(),false);
 await p.click('check-answer');await p.click('try-again');assert.equal(p.slow.triesLeft,1);assert.equal(p.slow.audioInstance.isEnabledToggleButton(),true);
});
await scenario('switching to another real recording uses native stop and decrements previous quota',{tries:2},async p=>{
 p.normal.button.click();p.normal.audioInstance.audio.currentTime=0.4;p.other.button.click();
 assert.equal(p.normal.audioInstance.audio.paused,true);assert.equal(p.normal.audioInstance.audio.currentTime,0);assert.equal(p.normal.triesLeft,1);
 assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);assert.equal(p.other.audioInstance.audio.paused,false);assert.equal(p.other.audioInstance.isEnabledToggleButton(),false);
});
await scenario('switching normal to slow uses native stop without unlocking current slow recording',{tries:2},async p=>{
 p.normal.button.click();p.slow.button.click();assert.equal(p.normal.triesLeft,1);assert.equal(p.normal.audioInstance.audio.paused,true);
 assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);assert.equal(p.slow.audioInstance.isEnabledToggleButton(),false);
});
await scenario('Check during playback stops and disables every control until native Retry',{},async p=>{
 p.normal.button.click();await p.click('check-answer');for(const sentence of p.instance.sentences)for(const b of [sentence.buttonPlayNormal,sentence.buttonPlaySlow]){
  assert.equal(b.audioInstance.audio.paused,true);assert.equal(b.audioInstance.isEnabledToggleButton(),false);
 }
 await p.click('try-again');assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);p.normal.button.click();assert.equal(p.normal.audioInstance.audio.paused,false);
});
await scenario('error event is not mistaken for quota completion; native Check/Retry reloads and re-enables',{},async p=>{
 p.normal.button.click();const before=p.normal.triesLeft,loads=p.state(p.normal.audioInstance.audio).loadCalls;
 p.normal.audioInstance.audio.dispatchEvent(new p.w.Event('error'));assert.equal(p.normal.triesLeft,before);
 await p.click('check-answer');await p.click('try-again');assert.ok(p.state(p.normal.audioInstance.audio).loadCalls>loads);
 assert.equal(p.normal.audioInstance.isEnabledToggleButton(),true);p.normal.button.click();assert.equal(p.normal.audioInstance.audio.paused,false);
});
assert.equal(audioDictationSha(await readFile(sharedAudioPath)),sharedAudioBefore);assert.equal(audioDictationSha(await readFile(stockPath)),installedSha);
const report={complete:true,cases:completed.length,names:completed,stockBundleSha256:audioDictationSha(Buffer.from(stock)),candidateBundleSha256:audioDictationSha(Buffer.from(candidate)),
 sharedAudioUnchanged:true,installedBundleUnchanged:true,applicationServices:0,DBQConnections:0,providerCalls:0,
 qualification:'Actual installed core/Question/Audio plus stock or exact two-callsite candidate Dictation compiled code; JSDOM audio transport/events simulated only for control lifecycle. No real media or keyboard claim; separate Chrome speech proof required.'};
await writeFile('output/h5p-ai-batch15/pause-compiled-api-regression.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
