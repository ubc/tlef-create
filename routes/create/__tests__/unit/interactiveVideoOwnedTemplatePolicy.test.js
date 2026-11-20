import { expect, test } from '@jest/globals';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { readStudioLibraries } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters, collectTemplateMedia } from '../../services/h5pStudioSemantics.js';
import { InteractiveVideoOwnedTemplatePolicy as policy, INTERACTIVE_VIDEO_LIBRARY as library,
  interactiveVideoNativeReviewContext, interactiveVideoValidationLibraries, prepareInteractiveVideoValidationParameters,
  interactiveVideoMarkupIdentity } from '../../services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { interactiveVideoWrittenContext, interactiveVideoPlainText } from '../../services/interactiveVideoActivityContracts.js';
import { interactiveVideoAuthoringStrategy as strategy } from '../../services/studioInteractiveVideoStrategy.js';
import { convertInteractiveVideoToH5P } from '../../services/h5pTypeAdapters/interactiveVideoAdapter.js';
import { interactiveVideoPackageFixture } from '../fixtures/interactiveVideoPackageFixture.js';

const libraries=readStudioLibraries(),clone=structuredClone;
const make=profile=>{const f=interactiveVideoPackageFixture({profile});return{...f,source:{library:f.library,parameters:f.parameters,metadata:f.metadata}};};
const validate=f=>policy.validateSource(f.source,libraries);
const slots=p=>{let n=0;return policy.extractSlots(p,{idFactory:()=>`timed-text-${++n}`});};
const noOp=p=>{const ss=slots(p);return policy.mergeExactPatches(p,ss,ss.map(s=>({slotId:s.id,text:s.text})));};
const items=p=>p.interactiveVideo.assets.interactions;
const reject=work=>expect(work).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
const Enforcer=EnforcerModule.default||EnforcerModule,enforcer=new Enforcer({getSemantics:async name=>libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics});

