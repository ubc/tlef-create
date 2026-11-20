import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Image options, their native identities and the teacher key come only from
// the server-owned materialization, never from client/model content fields.
export function convertMultimediaChoiceToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
