import { createHash } from 'node:crypto';
import LibraryNameModule from '@lumieducation/h5p-server/build/src/LibraryName.js';
import H5PContent from '../models/H5PContent.js';
import { getEditor, getSystemUser } from './lumiService.js';
import { buildMaterialImageNativeDocument, MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION } from './materialImageQuestionDocumentService.js';
import { materialImageDigest, materialImageFailure, materialImageQuestionIdentity,
  MATERIAL_IMAGE_REVIEW_POLICY_VERSION, MATERIAL_IMAGE_MAX_BYTES, isMaterialImageObjectId } from './materialImageQuestionContracts.js';

const LibraryName = LibraryNameModule.default || LibraryNameModule;
const copy = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw materialImageFailure(message, 'MATERIAL_IMAGE_SAVED_NATIVE', 409); };
export const MATERIAL_IMAGE_SAVED_NATIVE_VERSION = 'saved-reviewed-material-image-native-v1';
function safePath(value) {
  return typeof value === 'string' && value.length <= 500 && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/u.test(value)
    && !value.split('/').some(part => part === '.' || part === '..');
}
function pathsIn(value, result = []) {
  if (Array.isArray(value)) { for (const child of value) pathsIn(child, result); return result; }
  if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (key === 'path') result.push(child);
    else pathsIn(child, result);
  }
  return result;
}
function referenceFor(session, contract) {
  const reference = contract?.materialImageQuestion, image = contract?.materialImage;
  if (!isMaterialImageObjectId(String(session?.owner || '')) || !isMaterialImageObjectId(String(session?._id || ''))
    || contract?.library !== 'H5P.MultiChoice 1.16' || contract.reviewPolicyVersion !== MATERIAL_IMAGE_REVIEW_POLICY_VERSION
    || reference?.question?.reviewSummary?.policyVersion !== contract.reviewPolicyVersion
    || reference?.version !== MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION || reference.scopeKind !== 'authoring-session'
    || reference.scopeId !== String(session._id) || reference.receiptId !== reference.question?.content?.materialImage?.generationReceiptId
    || reference.questionHash !== materialImageQuestionIdentity(reference.question)
    || !image || reference.question.content.materialImage.materialId !== image.materialId
    || reference.question.content.materialImage.imageId !== image.imageId || reference.question.content.materialImage.sha256 !== image.sha256) {
    fail('The saved visual activity has no matching reviewed image contract. Request a new proposal.');
  }
  return reference;
}

/** Check the actual immutable Lumi version, including the bytes learners will
 * load. A completed model receipt alone never certifies a saved native file.
 * The sole allowed SDK parameter transformation is the private image filename.
 * Metadata is compared against the SDK's own deterministic metadata builder. */
export function createMaterialImageQuestionSavedNative({
  findOwnedContent = query => H5PContent.findOne(query),
  editorForRead = getEditor, userForRead = getSystemUser,
  buildDocument = buildMaterialImageNativeDocument
} = {}) {
  return async function assertSavedMaterialImageNative({ session, contract, contentId, assertActive = async () => {} } = {}) {
    if (typeof contentId !== 'string' || !contentId || contentId.length > 200 || typeof assertActive !== 'function') fail('Choose an owned saved visual activity.');
    const reference = referenceFor(session, contract);
    const owned = async () => {
      await assertActive();
      const record = await findOwnedContent({ lumiContentId: contentId, owner: session.owner, authoringSessionId: session._id });
      if (!record || String(record.owner) !== String(session.owner) || String(record.authoringSessionId) !== String(session._id)
        || record.lumiContentId !== contentId || record.mainLibrary !== 'H5P.MultiChoice') fail('The saved visual activity is no longer available in this workspace.');
      return record;
    };
    const record = await owned(), editor = editorForRead(), user = userForRead();
    if (!editor || ['getContent', 'generateContentMetadata', 'findLibrariesInParameters'].some(name => typeof editor[name] !== 'function')
      || !editor.contentManager || ['getContentFileStream', 'listContentFiles'].some(name => typeof editor.contentManager[name] !== 'function')) {
      fail('The native visual-activity verification API is unavailable.');
    }
    const expected = await buildDocument({ question: reference.question, owner: String(session.owner), scopeKind: 'authoring-session',
      scopeId: String(session._id), title: session.title || 'Material image question' });
    if (expected.library !== 'H5P.MultiChoice 1.16'
      || materialImageDigest(expected.packaging?.materialImageQuestion) !== materialImageDigest(reference)) fail('The reviewed native image reference changed.');
    await assertActive();
    const before = await editor.getContent(contentId, user);
    const actualPath = before?.params?.params?.media?.type?.params?.file?.path;
    if (before?.library !== expected.library || before.params?.params?.media?.type?.library !== 'H5P.Image 1.1'
      || !safePath(actualPath) || pathsIn(before.params.params).length !== 1) fail('The saved visual activity changed its image, native library or resource inventory.');
    const expectedParameters = copy(expected.parameters);
    if (pathsIn(expectedParameters).length !== 1) fail('The reviewed visual question has an unexpected resource inventory.');
    expectedParameters.media.type.params.file.path = actualPath;
    if (materialImageDigest(before.params.params) !== materialImageDigest(expectedParameters)) fail('The saved visual question, answer, feedback or settings changed after review.');
    const expectedMetadata = copy(await editor.generateContentMetadata(copy(expected.metadata),
      LibraryName.fromUberName(expected.library, { useWhitespace: true }), editor.findLibrariesInParameters(expected.parameters)));
    if (materialImageDigest(before.params.metadata) !== materialImageDigest(expectedMetadata)
      || record.title !== expected.metadata.title) fail('The saved visual activity metadata changed after review.');
    const filenames = await editor.contentManager.listContentFiles(contentId, user);
    if (!Array.isArray(filenames) || filenames.length !== 1 || filenames[0] !== actualPath) fail('The saved visual image inventory changed.');
    const stream = await editor.contentManager.getContentFileStream(contentId, actualPath, user);
    if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') fail('The saved visual image cannot be read.');
    let bytes = 0; const digest = createHash('sha256');
    try {
      for await (const chunk of stream) {
        await assertActive();
        if (!(chunk instanceof Uint8Array) || (bytes += chunk.length) > MATERIAL_IMAGE_MAX_BYTES) fail('The saved visual image exceeds its reviewed resource budget.');
        digest.update(chunk);
      }
    } finally { stream.destroy?.(); }
    if (!bytes || digest.digest('hex') !== reference.question.content.materialImage.sha256) fail('The saved visual image bytes changed after review.');
    const after = await editor.getContent(contentId, user);
    if (after?.library !== before.library || materialImageDigest(after.params) !== materialImageDigest(before.params)) fail('The visual activity changed during saved-image verification.');
    await owned(); await assertActive();
    return { version: MATERIAL_IMAGE_SAVED_NATIVE_VERSION, contentId, receiptId: reference.receiptId,
      path: actualPath, sha256: reference.question.content.materialImage.sha256, bytes,
      parametersHash: materialImageDigest(expectedParameters), metadataHash: materialImageDigest(expectedMetadata) };
  };
}
export const assertSavedMaterialImageNative = createMaterialImageQuestionSavedNative();
