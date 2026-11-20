import assert from 'node:assert/strict';
import { virtualTourFixturePlainText } from '../../scripts/e2e-virtual-tour-model.mjs';
import { virtualTourSha } from './virtualTourFixtures.mjs';

// Controller-owned content IDs are route-specific. An explicit override is
// restricted to the separate exact-ZIP loopback host, never an app endpoint.
export function virtualTourExpectedRootContentId(frameURL,{expectedRootContentId}={}){
  const url=new URL(frameURL);
  assert.equal(url.protocol,'http:');
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
  if(expectedRootContentId!==undefined){
    assert.equal(expectedRootContentId,'preview-container');
    assert.ok(Number(url.port)>0&&!['8051','8092'].includes(url.port));
    assert.match(url.pathname,/^\/player\/(?:normal|native)$/);
    return expectedRootContentId;
  }
  const match=/^\/api\/create\/h5p-preview\/quiz\/([a-f0-9]{24})\/(render|render-item\/([a-f0-9]{24}))$/.exec(url.pathname);
  assert.ok(match,'Only the actual authenticated Standalone or signed Mixed endpoint establishes root identity.');
  return match[2]==='render'?`text-${match[1]}`:`mixed-${match[3]}`;
}

// Same yaw,pitch parse used by installed centerScene/onSetCameraPos. Opening
// a reading popup can move the view, so its later snapshot is not the reset key.
export function virtualTourConfiguredCamera(scene){
  assert.equal(typeof scene.cameraStartPosition,'string');
  const parts=scene.cameraStartPosition.split(',').map(Number.parseFloat);
  assert.equal(parts.length,2);assert.ok(parts.every(Number.isFinite));
  return {yaw:parts[0],pitch:parts[1]};
}

// Native per-question events bind the parent activity rather than duplicating
// its direct child extension. Accept only a parent activity actually observed
// with the same root and an exact teacher-owned practice child identity.
export function virtualTourScoredChildIdentity(statement,{rootContentId,childIDs,events}){
  assert.ok(statement?.result?.score&&typeof statement.result.score==='object');
  assert.ok((typeof rootContentId==='string'||Number.isFinite(rootContentId))&&String(rootContentId).length>0);
  const rootKey='http://h5p.org/x-api/h5p-local-content-id',childKey='http://h5p.org/x-api/h5p-subContentId';
  assert.ok(Array.isArray(childIDs)&&childIDs.length===2&&new Set(childIDs).size===2);
  const ext=statement.object?.definition?.extensions||{};
  assert.ok(Object.hasOwn(ext,rootKey));assert.equal(String(ext[rootKey]),String(rootContentId));
  const direct=Object.hasOwn(ext,childKey)?ext[childKey]:undefined;
  if(Object.hasOwn(ext,childKey))assert.ok(typeof direct==='string'&&childIDs.includes(direct));
  const anchors=new Map();
  for(const event of events||[]){
    const e=event.object?.definition?.extensions||{},id=event.object?.id;
    if(String(e[rootKey])===String(rootContentId)&&childIDs.includes(e[childKey])&&typeof id==='string'&&id){
      const query=id.includes('?')?new URLSearchParams(id.slice(id.indexOf('?')+1)):null;
      assert.ok(query?.getAll('subContentId').length===1&&query.get('subContentId')===e[childKey],'Observed native parent activity ID must carry the same exact child identity.');
      if(anchors.has(id))assert.equal(anchors.get(id),e[childKey]);
      anchors.set(id,e[childKey]);
    }
  }
  let parentChild,parentActivity;
  const context=statement.context?.contextActivities||{};
  if(Object.hasOwn(context,'parent')){
    assert.ok(Array.isArray(context.parent)&&context.parent.length===1);
    parentActivity=context.parent[0]?.id;
    assert.ok(typeof parentActivity==='string'&&anchors.has(parentActivity),'Scored child parent must be an actually observed root-bound teacher activity.');
    parentChild=anchors.get(parentActivity);
  }
  assert.ok(direct||parentChild,'Every native score must have an exact teacher child identity.');
  if(direct&&parentChild)assert.equal(direct,parentChild);
  return {rootContentId:String(rootContentId),childId:direct||parentChild,
    identityRepresentation:direct?'direct child extension':'observed canonical parent activity',parentActivity:parentActivity||null};
}

