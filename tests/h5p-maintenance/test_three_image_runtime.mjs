// Actual compiled React/core lifecycle regression in a disposable candidate.
// JSDOM input is untrusted, with no image/audio/WebGL playback certification.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

assert.equal(process.versions.node.split('.')[0], '22');
const candidate = path.resolve(process.argv[2]);
assert.ok(candidate.includes('create-three-image-patch-') && !candidate.startsWith(path.resolve('routes/create/h5p-libs')));
const stock = process.argv.includes('--stock');
const root = path.resolve('routes/create/h5p-libs');
const errors = [], consoles = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', error => consoles.push(error.message));
virtualConsole.on('error', message => consoles.push(String(message)));
const dom = new JSDOM('<!doctype html><body><div id="audit"></div><script src="https://offline.invalid/libs/H5P.ThreeImage-0.5/dist/h5p-three-image.js"></script></body>', {
  url:'https://offline.invalid/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole
});
const w = dom.window;
w.addEventListener('error', error => errors.push(error.message));
w.fetch = () => { throw Error('NETWORK_FORBIDDEN'); };
w.XMLHttpRequest = class { constructor() { throw Error('NETWORK_FORBIDDEN'); } };
const params = {threeImage:{startSceneId:0,scenes:[0,1].map(id=>({sceneId:id,sceneType:'static',scenename:'Scene '+id,scenesrc:{path:'images/teacher.png',mime:'image/png'},
  cameraStartPosition:'0,0',iconType:'arrow',showBackButton:true,scenedescription:'<p>Teacher scene reading.</p>',interactions:[
    {labelText:'Next',label:{labelPosition:'right',showLabel:'show'},interactionpos:'10%,20%',action:{library:'H5P.GoToScene 0.1',params:{nextSceneId:1-id},metadata:{title:'Next scene'}}},
    {labelText:'Read',label:{labelPosition:'right',showLabel:'show'},interactionpos:'40%,20%',action:{library:'H5P.AdvancedText 1.1',params:{text:'<p>Protected reading &amp; 中文.</p>'},subContentId:'teacher-text-'+id,metadata:{title:'Teacher text'}}}
  ]}))},behaviour:{sceneRenderingQuality:'medium',label:{showLabel:true,labelPosition:'right'}},l10n:{}};
const serialized = JSON.stringify(params);
w.H5PIntegration = {url:'/offline',baseUrl:'https://offline.invalid',postUserStatistics:false,l10n:{H5P:{}},contents:{'cid-1800':{library:'H5P.ThreeImage 0.5',jsonContent:serialized,metadata:{title:'Teacher tour'}}}};
try {
  for (const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js']) {
    w.eval(await fs.readFile(path.resolve('routes/create/h5p-core/js',file),'utf8'));
  }
  const loaded = new Set();
  const load = async key => {
    if(loaded.has(key))return;
    loaded.add(key);
    const folder=key==='H5P.ThreeImage-0.5'?candidate:path.join(root,key);
    const descriptor=JSON.parse(await fs.readFile(path.join(folder,'library.json'),'utf8'));
    for(const dep of descriptor.preloadedDependencies||[])await load(`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`);
    for(const asset of descriptor.preloadedJs||[])w.eval(await fs.readFile(path.join(folder,asset.path),'utf8'));
  };
  await load('H5P.ThreeImage-0.5');await load('H5P.AdvancedText-1.1');
  const p = w.H5P.newRunnable({library:'H5P.ThreeImage 0.5',params:w.JSON.parse(serialized),metadata:{title:'Teacher tour'}},1800,w.H5P.jQuery('#audit'));
  const events=[],sceneEvents=[];p.on('xAPI',event=>events.push(event));p.on('changedScene',event=>sceneEvents.push(event.data));
  const click=selector=>{const node=w.document.querySelector(selector);assert.ok(node?.isConnected,selector);const event=new w.MouseEvent('click',{bubbles:true,cancelable:true});assert.equal(event.isTrusted,false);node.dispatchEvent(event);};
  click('button[aria-label="Next"]');
  assert.equal(p.currentScene,1);assert.equal(sceneEvents.length,stock?2:1);
  const afterButton=sceneEvents.length;
  click('.nav-button-wrapper .nav-label-inner');
  assert.equal(p.currentScene,0);assert.equal(sceneEvents.length,afterButton+1,'Direct label/wrapper activation remains one action.');
  // Leave newly mounted labels before their native 50ms callbacks can run.
  for(let i=0;i<8;i++)click('button[aria-label="Next"]');
  await new Promise(resolve=>setTimeout(resolve,110));
  if(stock)assert.ok(errors.some(message=>message.includes('scrollHeight')),'Stock callback must expose the observed unmounted-label failure.');
  else assert.deepEqual(errors,[],'Candidate must cancel the actual React mount timer on unmount.');
  const navigationBeforeReading=sceneEvents.length;
  click('button[aria-label="Read"]');
  assert.ok(w.document.querySelector('.h5p-text-dialog').textContent.includes('Protected reading & 中文.'));
  click('.close-button-wrapper');
  assert.equal(w.document.querySelector('.h5p-text-dialog'),null);
  assert.equal(sceneEvents.length,navigationBeforeReading);
  assert.equal(JSON.stringify(params),serialized,'External teacher fixture stays byte-equivalent.');
  assert.deepEqual(Object.keys(p).filter(k=>['getScore','getMaxScore','resetTask','showSolutions'].includes(k)),[]);
  assert.equal(events.length,0);
  console.log(JSON.stringify({actualCompiledReact:true,stock,navEvents:sceneEvents.length,stockUnmountErrors:errors,consoleDiagnostics:consoles,
    rootGradingAPIsInvented:false,teacherFixtureUnchanged:JSON.stringify(params)===serialized,
    trustedInputCertified:false,imageDecodingCertified:false,WebGLCertified:false,audioPlaybackCertified:false}));
} finally {w.close();}
