import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Exact native flat image files and matching identities come only from the
// server's owned WeakMap object. Raw API/model JSON cannot supply parameters.
export function convertImagePairToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
