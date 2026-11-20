import { isDeepStrictEqual } from 'node:util';
import H5PContent from '../models/H5PContent.js';
import { getEditor, toLumiUser } from './lumiService.js';
import { getStudioCatalog } from './h5pStudioCatalog.js';
import { AR_SCAVENGER_LIBRARY } from './arScavengerActivityContracts.js';
import { admitArScavengerStoreInventory } from './arScavengerStoreInventory.js';
import { certifyArScavengerPreviewDocument, prepareArScavengerPreviewDocument } from './arScavengerPreviewPolicy.js';

const clone = value => JSON.parse(JSON.stringify(value));
const fail = (message, code, status) => { throw Object.assign(new Error(message), { code, status }); };
export function createOwnedArScavengerPreviewResolver({
  findOwned = (contentId, owner) => H5PContent.findOne({ lumiContentId: contentId, owner }),
  readContent = async (contentId, owner) => {
    const editor = getEditor(); if (!editor) fail('The H5P runtime is starting.', 'H5P_EDITOR_NOT_READY', 503);
    const result = await editor.getContent(contentId, toLumiUser({ id: owner }));
    return { library: result.library, parameters: result.params.params, metadata: result.params.metadata };
  },
  readAsset = async (contentId, filename, owner) => {
    const editor = getEditor(); if (!editor) fail('The H5P runtime is starting.', 'H5P_EDITOR_NOT_READY', 503);
    const stream = await editor.contentManager.getContentFileStream(contentId, filename, toLumiUser({ id: owner }));
    const parts = []; let bytes = 0;
    try { for await (const part of stream) { if ((bytes += part.length) > 10 * 1024 * 1024) fail('The AR resource exceeds its limit.', 'AR_PREVIEW_UNSAFE', 422); parts.push(part); } }
    finally { stream.destroy?.(); }
    return Buffer.concat(parts);
  },
  libraries = () => getStudioCatalog().libraries
} = {}) {
  return async function resolveOwnedArScavengerPreview({ contentId, owner } = {}) {
    if (typeof owner !== 'string' || !/^[a-f\d]{24}$/iu.test(owner)
      || typeof contentId !== 'string' || !/^[\w-]{1,200}$/u.test(contentId)) fail('H5P content not found.', 'H5P_MEDIA_NOT_FOUND', 404);
    const owned = async () => {
      const record = await findOwned(contentId, owner);
      if (!record || String(record.owner) !== owner || record.lumiContentId !== contentId) fail('H5P content not found.', 'H5P_MEDIA_NOT_FOUND', 404);
    };
    await owned(); const source = clone(await readContent(contentId, owner));
    if (source.library !== AR_SCAVENGER_LIBRARY) return { camera: false, recording: false, popups: false };
    try {
      const admitted = await admitArScavengerStoreInventory({ document: source, libraries: libraries(),
        readAsset: filename => readAsset(contentId, filename, owner) });
      const document = { library: source.library, parameters: clone(admitted.parameters), metadata: clone(admitted.metadata),
        packaging: { arScavenger: { assets: admitted.typedAssets }, arSourceMetadata: clone(admitted.metadata),
          arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: admitted.files.get(asset.path) })) } };
      await certifyArScavengerPreviewDocument(document, { sourceDocument: source, files: admitted.files, libraries: libraries() });
      await owned(); const after = await readContent(contentId, owner);
      if (!isDeepStrictEqual(clone(after), clone(source))) fail('The AR activity changed during preview validation.', 'AR_PREVIEW_UNSAFE', 422);
      return prepareArScavengerPreviewDocument(document);
    } catch (error) {
      if (error.code === 'H5P_MEDIA_NOT_FOUND') throw error;
      fail('AR camera preview requires the unchanged verified owned activity and complete resources.', 'AR_PREVIEW_UNSAFE', 422);
    }
  };
}
export const resolveOwnedArScavengerPreview = createOwnedArScavengerPreviewResolver();
