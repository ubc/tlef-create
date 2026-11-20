import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Only the server's owned WeakMap identity supplies exact native params/library.
// Raw JSON, copied refs and model-authored media cannot substitute for it.
export function convertImageJuxtapositionToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
