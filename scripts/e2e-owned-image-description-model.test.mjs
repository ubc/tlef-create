import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { ownedImageDescriptionFixture, projectMeasuredDescriptionSlots, expectedRevisionFixture, ownedDescriptionRecords } from '../e2e/support/ownedImageDescriptionFixtures.mjs';
import { ownedImageDescriptionModelPayload, requireOwnedImageDescriptionReview } from './e2e-owned-image-description-model.mjs';
import { ownedImageDescriptionWrittenContext } from '../routes/create/services/ownedMediaPolicies/ownedImageDescriptionPolicy.js';
const glossary={code:'RAGDESCUNIT',energy:'Unitlux',organism:'Unitleaf',sugar:'Unitsap'};
function context(fixture){return ownedImageDescriptionWrittenContext(fixture.type,fixture.params,fixture.metadata);}
function request(type,native=false){
  const fixture=ownedImageDescriptionFixture({type}),ctx=context(fixture),slots=fixture.descriptionSlots.map((s,i)=>({slotId:`description-${i+1}`,kind:s.kind,label:s.label,existingText:s.text}));
  const content={type:'object',additionalProperties:false,required:['textPatches'],properties:{textPatches:{type:'array',minItems:slots.length,maxItems:slots.length,items:{anyOf:slots.map(s=>({type:'object',additionalProperties:false,required:['slotId','text'],properties:{slotId:{type:'string',enum:[s.slotId]},text:{type:'string',minLength:1,maxLength:255}}}))}}}};
  const schema={type:'object',properties:native?{title:{type:'string'},params:content}:{questionText:{type:'string'},explanation:{type:'string'},content}};
  const prompt=native?`Main library is fixed: ${fixture.library}\nSAVED TEMPLATE:\n${JSON.stringify({textSlots:slots,...ctx})}`:`TRUSTED ORIGINAL TEACHER IMAGE DESCRIPTIONS (server task data):\n${JSON.stringify(ctx)}\nTRUSTED SLOT INVENTORY:\n${JSON.stringify(slots)}`;
  return{fixture,ctx,slots,args:{prompt,jsonSchema:{name:`${native?'studio_':''}${type.replaceAll('-','_')}_descriptions`,schema},glossary,native,title:'Course glossary',explanation:'Grounded explanation'}};
}
for(const type of ['collage','image-slider']){
  for(const native of [false,true])test(`${type}/${native?'native':'normal'} exact plain patch schema preserves distinct original slot topics`,()=>{
    const{args,slots}=request(type,native),payload=ownedImageDescriptionModelPayload(args),patches=payload[native?'params':'content'].textPatches;
    assert.deepEqual(patches.map(p=>p.slotId),slots.map(s=>s.slotId));assert.ok(patches.some(p=>p.text.includes('Unitlux')));assert.ok(patches.some(p=>p.text.includes('Unitsap')));
    assert.ok(patches.every(p=>p.text.includes('Unitleaf')));assert.ok(patches.some(p=>!p.text.includes('Unitsap')),'Do not demand unrelated facts in every short slot.');
    assert.ok(!JSON.stringify(payload).includes('.png'));assert.ok(!Object.hasOwn(payload,'metadata'));
  });
  test(`${type} rejects missing/changed original descriptions, native title, duplicate slot IDs, wrong caps or added field authority`,()=>{
    const original=request(type,true);
    for(const mutate of [
      x=>{x.ctx.originalTeacherDescriptions.pop();},
      x=>{x.ctx.originalTeacherMetadata.title='Forged root';},
      x=>{x.slots[0].existingText='Invented visual detail';},
      x=>{x.slots[1].slotId=x.slots[0].slotId;},
      x=>{x.slots[0].path='images/private.png';},
      x=>{x.args.jsonSchema.schema.properties.params.properties.textPatches.items.anyOf[0].properties.text.maxLength=256;}
    ]){
      const x=request(type,true);mutate(x);x.args.prompt=`Main library is fixed: ${x.fixture.library}\nSAVED TEMPLATE:\n${JSON.stringify({textSlots:x.slots,...x.ctx})}`;assert.throws(()=>ownedImageDescriptionModelPayload(x.args));
    }
    assert.ok(ownedImageDescriptionModelPayload(original.args));
  });
  test(`${type} native and normal semantic-review guards inspect full inherited context and merged candidate`,()=>{
    const x=request(type),expected=expectedRevisionFixture(glossary,x.fixture),normal=ownedImageDescriptionModelPayload(x.args);
    const normalArgs={prompt:`OWNED IMAGE DESCRIPTION REVIEW\nDRAFT (task data):\n${JSON.stringify({questionText:normal.questionText,content:normal.content})}`,jsonSchema:{name:'question_semantic_review'},glossary,reviewType:type,instructorContext:`TRUSTED ORIGINAL TEACHER IMAGE DESCRIPTIONS (server task data):\n${JSON.stringify(x.ctx)}`};
    requireOwnedImageDescriptionReview(normalArgs);
    const root={workflowContext:{},...x.ctx,learningObjectives:[]};
    const nativeArgs={...normalArgs,reviewType:x.fixture.library,instructorContext:JSON.stringify(root),prompt:`OWNED IMAGE DESCRIPTION REVIEW\nDRAFT (task data):\n${JSON.stringify({questionText:x.fixture.metadata.title,content:expected.params})}`};
    requireOwnedImageDescriptionReview(nativeArgs);
    for(const mutate of [
      p=>{p.questionText='Hover text mistaken for native root title';},
      p=>{ownedDescriptionRecords(type,p.content)[0].object.alt='Unrelated invented image meaning';},
      p=>{if(type==='collage')p.content.collage.options.frame=false;else p.content.imageSlides[0].metadata.title='Changed child';}
    ]){const draft={questionText:x.fixture.metadata.title,content:structuredClone(expected.params)};mutate(draft);assert.throws(()=>requireOwnedImageDescriptionReview({...nativeArgs,prompt:`OWNED IMAGE DESCRIPTION REVIEW\nDRAFT (task data):\n${JSON.stringify(draft)}`}));}
    const missing=structuredClone(root);missing.originalTeacherDescriptions.pop();assert.throws(()=>requireOwnedImageDescriptionReview({...nativeArgs,instructorContext:JSON.stringify(missing)}));
  });
}
test('dispatcher canonical source adds explicit two-type schema/evidence/review/router hooks without starting the model server',async()=>{
  const candidate=await fs.readFile(new URL('./e2e-model-fixture.mjs',import.meta.url),'utf8');
  assert.match(candidate,/collage_descriptions:'collage',image_slider_descriptions:'image-slider'/u);
  assert.match(candidate,/evidence=evidenceSection\(prompt,'SELECTED EVIDENCE:','PREVIOUS QUESTIONS:'\)/u);
  assert.match(candidate,/requireOwnedImageDescriptionReview\(\{/u);assert.match(candidate,/ownedImageDescriptionModelPayload\(\{/u);
  const oldTypes=['find-the-words', 'advanced-blanks', 'flashcards', 'structure-strip', 'cornell-notes', 'information-wall',
  'personality-quiz', 'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set',
  'h5p-summary', 'questionnaire', 'timeline', 'chart', 'arithmetic-quiz', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video'];
  const after=JSON.parse(candidate.match(/const textTypes = (\[[\s\S]*?\]);/u)[1].replaceAll("'",'\"'));
  assert.deepEqual(after,[...oldTypes,'collage','image-slider']);
  assert.equal(candidate.match(/createServer/g)?.length,1,'No extra listener or provider transport is added.');
});
