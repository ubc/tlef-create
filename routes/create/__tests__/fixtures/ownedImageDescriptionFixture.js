import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';
const clone=structuredClone;
// Teacher-owned licensed synthetic geometry only; no image interpretation or
// model/network generation. Alpha/beta reuse paths with independently different
// image bytes to expose cross-version mixing.
export function ownedImageDescriptionFixture(type,{variant='alpha',hiddenExtra=false,allDecorative=false}={}) {
  const teacher=agamottoOwnedFixture(variant,3),label=type==='collage'?'Collage':'Image Slider';
  if(!['collage','image-slider'].includes(type))throw new Error('Choose the owned Collage or Image Slider fixture.');
  const title=`Teacher ${variant} ${label} resource`,metadata={...clone(teacher.metadata),title,extraTitle:title,defaultLanguage:'fr',language:'fr',
    licenseExtras:'Retain all original teacher attribution.',changes:[{date:'16-10-26 10:00:00',author:'Synthetic QA teacher',log:'Teacher image-description source'}],
    teacherOpaque:{path:'images/view-1.png',nativeReminder:'Preserve opaque attribution path literally.'}};
  let parameters;
  if(type==='collage'){
    const clips=teacher.params.items.map((item,index)=>({image:clone(item.image.params.file),alt:`Teacher ${variant} image ${index+1} alternative`,
      ...(index!==1&&{title:`Teacher ${variant} image ${index+1} hover`}),offset:{top:0,left:0},scale:1}));
    if(hiddenExtra)clips.push(hiddenExtra==='blank'?{}:{...clone(clips[2]),alt:'Hidden teacher description',title:''});
    parameters={collage:{template:'2-1',options:{heightRatio:.75,spacing:.5,frame:true},clips}};
  } else {
    parameters={imageSlides:teacher.params.items.map((item,index)=>{
      const image=clone(item.image);image.metadata.teacherOpaque={path:image.params.file.path};
      image.params.decorative=allDecorative||index===2;
      if(image.params.decorative)delete image.params.alt;else image.params.alt=`Teacher ${variant} image ${index+1} alternative`;
      if(index===1)delete image.params.title;else image.params.title=`Teacher ${variant} image ${index+1} hover`;
      return{library:'H5P.ImageSlide 1.1',subContentId:`10000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`,
        metadata:{...clone(teacher.metadata),title:`Teacher ${variant} slide ${index+1}`,teacherOpaque:{path:image.params.file.path}},params:{image}};
    }),aspectRatioMode:'custom',aspectRatio:{aspectWidth:4,aspectHeight:3},a11y:{nextSlide:'Next teacher image',prevSlide:'Previous teacher image',gotoSlide:'Teacher image %slide'}};
  }
  const source={library:type==='collage'?'H5P.Collage 0.3':'H5P.ImageSlider 1.1',parameters,metadata};
  return{source,library:source.library,params:parameters,metadata,files:new Map([...teacher.images].map(([n,b])=>[n,Buffer.from(b)])),variant,teacher};
}
