import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// The exact native library and parameters come from the server's WeakMap.
// A reference or client-authored native property cannot manufacture this state.
export function convertAgamottoToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
