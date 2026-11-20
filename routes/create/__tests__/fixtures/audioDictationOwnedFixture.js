import { createHash } from 'node:crypto';

// Legal deterministic PCM16 WAV transport fixtures, not a claim of spoken
// transcripts or real learner playback. Browser QA uses independently generated
// synthetic speech with the same paths/teacher transcripts.
function pcmWav(frequency, frames) {
  const bytes=Buffer.alloc(44+frames*2);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVE',8);
  bytes.write('fmt ',12);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);
  bytes.write('data',36);bytes.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)bytes.writeInt16LE(Math.round(1000*Math.sin(2*Math.PI*frequency*i/16000)),44+i*2);
  return bytes;
}
export function audioDictationOwnedFixture({retry=true,slow=true}={}) {
  const files=new Map();
  const audio=(index,slower=false)=>{
    const path=`audios/teacher-${index}${slower?'-slow':''}.wav`;
    files.set(path,pcmWav(180+index*80,slower?3200:1600));
    return {path,mime:'audio/wav',copyright:{license:'CC BY',version:'4.0',author:'Synthetic QA teacher',title:`Teacher recording ${index}${slower?' slow':''}`}};
  };
  const sentences=['Colors|Colours inspire artists.','Rain fills rivers.'].map((text,i)=>({description:`Teacher sentence ${i+1} "speaker" &amp; source`,
    sample:[audio(i+1)],...(slow?{sampleAlternative:[audio(i+1,true)]}:{}),text}));
  const source={library:'H5P.Dictation 1.3',metadata:{title:'Teacher listening and transcription',extraTitle:'Teacher listening and transcription',license:'CC BY',licenseVersion:'4.0',
    authors:[{name:'Synthetic QA teacher',role:'Author'}],licenseExtras:'Retain complete recording attribution',
    changes:[{date:'15-10-26 12:00:00',author:'Synthetic QA teacher',log:'Teacher recordings and transcripts'}]},parameters:{
    taskDescription:'<div>Listen to the existing teacher recordings and write what you hear.</div><div>Keep the original transcription task.</div>',sentences,
    overallFeedback:[{from:0,to:100,feedback:'Compare your typed words with the preserved teacher recording.'}],
    behaviour:{scoring:{ignorePunctuation:true,zeroMistakeMode:false,typoFactor:'100'},
      textual:{wordSeparator:' ',overrideRTL:'auto',autosplit:true},feedbackPresentation:{customTypoDisplay:false,alternateSolution:'first'},
      enableRetry:retry,enableSolutionsButton:true,enableSolutionOnCheck:false,shuffleSentences:'never'}
  }};
  return{source,files,media:[...files].map(([filename,bytes])=>({filename,sha256:createHash('sha256').update(bytes).digest('hex')})),
    qualification:'Deterministic legal WAV byte fixtures; no speech, listening alignment or audibility claim.'};
}
