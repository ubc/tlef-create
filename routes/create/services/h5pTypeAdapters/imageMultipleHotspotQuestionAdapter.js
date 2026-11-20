import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// The teacher owns visual regions/key and all media; only a server-hydrated
// WeakMap identity can supply native parameters to this synchronous adapter.
export function convertImageMultipleHotspotQuestionToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
