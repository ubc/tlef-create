import { createStudioOwnedImageDescriptionStrategy } from './studioOwnedImageDescriptionStrategy.js';
import { IMAGE_SLIDER_DEFINITION } from './imageSliderActivityContracts.js';
import { ImageSliderOwnedTemplatePolicy } from './ownedMediaPolicies/imageSliderOwnedTemplatePolicy.js';
export const imageSliderAuthoringStrategy=createStudioOwnedImageDescriptionStrategy({type:'image-slider',definition:IMAGE_SLIDER_DEFINITION,policy:ImageSliderOwnedTemplatePolicy});
