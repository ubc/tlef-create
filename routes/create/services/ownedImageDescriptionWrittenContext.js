import {getOwnedImageDescriptionNativeCodec} from './ownedImageDescriptionNativeCodec.js';
import {OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE,descriptionSurfaces,descriptionFail as fail,normalizeOwnedImageDescriptionPlain} from './ownedImageDescriptionContracts.js';
const own=(v,k)=>Object.hasOwn(v||{},k),object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),copy=v=>structuredClone(v);
const codecFor=(type,codec)=>codec||getOwnedImageDescriptionNativeCodec(type);
export function projectOwnedImageDescriptionField(type,field,codec){
  const result=codec.projectExisting({type,...field});
  if(!object(result)||typeof result.plain!=='string'||typeof result.useful!=='boolean')fail('The measured description projection returned invalid data.');
  if(result.useful)normalizeOwnedImageDescriptionPlain(result.plain);
  codec.assertExistingPipelineStable({type,...field},result);return result;
}
export function ownedImageDescriptionWrittenContext(type,parameters,metadata,{codec}={}) {
  codec=codecFor(type,codec);
  if(!object(metadata)||typeof metadata.title!=='string'||!metadata.title.trim())fail('Keep the complete trusted original root activity title.');
  const eligible=descriptionSurfaces(type,parameters),all=descriptionSurfaces(type,parameters,{all:true});
  const inventory=eligible.map(field=>({image:field.index+1,kind:field.kind,present:field.present,
    ...(field.present&&{originalVisible:projectOwnedImageDescriptionField(type,field,codec).plain})}));
  // Hidden extras/decorative alt are immutable native tree data. Do not impose
  // the writable255/8000/context bounds on those noneligible values or duplicate
  // their complete raw strings here. The reviewer also receives full native
  // candidate content within the independently checked100000 envelope.
  const hidden=all.filter(field=>!field.eligible),hiddenState={
    noneligibleFieldCount:hidden.length,presentFieldCount:hidden.filter(f=>f.present).length,
    ...(type==='collage'&&{hiddenClipCount:parameters.collage.clips.length-parameters.collage.template.split('-').reduce((n,v)=>n+Number(v),0)})};
  const childTitles=type==='image-slider'?parameters.imageSlides.map((slide,index)=>({image:index+1,
    ...(own(slide.metadata,'title')&&{slideTitle:slide.metadata.title}),
    ...(own(slide.params.image.metadata,'title')&&{imageTitle:slide.params.image.metadata.title})})):[];
  const context={trustedBaselineActivityTitle:metadata.title,originalTeacherMetadata:copy(metadata),originalTeacherDescriptions:inventory,
    protectedHiddenDescriptionState:hiddenState,...(childTitles.length&&{originalTeacherChildTitles:childTitles}),reviewTask:OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE};
  if(JSON.stringify(context).length>12000)fail('The complete original written context exceeds this12000-character AI lane. Save a smaller template and pin a new copy; no original descriptions are truncated.');
  return context;
}
