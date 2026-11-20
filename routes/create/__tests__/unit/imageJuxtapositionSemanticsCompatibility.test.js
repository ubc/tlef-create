import { expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters, validateStudioMediaTemplate } from '../../services/h5pStudioSemantics.js';
import { imageJuxtapositionValidationLibraries } from '../../services/imageJuxtapositionSemanticsCompatibility.js';
import { ImageJuxtapositionOwnedTemplatePolicy, imageJuxtapositionValidationLibraries as reExport }
  from '../../services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { imageJuxtapositionOwnedFixture } from '../../../../e2e/support/imageJuxtapositionFixtures.mjs';
const catalog=getStudioCatalog(),library='H5P.ImageJuxtaposition 1.5';
const fixture=()=>imageJuxtapositionOwnedFixture(),clone=value=>structuredClone(value);
const dummy=map=>map.get(library).semantics.find(field=>field.name==='a11y').fields.find(field=>field.name==='Dummy');

test('local exact1.5.4 None-field compatibility re-exports same pure function without changing installed semantics/parameters',()=>{
  const source=fixture(),before=clone(source.params),semantics=clone(catalog.libraries.get(library).semantics);
  const local=imageJuxtapositionValidationLibraries(source.params,catalog.libraries);
  expect(reExport).toBe(imageJuxtapositionValidationLibraries);expect(local).not.toBe(catalog.libraries);
  expect(dummy(local)).toMatchObject({name:'Dummy',type:'text',widget:'none',optional:true});expect(dummy(catalog.libraries)).not.toHaveProperty('optional');
  expect(catalog.libraries.get(library).semantics).toEqual(semantics);expect(source.params).toEqual(before);
  expect(local.get('H5P.Image 1.1')).toBe(catalog.libraries.get('H5P.Image 1.1'));
});
test('generic normalizer remains strict; ordinary editor validation and owned-source path now share narrow absence compatibility',()=>{
  const source=fixture(),before=clone(source.params),media=collectTemplateMedia(library,source.params,catalog.libraries,'owned-source');
  expect(()=>normalizeStudioParameters(library,source.params,catalog.libraries,media)).toThrow('params.a11y.Dummy');
  expect(validateStudioMediaTemplate(library,source.params,catalog)).toBe(source.params);
  expect(ImageJuxtapositionOwnedTemplatePolicy.validateSource({library,parameters:source.params,metadata:source.metadata},catalog.libraries).parameters).toEqual(before);
  expect(source.params).toEqual(before);expect(source.params.a11y).not.toHaveProperty('Dummy');
  expect(source.params.behavior.startingPosition).toBe(0);
  expect(()=>normalizeStudioParameters(library,source.params,catalog.libraries,media)).toThrow('params.a11y.Dummy');
});
test.each(['populated','missing a11y'])('preserves %s source presence instead of writing invented invisible text',kind=>{
  const source=fixture();if(kind==='populated')source.params.a11y.Dummy='Teacher stored hidden value & original symbols';else delete source.params.a11y;
  const before=clone(source.params),local=imageJuxtapositionValidationLibraries(source.params,catalog.libraries);
  if(kind==='populated')expect(local).toBe(catalog.libraries);
  expect(validateStudioMediaTemplate(library,source.params,catalog)).toBe(source.params);expect(source.params).toEqual(before);
  if(kind==='missing a11y')expect(source.params).not.toHaveProperty('a11y');
});
test.each([undefined,null,1,true,{},[], '', '<script>unsafe()</script>'])('present invalid Dummy %j retains native validation rejection',value=>{
  const source=fixture();source.params.a11y.Dummy=value;
  expect(imageJuxtapositionValidationLibraries(source.params,catalog.libraries)).toBe(catalog.libraries);
  expect(()=>validateStudioMediaTemplate(library,source.params,catalog)).toThrow();
});
test.each(['patch','major','minor','machine','widget','type','name','missing entry'])('compatibility refuses nonexact %s descriptor/semantics',kind=>{
  const source=fixture(),map=new Map(catalog.libraries),entry=clone({...catalog.libraries.get(library),descriptor:catalog.libraries.get(library).descriptor});
  if(kind==='patch')entry.descriptor.patchVersion=5;
  if(kind==='major')entry.descriptor.majorVersion=2;
  if(kind==='minor')entry.descriptor.minorVersion=6;
  if(kind==='machine')entry.descriptor.machineName='H5P.Other';
  const field=entry.semantics.find(field=>field.name==='a11y').fields.find(field=>field.name==='Dummy');
  if(kind==='widget')field.widget='text';if(kind==='type')field.type='number';if(kind==='name')field.name='OtherRequired';
  if(kind==='missing entry')map.delete(library);else map.set(library,entry);
  expect(imageJuxtapositionValidationLibraries(source.params,map)).toBe(map);
});
test.each(['missing image','wrong child','unsafe start','bad orientation'])('absence compatibility does not excuse %s native errors',kind=>{
  const source=fixture();if(kind==='missing image')delete source.params.imageAfter;
  if(kind==='wrong child')source.params.imageBefore.imageBefore.library='H5P.Text 1.1';
  if(kind==='unsafe start')source.params.behavior.startingPosition=101;
  if(kind==='bad orientation')source.params.behavior.sliderOrientation='invented';
  expect(()=>validateStudioMediaTemplate(library,source.params,catalog)).toThrow();
});
test('different library sharing Dummy name remains strict and does not receive Juxtaposition exception',()=>{
  const source=fixture(),other='H5P.Unrelated 1.5',map=new Map(catalog.libraries),entry=catalog.libraries.get(library);
  map.set(other,{...entry,library:other,descriptor:{...entry.descriptor,machineName:'H5P.Unrelated'}});
  const local={libraries:map,types:[{machineName:'H5P.Unrelated',category:'Media activities'}]};
  expect(()=>validateStudioMediaTemplate(other,source.params,local)).toThrow('params.a11y.Dummy');
});
