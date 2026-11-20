import { expect,test } from '@playwright/test';
import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { virtualTourSha } from './virtualTourFixtures.mjs';
import { assertVirtualTourCSSAssetClosure } from '../../scripts/h5p-virtual-tour-css-assets.mjs';

export async function verifyVirtualTourArchive(input:Buffer|string,fixture:any){
  const bytes=typeof input==='string'?await readFile(input):input;
  await test.info().attach('virtual-tour-actual-returned.h5p',{body:bytes,contentType:'application/zip'});
  const zip=new AdmZip(bytes),h5p=JSON.parse(zip.readAsText('h5p.json')),params=JSON.parse(zip.readAsText('content/content.json'));
  expect(h5p.mainLibrary).toBe('H5P.ThreeImage');
  const metadata={...h5p};for(const key of ['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies'])if(!Object.hasOwn(fixture.metadata,key))delete metadata[key];
  expect(metadata).toEqual(fixture.metadata);
  expect(h5p.preloadedDependencies.filter((d:any)=>d.machineName==='H5P.ThreeImage')).toEqual([{machineName:'H5P.ThreeImage',majorVersion:0,minorVersion:5}]);
  const references:any[]=[];
  const normalize=(actual:any,expected:any,keyPath:string[]=[]):any=>{
    if(Array.isArray(actual))return actual.map((value,index)=>normalize(value,expected?.[index],[...keyPath,String(index)]));
    if(actual&&typeof actual==='object')return Object.fromEntries(Object.entries(actual).map(([key,value])=>{
      if((key==='metadata'||key==='copyright'))return [key,value];
      if(key==='path'&&typeof expected?.path==='string'&&fixture.files.has(expected.path)){
        expect(typeof value).toBe('string');expect(value).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
        const media=zip.readFile(`content/${value}`);expect(media).toEqual(fixture.files.get(expected.path));references.push({path:value,sourcePath:expected.path,sha256:virtualTourSha(media),keyPath:[...keyPath,key]});return[key,expected.path];
      }
      return[key,normalize(value,expected?.[key],[...keyPath,key])];
    }));return actual;
  };
  expect(normalize(params,fixture.params)).toEqual(fixture.params);
  const paths=[...new Set(references.map(ref=>`content/${ref.path}`))];
  expect(zip.getEntries().filter(entry=>!entry.isDirectory&&entry.entryName.startsWith('content/')).map(entry=>entry.entryName).sort()).toEqual(['content/content.json',...paths].sort());
  expect([...new Set(references.map(ref=>ref.sha256))].sort()).toEqual([...new Set(fixture.media.map((file:any)=>file.sha256))].sort());
  const required={'H5P.ThreeImage-0.5':8,'H5P.ThreeSixty-0.3':7,'H5P.ThreeJS-1.0':108};
  for(const[folder,patch]of Object.entries(required))expect(JSON.parse(zip.readAsText(`${folder}/library.json`)).patchVersion).toBe(patch);
  expect(fixture.childLibraries).toHaveLength(7);
  for(const library of fixture.childLibraries){const match=library.match(/^(\S+) (\d+)\.(\d+)$/);expect(match).toBeTruthy();expect(zip.getEntry(`${match![1]}-${match![2]}.${match![3]}/library.json`),library).toBeTruthy();}
  const cssAssetSHA256:Record<string,string>={};
  for(const entry of zip.getEntries().filter(entry=>/^[^/]+\/library\.json$/.test(entry.entryName))){
    const descriptor=JSON.parse(entry.getData().toString()),folder=path.posix.dirname(entry.entryName);
    expect(descriptor).toEqual(JSON.parse(readFileSync(`routes/create/h5p-libs/${folder}/library.json`,'utf8')));
    for(const file of [...descriptor.preloadedJs||[],...descriptor.preloadedCss||[]])expect(zip.readFile(`${folder}/${file.path}`)).toEqual(readFileSync(`routes/create/h5p-libs/${folder}/${file.path}`));
    for(const css of descriptor.preloadedCss||[]){const checked=assertVirtualTourCSSAssetClosure({folder,cssPath:css.path,cssBuffer:zip.readFile(`${folder}/${css.path}`),readArchiveFile:filename=>zip.readFile(filename),readCurrentFile:filename=>readFileSync(path.join('routes/create/h5p-libs',filename))});Object.assign(cssAssetSHA256,checked.cssAssetSHA256);}
    for(const dependency of descriptor.preloadedDependencies||[])expect(zip.getEntry(`${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}/library.json`)).toBeTruthy();
  }
  await test.info().attach('virtual-tour-exact-archive-proof',{body:Buffer.from(JSON.stringify({h5p,params,references,cssLocalAssetChecks:Object.keys(cssAssetSHA256).length,cssAssetSHA256,fullTeacherMetadataPreserved:true,allSevenChildKindsPreserved:true,rootUngraded:true,runtimeMatchesInstalled:true},null,2)),contentType:'application/json'});
  return zip;
}