// The actual SingleChoiceSet Alternative implements Enter/Space on its radio.
// Bind the intended teacher answer to that radio, not a moving inner text node.
export async function answerVirtualTourSingleChoice(frame,sourceAnswer,{key='Enter'}={}){
  assert.ok(['Enter','Space'].includes(key));
  const label=virtualTourFixturePlainText(sourceAnswer),radio=frame.getByRole('radio',{name:label,exact:true});
  await radio.waitFor({state:'visible'});await radio.scrollIntoViewIfNeeded();
  const element=await radio.elementHandle();assert.ok(element);
  const before=await frame.evaluate(()=>window.__virtualTourProbe.proof.trusted.length);
  await radio.focus();assert.equal(await element.evaluate(node=>document.activeElement===node),true);
  assert.equal(await element.evaluate(node=>node.querySelector('.h5p-sc-label').innerText),label);
  await radio.press(key);
  const selected=await element.evaluate(node=>({label:node.querySelector('.h5p-sc-label').innerText,role:node.getAttribute('role'),
    selected:node.classList.contains('h5p-sc-selected'),active:document.activeElement===node,ariaChecked:node.getAttribute('aria-checked')}));
  assert.equal(selected.label,label);assert.equal(selected.role,'radio');assert.equal(selected.selected,true);
  const events=await frame.evaluate(from=>window.__virtualTourProbe.proof.trusted.slice(from),before);
  assert.ok(events.some(event=>event.trusted&&event.type==='keydown'&&event.key===(key==='Space'?' ':key)&&event.role==='radio'&&event.radioLabel===label));
  return {sourceAnswer,label,key,inputMethod:'native radio keyboard',selected,events,priorPointerMismatchResolved:false};
}

