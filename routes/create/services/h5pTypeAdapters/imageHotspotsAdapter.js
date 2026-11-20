import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Only the server's validated WeakMap identity supplies native library/params.
// Ref-shaped API JSON or a client-authored native property cannot forge it.
export function convertImageHotspotsToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
