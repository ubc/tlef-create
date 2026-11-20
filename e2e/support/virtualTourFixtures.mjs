import { createHash } from 'node:crypto';
import { virtualTourOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/virtualTourOwnedFixture.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';
import { virtualTourFixturePlainText, virtualTourReadingTextFixture } from '../../scripts/e2e-virtual-tour-model.mjs';

export const virtualTourSha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const virtualTourHTML=text=>text?'<p>'+text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r\n','\n').replaceAll('\r','\n').replaceAll('\n','<br />')+'</p>':'';
function tone(){const rate=22050,n=rate*3,bytes=Buffer.alloc(44+n*2);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)bytes.writeInt16LE(Math.round(Math.sin(i*440*2*Math.PI/rate)*5000),44+i*2);return bytes;}
export function virtualTourOwnedFixture({variant='alpha',start='static'}={}){
  if(!['alpha','beta'].includes(variant)||!['static','360'].includes(start))throw new Error('Choose an explicit teacher fixture profile.');
  const source=backendFixture({sceneTypes:['static','360'],actions:'all',audio:true}),params=structuredClone(source.source.parameters),metadata=structuredClone(source.source.metadata),files=new Map([...source.files].map(([name,b])=>[name,Buffer.from(b)]));
  metadata.title=metadata.extraTitle=`Teacher ${variant} safety tour`;
  const scenes=params.threeImage.scenes;params.threeImage.startSceneId=start==='static'?0:7;
  params.l10n.sceneDescription='Teacher scene description';params.l10n.closeDialog='Close';params.l10n.resetCamera='Reset camera';
  files.set('audio/teacher-tour.wav',tone());
  const positions=['10%,14%','40%,14%','70%,14%','10%,48%','40%,48%','70%,48%','40%,80%'];
  const labels={'H5P.GoToScene 0.1':'Go to panorama','H5P.AdvancedText 1.1':'Open safety reading','H5P.Image 1.1':'Open teacher image','H5P.Audio 1.5':'Play teacher audio','H5P.Video 1.6':'Open teacher video','H5P.Summary 1.10':'Open safety Summary','H5P.SingleChoiceSet 1.11':'Open safety choice'};
  for(const [index,scene]of scenes.entries()){
    scene.scenename=index?'Teacher panorama scene':'Teacher static scene';
    scene.scenedescription=virtualTourHTML(index?'Teacher scene 2: reporting hazards protects workers.':'Teacher scene 1: safety inspections reduce risks.');
    scene.cameraStartPosition=index?'-1.1,0':'0,0';
    scene.interactions.forEach((item,i)=>{
      item.label={labelPosition:'right',showLabel:'show'};item.labelText=index?(item.action.library==='H5P.GoToScene 0.1'?'Return to static':'Panorama safety reading'):labels[item.action.library];
      item.interactionpos=index?(i?' -1.25,-0.15'.trim():'-0.9,0.15'):positions[i];
      const p=item.action.params;
      if(item.action.library==='H5P.AdvancedText 1.1')p.text=virtualTourHTML(index?'Teacher popup 2: report hazards promptly to protect workers.':'Teacher popup 1: inspect safety equipment before use.');
      if(item.action.library==='H5P.Summary 1.10'){p.intro='<p>Apply the teacher safety rule.</p>';p.summaries[0].summary=['Safety inspections reduce risks.','Safety inspections increase risks.'];p.summaries[0].tip='<p>Use the original teacher safety statement.</p>';}
      if(item.action.library==='H5P.SingleChoiceSet 1.11'){p.choices[0].question='<p>Which action helps protect workers?</p>';p.choices[0].answers=['Reporting hazards protects workers.','Ignoring hazards protects workers.'];}
    });
  }
  if(variant==='beta'){
    const alternative=agamottoOwnedFixture('beta',2);
    for(const[i,scene]of scenes.entries()){const file=alternative.params.items[i].image.params.file;files.set(scene.scenesrc.path,Buffer.from(alternative.images.get(file.path)));}
  }
  const childLibraries=[...new Set(scenes.flatMap(s=>s.interactions.map(i=>i.action.library)))];
  return {variant,start,library:source.source.library,nativeVersion:'0.5.8',title:metadata.title,params,metadata,files,images:files,childLibraries,
    media:[...files].map(([filename,bytes])=>({filename,sha256:virtualTourSha(bytes),bytes:bytes.length})),
    qualification:'Teacher-authored licensed synthetic scenes, safety questions, three-second tone and MP4/WebM/VTT. No image interpretation, listening certification or AI-authored visual key.'};
}
export function virtualTourSlotRecords(fixture){const slots=[];for(const[i,scene]of fixture.params.threeImage.scenes.entries()){
  slots.push({kind:'description',path:['threeImage','scenes',i,'scenedescription'],text:virtualTourFixturePlainText(scene.scenedescription)});
  for(const[j,item]of scene.interactions.entries())if(item.action.library==='H5P.AdvancedText 1.1')slots.push({kind:'body',path:['threeImage','scenes',i,'interactions',j,'action','params','text'],text:virtualTourFixturePlainText(item.action.params.text)});
}return slots;}
export function virtualTourGroundedFixture(glossary,options={}){const fixture=virtualTourOwnedFixture(options);virtualTourSlotRecords(fixture).forEach((slot,i)=>{let p=fixture.params;for(const key of slot.path.slice(0,-1))p=p[key];p[slot.path.at(-1)]=virtualTourHTML(virtualTourReadingTextFixture(glossary,slot.text,i));});return fixture;}
export const createOwnedVirtualTourPackage=createOwnedImagePackage;
// No guessed Lumi normalization exemption. Actual saved archives must match this
// source oracle exactly; any genuine editor serialization difference is a finding.
export const virtualTourLumiSaveFixture=fixture=>({...fixture,params:structuredClone(fixture.params),metadata:structuredClone(fixture.metadata)});
// Only after the actual official human Form Save. Independent all-seven-action
// constructor/Save measurement proves this absent-only root default; no private,
// model, source-import or native-AI boundary uses this expected copy.
export function virtualTourAfterHumanFormSaveFixture(fixture){
  const copy=virtualTourLumiSaveFixture(fixture);
  if(!Object.hasOwn(copy.metadata,'defaultLanguage'))copy.metadata.defaultLanguage='en';
  return copy;
}