// Actual native controls only. The observer reads native state/media/xAPI;
// it never replaces handlers, RNG, camera, playback, events, scores or answers.
export async function playOwnedVirtualTour(page,frame,fixture,{mode='reading',requireRootIdentity=true,expectedRootContentId,afterPractice}={}){
  assert.ok(['reading','all-actions','panorama'].includes(mode));
  await frame.waitForFunction(()=>window.H5P?.instances?.some(p=>p.libraryInfo?.machineName==='H5P.ThreeImage'));
  const parentElement=await frame.frameElement();
  const bridgeId=await parentElement.evaluate(element=>{
    const parent=element.ownerDocument.defaultView;
    parent.__virtualTourParentObservers||={};parent.__virtualTourParentObserverCount||=0;
    const id=String(++parent.__virtualTourParentObserverCount),record={messages:[]};
    record.listener=event=>{if(event.source===element.contentWindow&&event.data?.type==='tlef:h5p-xapi')record.messages.push(JSON.parse(JSON.stringify(event.data)));};
    parent.addEventListener('message',record.listener);parent.__virtualTourParentObservers[id]=record;return id;
  });
  await frame.evaluate(()=>{
    const root=H5P.instances.find(p=>p.libraryInfo?.machineName==='H5P.ThreeImage');
    if(window.__virtualTourProbe)throw new Error('The observer must be installed only once per actual player.');
    const proof={events:[],scenes:[],trusted:[],mediaEvents:[],media:[]};
    const event=e=>proof.events.push(JSON.parse(JSON.stringify(e.data.statement)));
    const scene=e=>proof.scenes.push(e.data);
    const trusted=e=>proof.trusted.push({type:e.type,key:e.key,trusted:e.isTrusted,tag:e.target.tagName,role:e.target.getAttribute?.('role'),radioLabel:e.target.closest?.('[role="radio"]')?.querySelector('.h5p-sc-label')?.innerText,aria:e.target.getAttribute?.('aria-label'),buttonAria:e.target.closest?.('button,[role="button"]')?.getAttribute('aria-label')});
    H5P.externalDispatcher.on('xAPI',event);root.on('changedScene',scene);
    for(const type of ['click','mousedown','keydown'])document.addEventListener(type,trusted,true);
    window.__virtualTourProbe={proof,root,event,scene,trusted};
  });
  const snapshot=()=>frame.evaluate(()=>{
    const {proof,root}=window.__virtualTourProbe,element=document.querySelector('.h5p-three-sixty-wrapper'),nodes=[],seen=new Set();
    const visit=f=>{if(!f||seen.has(f))return;seen.add(f);if(f.stateNode&&typeof f.stateNode==='object')nodes.push(f.stateNode);visit(f.child);visit(f.sibling);};
    visit(element?._reactRootContainer?._internalRoot?.current);
    const media=[...new Set([...document.querySelectorAll('audio,video'),...nodes.flatMap(n=>[...Object.values(n.players||{}),...Object.values(n.audioPlayers||{})])])];
    const safePath=url=>url?new URL(url,location.href).pathname:'';
    for(const m of media)if(!proof.media.includes(m)){proof.media.push(m);for(const type of ['play','playing','pause','ended','seeking','seeked','error'])m.addEventListener(type,e=>proof.mediaEvents.push({type,src:safePath(m.currentSrc),time:m.currentTime,paused:m.paused,ended:m.ended,trusted:e.isTrusted}));}
    const observed=m=>({tag:m.tagName,src:safePath(m.currentSrc),time:m.currentTime,duration:Number.isFinite(m.duration)?m.duration:null,paused:m.paused,ended:m.ended,connected:m.isConnected,error:m.error?.code||null,tracks:[...(m.textTracks||[])].map(t=>({kind:t.kind,label:t.label,cues:t.cues?.length??null,mode:t.mode}))});
    return {currentScene:root.currentScene,contentId:root.contentId,camera:root.getCamera(),api:Object.fromEntries(['getScore','getMaxScore','getAnswerGiven','resetTask','showSolutions','getXAPIData'].map(k=>[k,typeof root[k]])),media:media.map(observed),retainedMedia:proof.media.map(observed),events:proof.events,scenes:proof.scenes,trusted:proof.trusted,mediaEvents:proof.mediaEvents,body:document.body.innerText};
  });
  const actionInputs=[];
  const activate=async(label,key)=>{
    const button=frame.getByRole('button',{name:label,exact:true});await button.scrollIntoViewIfNeeded();
    const before=await frame.evaluate(()=>window.__virtualTourProbe.proof.trusted.length);
    if(key)await button.press(key);else await button.click();
    const events=await frame.evaluate(from=>window.__virtualTourProbe.proof.trusted.slice(from),before);
    const expectedKey=key==='Space'?' ':key;
    assert.ok(events.some(event=>event.trusted&&(event.buttonAria===label||event.aria===label)
      &&(key?event.type==='keydown'&&event.key===expectedKey:event.type==='mousedown')));
    actionInputs.push({label,method:key?'native keyboard':'physical pointer',key:key||null,events});
  };
  const close=()=>activate(fixture.params.l10n.closeDialog,'Space');
  const source=fixture.params.threeImage.scenes,detail={},fetches=[];
  try{
    const initial=await snapshot();assert.ok(Object.values(initial.api).every(type=>type==='undefined'));
    const integration=await frame.evaluate(()=>{const root=window.__virtualTourProbe.root,entry=H5PIntegration.contents['cid-'+root.contentId];return {id:root.contentId,library:entry.library,params:JSON.parse(entry.jsonContent)};});
    const expectedIdentity=requireRootIdentity?virtualTourExpectedRootContentId(frame.url(),{expectedRootContentId}):null;
    if(requireRootIdentity)assert.equal(String(integration.id),expectedIdentity);
    assert.equal(integration.library,'H5P.ThreeImage 0.5');
    const references=[];
    const walk=(value,path=[])=>{if(Array.isArray(value))return value.forEach((v,i)=>walk(v,[...path,i]));if(value&&typeof value==='object')for(const[k,v]of Object.entries(value)){if(k==='metadata'||k==='copyright')continue;if(k==='path'&&typeof v==='string'&&fixture.files.has(v))references.push({path:[...path,k],sourcePath:v,mime:value.mime,sha256:virtualTourSha(fixture.files.get(v))});else walk(v,[...path,k]);}};walk(fixture.params);
    for(const ref of references){
      const actual=await frame.evaluate(async ref=>{let path=JSON.parse(H5PIntegration.contents['cid-'+window.__virtualTourProbe.root.contentId].jsonContent);for(const part of ref.path)path=path[part];const url=H5P.getPath(path,window.__virtualTourProbe.root.contentId),response=await fetch(url,{credentials:ref.credentials}),bytes=await response.arrayBuffer();return {pathname:new URL(url,location.href).pathname,status:response.status,contentType:response.headers.get('content-type'),bytes:[...new Uint8Array(bytes)]};},{...ref,credentials:requireRootIdentity?'omit':'same-origin'});
      assert.equal(actual.status,200);const bytes=Buffer.from(actual.bytes);delete actual.bytes;actual.sha256=virtualTourSha(bytes);assert.equal(actual.sha256,ref.sha256);fetches.push({...ref,...actual});
    }
    const bindPlaying=async(tag,{sourcePath}={})=>{
      const possible=references.filter(ref=>ref.mime?.startsWith(tag==='VIDEO'?'video/':'audio/')&&(!sourcePath||ref.sourcePath===sourcePath));
      assert.ok(possible.length>0);
      const binding=await frame.evaluate(async({tag,possible,credentials})=>{
        const root=window.__virtualTourProbe.root,params=JSON.parse(H5PIntegration.contents['cid-'+root.contentId].jsonContent);
        const urls=possible.map(ref=>{let file=params;for(const key of ref.path)file=file[key];return new URL(H5P.getPath(file,root.contentId),location.href).href;});
        const element=tag==='VIDEO'?document.querySelector('video'):window.__virtualTourProbe.proof.media.find(m=>m.tagName==='AUDIO'&&!m.paused&&m.currentTime>0&&urls.includes(new URL(m.currentSrc||location.href,location.href).href));
        if(!element?.currentSrc||element.paused||element.currentTime<=0)throw new Error('Native media must actually be playing before byte binding.');
        const playingObservation={mediaIndex:window.__virtualTourProbe.proof.media.indexOf(element),paused:element.paused,time:element.currentTime,loop:element.loop,ended:element.ended};
        const sourceIndex=urls.indexOf(new URL(element.currentSrc,location.href).href);if(sourceIndex<0)throw new Error('Actual playing currentSrc is outside the declared teacher media.');
        const response=await fetch(element.currentSrc,{credentials}),bytes=await response.arrayBuffer();
        return{sourceIndex,playingObservation,pathname:new URL(element.currentSrc).pathname,status:response.status,time:element.currentTime,duration:element.duration,bytes:[...new Uint8Array(bytes)]};
      },{tag,possible,credentials:requireRootIdentity?'omit':'same-origin'});
      assert.equal(binding.status,200);binding.sha256=virtualTourSha(Buffer.from(binding.bytes));delete binding.bytes;assert.equal(binding.sha256,possible[binding.sourceIndex].sha256);return{...binding,sourcePath:possible[binding.sourceIndex].sourcePath};
    };
    if(initial.currentScene!==source[0].sceneId){await activate('Return to static','Enter');await frame.waitForFunction(()=>window.__virtualTourProbe.root.currentScene===0);}
    await frame.locator('.image-scene').evaluate(image=>image.decode());
    for(const[sceneIndex,scene]of source.entries()){
      if(sceneIndex){const before=(await snapshot()).scenes.length;await activate('Go to panorama',mode==='all-actions'?undefined:'Enter');await frame.waitForFunction(()=>window.__virtualTourProbe.root.currentScene===7&&document.querySelector('canvas')&&!document.querySelector('.loading-overlay'));assert.equal((await snapshot()).scenes.length,before+1);}
      await activate(fixture.params.l10n.sceneDescription);assert.ok((await snapshot()).body.includes(virtualTourFixturePlainText(scene.scenedescription)));await close();
      const reading=scene.interactions.find(i=>i.action.library==='H5P.AdvancedText 1.1');await activate(reading.labelText,'Enter');assert.ok((await snapshot()).body.includes(virtualTourFixturePlainText(reading.action.params.text)));await close();
      if(sceneIndex===0&&mode==='all-actions'){
        const image=scene.interactions.find(i=>i.action.library==='H5P.Image 1.1');await activate(image.labelText,'Enter');await frame.locator('.h5p-image img').evaluate(image=>image.decode());assert.equal(await frame.locator('.h5p-image img').getAttribute('alt'),image.action.params.alt);await close();
        const video=scene.interactions.find(i=>i.action.library==='H5P.Video 1.6');await activate(video.labelText,'Enter');const element=frame.locator('video');await element.waitFor();await frame.waitForFunction(()=>document.querySelector('video')?.readyState>=2);await snapshot();await element.focus();await element.press('Space');await frame.waitForFunction(()=>document.querySelector('video')?.currentTime>.1&&!document.querySelector('video').paused);detail.videoPlaying=await snapshot();detail.actualVideoCurrentSrc=await bindPlaying('VIDEO');await element.press('Space');assert.ok((await snapshot()).media.find(m=>m.tag==='VIDEO').paused);await element.press('Space');await frame.waitForFunction(()=>document.querySelector('video')?.ended);detail.videoEnded=await snapshot();assert.equal(detail.videoEnded.media.find(m=>m.tag==='VIDEO').tracks[0].cues,2);await element.press('Home');await element.press('Space');await page.waitForTimeout(120);await close();await page.waitForTimeout(250);detail.videoAfterClose=await snapshot();assert.ok(detail.videoAfterClose.retainedMedia.filter(m=>m.tag==='VIDEO').every(m=>m.paused));
        const audio=scene.interactions.find(i=>i.action.library==='H5P.Audio 1.5');await activate(audio.labelText,'Enter');await snapshot();await page.waitForTimeout(180);detail.childAudioPlaying=await snapshot();detail.actualChildAudioCurrentSrc=await bindPlaying('AUDIO');assert.ok(detail.childAudioPlaying.media.some(m=>m.tag==='AUDIO'&&!m.paused&&m.time>0));await activate(audio.labelText,'Enter');detail.childAudioPaused=await snapshot();assert.ok(detail.childAudioPaused.media.filter(m=>m.tag==='AUDIO').every(m=>m.paused));
        const summary=scene.interactions.find(i=>i.action.library==='H5P.Summary 1.10');await activate(summary.labelText,'Enter');await frame.getByText(summary.action.params.summaries[0].summary[0],{exact:true}).click();await frame.waitForFunction(()=>window.__virtualTourProbe.proof.events.some(e=>e.result?.score?.raw===1&&e.result.score.max===1));await close();
        const choice=scene.interactions.find(i=>i.action.library==='H5P.SingleChoiceSet 1.11');const choiceFrom=(await snapshot()).events.length;await activate(choice.labelText,'Enter');detail.choiceInput=await answerVirtualTourSingleChoice(frame,choice.action.params.choices[0].answers[0]);await frame.waitForFunction(from=>window.__virtualTourProbe.proof.events.slice(from).some(e=>e.result?.response==='0'&&e.result?.score?.raw===1&&e.result.score.max===1),choiceFrom);await close();detail.protectedPractice=await snapshot();
        const scored=detail.protectedPractice.events.filter(e=>e.result?.score);assert.ok(scored.length>=2);const childIDs=[summary.action.subContentId,choice.action.subContentId];detail.protectedPractice.scoredChildBindings=scored.map(statement=>virtualTourScoredChildIdentity(statement,{rootContentId:integration.id,childIDs,events:detail.protectedPractice.events}));assert.ok(detail.protectedPractice.events.slice(choiceFrom).some(statement=>statement.result?.response==='0'&&statement.result?.score?.raw===1&&statement.result.score.max===1&&virtualTourScoredChildIdentity(statement,{rootContentId:integration.id,childIDs,events:detail.protectedPractice.events}).childId===choice.action.subContentId));if(afterPractice)await afterPractice(detail.protectedPractice);
      }
      if(sceneIndex===1){
        const canvas=frame.locator('canvas');await canvas.waitFor();const camera=frame.locator('.h5p-three-sixty-scene[tabindex]');detail.cameraBefore=await snapshot();await camera.focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowUp');detail.cameraKeys=await snapshot();assert.notDeepEqual(detail.cameraKeys.camera,detail.cameraBefore.camera);
        const box=await camera.boundingBox();assert.ok(box&&box.width>0&&box.height>0);await page.mouse.move(box.x+box.width*.4,box.y+box.height*.6);await page.mouse.down();await page.mouse.move(box.x+box.width*.6,box.y+box.height*.55,{steps:12});await page.mouse.up();detail.cameraPointer=await snapshot();assert.notDeepEqual(detail.cameraPointer.camera,detail.cameraKeys.camera);await activate(fixture.params.l10n.resetCamera);detail.cameraReset=await snapshot();detail.cameraExpectedFromTeacher=virtualTourConfiguredCamera(scene);assert.deepEqual(detail.cameraReset.camera.camera,detail.cameraExpectedFromTeacher);assert.equal(detail.cameraReset.camera.fov,detail.cameraBefore.camera.fov);
        detail.graphics=await canvas.evaluate(c=>{const gl=c.getContext('webgl')||c.getContext('experimental-webgl');return {width:c.width,height:c.height,webgl:!!gl,version:gl?.getParameter(gl.VERSION),renderer:gl?.getParameter(gl.RENDERER)};});assert.ok(detail.graphics.webgl&&detail.graphics.width>0);
      }
    }
    const beforeBack=(await snapshot()).scenes.length;await activate('Return to static','Enter');await frame.waitForFunction(()=>window.__virtualTourProbe.root.currentScene===0);assert.equal((await snapshot()).scenes.length,beforeBack+1);await page.waitForTimeout(80);
    if(mode==='panorama'){
      const play=fixture.params.l10n.playAudioTrack,pause=fixture.params.l10n.pauseAudioTrack;
      // Installed getPlayerId prioritizes the current scene's track over the
      // global fallback. Bind the actual teacher-selected path, not a stale
      // React-tree sample or any unrelated retained audio element.
      const track=source[0].audio?.length?source[0].audio:fixture.params.behaviour.audio;
      assert.ok(Array.isArray(track)&&track.length>0);const sourcePath=track[0].path;
      detail.audioTrackSelection={sourcePath,nativePlayerId:source[0].audio?.length?`scene-${source[0].sceneId}`:'global',sceneTrackOverridesGlobal:!!source[0].audio?.length};
      detail.globalBeforePlay=await snapshot();await activate(play,'Enter');detail.globalAfterActivation=await snapshot();
      const trackReference=references.find(ref=>ref.sourcePath===sourcePath&&ref.mime?.startsWith('audio/'));assert.ok(trackReference);
      const runtimeTrackURL=await frame.evaluate(path=>{
        const p=window.__virtualTourProbe;let value=JSON.parse(H5PIntegration.contents['cid-'+p.root.contentId].jsonContent);for(const key of path)value=value[key];return new URL(H5P.getPath(value,p.root.contentId),location.href).href;
      },trackReference.path);
      await frame.waitForFunction(url=>window.__virtualTourProbe.proof.media.some(m=>m.tagName==='AUDIO'&&!m.paused&&m.currentTime>0&&!m.ended&&m.currentSrc&&new URL(m.currentSrc,location.href).href===url),runtimeTrackURL);
      detail.actualGlobalAudioCurrentSrc=await bindPlaying('AUDIO',{sourcePath});detail.globalPlaying=await snapshot();
      const observed=detail.actualGlobalAudioCurrentSrc.playingObservation;
      assert.ok(observed.mediaIndex>=0&&!observed.paused&&!observed.ended&&observed.time>0);
      await activate(pause,'Space');await frame.waitForFunction(index=>window.__virtualTourProbe.proof.media[index]?.paused===true,observed.mediaIndex);detail.globalPaused=await snapshot();
      const paused=detail.globalPaused.retainedMedia[observed.mediaIndex];assert.equal(paused.tag,'AUDIO');assert.equal(paused.src,detail.actualGlobalAudioCurrentSrc.pathname);assert.equal(paused.paused,true);
      detail.globalAudioTimingQualification='Waited for real currentTime>0 before currentSrc/SHA binding; pause is the same retained native element. The active scene track takes precedence over the global fallback. Native loop=true does not imply an ended event.';
    }
    const final=await snapshot();assert.ok(final.trusted.some(e=>e.trusted&&e.type==='mousedown'));assert.ok(final.trusted.some(e=>e.trusted&&e.key==='Enter'));assert.ok(final.trusted.some(e=>e.trusted&&e.key==='ArrowRight'));
    await page.waitForTimeout(60);
    const parentBridgeMessages=await parentElement.evaluate((element,id)=>element.ownerDocument.defaultView.__virtualTourParentObservers[id].messages,bridgeId);
    if(requireRootIdentity)assert.deepEqual(parentBridgeMessages,[],'The application must not forward tour child practice as a root grade.');
    return {mode,initial,detail,final,fetches,actionInputs,allSevenPhysicalClicksClaimed:false,singleChoicePointerMismatchResolved:false,singleChoiceInputQualification:'Uses the source-bound focused native radio keyboard handler and retains exact canonical score/response assertions. Historical stock SingleChoiceSet per-question telemetry used the shuffled display index; that confirmed defect is separate from pointer targeting and is never accepted through an aggregate-score fallback.',nativeLabelPointerOverlapLimit:'At the measured480px image width, always-visible adjacent labels can intercept action-icon clicks. Reading/media/practice actions use trusted native Enter; physical navigation, HUD and pan remain exercised.',expectedRootContentId:expectedIdentity,frameEndpointPath:new URL(frame.url()).pathname,parentBridgeMessages,parentMessageSourceBoundToActualIframe:true,rootUngradedAPIsObserved:true,childPracticeSeparateFromRoot:true,requireRootIdentity,noNativeHandlersMediaEventsStateScoresOverridden:true,qualification:'Actual native controls, media decode/timed playback and WebGL camera. No visual interpretation, human listening, root aggregate grade or external Canvas certification.'};
  }finally{
    await frame.evaluate(()=>{const p=window.__virtualTourProbe;if(!p)return;H5P.externalDispatcher.off('xAPI',p.event);p.root.off('changedScene',p.scene);for(const type of ['click','mousedown','keydown'])document.removeEventListener(type,p.trusted,true);}).catch(()=>{});
    await parentElement.evaluate((element,id)=>{const parent=element.ownerDocument.defaultView,record=parent.__virtualTourParentObservers?.[id];if(record){parent.removeEventListener('message',record.listener);delete parent.__virtualTourParentObservers[id];}},bridgeId).catch(()=>{});
  }
}
