import { createHash } from 'node:crypto';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';
import { audioDictationOwnedFixture } from './audioDictationOwnedFixture.js';

// Teacher-authored geometric PNGs and legal PCM WAV transport fixtures. The
// source array is the fixed teacher ordering key; no visual/audio inference.
export function imageSequencingOwnedFixture({ audio = true, multiAudio = false, retry = true,
  solution = true, resume = true, imageCount = 3 } = {}) {
  const pictures = agamottoOwnedFixture('alpha',3), sound = audioDictationOwnedFixture();
  const files = new Map(), imageInputs = pictures.params.items;
  const sequenceImages = Array.from({length:imageCount},(_,index)=>{
    const base=imageInputs[index%3].image.params.file,image=structuredClone(base);
    image.path=`images/sequence-${index+1}.png`;files.set(image.path,Buffer.from(pictures.images.get(base.path)));
    const item={image,imageDescription:`Teacher step ${index+1} "original" &amp; 中文`};
    if(audio&&index===0) {
      const sources=[...sound.files];item.audio=sources.slice(0,multiAudio?2:1).map(([filename,bytes],encoding)=>{
        const path=`audios/sequence-${index+1}-${encoding+1}.wav`;files.set(path,Buffer.from(bytes));
        return {path,mime:'audio/wav',copyright:{license:'CC BY',version:'4.0',author:`Teacher encoding ${encoding+1}`,title:'Original optional teacher audio'}};
      });
    } else if(audio&&index===1)item.audio=[];
    return item;
  });
  const source={library:'H5P.ImageSequencing 1.1',metadata:{title:'Teacher image ordering activity',extraTitle:'Teacher image ordering activity',
    license:'CC BY',licenseVersion:'4.0',authors:[{name:'Synthetic QA teacher',role:'Author'}],
    licenseExtras:'Retain all teacher image and optional audio attribution',
    changes:[{date:'16-10-26 12:00:00',author:'Synthetic QA teacher',log:'Teacher source image order and caption/audio bindings'}]},parameters:{
    taskDescription:'Arrange the existing teacher images in their original source order.',
    altTaskDescription:'Use Space to select the existing teacher card and arrow keys to move it.',sequenceImages,
    behaviour:{enableSolution:solution,enableRetry:retry,enableResume:resume},
    l10n:{totalMoves:'Teacher total moves',timeSpent:'Teacher time',score:'Teacher @score of @total points',checkAnswer:'Teacher Check',
      tryAgain:'Teacher Retry',showSolution:'Teacher Show Solution',resume:'Teacher Resume',audioNotSupported:'Teacher Audio Error',
      ariaPlay:'Play teacher audio',ariaMoveDescription:'Moved @cardDesc from @posSrc to @posDes',ariaCardDesc:'Teacher image item'}
  }};
  return{source,files,media:[...files].map(([filename,bytes])=>({filename,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})),
    qualification:'Real geometric PNGs and deterministic legal PCM WAV transport bytes; no browser decoding, audible speech or visual/key certification claim.'};
}
