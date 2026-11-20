import { installOwnedImageDescriptionCanonicalCases } from '../fixtures/ownedImageDescriptionCanonicalCases.js';
import { imageSliderOwnedFixture } from '../fixtures/imageSliderOwnedFixture.js';
await installOwnedImageDescriptionCanonicalCases({type:'image-slider',fixture:imageSliderOwnedFixture,adapterModule:'../../services/h5pTypeAdapters/imageSliderAdapter.js',convertName:'convertImageSliderToH5P',policyModule:'../../services/ownedMediaPolicies/imageSliderOwnedTemplatePolicy.js',policyName:'ImageSliderOwnedTemplatePolicy'});
