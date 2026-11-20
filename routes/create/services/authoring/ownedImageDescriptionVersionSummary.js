import { collageDescriptionSlots, COLLAGE_LIBRARY } from '../ownedMediaPolicies/collageOwnedTemplatePolicy.js';
import { imageSliderDescriptionSlots, IMAGE_SLIDER_LIBRARY } from '../ownedMediaPolicies/imageSliderOwnedTemplatePolicy.js';
export async function ownerImageDescriptionVersionSummary(version,owner,{read}={}) {
  if(![COLLAGE_LIBRARY,IMAGE_SLIDER_LIBRARY].includes(version.library))return{};
  if(String(version.owner)!==String(owner))throw Object.assign(new Error('This version is unavailable.'),{code:'AUTHORING_NOT_FOUND',status:404});
  // A JSON-only SDK read of this exact owner/version is the same document
  // viewed.contentId serves. No seed, generated slot inventory or old summary
  // is a fallback. Other49 types make no SDK request here.
  try {
    const readJSON=read||(await import('./artifactVersionService.js')).readNative;
    const actual=await readJSON(version.contentId,String(owner));
    if(actual?.library!==version.library||!actual?.params?.params)return{};
    const descriptionSlots=(actual.library===COLLAGE_LIBRARY?collageDescriptionSlots:imageSliderDescriptionSlots)(actual.params.params);
    return{descriptionSlots};
  } catch { return{}; } // Missing/unrepresentable current content is unavailable.
}
