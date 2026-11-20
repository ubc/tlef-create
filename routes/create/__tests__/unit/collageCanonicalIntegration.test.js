import { installOwnedImageDescriptionCanonicalCases } from '../fixtures/ownedImageDescriptionCanonicalCases.js';
import { collageOwnedFixture } from '../fixtures/collageOwnedFixture.js';
await installOwnedImageDescriptionCanonicalCases({type:'collage',fixture:collageOwnedFixture,adapterModule:'../../services/h5pTypeAdapters/collageAdapter.js',convertName:'convertCollageToH5P',policyModule:'../../services/ownedMediaPolicies/collageOwnedTemplatePolicy.js',policyName:'CollageOwnedTemplatePolicy'});
