import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Native scene/media identity comes only from the server's scoped immutable
// materialization, never a model path or a client-native parameters object.
export function convertVirtualTourToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
