import { createOwnedImageDescriptionPolicy } from './ownedImageDescriptionPolicy.js';
export const COLLAGE_LIBRARY='H5P.Collage 0.3';
export const CollageOwnedTemplatePolicy=createOwnedImageDescriptionPolicy('collage');
export const collageNativeReviewContext=CollageOwnedTemplatePolicy.nativeReviewContext;
export const collageDescriptionSlots=CollageOwnedTemplatePolicy.descriptionSlots;