test.each(['graded','text-only','all-actions'])('all actual native%s source values/metadata/media survive source validation and no-op',profile=>{
  const f=make(profile),before=clone(f.source),catalog=JSON.stringify(libraries.get(library)),out=validate(f);
  expect(out.parameters).toEqual(before.parameters);expect(out.metadata).toEqual(before.metadata);expect(f.source).toEqual(before);expect(noOp(out.parameters)).toEqual(before.parameters);
  expect(new Set(out.kinds.values())).toEqual(new Set(['video','image','text-track']));expect(out.kinds.size).toBe(4);
  expect(new Set(collectTemplateMedia(library,before.parameters,libraries,'source').keys())).toEqual(new Set(out.kinds.keys()));
  expect(JSON.stringify(libraries.get(library))).toBe(catalog);expect(slots(out.parameters)).toHaveLength(2);
});
test.each(['graded','text-only','all-actions'])('actual raw SDK JSON roundtrip preserves every%s task/key/timing/UUID/metadata',async profile=>{
  const f=make(profile),raw=clone(f.parameters);await enforcer.enforceSemanticStructure(raw,{machineName:'H5P.InteractiveVideo',majorVersion:1,minorVersion:28});
  // ContentScanner has a nonserialized Array.answer expando; storage is JSON.
  expect(JSON.parse(JSON.stringify(raw))).toEqual(f.parameters);
});
test('all18 actions remain exact and only the two existing Text bodies are mutable',()=>{
  const f=make('all-actions'),ss=slots(f.parameters),before=clone(f.parameters),patches=ss.map(s=>({slotId:s.id,text:'Recall "safety" & 2 < 3.\n第二行 &amp; literal'})),out=policy.mergeExactPatches(f.parameters,ss,patches);
  expect(new Set(items(out).map(i=>i.action.library)).size).toBe(18);expect(items(out)).toHaveLength(19);
  expect(items(out)[0].action.params.text).toBe('<p>Recall "safety" &amp; 2 &lt; 3.<br />第二行 &amp;amp; literal</p>');
  expect(policy.stripProtected(out)).toEqual(policy.stripProtected(before));expect(f.parameters).toEqual(before);
  expect(policy.extractSlots(out).map(s=>s.text)).toEqual(Array(2).fill(patches[0].text));
});
test('source-native grading is never a model/content flag and an unmaterialized client object cannot convert',()=>{
  expect(policy.scoringMode).toBe('source-native');expect(policy).not.toHaveProperty('graded');
  expect(()=>convertInteractiveVideoToH5P({type:'interactive-video',content:{nativeActivityVersionId:'a'.repeat(24)}})).toThrow();
  const f=make('text-only');f.parameters.graded=true;reject(()=>validate(f));
});
test('inactive exact native main Summary default needs only a detached validation allowance',()=>{
  const f=make('graded'),before=clone(f.parameters),entry=libraries.get(library),semantics=JSON.stringify(entry.semantics),map=interactiveVideoValidationLibraries(f.parameters,libraries),prepared=prepareInteractiveVideoValidationParameters(f.parameters,libraries);
  expect(map).not.toBe(libraries);expect(map.get(library)).not.toBe(entry);expect(map.get('H5P.Text 1.1')).toBe(libraries.get('H5P.Text 1.1'));
  expect(prepared.interactiveVideo).not.toHaveProperty('summary');expect(()=>normalizeStudioParameters(library,prepared,map,collectTemplateMedia(library,f.parameters,libraries,'source'))).not.toThrow();
  expect(f.parameters).toEqual(before);expect(JSON.stringify(entry.semantics)).toBe(semantics);
});
test('native-accepted absent goto stays absent while supplied invalid navigation values still reject',()=>{
  const f=make('graded'),before=clone(f.parameters),original=JSON.stringify(libraries.get(library).semantics);
  expect(items(before).every(item=>!Object.hasOwn(item,'goto'))).toBe(true);expect(validate(f).parameters).toEqual(before);expect(noOp(before)).toEqual(before);
  for(const goto of [{visualize:'false'},{type:'invented',visualize:false},{type:'time',time:'1',visualize:false}]){const bad=make('graded');items(bad.parameters)[0].goto=goto;reject(()=>validate(bad));}
  expect(JSON.stringify(libraries.get(library).semantics)).toBe(original);
});
test('active authored main Summary and exact title/alias remain protected and do not use the blank exception',()=>{
  const f=make('all-actions'),summary=clone(items(f.parameters).find(i=>i.action.library==='H5P.Summary 1.10').action);summary.subContentId='19000000-0000-4000-8000-000000001999';f.parameters.interactiveVideo.summary={task:summary,displayAt:0.2};for(const item of items(f.parameters))item.goto={visualize:false};
  expect(interactiveVideoValidationLibraries(f.parameters,libraries)).toBe(libraries);expect(validate(f).parameters).toEqual(f.parameters);expect(noOp(f.parameters)).toEqual(f.parameters);
  expect(JSON.stringify(interactiveVideoWrittenContext(f.parameters))).toContain('originalMainSummary');
});
test.each([s=>s.library='H5P.InteractiveVideo 1.27',s=>s.parameters.extra={},s=>items(s.parameters)[0].unknown=true,s=>items(s.parameters)[0].action.params.unknown='invented',s=>items(s.parameters)[0].duration.from=-1,s=>items(s.parameters)[0].duration.to=0,s=>items(s.parameters)[0].x=NaN,s=>items(s.parameters)[0].action.library='H5P.AdvancedText 1.1',s=>s.parameters.interactiveVideo.video.files=[],s=>s.parameters.interactiveVideo.video.files[0].path='https://example.org/video.mp4',s=>s.parameters.interactiveVideo.video.files[0].path='../escape.mp4',s=>s.parameters.interactiveVideo.video.textTracks.videoTrack[0].track.path='/external.vtt'])('native identity/structure/media before external lookups%#',mutate=>{
  const f=make('graded');mutate(f.source);reject(()=>validate(f));
});
test.each([s=>delete items(s.parameters)[0].action.subContentId,s=>items(s.parameters)[0].action.subContentId='not-a-uuid',s=>items(s.parameters)[1].action.subContentId=items(s.parameters)[0].action.subContentId])('missing malformed or duplicate selected child IDs fail closed%#',mutate=>{
  const f=make('graded');mutate(f.source);reject(()=>validate(f));
});
test.each([undefined,null,'',[]])('native DragQuestion missing/nonobject feedback group%s gives recoverable refusal',value=>{
  const f=make('all-actions'),zone=items(f.parameters).find(i=>i.action.library==='H5P.DragQuestion 1.15').action.params.question.task.dropZones[0];if(value===undefined)delete zone.tipsAndFeedback;else zone.tipsAndFeedback=value;
  expect(()=>validate(f)).toThrow(/official editor, Save\/reload/u);
});
test('exact source descriptor and Text patch pins refuse altered versions without modifying catalog',()=>{
  const f=make('graded');for(const key of [library,'H5P.Text 1.1']){const altered=new Map(libraries),entry=libraries.get(key);altered.set(key,{...entry,descriptor:{...entry.descriptor,patchVersion:entry.descriptor.patchVersion+1}});reject(()=>policy.validateSource(f.source,altered));}
});
test('historic long native Text survives exact no-op while only replacements have the2000 bound',()=>{
  const f=make('text-only');items(f.parameters)[0].action.params.text='<p>'+'Teacher '.repeat(400)+'</p>';expect(validate(f).parameters).toEqual(f.parameters);expect(noOp(f.parameters)).toEqual(f.parameters);
  const ss=slots(f.parameters);reject(()=>policy.mergeExactPatches(f.parameters,ss,ss.map(s=>({slotId:s.id,text:'x'.repeat(2001)}))));
});
test('required existing Text never becomes an invented slot for missing/blank/HTML-only content',()=>{
  for(const value of [undefined,'',' ','<p><br /></p>']){const f=make('text-only');if(value===undefined)delete items(f.parameters)[0].action.params.text;else items(f.parameters)[0].action.params.text=value;reject(()=>validate(f));}
  const f=make('text-only');f.parameters.interactiveVideo.assets.interactions=[];reject(()=>validate(f));
});
test('raw teacher links/styles/tables and all block separators use actual SDK markup rules, not generic HTML stripping',async()=>{
  const f=make('text-only'),value='<h2>Teacher heading</h2><ul><li>Inspect</li><li>Report</li></ul><pre> A\n B </pre><p><a href="https://example.org/teacher?q=one&amp;x=2">Teacher source</a></p>';
  items(f.parameters)[0].action.params.text=value;expect(validate(f).parameters).toEqual(f.parameters);expect(noOp(f.parameters)).toEqual(f.parameters);
  const raw=clone(f.parameters);await enforcer.enforceSemanticStructure(raw,{machineName:'H5P.InteractiveVideo',majorVersion:1,minorVersion:28});expect(interactiveVideoMarkupIdentity(items(raw)[0].action.params.text)).toEqual(interactiveVideoMarkupIdentity(value));
  expect(interactiveVideoPlainText(value)).toContain('Inspect\nReport');
});
test('unsafe or native-discarded HTML and unstable protected plain Text require official recovery',()=>{
  for(const value of ['<p onclick="alert(1)">Teacher</p>','<script>Teacher</script>']){const f=make('text-only');items(f.parameters)[0].action.params.text=value;reject(()=>validate(f));}
  const f=make('graded');f.parameters.interactiveVideo.video.startScreenOptions.title='&quot;unstable&quot;';reject(()=>validate(f));
});
test('opaque metadata/copyright paths never become media references or get rewritten during native preparation',()=>{
  const f=make('graded'),filename=f.parameters.interactiveVideo.video.files[0].path;
  f.metadata.opaque={path:filename,mime:'video/mp4'};items(f.parameters)[0].action.metadata.opaque={path:filename};
  for(const source of f.parameters.interactiveVideo.video.files)source.copyright.opaque={path:filename};
  expect(validate(f).kinds.size).toBe(4);const before=clone(f.parameters),template={library,params:{params:f.parameters,metadata:f.metadata}},contract=strategy.buildContract({library,libraries,template,templateParameters:f.parameters}),rawParameters={textPatches:contract.templatePromptData.textSlots.map(s=>({slotId:s.slotId,text:'Revised written safety reading.'}))};
  const mapped=strategy.postValidate({rawParameters,template,trustedMedia:new Map([[filename,{path:'../content/teacher/'+filename}]])});
  expect(mapped.interactiveVideo.video.files[0].path).toBe('../content/teacher/'+filename);expect(items(mapped)[0].action.metadata.opaque.path).toBe(filename);expect(mapped.interactiveVideo.video.files[0].copyright.opaque.path).toBe(filename);expect(f.parameters).toEqual(before);
});
test('full root metadata/alias presence and package title bounds are native-stable',()=>{
  for(const title of ['Teacher &quot;title&quot;','Teacher & title','中文标题']){const f=make('graded');f.source.metadata.title=title;f.source.metadata.extraTitle=title;expect(validate(f).metadata).toEqual(f.source.metadata);}
  const absent=make('graded');delete absent.metadata.extraTitle;expect(validate(absent).metadata).not.toHaveProperty('extraTitle');
  for(const title of ['Teacher "raw"','&amp;title','&quot;'.repeat(43),'x'.repeat(256)]){const f=make('graded');f.metadata.title=title;f.metadata.extraTitle=title;reject(()=>validate(f));}
  const mismatch=make('graded');mismatch.metadata.extraTitle='Changed alias';reject(()=>validate(mismatch));
});
test('compact native strategy exposes exact Text-only slots and complete original task while retaining teacher metadata',()=>{
  const f=make('graded'),template={library,params:{params:f.parameters,metadata:f.metadata}},contract=strategy.buildContract({library,libraries,template,templateParameters:f.parameters});
  expect(contract.outputSchema.name).toBe('studio_interactive_video_reading_text');expect(contract.templatePromptData.textSlots).toHaveLength(2);expect(contract.templatePromptData.trustedBaselineTaskInstructions).toEqual(interactiveVideoWrittenContext(f.parameters));
  expect(JSON.stringify(contract.templatePromptData)).not.toMatch(/teacher-tour\.(?:mp4|webm)|19000000-/);expect(interactiveVideoNativeReviewContext({library,parameters:f.parameters,metadata:f.metadata})).toEqual({trustedBaselineActivityTitle:f.metadata.title,trustedBaselineTaskInstructions:interactiveVideoWrittenContext(f.parameters)});expect(interactiveVideoNativeReviewContext({library:'H5P.InteractiveVideo 1.27',parameters:f.parameters})).toEqual({});
});
test('foreign/missing/reordered/duplicate slot patches and nontext fields cannot change any teacher state',()=>{
  const f=make('graded'),ss=slots(f.parameters),patches=ss.map(s=>({slotId:s.id,text:'A permitted new reading.'}));
  for(const mutate of [p=>p.reverse(),p=>p.pop(),p=>p[0].slotId='foreign',p=>p[1].slotId=p[0].slotId,p=>p[0].duration={from:1,to:2}]){const bad=clone(patches);mutate(bad);reject(()=>policy.mergeExactPatches(f.parameters,ss,bad));}
});

