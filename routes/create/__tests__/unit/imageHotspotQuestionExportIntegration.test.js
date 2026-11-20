import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach,expect,jest,test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
const actualStore=await import('../../services/h5pMediaVersionService.js');let current;
jest.unstable_mockModule('../../services/h5pMediaVersionService.js',()=>({...actualStore,
  resolveMediaActivityVersion:(id,scope)=>current.privateStore.resolveMediaActivityVersion(id,scope)}));
const { imageHotspotQuestionStoreFixture,owner,quizId,clone }=await import('../fixtures/imageHotspotQuestionGenerationFixture.js');
const { buildNativeH5PDocument,createH5PPackage }=await import('../../services/h5pExportService.js');
const { renderNativeH5PPreview }=await import('../../services/h5pNativePreviewService.js');
const { renderMarkdownQuestion }=await import('../../services/markdownExportService.js');
const { createPDFExport }=await import('../../services/pdfExportService.js');
const fixtures=[],questionId='666666666666666666666666',sha=bytes=>createHash('sha256').update(bytes).digest('hex');
afterEach(async()=>{await Promise.all(fixtures.splice(0).map(f=>f.dispose()));current=undefined;});
async function fixture(format){
  const f=await imageHotspotQuestionStoreFixture();fixtures.push(f);current=f;
  const base=await f.pin(),version=await f.privateStore.createMediaActivityVersion({owner,quizId,templateVersionId:base.id,
    requestId:'export-source-task',title:'Source visual task',patches:[{slotId:base.slots[0].id,text:'Recall source energy & locate the original teacher target.'}]});
  const question={_id:questionId,type:'find-the-hotspot',questionText:'Use source facts while locating the original teacher target. 根据材料定位教师目标。',
    content:{nativeActivityVersionId:version.id},correctAnswer:'STALE_VISUAL_KEY',explanation:'Recall the selected source facts without changing the teacher visual target.'};
  const quiz={_id:quizId,createdBy:owner,name:'Source visual task',questions:[question],settings:{targetFormat:format},
    chapters:[{title:'Source chapter',questionIds:[questionId],containerType:'column'}]};
  return {...f,version,question,quiz};
}
function child(document){
  if(document.library==='H5P.ImageHotspotQuestion 1.8')return {params:document.parameters,metadata:document.metadata};
  const found=[];const visit=value=>{if(!value||typeof value!=='object')return;if(value.library==='H5P.ImageHotspotQuestion 1.8')found.push(value);
    for(const item of Object.values(value))visit(item);};visit(document.parameters);expect(found).toHaveLength(1);return found[0];
}
function assetClosure(zip){let count=0;
  for(const entry of zip.getEntries().filter(item=>!item.isDirectory&&item.entryName.endsWith('/library.json'))){
    const directory=path.posix.dirname(entry.entryName),descriptor=JSON.parse(entry.getData().toString('utf8'));
    for(const dep of [...(descriptor.preloadedDependencies||[]),...(descriptor.editorDependencies||[]),...(descriptor.dynamicDependencies||[])])
      expect(zip.getEntry(`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}/library.json`)).not.toBeNull();
    for(const asset of [...(descriptor.preloadedJs||[]),...(descriptor.preloadedCss||[])]){
      const filename=path.posix.normalize(`${directory}/${asset.path}`),bytes=zip.readFile(filename);expect(bytes?.length).toBeGreaterThan(0);count++;
      if(filename.endsWith('.css'))for(const match of bytes.toString('utf8').replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g)){
        if(/^(?:data:|https?:|#|\/\/)/i.test(match[1]))continue;
        expect(zip.getEntry(path.posix.normalize(path.posix.dirname(filename)+'/'+match[1].split(/[?#]/)[0]))).not.toBeNull();
      }
    }
  }return count;
}

test.each([['standalone','H5P.ImageHotspotQuestion 1.8'],['column','H5P.Column 1.18'],['interactive-book','H5P.InteractiveBook 1.11']])('real %s document/package preserves native visual key, exact PNG bytes/licenses and healthy dependency assets',async(format,library)=>{
  const f=await fixture(format),before=clone(f.version.parameters),document=await buildNativeH5PDocument(f.quiz);
  expect(document.library).toBe(library);const native=child(document),expected=clone(before),file=expected.imageHotspotQuestion.backgroundImageSettings;
  file.path=`media/${f.version.id}/${file.path}`;expect(native.params).toEqual(expected);
  for(const key of ['license','licenseVersion','authors','licenseExtras','changes'])expect(native.metadata[key]).toEqual(f.version.metadata[key]);
  expect(document.packaging.mediaAssets).toHaveLength(1);expect(document.packaging.mediaAssets[0].bytes).toEqual(f.teacherFiles.values().next().value);
  expect(JSON.stringify(native.params)).not.toMatch(/STALE_VISUAL_KEY|subContentId|H5P\.Image 1\.1/);
  const filename=path.join(f.storageRoot,`${format}.h5p`);await createH5PPackage(f.quiz,filename,{document});
  const zip=new AdmZip(await fs.readFile(filename)),manifest=JSON.parse(zip.readAsText('h5p.json'));
  expect(manifest.mainLibrary).toBe(library.split(' ')[0]);expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);
  expect(JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json'))).toMatchObject({majorVersion:1,minorVersion:8,patchVersion:22});
  for(const asset of document.packaging.mediaAssets)expect(sha(zip.readFile('content/'+asset.path))).toBe(sha(f.version.files.get(asset.sourcePath)));
  expect(assetClosure(zip)).toBeGreaterThan(20);expect(f.version.parameters).toEqual(before);
});

test('Question Set refuses the visual hotspot question before silently dropping it or inventing a supported wrapper',async()=>{
  const f=await fixture('question-set');await expect(buildNativeH5PDocument(f.quiz)).rejects.toMatchObject({code:'INCOMPATIBLE_H5P_CONTAINER',status:400});
});

test('native preview bridges only real root answered events and loads the actual hotspot runtime',async()=>{
  const f=await fixture('standalone'),document=await buildNativeH5PDocument(f.quiz),html=await renderNativeH5PPreview(document,{contentId:'find-hotspot-preview',xapiBridge:{questionId}});
  expect(html).toContain('H5P.ImageHotspotQuestion-1.8/image-hotspot-question.js');
  expect(html).toContain('"rootScoreOnly":true,"rootScoreVerb":"answered"');
  expect(html).toContain('rootId !== runnable.subContentId');expect(html).not.toContain('instance.getXAPIData');
});

test.each(['questions','answers','combined'])('%s Markdown uses honest scored activity notes without leaking a visual key/private version',async mode=>{
  const f=await fixture('standalone'),text=renderMarkdownQuestion(f.question,0,mode);
  expect(text).toContain('Find the Hotspot');expect(text).toContain('根据材料定位教师目标。');
  expect(text).not.toContain(f.version.id);expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|computedSettings|Teacher correct region|### Answer\n/);
  if(mode!=='questions'){expect(text).toContain('### Activity Notes');expect(text).toContain('0/1 or 1/1');expect(text).toContain('does not provide keyboard hotspot answering');expect(text).not.toContain('ungraded');}
});

test('actual bilingual combined PDF keeps the teacher task and honest runtime notes without private IDs or an invented written key',async()=>{
  const f=await fixture('standalone'),filename=path.join(f.storageRoot,'source-task.pdf');await createPDFExport(f.quiz,filename,'combined');
  const pdf=await getDocument({data:new Uint8Array(await fs.readFile(filename)),useSystemFonts:false}).promise;let text='';
  try{for(let page=1;page<=pdf.numPages;page++)text+=(await(await pdf.getPage(page)).getTextContent()).items.map(item=>item.str).join(' ');}finally{await pdf.destroy();}
  expect(text).toContain('根据材料定位教师目标。');expect(text).toContain('0/1 or 1/1');expect(text).toContain('Activity notes:');
  expect(text).not.toContain(f.version.id);expect(text).not.toMatch(/STALE_VISUAL_KEY|computedSettings|Answer:|ungraded|\u0000/);
});
