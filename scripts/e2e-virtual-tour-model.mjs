// Deterministic source-only test transport. Configured-provider evidence is separate.
import assert from 'node:assert/strict';
import { parseDocument } from 'htmlparser2';

const exact=(value,keys)=>assert.deepEqual(Object.keys(value||{}).sort(),[...keys].sort());
const line=(prompt,marker)=>JSON.parse(prompt.match(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*([^\\n]+)'))?.[1]||'null');
export function virtualTourFixturePlainText(value){
  let text='',insertedBlockBoundary=false;const block=new Set(['p','div','li','ul','ol','h1','h2','h3','pre','blockquote','tr','table','hr']);
  const boundary=()=>{if(text&&!text.endsWith('\n')){text+='\n';insertedBlockBoundary=true;}};
  const walk=node=>{if(node.type==='text'){text+=node.data;insertedBlockBoundary=false;return;}if(node.name==='br'){text+='\n';insertedBlockBoundary=false;return;}if(block.has(node.name))boundary();for(const child of node.children||[])walk(child);if(block.has(node.name))boundary();};
  const nodes=parseDocument(value,{decodeEntities:true}).children;for(const node of nodes)walk(node);
  // Remove only a separator introduced by the final paragraph, never a real
  // authored trailing BR. Unexpected saved line breaks must remain observable.
  return block.has(nodes.at(-1)?.name)&&insertedBlockBoundary?text.slice(0,-1):text;
}
export function virtualTourReadingTextFixture(glossary,original,index=0){
  assert.equal(typeof original,'string');
  const {code,organism,energy,sugar}=glossary||{};
  assert.ok([code,organism,energy,sugar].every(term=>typeof term==='string'&&term.length));
  return `${original}\nSource ${code}, reading ${index+1}: ${organism} uses ${energy} to produce ${sugar}. This is written course context. The original teacher scene, routes, media and practice questions remain unchanged; no image, audio or video inspection is claimed.`;
}
function context(value){
  exact(value,['originalTeacherScenes','reviewTask']);assert.ok(Array.isArray(value.originalTeacherScenes));
  assert.equal(value.originalTeacherScenes.length,2);assert.match(value.reviewTask,/OWNED VIRTUAL TOUR READING REVIEW/);
  assert.deepEqual(value.originalTeacherScenes.map(scene=>scene.sceneId),[0,7]);
  assert.ok(JSON.stringify(value).length<=12000);
  const flattened=[];
  const allKinds=['H5P.GoToScene 0.1','H5P.AdvancedText 1.1','H5P.Image 1.1','H5P.Audio 1.5','H5P.Video 1.6','H5P.Summary 1.10','H5P.SingleChoiceSet 1.11'];
  for(const [index,scene]of value.originalTeacherScenes.entries()){
    exact(scene,['sceneId','sceneTitle','originalSceneDescription','interactions']);
    assert.equal(scene.sceneTitle,index?'Teacher panorama scene':'Teacher static scene');
    assert.equal(scene.originalSceneDescription,index?'Teacher scene 2: reporting hazards protects workers.':'Teacher scene 1: safety inspections reduce risks.');
    assert.deepEqual(scene.interactions.map(item=>item.library),index?allKinds.slice(0,2):allKinds,'All seven protected teacher action contexts must reach review.');
    assert.equal(typeof scene.sceneTitle,'string');assert.ok(Array.isArray(scene.interactions));
    assert.equal(typeof scene.originalSceneDescription,'string');flattened.push({kind:'description',original:scene.originalSceneDescription});
    for(const item of scene.interactions){
      assert.ok(['H5P.GoToScene 0.1','H5P.AdvancedText 1.1','H5P.Image 1.1','H5P.Audio 1.5','H5P.Video 1.6','H5P.Summary 1.10','H5P.SingleChoiceSet 1.11'].includes(item.library));
      if(item.library==='H5P.AdvancedText 1.1'){assert.equal(typeof item.originalBody,'string');flattened.push({kind:'body',original:item.originalBody});}
      assert.ok(!['params','metadata','copyright','scenesrc','interactionpos','cameraStartPosition','subContentId'].some(key=>Object.hasOwn(item,key)));
      const fields={
        'H5P.GoToScene 0.1':['destinationSceneId'],'H5P.AdvancedText 1.1':['originalBody'],'H5P.Image 1.1':['alt','hover'],
        'H5P.Audio 1.5':[],'H5P.Video 1.6':[],'H5P.Summary 1.10':['intro','statements','feedback'],'H5P.SingleChoiceSet 1.11':['questions','feedback']
      };
      exact(item,['library','label','teacherTitle',...fields[item.library]]);
      assert.equal(typeof item.teacherTitle,'string');assert.ok(item.teacherTitle.length);
      if(item.library==='H5P.GoToScene 0.1')assert.equal(item.destinationSceneId,index?0:7);
      if(item.library==='H5P.AdvancedText 1.1')assert.equal(item.originalBody,index?'Teacher popup 2: report hazards promptly to protect workers.':'Teacher popup 1: inspect safety equipment before use.');
      if(item.library==='H5P.Image 1.1'){assert.equal(item.alt,'Teacher supplied image alternative');assert.equal(item.hover,'Teacher hover');}
      if(item.library==='H5P.Summary 1.10'){
        assert.equal(item.intro,'Apply the teacher safety rule.');
        assert.deepEqual(item.statements,[{summary:['Safety inspections reduce risks.','Safety inspections increase risks.'],tip:'Use the original teacher safety statement.'}]);
        assert.deepEqual(item.feedback,[{from:0,to:100,feedback:'Teacher summary feedback'}]);
      }
      if(item.library==='H5P.SingleChoiceSet 1.11'){
        assert.deepEqual(item.questions,[{question:'Which action helps protect workers?',answers:['Reporting hazards protects workers.','Ignoring hazards protects workers.']}]);
        assert.deepEqual(item.feedback,[{from:0,to:100,feedback:'Teacher choice feedback'}]);
      }
    }
  }
  assert.equal(flattened.length,4);return flattened;
}
function requireReading(text,original,glossary,index){
  assert.equal(text,virtualTourReadingTextFixture(glossary,original,index));
  assert.ok(text.length<=2000&&text.normalize('NFC').length<=2000&&Buffer.from(text).toString()===text);
  assert.ok(!/<\/?[a-z!][^>]*>/iu.test(text)&&!/(?:https?:|ftp:|www\.|javascript:|data:|file:|blob:)/iu.test(text));
}
function inventory(prompt,native){
  if(!native)return {slots:line(prompt,'FIXED TEXT INVENTORY:'),baseline:line(prompt,'TRUSTED ORIGINAL TEACHER READING (server-provided task data):')};
  const saved=line(prompt,'SAVED TEMPLATE:');exact(saved,['textSlots','trustedBaselineTaskInstructions']);
  return {slots:saved.textSlots,baseline:saved.trustedBaselineTaskInstructions};
}
export function virtualTourModelPayload({prompt,jsonSchema,glossary,native,title,explanation}){
  assert.equal(jsonSchema?.name,native?'studio_virtual_tour_reading_text':'virtual_tour_reading_text');
  if(native)assert.match(prompt,/Main library is fixed: H5P\.ThreeImage 0\.5(?:[.\s]|$)/);
  const {slots,baseline}=inventory(prompt,native), originals=context(baseline);
  assert.ok(Array.isArray(slots));assert.equal(slots.length,4);assert.equal(new Set(slots.map(s=>s.slotId)).size,4);
  slots.forEach((slot,i)=>{exact(slot,['slotId','kind','existingText']);assert.equal(slot.kind,originals[i].kind);assert.equal(slot.existingText,originals[i].original);});
  const schema=jsonSchema.schema;exact(schema.properties,native?['title','params']:['questionText','explanation','content']);
  const content=schema.properties[native?'params':'content'];exact(content.properties,['textPatches']);
  const field=content.properties.textPatches;assert.equal(field.minItems,4);assert.equal(field.maxItems,4);assert.equal(field.items.anyOf.length,4);
  field.items.anyOf.forEach((item,i)=>{exact(item.properties,['slotId','text']);assert.equal(item.additionalProperties,false);assert.deepEqual(item.properties.slotId.enum,[slots[i].slotId]);assert.equal(item.properties.text.maxLength,2000);assert.equal(item.properties.text.minLength,slots[i].kind==='description'?0:1);});
  const textPatches=slots.map((slot,i)=>({slotId:slot.slotId,text:virtualTourReadingTextFixture(glossary,slot.existingText,i)}));
  textPatches.forEach((patch,i)=>requireReading(patch.text,slots[i].existingText,glossary,i));
  return native?{title,params:{textPatches}}:{questionText:`${title}: read the source-grounded teacher tour and retain its original route and practice.`,explanation,content:{textPatches}};
}
export function requireVirtualTourReview({prompt,jsonSchema,glossary,reviewType,instructorContext}){
  if(jsonSchema?.name!=='question_semantic_review'||!(reviewType?.split(/[ (]/)[0]==='virtual-tour'||reviewType?.startsWith('H5P.ThreeImage')))return;
  assert.ok(instructorContext.length<=16000);assert.match(prompt,/OWNED VIRTUAL TOUR READING REVIEW/);
  const draft=line(prompt,'DRAFT (task data):');
  if(reviewType.startsWith('H5P.ThreeImage')){
    assert.equal(reviewType,'H5P.ThreeImage 0.5');const root=JSON.parse(instructorContext.trim());
    const originals=context(root.trustedBaselineTaskInstructions), scenes=draft?.content?.threeImage?.scenes;assert.equal(scenes?.length,2);
    const texts=[];for(const scene of scenes){texts.push(virtualTourFixturePlainText(scene.scenedescription));for(const item of scene.interactions||[])if(item.action?.library==='H5P.AdvancedText 1.1')texts.push(virtualTourFixturePlainText(item.action.params.text));}
    assert.equal(texts.length,4);texts.forEach((text,i)=>requireReading(text,originals[i].original,glossary,i));
  }else{
    const originals=context(line(instructorContext,'TRUSTED ORIGINAL TEACHER READING (server-provided task data):'));
    const slots=line(instructorContext,'TRUSTED EXACT SLOT INVENTORY:');assert.equal(slots?.length,4);assert.equal(new Set(slots.map(s=>s.slotId)).size,4);
    slots.forEach((slot,i)=>{exact(slot,['slotId','kind','maxNewLength']);assert.equal(slot.kind,originals[i].kind);assert.equal(slot.maxNewLength,2000);});
    const patches=draft?.content?.textPatches;assert.equal(patches?.length,4);assert.equal(new Set(patches.map(p=>p.slotId)).size,4);
    patches.forEach((patch,i)=>{exact(patch,['slotId','text']);assert.equal(patch.slotId,slots[i].slotId);requireReading(patch.text,originals[i].original,glossary,i);});
  }
}
