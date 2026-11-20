import assert from 'node:assert/strict';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { ownedImageDescriptionFixture, createOwnedImageDescriptionPackage } from './ownedImageDescriptionFixtures.mjs';
import { assertOwnedImageDescriptionArchive, assertOwnedImageDescriptionContainerArchive, assertStrictOwnedImageDescriptionPackage } from './ownedImageDescriptionAssertions.mjs';
import { assertNativeDescriptionDisplay, assertPreviewBoundary } from './ownedImageDescriptionPlayback.mjs';
import { memoryGameOwnedFixture, createOwnedMemoryPackage } from './memoryGameFixtures.mjs';
import { playOwnedMemoryGame } from './memoryGamePlayback';
import { renderMixedActivityPreview } from '../../routes/create/services/h5pNativePreviewService.js';
const api='http://localhost:8051/api/create';
export async function attachCurrentFixtureErrorsAndRequireNone(_request: APIRequestContext, info: any) {
  const receipt=JSON.parse(await readFile('test-results/e2e-isolation.json','utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/);expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  const directory=path.join(receipt.storageRoot,'uploads/e2e-fixture-errors');
  const files=await readdir(directory).catch(error=>{if(error.code!=='ENOENT')throw error;return[];});
  for(const name of files){expect(name).toMatch(/^completion-[a-f\d-]+\.json$/i);await info.attach('owned-descriptions-'+name,{body:await readFile(path.join(directory,name)),contentType:'application/json'});}
  expect(files,'No deterministic model/schema/context failure may be hidden by fallback.').toEqual([]);
}
export async function assertPinnedReferenceOwnership(page:Page,request:APIRequestContext,context:any,type:string){
  const versionId=context.question.content.nativeActivityVersionId;
  const wrongType=type==='collage'?'image-slider':'collage';
  const rejected=await request.post(`${api}/questions`,{data:{quizId:context.quizId,type:wrongType,difficulty:'easy',questionText:'Wrong type reference',content:{nativeActivityVersionId:versionId},correctAnswer:null}});
  expect(rejected.status()).toBe(404);expect(await rejected.json()).toMatchObject({success:false,error:{code:'H5P_MEDIA_TYPE'}});
  const folder=(await(await request.post(`${api}/folders`,{data:{name:'Owned description wrong learning object',quizCount:1}})).json()).data.folder;
  try{
    const cross=await request.post(`${api}/questions`,{data:{quizId:folder.quizzes[0]._id,type,difficulty:'easy',questionText:'Wrong learning object reference',content:{nativeActivityVersionId:versionId},correctAnswer:null}});expect(cross.status()).toBe(404);
  }finally{await request.delete(`${api}/folders/${folder._id}`);}
  const anonymous=await page.context().browser()!.newContext({storageState:{cookies:[],origins:[]}});
  try{expect(await anonymous.cookies()).toEqual([]);const denied=await anonymous.request.get(`${api}/quizzes/${context.quizId}/media-activities/${versionId}`);expect(denied.status()).toBe(401);expect(await denied.json()).toMatchObject({success:false,error:{code:'AUTH_ERROR'}});}finally{await anonymous.close();}
}
async function exportQuiz(request:APIRequestContext,quizId:string){const response=await request.post(`${api}/export/h5p/${quizId}`);expect(response.ok(),await response.text()).toBeTruthy();const download=await request.get(`${api}/export/${(await response.json()).data.exportId}/download`);expect(download.ok()).toBeTruthy();return download.body();}
async function importAndAdd(request:APIRequestContext,quizId:string,fixture:any,ids:string[]){
  const source=await request.post(`${api}/h5p-editor/contents/import`,{multipart:{file:{name:`teacher-${fixture.type}.h5p`,mimeType:'application/zip',buffer:await createOwnedImageDescriptionPackage(fixture)}}});expect(source.ok(),await source.text()).toBeTruthy();
  const id=String((await source.json()).data.content.contentId);ids.push(id);
  const pin=await request.post(`${api}/quizzes/${quizId}/media-templates/pin`,{data:{contentId:id,type:fixture.type,requestId:randomUUID()}});expect(pin.ok(),await pin.text()).toBeTruthy();
  const added=await request.post(`${api}/questions`,{data:{quizId,type:fixture.type,difficulty:'easy',questionText:'Read the teacher relationship descriptions.',content:{nativeActivityVersionId:(await pin.json()).data.template.id},correctAnswer:null,explanation:''}});expect(added.ok(),await added.text()).toBeTruthy();return(await added.json()).data.question;
}
async function mixedObservation(page:Page,request:APIRequestContext,items:any[],fixtures:any[],memory:any){
  const endpoint=`http://localhost:8092/e2e-owned-description-score-${randomUUID()}`,posted:any[]=[];
  const html=renderMixedActivityPreview({title:'Owned image descriptions Mixed observation',items,scoreEndpoint:endpoint}),sockets=new Set<any>();
  const server=createServer((req,res)=>{if(req.url!=='/mixed'){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':'sandbox allow-scripts'});res.end(html);});
  server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  await page.route(endpoint,async route=>{if(route.request().method()==='POST')posted.push(route.request().postDataJSON());await route.fulfill({status:route.request().method()==='OPTIONS'?204:200,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'},body:route.request().method()==='OPTIONS'?'':'{}'});});
  try{
    await page.goto(`http://127.0.0.1:${(server.address()as any).port}/mixed`);expect(await page.evaluate(()=>window.origin)).toBe('null');
    for(let index=0;index<fixtures.length;index++){await page.locator('iframe').nth(index).scrollIntoViewIfNeeded();await assertNativeDescriptionDisplay(page,page.frameLocator('iframe').nth(index),fixtures[index]);}
    expect(posted).toEqual([]);await page.locator('iframe').nth(2).scrollIntoViewIfNeeded();await playOwnedMemoryGame(page,page.frameLocator('iframe').nth(2),request,memory);
    await expect.poll(()=>posted.length).toBeGreaterThan(0);posted.forEach(body=>expect(body).toEqual({score:1,maxScore:1}));
    await test.info().attach('owned-descriptions-mixed-real-denominator',{body:Buffer.from(JSON.stringify({scored:items.map(i=>i.scored),posted,actualSignedURLs:true,nativeEventsOrScoresOverridden:false,syntheticObservationEndpoint:true,externalCanvasLaunchOrGradePassback:false})),contentType:'application/json'});
  }finally{await page.unroute(endpoint);await new Promise<void>(resolve=>{server.close(()=>resolve());for(const socket of sockets)socket.destroy();});assert.equal(server.listening,false);}
}
export async function runFourContainerProfilesWithMemory(page:Page,request:APIRequestContext,item:any,options:any){
  for(const format of options.formats){
    const created=await request.post(`${api}/folders`,{data:{name:`Teacher ${item.type} ${format} closure`,quizCount:1}});expect(created.ok()).toBeTruthy();
    const folder=(await created.json()).data.folder,quizId=folder.quizzes[0]._id,ids:string[]=[],errors:string[]=[];
    const fixtures=[ownedImageDescriptionFixture({type:item.type,variant:'alpha'})];if(format!=='standalone')fixtures.push(ownedImageDescriptionFixture({type:item.type,variant:'beta'}));
    const onError=(error:Error)=>errors.push(error.message);page.on('pageerror',onError);
    try{
      const questions=[];for(const fixture of fixtures)questions.push(await importAndAdd(request,quizId,fixture,ids));
      const configured=await request.put(`${api}/quizzes/${quizId}`,{data:{containerMode:['mixed-activity','standalone'].includes(format)?'column':format,settings:{deliveryTarget:format==='mixed-activity'?'canvas-lti':'h5p-package',targetFormat:format},...(format==='interactive-book'?{chapters:fixtures.map((f,i)=>({title:f.title,containerType:'column',questionIds:[questions[i]._id]}))}:{})}});expect(configured.ok(),await configured.text()).toBeTruthy();
      // Mixed is a CREATE runtime. Its ordinary H5P export is the existing
      // Column envelope, not an invented official Mixed H5P library. Export
      // before adding the old Memory companion so full resource closure stays
      // independent of legacy Memory's metadata/encoding contract.
      const bytes=await exportQuiz(request,quizId);await test.info().attach(`${item.type}-${format}-actual-export.h5p`,{body:bytes,contentType:'application/zip'});
      if(format==='standalone')assertOwnedImageDescriptionArchive(bytes,fixtures[0],{dependencyProfile:'normal-standalone'});else assertOwnedImageDescriptionContainerArchive(bytes,fixtures,format==='interactive-book'?'H5P.InteractiveBook':'H5P.Column');
      await assertStrictOwnedImageDescriptionPackage(bytes);
      const memory=memoryGameOwnedFixture('alpha');
      if(format==='mixed-activity'){
        const imported=await request.post(`${api}/h5p-editor/contents/import`,{multipart:{file:{name:'teacher-memory.h5p',mimeType:'application/zip',buffer:await createOwnedMemoryPackage(memory)}}});expect(imported.ok()).toBeTruthy();const id=String((await imported.json()).data.content.contentId);ids.push(id);
        const pin=await request.post(`${api}/quizzes/${quizId}/media-templates/pin`,{data:{contentId:id,requestId:randomUUID()}});expect(pin.ok()).toBeTruthy();
        const added=await request.post(`${api}/questions`,{data:{quizId,type:'memory-game',difficulty:'easy',questionText:'Match teacher pairs.',content:{nativeActivityVersionId:(await pin.json()).data.template.id},correctAnswer:null}});expect(added.ok()).toBeTruthy();
      }
      await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`);await assertPreviewBoundary(page,'normal');const shell=page.frameLocator('iframe[title="H5P Quiz Preview"]');
      if(format==='mixed-activity'){
        await expect(shell.locator('iframe')).toHaveCount(3);
        for(let i=0;i<2;i++){await shell.locator('iframe').nth(i).scrollIntoViewIfNeeded();await expect(shell.locator('iframe').nth(i)).toHaveAttribute('data-scored','false');await assertNativeDescriptionDisplay(page,shell.frameLocator('iframe').nth(i),fixtures[i]);}
        await expect(shell.locator('iframe').nth(2)).toHaveAttribute('data-scored','true');
        const items=await shell.locator('iframe').evaluateAll(nodes=>nodes.map(node=>({title:(node as HTMLIFrameElement).title,url:new URL((node as HTMLIFrameElement).getAttribute('data-src')!,location.href).href,scored:(node as HTMLIFrameElement).dataset.scored==='true'})));
        items.forEach(value=>{const url=new URL(value.url);expect(url.pathname).toContain(`/h5p-preview/quiz/${quizId}/render-item/`);expect(url.searchParams.get('token')).toBeTruthy();});await mixedObservation(page,request,items,fixtures,memory);
      }else{
        if(format==='interactive-book'){const start=shell.getByRole('button',{name:/Start/});if(await start.isVisible())await start.click();}
        for(let i=0;i<fixtures.length;i++){if(format==='interactive-book'&&i)await shell.getByRole('button',{name:'Next page',exact:true}).first().click();await assertNativeDescriptionDisplay(page,shell,fixtures[i],{instanceIndex:i});}
      }
      const rejected=await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`);expect(rejected.status()).toBe(400);expect(errors).toEqual([]);
    }finally{page.off('pageerror',onError);await test.info().attach(`${item.type}-${format}-diagnostics`,{body:Buffer.from(JSON.stringify({format,errors})),contentType:'application/json'});for(const id of ids)await request.delete(`${api}/h5p-editor/contents/${id}`).catch(()=>{});await request.delete(`${api}/folders/${folder._id}`).catch(()=>{});}
  }
}
