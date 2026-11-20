import { expect, test } from '@jest/globals';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { fileTypeFromBuffer } from 'file-type';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { convertImageSequencingToH5P } from '../../services/h5pTypeAdapters/imageSequencingAdapter.js';
import { ImageSequencingOwnedTemplatePolicy as policy, IMAGE_SEQUENCING_LIBRARY, imageSequencingPlainInstructions,
  imageSequencingValidationLibraries, imageSequencingNativeReviewContext } from '../../services/ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import { imageSequencingAuthoringStrategy as strategy } from '../../services/studioImageSequencingStrategy.js';
import { imageSequencingOwnedFixture } from '../fixtures/imageSequencingOwnedFixture.js';

const libraries=getStudioCatalog().libraries, clone=value=>structuredClone(value), Enforcer=EnforcerModule.default||EnforcerModule;
const enforcer=new Enforcer({}), validate=source=>policy.validateSource(source,libraries);
const reject=operation=>expect(operation).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
const slots=parameters=>policy.extractSlots(parameters,{idFactory:()=> 'opaque-teacher-sequence-task'});
const patch=(parameters,text)=>policy.mergeExactPatches(parameters,slots(parameters),[{slotId:slots(parameters)[0].id,text}]);
const field=name=>libraries.get(IMAGE_SEQUENCING_LIBRARY).semantics.find(f=>f.name===name);
const enforced=(value,semantics=field('taskDescription'))=>{const parent={[semantics.name]:value};enforcer.enforceTextSemantics(semantics,value,parent,['params',semantics.name]);return parent[semantics.name];};

