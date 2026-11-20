// Deterministic application QA transport. Never configured-provider evidence.
import assert from 'node:assert/strict';
import { ownedImageDescriptionFixture, expectedRevisionFixture, projectMeasuredDescriptionSlots, ownedDescriptionRecords } from '../e2e/support/ownedImageDescriptionFixtures.mjs';
import { ownedImageDescriptionWrittenContext } from '../routes/create/services/ownedMediaPolicies/ownedImageDescriptionPolicy.js';
const exact=(value,keys)=>assert.deepEqual(Object.keys(value||{}).sort(),[...keys].sort());
const line=(prompt,marker)=>{const start=prompt.indexOf(marker);assert.ok(start>=0,'TRUSTED_MARKER_MISSING');return JSON.parse(prompt.slice(start+marker.length).trimStart().split('\n')[0]);};
const typeFor=value=>value==='collage'||value?.startsWith('H5P.Collage')?'collage':value==='image-slider'||value?.startsWith('H5P.ImageSlider')?'image-slider':null;
export function ownedImageDescriptionTextFixture(glossary,original){
  assert.ok([glossary?.code,glossary?.energy,glossary?.sugar,glossary?.organism].every(v=>typeof v==='string'&&v));
  assert.ok(typeof original==='string'&&(/energy input/iu.test(original)||/stored sugar/iu.test(original)),'TEACHER_TOPIC_UNRECOGNIZED');
  const value=/stored sugar/iu.test(original)?`${glossary.organism} produces ${glossary.sugar} as stored sugar.`:`${glossary.organism} uses ${glossary.energy} as energy input.`;
  assert.ok(value.length<=255&&value.normalize('NFC').length<=255);return value;
}
function expectedContext(type,context){
  assert.ok(context&&typeof context==='object');
  assert.match(context.reviewTask,/OWNED IMAGE DESCRIPTION REVIEW/);assert.ok(JSON.stringify(context).length<=12000);
  const variant=/Teacher beta /u.test(context.trustedBaselineActivityTitle)?'beta':'alpha';
  const fixture=ownedImageDescriptionFixture({type,variant});
  const expected=ownedImageDescriptionWrittenContext(type,fixture.params,fixture.metadata);
  const normalize=value=>{const next=structuredClone(value),meta=next.originalTeacherMetadata;
    if(meta?.preloadedDependencies)meta.preloadedDependencies=meta.preloadedDependencies.map(d=>`${d.machineName} ${+d.majorVersion}.${+d.minorVersion}`).sort();return next;};
  assert.deepEqual(normalize(context),normalize(expected),'COMPLETE_ORIGINAL_WRITTEN_CONTEXT_CHANGED');
  return fixture;
}
export function ownedImageDescriptionModelPayload({prompt,jsonSchema,glossary,native,title,explanation}){
  const type=native?typeFor(prompt.match(/Main library is fixed: (H5P\.[A-Za-z]+ [\d.]+)/)?.[1]):jsonSchema?.name==='collage_descriptions'?'collage':jsonSchema?.name==='image_slider_descriptions'?'image-slider':null;
  assert.ok(type);assert.equal(jsonSchema.name,`${native?'studio_':''}${type.replaceAll('-','_')}_descriptions`);
  const saved=native?line(prompt,'SAVED TEMPLATE:'):null;
  const context=native?Object.fromEntries(Object.entries(saved).filter(([k])=>k!=='textSlots')):line(prompt,'TRUSTED ORIGINAL TEACHER IMAGE DESCRIPTIONS (server task data):');
  const fixture=expectedContext(type,context),original=projectMeasuredDescriptionSlots(fixture),slots=native?saved.textSlots:line(prompt,'TRUSTED SLOT INVENTORY:');
  assert.equal(slots?.length,original.length);assert.equal(new Set(slots.map(s=>s.slotId)).size,slots.length);
  slots.forEach((slot,index)=>{exact(slot,['slotId','kind','label','existingText']);assert.ok(typeof slot.slotId==='string'&&slot.slotId);assert.equal(slot.kind,original[index].kind);assert.equal(slot.label,original[index].label);assert.equal(slot.existingText,original[index].text);});
  exact(jsonSchema.schema.properties,native?['title','params']:['questionText','explanation','content']);
  const schema=jsonSchema.schema.properties[native?'params':'content'];exact(schema.properties,['textPatches']);
  const field=schema.properties.textPatches;assert.equal(field.minItems,slots.length);assert.equal(field.maxItems,slots.length);assert.equal(field.items.anyOf.length,slots.length);
  field.items.anyOf.forEach((entry,index)=>{exact(entry.properties,['slotId','text']);assert.deepEqual(entry.properties.slotId.enum,[slots[index].slotId]);assert.equal(entry.properties.text.minLength,1);assert.equal(entry.properties.text.maxLength,255);assert.equal(entry.additionalProperties,false);});
  const textPatches=slots.map(slot=>({slotId:slot.slotId,text:ownedImageDescriptionTextFixture(glossary,slot.existingText)}));
  return native?{title,params:{textPatches}}:{questionText:`${title}: ${glossary.organism} uses ${glossary.energy} to produce ${glossary.sugar}.`,explanation,content:{textPatches}};
}
export function requireOwnedImageDescriptionReview({prompt,jsonSchema,glossary,reviewType,instructorContext}){
  const type=typeFor(reviewType?.split(/[ (]/)[0]);if(jsonSchema?.name!=='question_semantic_review'||!type)return;
  assert.match(prompt,/OWNED IMAGE DESCRIPTION REVIEW/);assert.ok(instructorContext.length<=16000);const draft=line(prompt,'DRAFT (task data):');
  const native=reviewType.startsWith('H5P.');
  const root=native?JSON.parse(instructorContext.trim()):null;
  const context=native?Object.fromEntries(Object.entries(root).filter(([key])=>['trustedBaselineActivityTitle','originalTeacherMetadata','originalTeacherDescriptions','protectedHiddenDescriptionState','originalTeacherChildTitles','reviewTask'].includes(key))):line(instructorContext,'TRUSTED ORIGINAL TEACHER IMAGE DESCRIPTIONS (server task data):');
  const fixture=expectedContext(type,context),original=projectMeasuredDescriptionSlots(fixture);
  if(native){
    assert.equal(draft.questionText,fixture.metadata.title,'ROOT_NATIVE_TITLE_CHANGED');assert.equal(root.trustedBaselineActivityTitle,fixture.metadata.title);
    const expected=expectedRevisionFixture(glossary,fixture),actual=structuredClone(draft.content),records=ownedDescriptionRecords(type,actual),source=ownedDescriptionRecords(type,expected.params);
    records.forEach((record,index)=>{record.file.path=source[index].file.path;});assert.deepEqual(actual,expected.params,'NATIVE_PROTECTED_PARAMETERS_OR_DESCRIPTION_CHANGED');
    assert.deepEqual(projectMeasuredDescriptionSlots(type,draft.content),expected.descriptionSlots);
  }else{
    exact(draft.content,['textPatches']);assert.equal(draft.content.textPatches.length,original.length);assert.equal(new Set(draft.content.textPatches.map(p=>p.slotId)).size,original.length);
    draft.content.textPatches.forEach((patch,index)=>{exact(patch,['slotId','text']);assert.equal(typeof patch.slotId,'string');assert.equal(patch.text,ownedImageDescriptionTextFixture(glossary,original[index].text));});
  }
}
