import { createStudioOwnedImageDescriptionStrategy } from './studioOwnedImageDescriptionStrategy.js';
import { COLLAGE_DEFINITION } from './collageActivityContracts.js';
import { CollageOwnedTemplatePolicy } from './ownedMediaPolicies/collageOwnedTemplatePolicy.js';
export const collageAuthoringStrategy=createStudioOwnedImageDescriptionStrategy({type:'collage',definition:COLLAGE_DEFINITION,policy:CollageOwnedTemplatePolicy});