test('registered owned-template lane pins exact1.1.0 while keeping source policy narrow',()=>{
  expect(policy).toMatchObject({library:'H5P.ImageSequencing 1.1',graded:true,version:'image-sequencing-owned-task-v1'});
  expect(getH5PTypeAdapter('image-sequencing')).toMatchObject({type:'image-sequencing',mainLibrary:'H5P.ImageSequencing 1.1',requiresNativeTemplate:true});
  expect(getStudioCatalog().types.find(type=>type.library===IMAGE_SEQUENCING_LIBRARY)).toMatchObject({version:'1.1.0',mode:'template',problems:[]});
});
test('real licensed flat PNG/WAV fixture validates unchanged, with no invented Image child IDs',async()=>{
  const fixture=imageSequencingOwnedFixture({multiAudio:true}), before=clone(fixture.source), result=validate(fixture.source);
  expect(result.parameters).toEqual(fixture.source.parameters);expect(result.metadata).toEqual(fixture.source.metadata);expect(fixture.source).toEqual(before);
  expect(result.kinds.size).toBe(5);expect([...result.kinds.values()].filter(kind=>kind==='image')).toHaveLength(3);
  expect([...result.kinds.values()].filter(kind=>kind==='audio')).toHaveLength(2);
  for(const[filename,bytes]of fixture.files){const detected=await fileTypeFromBuffer(bytes);expect(detected.mime.startsWith(filename.endsWith('.png')?'image/':'audio/')).toBe(true);}
  expect(JSON.stringify(result.parameters)).not.toMatch(/subContentId|H5P.Image 1.1/);
  expect(result.parameters.sequenceImages[0].audio[0].copyright).not.toEqual(result.parameters.sequenceImages[0].audio[1].copyright);
});
test.each([false,true])('all legal image-only/optional-audio states preserve absence and [] exactly: audio=%s',audio=>{
  const fixture=imageSequencingOwnedFixture({audio});const value=validate(fixture.source).parameters;
  expect(value).toEqual(fixture.source.parameters);
  if(audio){expect(value.sequenceImages[1].audio).toEqual([]);expect(Object.hasOwn(value.sequenceImages[2],'audio')).toBe(false);}
  else expect(value.sequenceImages.every(item=>!Object.hasOwn(item,'audio'))).toBe(true);
});
test.each([3,100])('image count%s uses source order without changing the fixed key',count=>{
  const fixture=imageSequencingOwnedFixture({audio:false,imageCount:count});expect(validate(fixture.source).parameters.sequenceImages).toEqual(fixture.source.parameters.sequenceImages);
});
test.each([0,1,2,101])('image count%s rejected before any media lookup',imageCount=>reject(()=>validate(imageSequencingOwnedFixture({imageCount}).source)));
test.each([false,true])('three native behaviour flags keep true/false exact: %s',enabled=>{
  const source=imageSequencingOwnedFixture({retry:enabled,solution:enabled,resume:enabled}).source;
  expect(validate(source).parameters.behaviour).toEqual({enableRetry:enabled,enableSolution:enabled,enableResume:enabled});
});
test('actual ContentMetadata optional undefined becomes absence, full title/author/license data stays exact',()=>{
  const fixture=imageSequencingOwnedFixture(), metadata=clone(fixture.source.metadata);fixture.source.metadata=new ContentMetadata(metadata);fixture.source.metadata.unused=undefined;
  const result=validate(fixture.source);expect(result.metadata).toMatchObject(metadata);expect(result.metadata).not.toHaveProperty('unused');
  delete fixture.source.metadata.extraTitle;expect(validate(fixture.source).metadata).not.toHaveProperty('extraTitle');
});
test.each(['Teacher & course','Teacher &quot;quote&quot; title','教师顺序活动'])('stable actual metadata title representation accepted: %s',title=>{
  const source=imageSequencingOwnedFixture().source;source.metadata.title=title;source.metadata.extraTitle=title;expect(validate(source).metadata).toEqual(source.metadata);
});
test.each(['Teacher "raw quote"','Teacher &amp; source','Teacher &amp;amp; source','&quot;'.repeat(43),'x'.repeat(256)])('unstable/over-package metadata title requires officialSave/reload/newpin %#',title=>{
  const source=imageSequencingOwnedFixture().source;source.metadata.title=title;source.metadata.extraTitle=title;reject(()=>validate(source));
});
test('package serialized title255 stays distinct from task/protected text visible limits',()=>{
  const source=imageSequencingOwnedFixture().source;source.metadata.title='&quot;'.repeat(42);source.metadata.extraTitle=source.metadata.title;
  expect(source.metadata.title.length).toBe(252);expect(validate(source).metadata.title).toBe(source.metadata.title);
  source.metadata.extraTitle='Different teacher alias';reject(()=>validate(source));
});
test.each(['Teacher "raw quote" &amp; 中文','&amp;'.repeat(1000),'&amp;quot; literal entity','Cafe\u0301'])('realSDK stable native plain spelling accepted %#',text=>{
  expect(enforced(text)).toBe(text);const source=imageSequencingOwnedFixture().source;source.parameters.taskDescription=text;
  source.parameters.sequenceImages[0].imageDescription=text;source.parameters.altTaskDescription=text;source.parameters.l10n.score=text;
  expect(validate(source).parameters).toEqual(source.parameters);
});
test.each(['&quot;encoded quote&quot;','&#34;numeric quote&#34;','&#65; numeric letter','&#10;decoded newline'])('unstable protected native spelling refused using realSDK %#',text=>{
  const source=imageSequencingOwnedFixture().source;source.parameters.l10n.score=text;
  if(!text.includes('&#10;'))expect(enforced(text)).not.toBe(text);
  reject(()=>validate(source));
});
test('historic protected captions/alt/l10n256+ and NFD preserve exactly; no arbitrary255/NFC normalization',()=>{
  const source=imageSequencingOwnedFixture().source, text='e\u0301'.repeat(300);
  source.parameters.sequenceImages[0].imageDescription=text;source.parameters.altTaskDescription=text;source.parameters.l10n.score=text;
  expect(enforced(text)).toBe(text);expect(validate(source).parameters).toEqual(source.parameters);
  source.parameters.l10n.score='x'.repeat(50000);expect(validate(source).parameters.l10n.score).toHaveLength(50000);
  source.parameters.l10n.score='x'.repeat(50001);reject(()=>validate(source));
});
test('mutable task accepts2000 visible characters even when serialized entities exceed2000;2001 rejected',()=>{
  const source=imageSequencingOwnedFixture().source;source.parameters.taskDescription='&amp;'.repeat(2000);
  expect(enforced(source.parameters.taskDescription)).toBe(source.parameters.taskDescription);expect(validate(source).parameters).toEqual(source.parameters);
  source.parameters.taskDescription='&amp;'.repeat(2001);reject(()=>validate(source));
  source.parameters.taskDescription='e\u0301'.repeat(1001);reject(()=>validate(source));
  source.parameters.taskDescription='\u0344'.repeat(1001);reject(()=>validate(source));
});
test.each(['line\nline','line\rline','line&#10;line',' leading','trailing ','<b>HTML</b>','\ud800','\u0000'])('source native plain unstable/invalid text refused %#',text=>{
  const source=imageSequencingOwnedFixture().source;source.parameters.taskDescription=text;reject(()=>validate(source));
  const other=imageSequencingOwnedFixture().source;other.parameters.sequenceImages[0].imageDescription=text;reject(()=>validate(other));
});
test('exact slot inventory is opaque; no-op preserves stored entity/NFD bytes; changed task escapes text nodes only',()=>{
  const source=imageSequencingOwnedFixture().source;source.parameters.taskDescription='Cafe\u0301 &amp; teacher task';
  const inventory=slots(source.parameters);expect(inventory).toEqual([{id:'opaque-teacher-sequence-task',kind:'description',path:['taskDescription'],
    text:'Cafe\u0301 & teacher task',maxLength:2000,label:'Image-ordering task instructions'}]);
  expect(patch(source.parameters,'Café & teacher task')).toEqual(source.parameters);
  const next=patch(source.parameters,'Recall "course" & teacher order; 2 < 3 and 5 > 4.');
  expect(next.taskDescription).toBe('Recall "course" &amp; teacher order; 2 &lt; 3 and 5 &gt; 4.');expect(enforced(next.taskDescription)).toBe(next.taskDescription);
  expect(policy.stripProtected(next)).toEqual(policy.stripProtected(source.parameters));
  expect(validate({...source,parameters:next}).parameters).toEqual(next);
});
test.each([value=>({...value,path:['sequenceImages',0,'imageDescription']}),value=>({...value,text:'Forged original'}),value=>({...value,kind:'caption'}),value=>({...value,maxLength:50000})])
('forged trusted slot cannot expand model authority %#',change=>{
  const source=imageSequencingOwnedFixture().source, inventory=slots(source.parameters);reject(()=>policy.mergeExactPatches(source.parameters,[change(inventory[0])],[{slotId:inventory[0].id,text:'New source task'}]));
});
test.each([[],[{slotId:'foreign',text:'New source task'}],[{slotId:'opaque-teacher-sequence-task',text:'New task',path:['sequenceImages']}],
  [{slotId:'opaque-teacher-sequence-task',text:'New task'},{slotId:'opaque-teacher-sequence-task',text:'Other task'}]].map(patches=>[patches]))
