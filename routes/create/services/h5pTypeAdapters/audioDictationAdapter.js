import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';

// Audio bytes and transcription answers belong to the resolved teacher version.
export function convertAudioDictationToH5P(question) {
  return getMaterializedMediaQuestion(question);
}
