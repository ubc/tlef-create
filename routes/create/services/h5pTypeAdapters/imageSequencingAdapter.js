import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// The teacher owns source order/key and all media; only a server-hydrated
// WeakMap identity can supply native parameters to this synchronous adapter.
export function convertImageSequencingToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
