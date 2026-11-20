// Actual native DOM/unit proof. Controlled shuffle is explicitly test-only;
// this is not trusted browser input or an unconstrained-randomness certificate.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {JSDOM,VirtualConsole} from 'jsdom';
assert.equal(process.versions.node.split('.')[0],'22');
const candidate=path.resolve(process.argv[2]),stock=process.argv.includes('--stock');
assert.ok(candidate.includes('create-scs-xapi-patch-')&&!candidate.startsWith(path.resolve('routes/create/h5p-libs')));
const libraryRoot=path.resolve('routes/create/h5p-libs'),proofs=[],errors=[];
const console=new VirtualConsole();console.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM('<!doctype html><body><div id="audit"></div></body>',{url:'https://offline.invalid/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console}),w=dom.window;
// JSDOM lacks browser layout observation; this no-op does not affect native answers.
w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
w.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN');}};
w.H5PIntegration={url:'/offline',baseUrl:'https://offline.invalid',postUserStatistics:false,l10n:{H5P:{}},contents:{}};
try{
 for(const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js'])w.eval(await fs.readFile(path.resolve('routes/create/h5p-core/js',file),'utf8'));
 const loaded=new Set();
 const load=async key=>{if(loaded.has(key))return;loaded.add(key);const folder=key==='H5P.SingleChoiceSet-1.11'?candidate:path.join(libraryRoot,key),descriptor=JSON.parse(await fs.readFile(path.join(folder,'library.json')));for(const dep of descriptor.preloadedDependencies||[])await load(`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`);for(const file of descriptor.preloadedJs||[])w.eval(await fs.readFile(path.join(folder,file.path),'utf8'));};
 await load('H5P.SingleChoiceSet-1.11');
 const wait=()=>new Promise(resolve=>setTimeout(resolve,1500));
 const source={choices:[{question:'Teacher safety rule?',answers:['Teacher correct safe rule.','Teacher wrong unsafe rule.'],subContentId:'18000000-0000-4000-8000-000000000099'}],overallFeedback:[],behaviour:{autoContinue:false,soundEffectsEnabled:false,enableRetry:true,enableSolutionsButton:true,passPercentage:100}};
 const serialized=JSON.stringify(source),originalShuffle=w.H5P.shuffleArray;
 let index=0,priorWrongState;
 for(const order of ['identity','reverse'])for(const correct of [true,false]){
  // Only this deterministic unit controls shuffle; actual Chrome uses native RNG.
  w.H5P.shuffleArray=items=>order==='reverse'?items.reverse():items;
  const id='scs-unit-'+index++,target=w.H5P.jQuery('<div>').appendTo('#audit'),events=[];
  w.H5PIntegration.contents['cid-'+id]={library:'H5P.SingleChoiceSet 1.11',jsonContent:serialized,metadata:{title:'Teacher safety'}};
  const p=w.H5P.newRunnable({library:'H5P.SingleChoiceSet 1.11',params:w.JSON.parse(serialized),metadata:{title:'Teacher safety'},subContentId:'18000000-0000-4000-8000-000000000009'},id,target);
  p.on('xAPI',e=>events.push(structuredClone(e.data.statement)));
  const label=source.choices[0].answers[correct?0:1],radio=[...target[0].querySelectorAll('[role="radio"]')].find(n=>n.textContent.includes(label));assert.ok(radio);
  radio.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));await wait();
  const answered=events.find(e=>e.verb.id.endsWith('/answered'));assert.ok(answered,JSON.stringify({events,score:p.getScore(),responses:p.userResponses,body:target[0].textContent,errors}));
  const canonical=correct?0:1,display=order==='reverse'?1-canonical:canonical;
  assert.equal(p.getScore(),correct?1:0);assert.equal(p.getMaxScore(),1);assert.equal(p.getAnswerGiven(),true);
  assert.equal(answered.result.response,String(stock?display:canonical));assert.equal(answered.result.score.raw,(stock?display:canonical)===0?1:0);
  assert.equal(p.userResponses[0],display);assert.equal(p.userAnswerIndex[0],canonical);
  const snapshot=p.getXAPIData();assert.equal(snapshot.children[0].statement.result.response,String(canonical));assert.equal(snapshot.children[0].statement.result.score.raw,correct?1:0);
  const state=p.getCurrentState();if(order==='identity'&&!correct)priorWrongState=JSON.parse(JSON.stringify(state));assert.deepEqual(Object.keys(state).sort(),['answers','progress','userResponses']);assert.equal(state.userResponses[0],display);
  const show=[...target[0].querySelectorAll('button')].find(n=>n.textContent==='Show results');assert.ok(show);show.click();await wait();
  const completed=events.findLast(e=>e.verb.id.endsWith('/completed'));assert.equal(completed.result.score.raw,correct?1:0);
  const retry=[...target[0].querySelectorAll('button')].find(n=>n.getAttribute('aria-label')===p.l10n.a11yRetry);assert.ok(retry);retry.click();
  assert.equal(p.getScore(),0);assert.equal(p.getAnswerGiven(),false);assert.equal(p.getCurrentState(),undefined);assert.equal(p.userResponses.length,0);
  assert.equal(p.userAnswerIndex.length,stock?1:0);
  const resetSnapshot=p.getXAPIData();assert.equal(resetSnapshot.children[0].statement.result.response,stock?String(canonical):'');
  proofs.push({order,correct,canonical,display,response:answered.result.response,answeredScore:answered.result.score.raw,publicScore:completed.result.score.raw,resetCanonicalLength:p.userAnswerIndex.length,currentStateKeys:Object.keys(state).sort(),contradictionObserved:answered.result.score.raw!==completed.result.score.raw});
  target.remove();
 }
 w.H5P.shuffleArray=originalShuffle;assert.equal(JSON.stringify(source),serialized);
 assert.equal(proofs.filter(p=>p.contradictionObserved).length,stock?2:0);
 // No guessed migration: the old state shape restores only display indices.
 w.H5P.shuffleArray=items=>items;
 const prior=priorWrongState,originalState=JSON.stringify(prior),params=w.JSON.parse(serialized),target=w.H5P.jQuery('<div>').appendTo('#audit');
 const resumed=w.H5P.newRunnable({library:'H5P.SingleChoiceSet 1.11',params,metadata:{title:'Teacher safety'}},'resume-unit',target,false,{previousState:w.JSON.parse(originalState)});
 assert.equal(resumed.userResponses[0],1);assert.equal(resumed.userAnswerIndex.length,0);assert.equal(resumed.getXAPIData().children[0].statement.result.response,'');
 const resumedEvents=[];resumed.on('xAPI',e=>resumedEvents.push(structuredClone(e.data.statement)));
 const correctNode=[...target[0].querySelectorAll('[role="radio"]')].find(n=>n.textContent.includes(source.choices[0].answers[0]));correctNode.click();await wait();assert.equal(resumedEvents.find(e=>e.verb.id.endsWith('/answered')).result.response,'0');assert.equal(JSON.stringify(prior),originalState);
 assert.deepEqual(errors,[]);
 process.stdout.write(JSON.stringify({actualNativeDOM:true,stock,proofs,resumeThenNewAnswerCanonical:true,legacyCanonicalRestoreNotInvented:true,resumeInputFromActualGetCurrentState:true,persistedStateFormatUnchanged:true,teacherFixtureUnchanged:true,trustedInputCertified:false,controlledShuffleUnitOnly:true,actualBrowserNaturalShufflePending:true,errors})+'\n');
}finally{w.close();}
