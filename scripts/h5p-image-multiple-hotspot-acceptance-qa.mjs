// B17 positive post-repair acceptance. No application, DB/Q or paid AI.
// This new harness preserves the immutable stock diagnostic script/helper.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { chromium } from '@playwright/test';
import { renderNativeH5PPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { imageMultipleHotspotNativeFixture, imageMultipleHotspotNativeSha as sha } from '../e2e/support/imageMultipleHotspotNativeFixtures.mjs';
import { playOwnedImageMultipleHotspotQuestion } from '../e2e/support/imageMultipleHotspotAcceptance.mjs';
assert.equal(process.env.RAG_SKIP_AUTO_INIT,'true');
const output=path.resolve(process.argv[2]||'output/h5p-ai-batch17/native-chrome-positive-first');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch17/native-chrome-')));
await fs.mkdir(output);
const tracked=['scripts/h5p-image-multiple-hotspot-acceptance-qa.mjs','e2e/support/imageMultipleHotspotNativeFixtures.mjs','e2e/support/imageMultipleHotspotAcceptance.mjs',
 'routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js',
 'routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.css','routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/library.json',
 'routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/semantics.json','routes/create/config/h5p-runtime-manifest.json','routes/create/config/h5p-library-lock.json',
 'routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/h5p.svg',
 'scripts/h5p-image-multiple-hotspot-native-qa.mjs','e2e/support/imageMultipleHotspotPlayback.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(tracked.map(async p=>[p,sha(await fs.readFile(p))])));
const before=await hashes();assert.equal(before['routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js'],'484f7d19c11ed12d6bce5c23d7e70cd545cd29c1224553c28293ab2c34e56322');
assert.equal(before['routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.css'],'e86130d9aac3fd6a0e4e6214652d88a384b4837c5e74a3ed6663aff78922ce5f');
assert.equal(before['routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/h5p.svg'],'dafbb2661ab0d3c57e6337a030afaab359ea7bc01e3a0f61afb2658c84049ef0');
const profiles=[{name:'native-pointer',mode:'pointer'}, {name:'native-keyboard',mode:'keyboard',hostControls:false},
 {name:'host-reset-partial',mode:'reset-partial'}, {name:'host-reset-full',mode:'reset-full'},
 {name:'host-solution-correct-first',mode:'solution',order:'correct-first'},
 {name:'host-solution-incorrect-first',mode:'solution'},
 {name:'host-solution-index-overflow',mode:'solution-index-overflow',order:'two-incorrect-first',threshold:1},
 {name:'retry-flag-false',mode:'retry-flag-false',retry:false}, {name:'native-threshold-one',mode:'threshold-one',threshold:1},
 {name:'native-narrow',mode:'narrow',viewport:{width:360,height:950}},
 {name:'native-threshold-zero-fallback',mode:'pointer',threshold:0},
 {name:'native-threshold-absent-fallback',mode:'pointer',thresholdAbsent:true},
 {name:'native-threshold-above-key-fallback',mode:'pointer',threshold:9}];
const cases=profiles.map(p=>{const fixture=imageMultipleHotspotNativeFixture(p);
 if(p.thresholdAbsent)delete fixture.params.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots;
 return {...p,fixture};}),pages=new Map(),media=new Map();
for(const item of cases){
 const contentBasePath=`/content/${item.name}`;
 for(const[name,bytes]of item.fixture.files)media.set(`${contentBasePath}/${name}`,bytes);
 const html=await renderNativeH5PPreview({library:item.fixture.library,parameters:structuredClone(item.fixture.params),metadata:{...structuredClone(item.fixture.metadata),
   mainLibrary:'H5P.ImageMultipleHotspotQuestion',preloadedDependencies:[{machineName:'H5P.ImageMultipleHotspotQuestion',majorVersion:1,minorVersion:0}]}},
   {libraryBasePath:'/libs',coreBasePath:'/core',contentBasePath,mediaUrls:Object.fromEntries([...item.fixture.files.keys()].map(name=>[name,`${contentBasePath}/${name}`])),xapiBridge:{questionId:item.name}});
 const host=item.hostControls===false?'':`<div style="padding:12px;border:2px dashed #777"><p>QA host public-contract controls. These are NOT native learner Retry/Solution buttons.</p>
   <button data-qa-host="resetTask">QA host resetTask</button><button data-qa-host="showSolutions">QA host showSolutions</button></div>
   <script>window.__multiHotspotHostActions=[];document.querySelectorAll('[data-qa-host]').forEach(button=>button.addEventListener('click',event=>{
    const name=button.dataset.qaHost,p=H5P.instances.find(p=>p.libraryInfo.machineName==='H5P.ImageMultipleHotspotQuestion');
    window.__multiHotspotHostActions.push({name,trusted:event.isTrusted,publicMethodUnmodified:p[name]===H5P.ImageMultipleHotspotQuestion.prototype[name]});p[name]();}));</script>`;
 pages.set(`/player/${item.name}`,html.replace('</body>',host+'</body>'));
 pages.set(`/view/${item.name}`,`<script>window.__multipleHotspotParent=[];addEventListener('message',event=>{if(event.data?.type==='tlef:h5p-xapi')window.__multipleHotspotParent.push({sourceIsOwnFrame:event.source===document.querySelector('iframe').contentWindow,data:event.data});});</script>
 <iframe title="Native multiple-hotspot acceptance" sandbox="allow-scripts" src="/player/${item.name}" style="width:100%;height:1400px;border:0"></iframe>`);
}
let server,browser,context,base,active,current;
const players=[],errors=[],externalBlocked=[],served=new Map(),libraryRequests=[];
const write=(name,value)=>fs.writeFile(path.join(output,name),JSON.stringify(value,null,2)+'\n');
try{
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,base),headers={'Access-Control-Allow-Origin':'*','Cross-Origin-Resource-Policy':'cross-origin','Cache-Control':'no-store'};
  if(pages.has(url.pathname)){res.writeHead(200,{...headers,'Content-Type':'text/html;charset=utf-8'});res.end(pages.get(url.pathname));return;}
  if(media.has(url.pathname)){res.writeHead(200,{...headers,'Content-Type':'image/png'});res.end(media.get(url.pathname));return;}
  const root=url.pathname.startsWith('/libs/')?path.resolve('routes/create/h5p-libs'):url.pathname.startsWith('/core/')?path.resolve('routes/create/h5p-core'):null;
  if(!root){res.writeHead(url.pathname==='/favicon.ico'?204:404);res.end();return;}
  const file=path.resolve(root,decodeURIComponent(url.pathname.slice(6)));assert.ok(file.startsWith(root+path.sep));
  try{const bytes=await fs.readFile(file);served.set(url.pathname,sha(bytes));libraryRequests.push({profile:current,path:url.pathname,sha256:sha(bytes)});const type=file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.woff')?'font/woff':'application/octet-stream';
   res.writeHead(200,{...headers,'Content-Type':type});res.end(bytes);
  }catch{errors.push({profile:current,missingLocalAsset:url.pathname});res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({channel:'chrome'});context=await browser.newContext({viewport:{width:1100,height:1000}});
 await context.route('**/*',async route=>{if(new URL(route.request().url()).origin===base)await route.continue();else{externalBlocked.push({profile:current,url:route.request().url()});await route.abort();}});
 await write('allocation.json',{origin:base,chrome:browser.version(),node:process.version,before,application8051_8092Started:false,DBQOrProviderCalls:0});
 for(const item of cases){
  current=item.name;active=await context.newPage();active.setDefaultTimeout(10000);if(item.viewport)await active.setViewportSize(item.viewport);
  active.on('pageerror',error=>errors.push({profile:item.name,pageError:error.message,stack:error.stack}));
  active.on('console',message=>{if(message.type()==='error')errors.push({profile:item.name,console:message.text()});});
  await active.goto(`${base}/view/${item.name}`);const iframe=active.locator('iframe');await iframe.scrollIntoViewIfNeeded();const frame=await(await iframe.elementHandle()).contentFrame();assert.ok(frame);assert.equal(await frame.evaluate(()=>origin),'null');
  const proof=await playOwnedImageMultipleHotspotQuestion(active,frame,item.fixture,{mode:item.mode,screenshot:path.join(output,item.name+'.png')});
  const parent=await active.evaluate(()=>window.__multipleHotspotParent);assert.ok(parent.every(e=>e.sourceIsOwnFrame));assert.equal(parent.length,proof.events.length);
  for(const event of parent){assert.equal(event.data.questionId,item.name);assert.equal(event.data.statement.verb.id,'http://adlnet.gov/expapi/verbs/answered');}
  players.push({name:item.name,profile:{...item,fixture:undefined},parent,...proof});await write(item.name+'.json',players.at(-1));
  console.log(JSON.stringify({profile:item.name,scores:proof.events.filter(e=>e.verb.id.endsWith('/answered')).map(e=>e.result.score.raw),final:proof.final.score,answerGiven:proof.final.answerGiven,nativeRetryCount:proof.nativeRetryCount,hostContractActions:proof.hostContractActions}));
  await active.close();active=undefined;
 }
 const after=await hashes();assert.deepEqual(after,before);
 assert.equal(errors.length,0,JSON.stringify(errors));assert.equal(externalBlocked.length,0,JSON.stringify(externalBlocked));
 const loaderPath='/libs/H5P.ImageMultipleHotspotQuestion-1.0/h5p.svg';
 assert.equal(served.get(loaderPath),'dafbb2661ab0d3c57e6337a030afaab359ea7bc01e3a0f61afb2658c84049ef0');
 assert.ok(libraryRequests.some(request=>request.path===loaderPath),'Portable SVG must actually be requested');
 await write('report.json',{probeCompleted:true,nativeAcceptance:true,profilesCompleted:players.length,players,errors,externalBlocked,served:Object.fromEntries(served),libraryRequests,before,after,
   noRuntimeProductOrVendorEditsDuringThisRun:true,noScoringKeyGeometryEventsOrNativeFunctionOverrides:true,application8051_8092Started:false,DBQOrProviderCalls:0,
   qualification:'Actual installed Chrome positive native acceptance on predefined teacher PNG/coordinates and exact patched runtime. Threshold zero/absent/above-key profiles are native runtime fallbacks, not AI-source policy admission. Explicit QA-host public-contract buttons are distinct from native learner UI; no image/key interpretation, app authentication, signed route, RAG or Canvas acceptance.'});
 console.log(JSON.stringify({profilesCompleted:players.length,probeCompleted:true,nativeAcceptance:true,errors:errors.length,blockedExternalRequests:externalBlocked.length}));
}catch(error){await active?.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});
 const frames=[];for(const frame of active?.frames()||[])frames.push(await frame.evaluate(()=>{
  const p=window.__multipleHotspotAcceptancePlayer;return {url:location.href,body:document.body?.innerHTML,
   events:window.__multipleHotspotAcceptanceEvents,trusted:window.__multipleHotspotAcceptanceTrusted,
   state:p?{score:p.getScore(),max:p.getMaxScore(),answerGiven:p.getAnswerGiven(),showingSolutions:p.showingSolutions,
    params:p.params}:null};}).catch(error=>({snapshotError:error.message})));
 await write('failure.json',{profile:current,message:error.message,stack:error.stack,frames,players,errors,externalBlocked,before,after:await hashes()});throw error;
}finally{await context?.close();await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));await write('cleanup.json',{chromeClosed:!browser?.isConnected(),ephemeralListenerClosed:!server?.listening,application8051_8092Started:false,DBQOrProviderCalls:0});}
