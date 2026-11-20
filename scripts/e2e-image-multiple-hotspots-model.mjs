// Isolated deterministic test model; actual provider checks are separate.
import assert from 'node:assert/strict';
import { decodeHTML } from 'entities';
export const IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK='Find the two teacher-defined hazard regions in this safety diagram.';
export function imageMultipleHotspotsTaskTextFixture({code,energy,sugar,organism},teacher=IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK){
  return `${teacher} Source ${code}: ${organism} uses ${energy} to produce ${sugar}. These source facts are reading context; they do not identify image contents or replace the teacher hazard regions.`;
}
const exactKeys=(v,keys)=>assert.deepEqual(Object.keys(v||{}).sort(),[...keys].sort());
function grounded(text,teacher,glossary){
  assert.equal(teacher,IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK,'Require the separate original two-hazard teacher target.');
  assert.equal(typeof text,'string');assert.ok(text.startsWith(teacher));
  assert.ok(text.length<=2000&&text.normalize('NFC').length<=2000&&!/[\r\n\u2028\u2029]/u.test(text)
    &&!/<\/?[a-z!][^>]*>/i.test(text)&&!/(?:https?:|www\.|javascript:|data:|file:|blob:)/i.test(text)
    &&Buffer.from(text,'utf8').toString('utf8')===text);
  assert.ok(glossary&&[glossary.code,glossary.energy,glossary.sugar,glossary.organism].every(term=>typeof term==='string'&&text.includes(term)),
    'All newly generated facts must come from selected source evidence.');
}
function inventoryOf(prompt,native){
  if(native){const template=JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1]||'null');exactKeys(template,['textSlots']);return template.textSlots;}
  return JSON.parse(prompt.match(/FIXED TEMPLATE TEXT INVENTORY \(task wording only; no image\/region\/key inspection\):\s*(\[[^\n]+\])/)?.[1]||'null');
}
export function imageMultipleHotspotsModelPayload({prompt,jsonSchema,glossary,native,title,explanation}){
  if(native)assert.match(prompt,/Main library is fixed: H5P\.ImageMultipleHotspotQuestion 1\.0(?:[.\s]|$)/);
  assert.equal(jsonSchema?.name,native?'studio_image_multiple_hotspot_question_task_text':'image_multiple_hotspot_question_task_text');
  const schema=jsonSchema.schema;exactKeys(schema.properties,native?['title','params']:['questionText','content','explanation']);
  const inventory=inventoryOf(prompt,native);assert.ok(Array.isArray(inventory)&&inventory.length===1);exactKeys(inventory[0],['slotId','kind','existingText']);assert.equal(inventory[0].kind,'description');
  const content=schema.properties[native?'params':'content'];exactKeys(content.properties,['textPatches']);const field=content.properties.textPatches;
  assert.equal(field.minItems,1);assert.equal(field.maxItems,1);exactKeys(field.items.properties,['slotId','text']);
  assert.deepEqual(field.items.properties.slotId.enum,[inventory[0].slotId]);assert.equal(field.items.properties.text.minLength,1);assert.equal(field.items.properties.text.maxLength,2000);
  const text=imageMultipleHotspotsTaskTextFixture(glossary,inventory[0].existingText);grounded(text,inventory[0].existingText,glossary);
  const params={textPatches:[{slotId:inventory[0].slotId,text}]};
  return native?{title,params}:{questionText:`${title}: follow the original teacher two-hazard task using source reading context.`,explanation,content:params};
}
function contextOf(value){
  exactKeys(value,['completion','originalTeacherTask','protectedTeacherText','reviewTask']);
  assert.equal(value.originalTeacherTask,IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK);
  assert.deepEqual(value.completion,{correctRegionCount:2,authoredNumberHotspots:2,effectiveRequiredCount:2});
  exactKeys(value.protectedTeacherText,['questionTitle','hotspotName','hotspotFeedback','noneSelectedFeedback','alreadySelectedFeedback']);
  assert.equal(value.protectedTeacherText.hotspotFeedback.length,3);assert.ok(value.protectedTeacherText.hotspotFeedback.every(text=>typeof text==='string'&&text.length));
  assert.equal(value.protectedTeacherText.questionTitle,'Teacher safety diagram question');assert.equal(value.protectedTeacherText.hotspotName,'teacher-defined hazard regions');
  assert.ok(JSON.stringify(value).length<=12000);return value;
}
export function requireImageMultipleHotspotsReview({prompt,jsonSchema,glossary,reviewType,instructorContext}){
  if(jsonSchema?.name!=='question_semantic_review'||!(reviewType?.split(/[ (]/)[0]==='find-multiple-hotspots'||reviewType?.startsWith('H5P.ImageMultipleHotspotQuestion')))return;
  assert.ok(instructorContext.length<=16000);const draft=JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1]||'null');
  if(reviewType.startsWith('H5P.ImageMultipleHotspotQuestion')){
    assert.equal(reviewType,'H5P.ImageMultipleHotspotQuestion 1.0');
    const context=JSON.parse(instructorContext.trim()),teacher=contextOf(context?.trustedBaselineTaskInstructions);
    assert.ok(prompt.includes('REPRESENTATION-SPECIFIC OWNED FIND MULTIPLE HOTSPOTS TASK REVIEW:'));assert.ok(prompt.includes('not compact textPatches'));
    grounded(decodeHTML(draft?.content?.imageMultipleHotspotQuestion?.hotspotSettings?.taskDescription),teacher.originalTeacherTask,glossary);
  }else{
    const inventory=JSON.parse(instructorContext.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1]||'null');
    assert.ok(Array.isArray(inventory)&&inventory.length===1);exactKeys(inventory[0],['slotId','kind','minLength','maxLength']);assert.equal(inventory[0].kind,'description');assert.equal(inventory[0].minLength,1);assert.equal(inventory[0].maxLength,2000);
    const teacher=contextOf(JSON.parse(instructorContext.match(/TRUSTED ORIGINAL TEACHER TASK \(server-provided task data\):\s*(\{[^\n]*\})/)?.[1]||'null'));
    const patches=draft?.content?.textPatches;assert.ok(Array.isArray(patches)&&patches.length===1);exactKeys(patches[0],['slotId','text']);assert.equal(patches[0].slotId,inventory[0].slotId);grounded(patches[0].text,teacher.originalTeacherTask,glossary);
  }
}
