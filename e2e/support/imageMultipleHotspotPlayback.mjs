import assert from 'node:assert/strict';
import { imageMultipleHotspotNativeSha } from './imageMultipleHotspotNativeFixtures.mjs';

// Read-only observations and genuine browser input. The explicitly labelled
// QA-host buttons call unmodified public resetTask/showSolutions contracts;
// they are never represented as the hidden native Retry learner control.
export async function probeImageMultipleHotspotNative(page,frame,fixture,{mode='pointer',screenshot}={}) {
  const externalSource=JSON.stringify(fixture.params);
  await frame.waitForFunction(()=>{
    window.__multiHotspotNative=window.H5P?.instances?.find(p=>p.libraryInfo?.machineName==='H5P.ImageMultipleHotspotQuestion');
    return !!window.__multiHotspotNative?.$img?.[0]?.isConnected;
  });
  const image=frame.locator('.hotspot-image');await image.evaluate(node=>node.decode());
  assert.deepEqual(await image.evaluate(node=>[node.naturalWidth,node.naturalHeight]),[fixture.image.width,fixture.image.height]);
  const response=await page.request.get(new URL(await image.getAttribute('src'),frame.url()).href);assert.equal(response.status(),200);
  assert.equal(imageMultipleHotspotNativeSha(await response.body()),fixture.image.sha256);
  await frame.evaluate(()=>{
    const p=window.__multiHotspotNative;window.__multiHotspotEvents=[];window.__multiHotspotTrusted=[];
    p.on('xAPI',e=>window.__multiHotspotEvents.push(JSON.parse(JSON.stringify(e.data.statement))));
    for(const type of ['mousedown','mouseup','click','keydown'])document.addEventListener(type,e=>window.__multiHotspotTrusted.push({
      type,key:e.key,trusted:e.isTrusted,tag:e.target.tagName,className:typeof e.target.className==='string'?e.target.className:'',
      hostAction:e.target.getAttribute?.('data-qa-host'),activeTag:document.activeElement.tagName}),true);
  });
  const state=()=>frame.evaluate(()=>{
    const p=window.__multiHotspotNative,answer=p.getAnswerGiven();
    return {score:p.getScore(),max:p.getMaxScore(),answerGiven:answer??null,answerGivenType:typeof answer,
      clickTrackedInHotspotFeedback:p.hotspotFeedback.hotspotChosen,
      selected:p.hotspotSettings.hotspot.map((h,index)=>({index,correct:h.userSettings.correct,selected:h.userSettings.selected??null})),
      correctMarkerDOM:[...document.querySelectorAll('.hotspot-feedback.correct')].map(node=>{
        const r=node.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height};}),
      feedback:document.querySelector('.h5p-question-feedback-content-text')?.textContent?.trim()??'',
      nativeButtons:[...document.querySelectorAll('button:not([data-qa-host])')].map(node=>({text:node.textContent.trim(),
        visible:!!node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden',display:getComputedStyle(node).display})),
      hotspotDOM:[...document.querySelectorAll('.image-hotspot')].map((node,index)=>({index,role:node.getAttribute('role'),tabindex:node.getAttribute('tabindex'),
        className:node.className,left:node.style.left,top:node.style.top,width:node.style.width,height:node.style.height})),
      imageAlt:document.querySelector('.hotspot-image').getAttribute('alt'),activeTag:document.activeElement.tagName,
      rootIdentity:p.subContentId??null,params:JSON.parse(JSON.stringify(p.params)),
      publicMethodsUnmodified:p.resetTask===H5P.ImageMultipleHotspotQuestion.prototype.resetTask&&p.showSolutions===H5P.ImageMultipleHotspotQuestion.prototype.showSolutions};
  });
  const initial=await state(),actions=[];
  const clickPercent=async(x,y,label)=>{
    await image.scrollIntoViewIfNeeded();const box=await image.boundingBox();assert.ok(box?.width&&box?.height);
    const previous=await state();await page.mouse.click(box.x+box.width*x/100,box.y+box.height*y/100);
    await page.waitForTimeout(180);const after=await state();actions.push({kind:'trusted physical image point',label,percent:{x,y},before:previous,after});return after;
  };
  const clickRegion=async(index)=>{const r=fixture.regions[index].shape;return clickPercent(r.x+r.width/2,r.y+r.height/2,`teacher source region${index}`);};
  const host=async(action)=>{
    const before=await state();await frame.locator(`[data-qa-host="${action}"]`).click();await page.waitForTimeout(180);
    const after=await state();actions.push({kind:'explicit QA-host public contract button',action,before,after,nativeLearnerButtonClaimed:false});return after;
  };
  const correct=fixture.regions.filter(r=>r.correct).map(r=>r.sourceIndex),wrong=fixture.regions.find(r=>!r.correct)?.sourceIndex;
  if(mode==='pointer'||mode==='narrow'||mode==='threshold-one'){
    if(wrong!==undefined){const s=await clickRegion(wrong);assert.equal(s.score,0);}
    await clickPercent(92,15,'teacher empty image point');
    const partial=await clickRegion(correct[0]);assert.equal(partial.score,1);
    await clickRegion(correct[0]);
    for(const index of correct.slice(1))await clickRegion(index);
    assert.equal((await state()).score,Math.min(correct.length,fixture.params.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots));
    if(wrong!==undefined)await clickRegion(wrong);
  }else if(mode==='reset-partial'||mode==='reset-full'){
    await clickRegion(correct[0]);if(mode==='reset-full')for(const index of correct.slice(1))await clickRegion(index);
    await host('resetTask');for(const index of correct)await clickRegion(index);
  }else if(mode==='solution'||mode==='solution-index-overflow'){
    await host('showSolutions');
  }else if(mode==='retry-flag-false'){
    if(wrong!==undefined)await clickRegion(wrong);await clickRegion(correct[0]);await host('resetTask');await clickRegion(correct[0]);
  }else if(mode==='keyboard'){
    await frame.locator('.h5p-question-introduction').click();
    for(const key of ['Space','Enter','ArrowRight','ArrowLeft','Home','End'])await page.keyboard.press(key);
    for(let i=0;i<4;i++)await page.keyboard.press('Tab');
    actions.push({kind:'trusted keyboard observation without assigning role/tabindex or fabricating hotspot handlers',after:await state()});
  }else throw new Error('Unknown native diagnostic mode');
  const final=await state(),trace=await frame.evaluate(()=>({events:window.__multiHotspotEvents,trusted:window.__multiHotspotTrusted,
    hostActions:window.__multiHotspotHostActions||[]}));
  assert.ok(trace.trusted.every(e=>e.trusted));assert.ok(final.publicMethodsUnmodified);
  assert.equal(JSON.stringify(fixture.params),externalSource,'External teacher fixture is unchanged; selected flags are only internal native copies');
  for(const statement of trace.events.filter(e=>e.verb.id.endsWith('/answered'))){
    assert.equal(statement.result.score.max,initial.max);assert.ok(statement.result.score.raw>=0&&statement.result.score.raw<=initial.max);
    assert.equal(statement.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'],'preview-container');
  }
  if(screenshot){await image.scrollIntoViewIfNeeded();await page.screenshot({path:screenshot});}
  return {mode,initial,actions,final,...trace,realImageSHA256:fixture.image.sha256,externalTeacherSourceUnchanged:true,
    nativeTransientSelectedFlagsObserved:true,noScoreEventGeometryKeyHandlerOverrides:true,
    qualification:'Native learner pointer/keyboard observations are separate from clearly labelled QA host resetTask/showSolutions public-contract buttons.'};
}
