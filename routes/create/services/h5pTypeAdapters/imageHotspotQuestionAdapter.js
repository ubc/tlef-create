import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Geometry, answer flags, feedback and the background are trusted only through
// the server-owned materialization WeakMap; client/model JSON has no authority.
export function convertImageHotspotQuestionToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
