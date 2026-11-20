// Native-only synthetic teacher fixture. No AI image/key interpretation.
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
export const imageMultipleHotspotNativeSha = bytes => createHash('sha256').update(bytes).digest('hex');
const crc32 = bytes => {
  let value = 0xffffffff;
  for (const byte of bytes) { value ^= byte; for (let i=0;i<8;i++) value=(value>>>1)^((value&1)?0xedb88320:0); }
  return (value^0xffffffff)>>>0;
};
function chunk(name, bytes) {
  const type=Buffer.from(name), out=Buffer.alloc(bytes.length+12);out.writeUInt32BE(bytes.length);type.copy(out,4);bytes.copy(out,8);
  out.writeUInt32BE(crc32(Buffer.concat([type,bytes])),bytes.length+8);return out;
}
function png() {
  const width=600,height=360,raw=Buffer.alloc(height*(1+width*4));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const at=y*(1+width*4)+1+x*4;let color=[246,247,250];
    if(((x-75)/75)**2+((y-45)/45)**2<=1)color=[31,160,88];
    if(x>=210&&x<360&&y>=18&&y<108)color=[37,91,205];
    if(x>=360&&x<480&&y>=216&&y<288)color=[208,48,65];
    raw[at]=color[0];raw[at+1]=color[1];raw[at+2]=color[2];raw[at+3]=255;
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
export function imageMultipleHotspotNativeFixture({ order='incorrect-first', threshold=2, retry=true }={}) {
  const regions=[
    { tag:'incorrect', correct:false, feedback:'Teacher incorrect region', shape:{x:60,y:60,width:20,height:20,figure:'rectangle'} },
    { tag:'correct-circle', correct:true, feedback:'Teacher found', shape:{x:0,y:0,width:25,height:25,figure:'circle'} },
    { tag:'correct-rectangle', correct:true, feedback:'Teacher found', shape:{x:35,y:5,width:25,height:25,figure:'rectangle'} }
  ];
  const ordered=order==='correct-first'?[regions[1],regions[0],regions[2]]:order==='two-incorrect-first'?
    [regions[0],{...regions[2],correct:false,feedback:'Teacher second incorrect region'},regions[1]]:regions;
  const image=png(),filename='images/teacher-multiple-hotspots.png';
  const params={imageMultipleHotspotQuestion:{
    backgroundImageSettings:{questionTitle:'Teacher existing multiple hotspot targets',backgroundImage:{path:filename,mime:'image/png',width:600,height:360,
      copyright:{title:'Teacher synthetic regions',author:'Synthetic QA teacher',license:'CC BY',version:'4.0'}}},
    hotspotSettings:{taskDescription:`Select ${threshold===1?'one':'the two'} existing teacher-defined correct regions.`,hotspotName:'teacher targets',numberHotspots:threshold,
      hotspot:ordered.map(region=>({userSettings:{correct:region.correct,feedbackText:region.feedback},computedSettings:{...region.shape}})),
      noneSelectedFeedback:'Teacher empty region',alreadySelectedFeedback:'Teacher already selected'}},behaviour:{enableRetry:retry}};
  return {library:'H5P.ImageMultipleHotspotQuestion 1.0',params,metadata:{title:'Teacher multiple hotspot native QA',extraTitle:'Teacher multiple hotspot native QA',
    license:'CC BY',licenseVersion:'4.0',authors:[{name:'Synthetic QA teacher',role:'Author'}]},files:new Map([[filename,image]]),
    regions:ordered.map((region,sourceIndex)=>({...region,sourceIndex})),image:{filename,width:600,height:360,sha256:imageMultipleHotspotNativeSha(image)},
    qualification:'Teacher-predefined geometric PNG regions/key; no image interpretation. Native hidden Retry and public host reset/solution contracts are evaluated separately.'};
}
