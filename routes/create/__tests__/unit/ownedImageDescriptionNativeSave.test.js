import {test,expect} from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
import {ownedImageDescriptionFixture} from '../fixtures/ownedImageDescriptionFixture.js';
import {readStudioLibraries} from '../../services/h5pStudioCatalog.js';
import {createOwnedImageDescriptionPolicy,prepareOwnedImageDescriptionValidationParameters} from '../../services/ownedMediaPolicies/ownedImageDescriptionPolicy.js';
const require=createRequire(import.meta.url),H5P=require('@lumieducation/h5p-server'),DependencyGetter=require('@lumieducation/h5p-server/build/src/DependencyGetter.js').default;
const libraries=readStudioLibraries();
for(const type of ['collage','image-slider'])test(`${type} actual SDK whole Save preserves full attribution/rootaliases/childquotes/opaque paths and source bytes`,async()=>{
 const fixture=ownedImageDescriptionFixture(type,{hiddenExtra:true}),source=fixture.source;
 Object.assign(source.metadata,{title:'Teacher &quot;images&quot; & 中文',extraTitle:'Teacher &quot;images&quot; & 中文',license:'CC BY',licenseVersion:'4.0',authors:[{name:'Teacher 教师',role:'Author'}],source:'https://example.test/teacher',licenseExtras:'Keep teacher license notes',changes:[{date:'16-10-26 10:00:00',author:'Teacher',log:'Adapted teacher source'}],adaptation:'Teacher authored adaptation'});
 if(type==='image-slider')for(const slide of source.parameters.imageSlides){slide.metadata.title='Teacher "slide"';slide.params.image.metadata.title='Teacher "image"';slide.params.image.params.file.copyright={license:'CC BY',version:'4.0',author:'Teacher',title:'Teacher "copyright"',source:'https://example.test/image'};}
 const before=structuredClone(source),policy=createOwnedImageDescriptionPolicy(type);expect(policy.validateSource(source,libraries).parameters).toEqual(before.parameters);
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'owned-description-native-save-')),actor={id:'synthetic-text-owner',type:'local'};
 try{
  const storage=new H5P.fsImplementations.FileContentStorage(path.join(directory,'content')),libraryStorage=new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../../h5p-libs/',import.meta.url)));
  const config=new H5P.H5PConfig();config.sendUsageStatistics=false;
  const editor=new H5P.H5PEditor({load:async()=>undefined,save:async()=>{}},config,libraryStorage,storage,new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory,'temporary')),undefined,undefined,{permissionSystem:{checkForContent:async()=>true,checkForTemporaryFile:async()=>true,checkForGeneralAction:async()=>false}});
  const selected=type==='collage'?['H5P.Collage 0.3']:['H5P.ImageSlider 1.1','H5P.ImageSlide 1.1','H5P.Image 1.1'];
  const seeds=selected.map(name=>{const[machineName,version]=name.split(' '),[majorVersion,minorVersion]=version.split('.').map(Number);return{machineName,majorVersion,minorVersion};});
  const deps=await new DependencyGetter(libraryStorage).getDependentLibraries(seeds,{preloaded:true});
  const metadata={...structuredClone(source.metadata),mainLibrary:source.library.split(' ')[0],embedTypes:['iframe'],preloadedDependencies:deps};
  const id=await storage.addContent(metadata,structuredClone(source.parameters),actor);for(const[name,bytes]of fixture.files)await storage.addFile(id,name,Readable.from([bytes]),actor);
  const result=await editor.saveOrUpdateContentReturnMetaData(id,structuredClone(source.parameters),metadata,source.library,actor);
  expect(await storage.getParameters(result.id,actor)).toEqual(before.parameters);
  const saved=await storage.getMetadata(result.id,actor);for(const key of Object.keys(before.metadata))expect(saved[key]).toEqual(before.metadata[key]);
  for(const[name,bytes]of fixture.files){const chunks=[];for await(const chunk of await storage.getFileStream(result.id,name,actor))chunks.push(chunk);expect(Buffer.concat(chunks).equals(bytes)).toBe(true);}
  expect(source).toEqual(before);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
},60000);
test('protected hidden600 has no255 admission cap; hidden null is rejected before draft without mutation',()=>{
 const fixture=ownedImageDescriptionFixture('image-slider'),params=fixture.source.parameters,image=params.imageSlides[2].params.image.params;image.alt='h'.repeat(600);
 const before=structuredClone(params);expect(prepareOwnedImageDescriptionValidationParameters('image-slider',params,libraries)).toBeDefined();expect(params).toEqual(before);
 image.alt=null;const invalid=structuredClone(params);expect(()=>prepareOwnedImageDescriptionValidationParameters('image-slider',params,libraries)).toThrow(/hidden description/);expect(params).toEqual(invalid);
 delete image.alt;expect(prepareOwnedImageDescriptionValidationParameters('image-slider',params,libraries)).toBeDefined();expect(image).not.toHaveProperty('alt');
});
test('hidden Collage native optional image absence is retained by AI validation copy',()=>{
 const fixture=ownedImageDescriptionFixture('collage',{hiddenExtra:'blank'}),params=fixture.source.parameters,before=structuredClone(params);
 expect(createOwnedImageDescriptionPolicy('collage').validateSource(fixture.source,libraries).parameters).toEqual(before);expect(params.collage.clips.at(-1)).toEqual({});expect(params).toEqual(before);
});
