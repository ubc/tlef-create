import vm from 'node:vm';
import { jest } from '@jest/globals';
import { imageTextCompatibilityVersions, ownedImageDescriptionEditorSupportURLs, ownedImageDescriptionEditorSupportScript } from '../../services/ownedImageDescriptionEditorCompatibility.js';
const descriptors=()=>Object.fromEntries(Object.entries(imageTextCompatibilityVersions).map(([machineName,v])=>[machineName,{machineName,majorVersion:v[0],minorVersion:v[1],patchVersion:v[2]}]));
const libraries=d=>new Map(Object.entries(d).map(([name,v])=>[`${name} ${v.majorVersion}.${v.minorVersion}`,{descriptor:v}]));
test('inactive feature omits URL and returns harmless JavaScript, never aborts an unrelated model',()=>{const d=descriptors();expect(ownedImageDescriptionEditorSupportURLs(libraries(d),{enabled:false})).toEqual([]);const native=jest.fn(),ns={processSemanticsChunk:native,widgets:{}};vm.runInNewContext(ownedImageDescriptionEditorSupportScript(d,{enabled:false}),{window:{H5PEditor:ns}});expect(ns.processSemanticsChunk).toBe(native);});
test.each(Object.keys(imageTextCompatibilityVersions))('unqualified %s omits URL and script is a200-compatible noop',name=>{const d=descriptors();d[name].patchVersion++;expect(ownedImageDescriptionEditorSupportURLs(libraries(d),{enabled:true})).toEqual([]);expect(()=>vm.runInNewContext(ownedImageDescriptionEditorSupportScript(d,{enabled:true}),{window:{}})).not.toThrow();});
test('qualified wrapper delegates untouched fields/params for unrelated Image chain',()=>{
  function Text(){};function Library(){};function Form(){};const native=jest.fn(function(...args){return args;});const ns={Text,Library,Form,widgets:{text:Text},processSemanticsChunk:native,getParentLibrary:p=>p.currentLibrary};
  vm.runInNewContext(ownedImageDescriptionEditorSupportScript(descriptors(),{enabled:true}),{window:{H5PEditor:ns}});
  const fields=[{name:'alt',type:'text'},{name:'title',type:'text',optional:true}],params={alt:'Teacher raw',title:'Teacher raw hover'},parent={currentLibrary:'H5P.Image 1.1'};
  const result=ns.processSemanticsChunk(fields,params,'wrapper',parent,'H5P.Image');expect(result).toEqual([fields,params,'wrapper',parent,'H5P.Image']);expect(native).toHaveBeenCalledWith(fields,params,'wrapper',parent,'H5P.Image');expect(ns.Text).toBe(Text);expect(ns.widgets.text).toBe(Text);
});
