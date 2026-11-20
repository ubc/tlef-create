import { createHash } from 'node:crypto';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';
import { syntheticOwnedMp4, syntheticOwnedWebm, syntheticOwnedVTT } from './ownedMediaVideoFixture.js';

const copy = value => structuredClone(value);
const copyright = title => ({ license: 'CC BY', version: '4.0', title, author: 'Synthetic QA teacher', year: '2026' });
const metadata = title => ({ title, extraTitle: title, license: 'CC BY', licenseVersion: '4.0',
  authors: [{ name: 'Synthetic QA teacher', role: 'Author' }], licenseExtras: 'Preserve all teacher scenes, routing, keys and attribution',
  changes: [{ date: '16-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Teacher-authored multi-scene tour' }] });
function wav() {
  const n = 1600, out = Buffer.alloc(44 + n * 2); out.write('RIFF'); out.writeUInt32LE(out.length - 8,4); out.write('WAVE',8);
  out.write('fmt ',12);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(16000,24);
  out.writeUInt32LE(32000,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)out.writeInt16LE(Math.round(Math.sin(i/16000*440*Math.PI*2)*3000),44+i*2);return out;
}
// Real licensed geometric PNGs and generated WAV/MP4/WebM/VTT bytes. The text
// documents teacher context, never a claim that AI inspected scene textures.
export function virtualTourOwnedFixture({ sceneTypes = ['static','360'], actions = 'reading', audio = false,
  descriptions = true } = {}) {
  const teacher = agamottoOwnedFixture('alpha', 2), files = new Map();
  let child = 0;
  const action = (library,params,title) => ({ library,params,subContentId:`18000000-0000-4000-8000-${String(++child).padStart(12,'0')}`,metadata:metadata(title) });
  const audioFile = { path:'audio/teacher-tour.wav',mime:'audio/wav',copyright:copyright('Teacher tour tone') };
  if(audio || actions==='all') files.set(audioFile.path,wav());
  const scenes = sceneTypes.map((sceneType,index) => {
    const original = teacher.params.items[index % teacher.params.items.length].image.params.file;
    const scenesrc = {...copy(original),path:`images/teacher-scene-${index+1}.png`};files.set(scenesrc.path,Buffer.from(teacher.images.get(original.path)));
    const sceneId=index===0?0:index*7;
    return { sceneType,showBackButton:true,sceneId,scenename:`Teacher scene ${index+1}`,scenesrc,
      ...(descriptions&&{scenedescription:`<p>Teacher reading for scene ${index+1}: recall the existing course relationship.</p>`}),
      cameraStartPosition:'-2.0943951023931953,0',interactions:[],iconType:index?'plus':'arrow',...(audio&&{audio:[copy(audioFile)]}) };
  });
  scenes.forEach((scene,index) => {
    const position = scene.sceneType==='static'?'30%,30%':'-1,0.2';
    const add = (a,n) => scene.interactions.push({labelText:`Teacher interaction ${n}`,label:{labelPosition:'inherit',showLabel:'inherit'},action:a,interactionpos:position});
    if(scenes.length>1)add(action('H5P.GoToScene 0.1',{nextSceneId:scenes[(index+1)%scenes.length].sceneId},'Teacher destination'),1);
    add(action('H5P.AdvancedText 1.1',{text:`<p>Teacher popup ${index+1}: written course context.</p>`},`Teacher reading popup ${index+1}`),2);
  });
  if(actions==='all') {
    const target=scenes[0],position=target.sceneType==='static'?'60%,60%':'-0.5,0.1';
    const add=(a)=>target.interactions.push({labelText:`Teacher ${a.library.split(' ')[0]}`,label:{labelPosition:'right',showLabel:'show'},action:a,interactionpos:position});
    const imageFile=copy(scenes[0].scenesrc);
    add(action('H5P.Image 1.1',{file:imageFile,decorative:false,alt:'Teacher supplied image alternative',title:'Teacher hover',contentName:'Teacher image',expandImage:'Expand',minimizeImage:'Minimize'},'Teacher image popup'));
    add(action('H5P.Audio 1.5',{files:[copy(audioFile)],playerMode:'full',fitToWrapper:false,controls:true,autoplay:false,playAudio:'Play teacher audio',pauseAudio:'Pause teacher audio',contentName:'Teacher audio',audioNotSupported:'No audio'},'Teacher audio popup'));
    const mp4={path:'video/teacher-tour.mp4',mime:'video/mp4',copyright:copyright('Teacher video'),codecs:'avc1.42C00A, mp4a.40.2'};
    const webm={path:'video/teacher-tour.webm',mime:'video/webm',copyright:copyright('Teacher second video encoding')};
    const track={path:'tracks/teacher-tour.vtt',mime:'text/vtt',copyright:copyright('Teacher captions')};
    files.set(mp4.path,syntheticOwnedMp4());files.set(webm.path,syntheticOwnedWebm());files.set(track.path,syntheticOwnedVTT());
    add(action('H5P.Video 1.6',{sources:[mp4,webm],visuals:{poster:imageFile,fit:true,controls:true},playback:{autoplay:false,loop:false},
      a11y:[{label:'Teacher captions',kind:'captions',srcLang:'en',track}]},'Teacher video popup'));
    add(action('H5P.Summary 1.10',{intro:'<p>Choose the existing teacher statement.</p>',summaries:[{summary:['Teacher correct statement.','Teacher alternative.'],tip:'<p>Teacher hint.</p>'}],
      overallFeedback:[{from:0,to:100,feedback:'Teacher summary feedback'}]},'Teacher summary popup'));
    add(action('H5P.SingleChoiceSet 1.11',{choices:[{question:'<p>Existing teacher question?</p>',answers:['Teacher correct answer.','Teacher alternative.']}],
      overallFeedback:[{from:0,to:100,feedback:'Teacher choice feedback'}],behaviour:{autoContinue:false,timeoutCorrect:2000,timeoutWrong:3000,soundEffectsEnabled:false,enableRetry:true,enableSolutionsButton:true,passPercentage:100}},'Teacher choice popup'));
  }
  const parameters={threeImage:{scenes,startSceneId:scenes[0]?.sceneId??0,...(audio&&{audio:[copy(audioFile)]})},
    behaviour:{sceneRenderingQuality:'low',label:{labelPosition:'right',showLabel:true},...(audio&&{audio:[copy(audioFile)]})},
    l10n:{title:'Teacher virtual tour',playAudioTrack:'Play teacher track',pauseAudioTrack:'Pause teacher track',sceneDescription:'Teacher scene description',resetCamera:'Reset camera',submitDialog:'Submit',closeDialog:'Close',expandButtonAriaLabel:'Expand label',backgroundLoading:'Loading teacher scene...',noContent:'No teacher content'}};
  return {source:{library:'H5P.ThreeImage 0.5',parameters,metadata:metadata('Teacher multi-scene virtual tour')},files,
    media:[...files].map(([filename,bytes])=>({filename,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})),
    qualification:'Synthetic licensed media and teacher-defined scenes/routes/children; no image, video or audio content certification or browser claim.'};
}
