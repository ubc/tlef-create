import { randomUUID } from 'node:crypto';
import { resolveMediaActivityVersion } from './h5pMediaVersionService.js';
import { createH5PMediaToken } from '../utils/h5pMediaToken.js';
import { isOwnedMediaActivityType, getOwnedMediaActivityDefinition } from './ownedMediaActivityContracts.js';
import { mapH5PMediaPaths } from '../utils/h5pMediaReferences.js';
import { AR_SCAVENGER_TYPE } from './arScavengerActivityContracts.js';

// Only a server-owned object identity can reach the synchronous H5P adapter.
// Raw API content cannot manufacture a validated native document property.
const materialized = new WeakMap();
const arSources = new WeakMap();
export const getMaterializedArScavengerSource = question => arSources.get(question);
export function getMaterializedMediaQuestion(question) {
  const runnable = materialized.get(question);
  if (!runnable) throw Object.assign(new Error('Resolve the owned media version before rendering this activity.'), { code: 'H5P_MEDIA_NOT_MATERIALIZED', status: 422 });
  return structuredClone(runnable);
}

export function createMediaPreviewURLs(document, { owner, quizId, basePath = '/api/create/h5p-preview/media-assets' }) {
  return Object.fromEntries((document.packaging?.mediaAssets || []).filter(asset => asset.receiptId === undefined && asset.materialImageReceiptId === undefined).map(asset => {
    const token = createH5PMediaToken({ userId: owner, quizId, questionId: asset.questionId, versionId: asset.versionId,
      versionDigest: asset.versionDigest, assetPath: asset.sourcePath });
    return [asset.path, `${basePath}/${asset.versionId}/${asset.sourcePath.split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(token)}`];
  }));
}

export async function materializeMediaQuestions(quiz, { owner = quiz.createdBy, quizId = quiz._id } = {}) {
  if (!quiz.questions.some(question => isOwnedMediaActivityType(question.type))) return { quiz, assets: [] };
  const assets = new Map(), versions = new Map(), questions = [];
  for (const original of quiz.questions) {
    if (!isOwnedMediaActivityType(original.type)) { questions.push(original); continue; }
    const question = original.toObject?.() || { ...original };
    const id = question.content?.nativeActivityVersionId;
    let version = versions.get(String(id));
    if (!version) { version = await resolveMediaActivityVersion(id, { owner: String(owner || ''), quizId: String(quizId || '') }); versions.set(String(id), version); }
    if (version.library !== getOwnedMediaActivityDefinition(original.type).library) {
      throw Object.assign(new Error('The owned media version belongs to another activity type.'), { code: 'H5P_MEDIA_TYPE', status: 404 });
    }
    if (question.type === AR_SCAVENGER_TYPE) {
      // AR is an isolated root. Preserve its full resource hierarchy so model
      // URIs keep resolving relative to their original model filename.
      materialized.set(question, { library: version.library, params: JSON.parse(JSON.stringify(version.parameters)),
        metadata: JSON.parse(JSON.stringify(version.metadata)), subContentId: randomUUID() });
      arSources.set(question, version); questions.push(question); continue;
    }
    const paths = new Map(version.assets.map(asset => [asset.path, `media/${version.id}/${asset.path}`]));
    materialized.set(question, { library: version.library, params: mapH5PMediaPaths(version.parameters, path => paths.get(path)),
      metadata: version.metadata, subContentId: randomUUID() });
    for (const asset of version.assets) assets.set(paths.get(asset.path), { ...asset, path: paths.get(asset.path),
      versionId: version.id, versionDigest: version.digest, sourcePath: asset.path, questionId: String(question._id),
      bytes: version.files.get(asset.path) });
    questions.push(question);
  }
  return { quiz: { ...(quiz.toObject?.() || quiz), questions }, assets: [...assets.values()] };
}
