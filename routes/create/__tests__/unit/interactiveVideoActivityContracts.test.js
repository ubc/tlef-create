import fs from 'node:fs/promises';
import { expect, test } from '@jest/globals';
import {
  INTERACTIVE_VIDEO_TYPE, INTERACTIVE_VIDEO_DEFINITION, INTERACTIVE_VIDEO_REVIEW_CONTEXT_VERSION,
  INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE, normalizeInteractiveVideoContent, normalizeInteractiveVideoTask,
  normalizeInteractiveVideoSlotText, normalizeInteractiveVideoDraft, interactiveVideoDraftSchema,
  interactiveVideoPlainText, interactiveVideoWrittenContext, assertInteractiveVideoOutputBudget,
  interactiveVideoGenerationContract, interactiveVideoRequestChangesProtectedFields
} from '../../services/interactiveVideoActivityContracts.js';
import { InteractiveVideoOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { interactiveVideoAuthoringStrategy } from '../../services/studioInteractiveVideoStrategy.js';
import { interactiveVideoPackageFixture } from '../fixtures/interactiveVideoPackageFixture.js';

const fixture = profile => interactiveVideoPackageFixture({ profile });
const slotsFor = params => { let n=0;return policy.extractSlots(params,{idFactory:()=>`iv-reading-${++n}`}); };
const draftFor = (f, slots, text='Safety inspections reduce risks.\nReporting hazards protects workers.') => ({ questionText:'Read the existing teacher video.', explanation:'Use selected written safety evidence.',correctAnswer:null,content:{textPatches:slots.map(slot=>({slotId:slot.id,text}))} });
const reject = work => expect(work).toThrow(expect.objectContaining({ code:'H5P_MEDIA_CONTENT' }));

test('typed capability has no static grade assertion or authored key and requires an owned reference',()=>{
  expect(INTERACTIVE_VIDEO_TYPE).toBe('interactive-video');expect(INTERACTIVE_VIDEO_DEFINITION).toMatchObject({library:'H5P.InteractiveVideo 1.28',purpose:'support',scoringMode:'source-native',requiresNativeTemplate:true,containers:['standalone','mixed-activity']});
  expect(INTERACTIVE_VIDEO_DEFINITION).not.toHaveProperty('graded');expect(policy).not.toHaveProperty('graded');
  expect(normalizeInteractiveVideoContent({nativeActivityVersionId:'A'.repeat(24)})).toEqual({nativeActivityVersionId:'a'.repeat(24)});
  for(const content of [{},{nativeActivityVersionId:'../file'}, {nativeActivityVersionId:'a'.repeat(24),score:1},{nativeActivityVersionId:'a'.repeat(24),parameters:{}}])reject(()=>normalizeInteractiveVideoContent(content));
  expect(INTERACTIVE_VIDEO_REVIEW_CONTEXT_VERSION).toBe('interactive-video-teacher-reading-review-v2');
});
test.each(['plain "quotes" & math 2 < 3 中文','First line\nSecond line','Literal &amp; entity'])('plain input preserves legitimate wording%s',text=>expect(normalizeInteractiveVideoSlotText(text,'body')).toBe(text));
test.each(['',' ','<p>Authored HTML</p>','https://example.org/new','a\u0000b','a\ud800b','x'.repeat(2001),'e\u0301'.repeat(1001)])('new reading rejects invalid input%#',text=>reject(()=>normalizeInteractiveVideoSlotText(text,'body')));
test('2000 raw/NFC units pass while longer native text can only be an exact trusted no-op',()=>{
  expect(normalizeInteractiveVideoSlotText('&'.repeat(2000),'body')).toHaveLength(2000);
  const original='Teacher '.repeat(400);expect(normalizeInteractiveVideoSlotText(original,'body',{originalText:original})).toBe(original);
  reject(()=>normalizeInteractiveVideoSlotText(original+' changed','body',{originalText:original}));
  reject(()=>normalizeInteractiveVideoSlotText('body','description'));reject(()=>normalizeInteractiveVideoTask('x'.repeat(2001)));
});
test('HTML projection retains block/list/table/pre separators, real trailing BR and literal entities',()=>{
  expect(interactiveVideoPlainText('<p>A</p><ul><li>B</li><li>C</li></ul><table><tr><td>D</td></tr></table><pre>E\nF</pre>')).toBe('A\nB\nC\nD\nE\nF');
  expect(interactiveVideoPlainText('<p>Literal &amp;amp; and &quot;quote&quot;<br /></p>')).toBe('Literal &amp; and "quote"\n');
});
test('normal full outer schema binds every opaque existing Text slot and normalizes no grade flags',()=>{
  const f=fixture('graded'),slots=slotsFor(f.parameters),input=draftFor(f,slots),out=normalizeInteractiveVideoDraft(input,{slots,parameters:f.parameters,metadata:f.metadata});
  expect(slots).toHaveLength(2);expect(out.content.textPatches.map(p=>p.slotId)).toEqual(slots.map(s=>s.id));expect(out.correctAnswer).toBeNull();
  const schema=interactiveVideoDraftSchema({slots});expect(schema.additionalProperties).toBe(false);expect(schema.properties.content.properties.textPatches).toMatchObject({minItems:2,maxItems:2});expect(schema.properties.content.properties.textPatches.items.anyOf[0].properties.slotId.enum).toEqual([slots[0].id]);
  for(const mutate of [d=>d.correctAnswer=1,d=>d.content.score=1,d=>d.content.textPatches[0].sourceIndex=0,d=>d.content.textPatches.reverse(),d=>d.content.textPatches.pop(),d=>d.content.textPatches[1].slotId=d.content.textPatches[0].slotId,d=>d.content.textPatches[0].slotId='foreign']){const bad=structuredClone(input);mutate(bad);reject(()=>normalizeInteractiveVideoDraft(bad,{slots,parameters:f.parameters}));}
});
test('all18 baseline contains complete authored child questions, feedback and routing before objectives, without media or UUIDs',()=>{
  const f=fixture('all-actions'),slots=slotsFor(f.parameters),context=interactiveVideoWrittenContext(f.parameters),serialized=JSON.stringify(context);
  expect(context.originalTeacherInteractions).toHaveLength(19);expect(serialized).toContain('Reporting hazards protects workers.');expect(serialized).toContain('Ignoring hazards protects workers.');expect(serialized).toContain('Use the existing teacher safety relationship.');expect(serialized).toContain('correctElements');expect(serialized).toContain('Describe one safety reporting practice.');expect(serialized).toContain('goTo');
  expect(serialized).not.toMatch(/teacher-tour\.(?:mp4|webm)|teacher-scene-1\.png|19000000-/);
  const prompt=interactiveVideoGenerationContract.prompt({template:{parameters:f.parameters,metadata:f.metadata,slots},questionConfig:{learningObjective:'LONG_LEARNING_OBJECTIVE',relevantContent:[{content:'Safety inspections reduce risks.'}]}});
  expect(prompt.indexOf('TRUSTED ORIGINAL TEACHER READING')).toBeLessThan(prompt.indexOf('LONG_LEARNING_OBJECTIVE'));expect(prompt).toContain('QUESTION TYPE: interactive-video');
});
test('written context boundary is serialized UTF16 without truncating inherited source text',()=>{
  const f=fixture('text-only'),first=f.parameters.interactiveVideo.assets.interactions[0].action.params;first.text='<p></p>';
  const base=JSON.stringify(interactiveVideoWrittenContext(f.parameters)).length;first.text='<p>'+'x'.repeat(12000-base)+'</p>';
  expect(JSON.stringify(interactiveVideoWrittenContext(f.parameters))).toHaveLength(12000);first.text=first.text.replace('</p>','x</p>');reject(()=>interactiveVideoWrittenContext(f.parameters));
});
test('output aggregate and derived native envelope bounds reject oversized replacements rather than slicing',()=>{
  const f=fixture('graded'),slots=slotsFor(f.parameters),budget=assertInteractiveVideoOutputBudget(f.parameters,f.metadata,slots);
  expect(budget.maxNewPlainCharacters).toBeGreaterThan(0);expect(budget.maxNewPlainCharacters).toBeLessThanOrEqual(12000);
  const expanded=slots.map(slot=>({...slot,text:'x'.repeat(6001)}));reject(()=>assertInteractiveVideoOutputBudget(f.parameters,f.metadata,expanded));
  const large=structuredClone(f.parameters);large.opaqueForBudget='x'.repeat(100000);reject(()=>assertInteractiveVideoOutputBudget(large,f.metadata,slots));
});
test('native review v2 distinguishes validated plain patches from unchanged server-native markup and keeps six vetoes',()=>{
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('<p> paragraphs with <br />');expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('All six false review verdicts remain fatal');
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('root submit policy');expect(INTERACTIVE_VIDEO_DEFINITION.review).not.toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('trustedBaselineActivityTitle is the original root metadata.title');
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('DRAFT.questionText is the candidate root metadata.title');
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('originalTeacherVideoTitle is the separate protected video.startScreenOptions.title');
  expect(INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE).toContain('Reject an actual unauthorized change to either corresponding protected title');
});
test.each(['Replace the video.','Change child questions.','Change the child answers.','Change the timeline.','Change the end screen.','Change duration.from.','Reorder the interactions.','Add a new timed interaction.','Modify the teacher metadata.','修改教师答案','修改字幕','调整时间戳','改变提交屏'])('unsupported request is rejected before transport%s',instructions=>{
  expect(interactiveVideoRequestChangesProtectedFields(instructions)).toBe(true);expect(()=>interactiveVideoAuthoringStrategy.validateRequest({instructions})).toThrow(expect.objectContaining({code:'H5P_AI_INPUT'}));
});
test.each(['Revise each existing Text body using selected written evidence.','Do not change the video. Do not modify child answers.','Do not change captions or edit the timing.','Rewrite existing interaction text while retaining its target.','Explain why learners should report hazards.','不要修改教师答案。改写现有文字正文。'])('permitted reading/preservation request stays allowed%s',instructions=>expect(interactiveVideoRequestChangesProtectedFields(instructions)).toBe(false));
test('negative scope does not swallow a later positive operation',()=>{
  expect(interactiveVideoRequestChangesProtectedFields('Do not replace the video; change the answer.')).toBe(true);
  expect(interactiveVideoRequestChangesProtectedFields('Do not replace the video, change the answer.')).toBe(true);
});
test('actual Studio adoption default passes the same production guard and native strategy',async()=>{
  const source=await fs.readFile(new URL('../../../../src/pages/H5PStudio.tsx',import.meta.url),'utf8'),match=source.match(/selectedMediaType === 'interactive-video'\s*\?\s*(['"])(.*?)\1/u);
  expect(match).not.toBeNull();const instructions=match[2];expect(instructions).toContain('Text');expect(interactiveVideoRequestChangesProtectedFields(instructions)).toBe(false);expect(()=>interactiveVideoAuthoringStrategy.validateRequest({instructions})).not.toThrow();
});
