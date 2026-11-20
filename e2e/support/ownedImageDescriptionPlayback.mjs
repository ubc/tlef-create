import assert from 'node:assert/strict';
import { expect, test } from '@playwright/test';
import { ownedDescriptionRecords, ownedDescriptionPlain, ownedDescriptionSha } from './ownedImageDescriptionFixtures.mjs';
export async function actualFrame(locator) {
  if (typeof locator.evaluate === 'function') return locator;
  const element=await locator.owner().elementHandle();assert.ok(element);const frame=await element.contentFrame();assert.ok(frame);return frame;
}
export async function assertNativeDescriptionDisplay(page, locator, fixture, { instanceIndex=0 }={}) {
  const frame=await actualFrame(locator), selector=fixture.type==='collage'?'.h5p-collage:has(> .h5p-collage-wrapper)':'.h5p-image-slider:has(> .h5p-image-slider-slides-holder)';
  const root=frame.locator(selector).nth(instanceIndex);await root.waitFor({state:'visible'});
  const initial=await frame.evaluate(({machine,index})=>{
    const queue=[...(window.H5P?.instances||[])],seen=new Set(),players=[];
    while(queue.length){const player=queue.shift();if(!player||seen.has(player))continue;seen.add(player);if(player.libraryInfo?.machineName===machine)players.push(player);
      if(typeof player.getInstances==='function')queue.push(...player.getInstances());if(typeof player.getQuestions==='function')queue.push(...player.getQuestions());if(Array.isArray(player.chapters))queue.push(...player.chapters.map(c=>c.instance));}
    const player=players[index];if(!player)return null;
    window.__ownedDescriptionsObserved={player,events:[],trusted:[]};
    player.on('xAPI',event=>window.__ownedDescriptionsObserved.events.push(JSON.parse(JSON.stringify(event.data.statement))));
    for(const type of ['keydown','mousedown','click'])document.addEventListener(type,event=>window.__ownedDescriptionsObserved.trusted.push({type,key:event.key,trusted:event.isTrusted}),true);
    return{library:player.libraryInfo.versionedName,hasScoreApi:typeof player.getScore==='function',hasMaxScoreApi:typeof player.getMaxScore==='function',hasRetryApi:typeof player.resetTask==='function'};
  },{machine:fixture.root,index:instanceIndex});
  assert.ok(initial,'ACTUAL_NATIVE_PLAYER_MISSING');assert.equal(initial.library,fixture.library);assert.equal(initial.hasScoreApi,false);assert.equal(initial.hasMaxScoreApi,false);assert.equal(initial.hasRetryApi,false);
  const expected=ownedDescriptionRecords(fixture.type,fixture.params),observations=[];
  const checkImage=async(index,currentOnly=false)=>{
    let image;
    if(fixture.type==='image-slider'&&currentOnly){
      // Native gotoSlide updates progress immediately, then applies the
      // current class/aria state in its own timer. Observe the exact teacher
      // ordinal holder becoming current before reading that holder's image.
      const holder=root.locator('.h5p-image-slide-holder.h5p-image-slide').nth(index);
      await expect(holder).toHaveClass(/(?:^|\s)h5p-image-slider-current(?:\s|$)/);
      await expect(holder).not.toHaveAttribute('aria-hidden','true');
      await expect(holder).toBeVisible();
      await expect(root.locator('.h5p-image-slide-holder.h5p-image-slide.h5p-image-slider-current')).toHaveCount(1);
      image=holder.locator('img');
    }else image=root.locator(fixture.type==='collage'?'img.h5p-collage-image':'.h5p-image-slide img').nth(index);
    await image.waitFor({state:currentOnly?'visible':'attached'});
    const state=await image.evaluate(async node=>{await node.decode();return{alt:node.getAttribute('alt'),title:node.getAttribute('title'),src:node.currentSrc,complete:node.complete,width:node.naturalWidth,height:node.naturalHeight};});
    const record=expected[index],alt=record.decorative||record.object.alt===undefined?'':ownedDescriptionPlain(fixture.type,record.object.alt),title=record.object.title===undefined?'':ownedDescriptionPlain(fixture.type,record.object.title);
    assert.equal(state.alt,alt,'ACTUAL_NATIVE_ALT_MEANING_CHANGED');assert.equal(state.title,title,'ACTUAL_NATIVE_HOVER_MEANING_CHANGED');assert.ok(state.complete&&state.width===record.file.width&&state.height===record.file.height);
    const response=await page.request.get(state.src);assert.ok(response.ok());const bytes=await response.body();assert.ok(bytes.equals(fixture.files.get(record.file.path)),'NATIVE_HTTP_IMAGE_BYTES_CHANGED');
    observations.push({index,alt:state.alt,title:state.title,sha256:ownedDescriptionSha(bytes),width:state.width,height:state.height});
  };
  for(let index=0;index<expected.length;index++)await checkImage(index);
  if(fixture.type==='image-slider'){
    await checkImage(0,true);
    for(let index=1;index<expected.length;index++){
      const next=root.locator('.h5p-image-slider-right-button [role="button"]');await next.click();
      await expect(root.locator('.h5p-image-slider-current-progress-element')).toHaveCount(1);
      await expect(root.locator('.h5p-image-slider-progress-element').nth(index)).toHaveClass(/h5p-image-slider-current-progress-element/);
      await checkImage(index,true);
      await expect(root.locator('.h5p-image-slider-sr-only')).toHaveText(expected[index].decorative?'':ownedDescriptionPlain(fixture.type,expected[index].object.alt||''));
    }
    // Both trusted keyboard navigation and progress controls; no gotoSlide call.
    const previous=root.locator('.h5p-image-slider-left-button [role="button"]');await previous.focus();await previous.press('Enter');
    await expect(root.locator('.h5p-image-slider-progress-element').nth(expected.length-2)).toHaveClass(/h5p-image-slider-current-progress-element/);
    const first=root.locator('.h5p-image-slider-progress-button').first();await first.focus();await first.press('Space');
    await expect(root.locator('.h5p-image-slider-progress-element').first()).toHaveClass(/h5p-image-slider-current-progress-element/);await checkImage(0,true);
  }
  const final=await frame.evaluate(()=>({events:window.__ownedDescriptionsObserved.events,trusted:window.__ownedDescriptionsObserved.trusted}));
  for(const statement of final.events)assert.ok(!statement.result?.score,'UNGRADED_RESOURCE_EMITTED_SCORE');
  if(fixture.type==='image-slider')assert.ok(final.trusted.some(e=>e.type==='keydown'&&e.trusted));
  const proof={type:fixture.type,initial,images:observations,...final,sourceParamsOrNativeEventsMutated:false,graded:false};
  await test.info().attach(`${fixture.type}-native-descriptions`,{body:Buffer.from(JSON.stringify(proof,null,2)),contentType:'application/json'});return proof;
}
export async function assertPreviewBoundary(page,kind){
  const iframe=page.locator(kind==='normal'?'iframe[title="H5P Quiz Preview"]':'iframe[title^="Preview "]');await iframe.scrollIntoViewIfNeeded();
  assert.ok(!/microphone|camera/u.test(await iframe.getAttribute('allow')||''));
  if(kind==='normal')await expect(iframe).toHaveAttribute('sandbox','allow-scripts');else assert.equal(await iframe.getAttribute('sandbox'),null);
}
