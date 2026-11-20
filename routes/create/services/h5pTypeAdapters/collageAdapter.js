import { getMaterializedMediaQuestion } from '../h5pMediaMaterialization.js';
// Existing scoped immutable-version materialization is the only authority.
export const convertCollageToH5P=question=>getMaterializedMediaQuestion(question);
