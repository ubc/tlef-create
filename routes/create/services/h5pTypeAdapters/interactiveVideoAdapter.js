import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Native timed interaction/media identity comes only from the server's scoped immutable
// materialization, never a model path or a client-native parameters object.
export function convertInteractiveVideoToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
