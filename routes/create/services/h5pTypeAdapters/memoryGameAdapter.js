import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Ownership, immutable parameters and media files are resolved asynchronously
// before the synchronous adapter. Never accept client-authored native params.
export function convertMemoryGameToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