test('native review binds immutable root metadata title separately from the protected video start-screen title',()=>{
  const f=make('graded'),before=clone(f.source),context=interactiveVideoNativeReviewContext(f.source);
  expect(f.metadata.title).not.toBe(f.parameters.interactiveVideo.video.startScreenOptions.title);
  expect(context.trustedBaselineActivityTitle).toBe(f.metadata.title);
  expect(context.trustedBaselineTaskInstructions.originalTeacherVideoTitle).toBe(f.parameters.interactiveVideo.video.startScreenOptions.title);
  expect(context.trustedBaselineTaskInstructions).toEqual(interactiveVideoWrittenContext(f.parameters));
  expect(f.source).toEqual(before);
});
test.each([undefined,null,{}, {title:null}, {title:''}, {title:' '}, {title:'x'.repeat(256)}, {title:'Title\nchanged'}])('exact native review fails closed without valid trusted root metadata title %#',metadata=>{
  const f=make('graded');reject(()=>interactiveVideoNativeReviewContext({library,parameters:f.parameters,metadata}));
  expect(interactiveVideoNativeReviewContext({library:'H5P.InteractiveVideo 1.27',parameters:f.parameters,metadata})).toEqual({});
});
test('native review never clips maximum trusted root title or the complete original written context',()=>{
  const f=make('text-only');f.metadata.title=f.metadata.extraTitle='课'.repeat(255);
  const first=items(f.parameters)[0].action.params;first.text='<p></p>';
  const base=JSON.stringify(interactiveVideoWrittenContext(f.parameters)).length;
  first.text='<p>'+'x'.repeat(12000-base)+'</p>';
  const baseline=interactiveVideoWrittenContext(f.parameters),before=clone(f.source),context=interactiveVideoNativeReviewContext(f.source);
  expect(JSON.stringify(baseline)).toHaveLength(12000);expect(context.trustedBaselineActivityTitle).toHaveLength(255);
  expect(context.trustedBaselineActivityTitle).toBe(f.metadata.title);expect(context.trustedBaselineTaskInstructions).toEqual(baseline);
  expect(JSON.stringify(context).length).toBeLessThanOrEqual(16000);expect(f.source).toEqual(before);
});