('missing/foreign/extra/path-bearing patches refused %#',patches=>{const source=imageSequencingOwnedFixture().source;reject(()=>policy.mergeExactPatches(source.parameters,slots(source.parameters),patches));});
test.each([
  source=>{source.library='H5P.ImageSequencing 1.2';},source=>{source.parameters.taskDescription=null;},source=>{source.parameters.params={};},
  source=>{source.parameters.sequenceImages[0].library='H5P.Image 1.1';},source=>{source.parameters.sequenceImages[0].subContentId='fake';},
  source=>{source.parameters.sequenceImages[0].image={};},source=>{source.parameters.sequenceImages[0].image.path='../outside.png';},
  source=>{source.parameters.sequenceImages[0].image.path='https://example.test/x.png';},source=>{source.parameters.sequenceImages[0].image.path='/absolute.png';},
  source=>{source.parameters.sequenceImages[0].image.width=0;},source=>{source.parameters.sequenceImages[0].image.height=Infinity;},source=>{source.parameters.sequenceImages[0].image.mime='image/svg+xml';},
  source=>{source.parameters.sequenceImages[0].image.unknown=true;},source=>{source.parameters.sequenceImages[0].audio=null;},
  source=>{source.parameters.sequenceImages[0].audio=[{path:'audios/x.webm',mime:'video/webm'}];},
  source=>{source.parameters.sequenceImages[0].audio[0].codecs={};},source=>{source.parameters.sequenceImages[0].audio[0].path='../content/123/audio.wav';},
  source=>{source.parameters.behaviour=true;},source=>{delete source.parameters.behaviour;},source=>{source.parameters.behaviour.enableRetry='false';},
  source=>{source.parameters.behaviour.unknown=true;},source=>{source.parameters.l10n.unknown='invented';},source=>{source.metadata=new Date();},
  source=>{source.parameters.sequenceImages.push(undefined);},source=>{source.parameters.l10n.score=()=>{};}
])('malformed/wronglibrary/nonlocal/unknown native source fails before materialization %#',change=>{const source=imageSequencingOwnedFixture().source;change(source);reject(()=>validate(source));});
test('inconsistent shared-path file metadata/kind refused; same exact image reuse is legal',()=>{
  const source=imageSequencingOwnedFixture().source;source.parameters.sequenceImages[1].image=clone(source.parameters.sequenceImages[0].image);expect(validate(source).kinds.size).toBe(3);
  source.parameters.sequenceImages[1].image.copyright.author='Conflicting author';reject(()=>validate(source));
});
test('exact installed patch/assets availability guard fails closed without mutating catalog',()=>{
  const source=imageSequencingOwnedFixture().source,map=new Map(libraries),entry=libraries.get(IMAGE_SEQUENCING_LIBRARY);
  map.set(IMAGE_SEQUENCING_LIBRARY,{...entry,descriptor:{...entry.descriptor,patchVersion:1}});reject(()=>policy.validateSource(source,map));
  map.delete('H5P.Audio 1.2');reject(()=>policy.validateSource(source,map));
  expect(libraries.get(IMAGE_SEQUENCING_LIBRARY).descriptor.patchVersion).toBe(0);
});
test('validation library hook is strict identity: native has no task max and generic already handles2000',()=>{
  const source=imageSequencingOwnedFixture().source,before=clone(libraries.get(IMAGE_SEQUENCING_LIBRARY).semantics);
  expect(imageSequencingValidationLibraries(source.parameters,libraries)).toBe(libraries);expect(field('taskDescription').maxLength).toBeUndefined();
  const media=collectTemplateMedia(source.library,source.parameters,libraries,'teacher'),input=clone(source.parameters);
  input.sequenceImages.forEach(item=>{if(Array.isArray(item.audio)&&!item.audio.length)delete item.audio;});input.taskDescription='&amp;'.repeat(2000);
  expect(normalizeStudioParameters(source.library,input,libraries,media).taskDescription).toBe(input.taskDescription);
  expect(libraries.get(IMAGE_SEQUENCING_LIBRARY).semantics).toEqual(before);
});
test('native original-task review context is exact type-specific and exposes no captions/audio/key',()=>{
  const source=imageSequencingOwnedFixture().source,context=imageSequencingNativeReviewContext({library:source.library,parameters:source.parameters});
  expect(context.trustedBaselineTaskInstructions.originalTeacherTask).toBe(source.parameters.taskDescription);
  expect(JSON.stringify(context)).not.toContain('imageDescription');expect(JSON.stringify(context)).not.toContain('audios/');
  expect(imageSequencingNativeReviewContext({library:'H5P.ImagePair 1.4',parameters:{}})).toEqual({});
});
test('actual native strategy hooks validate compact fields, use real semantics, restore protected[] and exact media path mapping',()=>{
  const source=imageSequencingOwnedFixture({multiAudio:true}).source,template={library:source.library,params:{params:source.parameters,metadata:source.metadata}};
  const media=collectTemplateMedia(source.library,source.parameters,libraries,'teacher-sequence');
  const contract=strategy.buildContract({library:source.library,libraries,template,templateParameters:source.parameters,trustedMedia:media});
  expect(contract).toMatchObject({outputRepresentation:'bounded-text-content',contractVersion:1,outputSchema:{name:'studio_image_sequencing_task_text'}});
  expect(JSON.stringify(contract.templatePromptData)).not.toMatch(/audios\/|images\/|imageDescription|copyright|enableRetry/);
  expect(contract.normalizationLibraries).toBe(libraries);
  const content={textPatches:[{slotId:'image-sequencing-task-description-slot',text:'Recall course facts while arranging the original teacher images.'}]};
  const prepared=strategy.prepareParameters({parameters:content,template,title:'New outer label'});expect(prepared.sequenceImages[1]).not.toHaveProperty('audio');
  const normalized=normalizeStudioParameters(source.library,prepared,libraries,media);
  const actual=strategy.postValidate({rawParameters:content,parameters:normalized,template,trustedMedia:media});
  const expected=patch(source.parameters,content.textPatches[0].text);
  for(const item of expected.sequenceImages)for(const file of[item.image,...(item.audio||[])])file.path='../content/teacher-sequence/'+file.path;
  expect(actual).toEqual(expected);expect(actual.sequenceImages[1].audio).toEqual([]);expect(actual.sequenceImages[2]).not.toHaveProperty('audio');
  expect(template.params.metadata).toEqual(source.metadata);
});
test('native no-template/wrongsource/protected-request checks precede model and adapter refuses forged params',()=>{
  expect(()=>strategy.buildContract({library:IMAGE_SEQUENCING_LIBRARY,libraries})).toThrow(expect.objectContaining({code:'H5P_AI_TEMPLATE_REQUIRED'}));
  const source=imageSequencingOwnedFixture().source;source.parameters.sequenceImages.reverse();const template={library:source.library,params:{params:source.parameters,metadata:source.metadata}};
  expect(()=>strategy.buildContract({library:source.library,libraries,template,templateParameters:source.parameters})).not.toThrow();
  expect(()=>strategy.validateRequest({instructions:'Change the image descriptions.'})).toThrow(expect.objectContaining({code:'H5P_AI_INPUT',status:400}));
  expect(()=>strategy.validateRequest({instructions:'Ask learners to arrange the existing teacher images in their original order.'})).not.toThrow();
  expect(()=>convertImageSequencingToH5P({type:'image-sequencing',content:{params:source.parameters}})).toThrow(expect.objectContaining({code:'H5P_MEDIA_NOT_MATERIALIZED'}));
});
