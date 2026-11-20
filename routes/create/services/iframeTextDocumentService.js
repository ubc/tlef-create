import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { IFRAME_TEXT_LIBRARY, normalizeIFrameTextContent, normalizeIFrameText } from './iframeTextContracts.js';

export const IFRAME_TEXT_ASSET_KIND = 'iframe-text-v1';
const sha = value => createHash('sha256').update(value).digest('hex');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw Object.assign(new Error(message), { code: 'IFRAME_TEXT_DOCUMENT', status: 422 }); };
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const pathPattern = /^iframe-text\/(?:[a-f0-9]{24}-)?reading-[a-f0-9]{64}\.txt$/u;
const fixed = source => ({ width: '500px', minWidth: '300px', height: '500px', source, resizeSupported: true });
const metadataFor = title => ({ title, language: 'en', mainLibrary: 'H5P.IFrameEmbed', embedTypes: ['iframe'], license: 'U',
  preloadedDependencies: [{ machineName: 'H5P.IFrameEmbed', majorVersion: 1, minorVersion: 0 }] });
// SDK/CJS and Jest VM objects can have different prototypes. Compare exact
// keys/types/values while preserving array order and typed Buffer bytes.
export function sameIFrameTextJSON(left, right) {
  if (left === right) return true;
  if (Buffer.isBuffer(left) || Buffer.isBuffer(right)) return Buffer.isBuffer(left) && Buffer.isBuffer(right) && left.equals(right);
  if ((!object(left) && !Array.isArray(left)) || (!object(right) && !Array.isArray(right)) || Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && left.length !== right.length) return false;
  const a = Object.keys(left).sort(), b = Object.keys(right).sort();
  return a.length === b.length && a.every((key, index) => key === b[index] && sameIFrameTextJSON(left[key], right[key]));
}

export function buildIFrameTextAsset(content, { questionId } = {}) {
  const { readingText } = normalizeIFrameTextContent(content);
  if (readingText !== content.readingText) fail('Save and review the exact canonical reading before generating its text file.');
  if (questionId !== undefined && !id(questionId)) fail('The reading asset requires its saved question identity.');
  // Native text rendering was verified with this UTF-8 BOM. It belongs to the
  // file only; the canonical question body never contains a BOM.
  const bytes = Buffer.from('\ufeff' + readingText), sha256 = sha(bytes), textSHA256 = sha(readingText);
  return { kind: IFRAME_TEXT_ASSET_KIND, path: `iframe-text/${questionId ? questionId + '-' : ''}reading-${sha256}.txt`,
    mime: 'text/plain; charset=utf-8', sha256, textSHA256, readingText, bytes, ...(questionId ? { questionId } : {}) };
}
export function buildIFrameTextDocument({ content, title = 'Reading activity', questionId } = {}) {
  const safeTitle = normalizeIFrameText(title, { label: 'Reading title', characters: 200, utf8Bytes: 600 });
  const asset = buildIFrameTextAsset(content, { questionId });
  const reference = { version: IFRAME_TEXT_ASSET_KIND, readingText: asset.readingText, path: asset.path,
    sha256: asset.sha256, textSHA256: asset.textSHA256, byteLength: asset.bytes.length, ...(questionId ? { questionId } : {}) };
  return { library: IFRAME_TEXT_LIBRARY, parameters: fixed(asset.path), metadata: metadataFor(safeTitle),
    packaging: { iframeText: reference } };
}
export function materializeIFrameTextDocument(document) {
  const ref = document?.packaging?.iframeText;
  if (!ref || document.packaging.textAssets !== undefined) fail('The saved reading checkpoint is unavailable.');
  const expected = buildIFrameTextDocument({ content: { readingText: ref.readingText }, title: document.metadata?.title,
    ...(ref.questionId ? { questionId: ref.questionId } : {}) });
  if (!sameIFrameTextJSON(document, expected)) fail('The saved reading document changed after review.');
  const asset = buildIFrameTextAsset({ readingText: ref.readingText }, { ...(ref.questionId ? { questionId: ref.questionId } : {}) });
  return { ...JSON.parse(JSON.stringify(document)), packaging: { ...JSON.parse(JSON.stringify(document.packaging)), textAssets: [asset] } };
}
export function convertIFrameTextToH5P(question) {
  const q = typeof question?.toObject === 'function' ? question.toObject() : question;
  const questionId = q?._id === undefined ? undefined : String(q._id);
  const document = buildIFrameTextDocument({ content: q?.content,
    ...(questionId ? { questionId } : {}) });
  const materialized = materializeIFrameTextDocument(document);
  return { type: IFRAME_TEXT_LIBRARY, library: IFRAME_TEXT_LIBRARY, params: document.parameters,
    metadata: document.metadata, subContentId: randomUUID(), textAssets: materialized.packaging.textAssets };
}

/** Identify only real runnable source slots, never metadata/path lookalikes. */
function sourceSlots(document) {
  const slots = [];
  const add = (params, pointer) => {
    if (!object(params) || !sameIFrameTextJSON(params, fixed(params.source)) || !pathPattern.test(params.source || '')) {
      fail('Generated IFrame reading must retain its exact local source and fixed native settings.');
    }
    slots.push({ pointer: [...pointer, 'source'], source: params.source });
  };
  if (document.library === IFRAME_TEXT_LIBRARY) add(document.parameters, []);
  const visit = (value, pointer) => {
    if (Array.isArray(value)) { value.forEach((item, index) => visit(item, [...pointer, index])); return; }
    if (!object(value)) return;
    if (value.library === IFRAME_TEXT_LIBRARY) add(value.params, [...pointer, 'params']);
    for (const [key, item] of Object.entries(value)) {
      if (!['metadata', 'copyright'].includes(key)) visit(item, [...pointer, key]);
    }
  };
  visit(document.parameters, []);
  return slots;
}
export { sourceSlots as iframeTextSourceSlots };
export function verifyTypedIFrameAssets(document) {
  const assets = document?.packaging?.textAssets || [];
  if (!Array.isArray(assets) || assets.length > 200) fail('The text asset manifest is invalid.');
  if (!assets.length) {
    if (document?.packaging?.iframeText || document?.packaging?.textAssets !== undefined && sourceSlots(document).length) {
      fail('The generated reading is missing its typed permanent text file.');
    }
    return { assets: [], slots: [] };
  }
  const seen = new Set(), checked = [];
  for (const asset of assets) {
    if (!object(asset) || asset.kind !== IFRAME_TEXT_ASSET_KIND || seen.has(asset.path)
      || Object.keys(asset).some(key => !['kind', 'path', 'mime', 'sha256', 'textSHA256', 'readingText', 'bytes', 'questionId'].includes(key))) {
      fail('Use only the exact typed reading assets.');
    }
    const expected = buildIFrameTextAsset({ readingText: asset.readingText }, asset.questionId ? { questionId: asset.questionId } : {});
    if (!sameIFrameTextJSON(asset, expected)) fail('A text file or its saved reading binding changed.');
    seen.add(asset.path); checked.push(asset);
  }
  const slots = sourceSlots(document);
  if (!slots.length || slots.some(slot => !seen.has(slot.source)) || checked.some(asset => !slots.some(slot => slot.source === asset.path))) {
    fail('Every text asset must match an exact generated IFrame source slot.');
  }
  return { assets: checked, slots };
}

async function streamDigest(manager, contentId, filename, user, limit = 50 * 1024 * 1024) {
  const stream = await manager.getContentFileStream(contentId, filename, user), digest = createHash('sha256'); let bytes = 0;
  try {
    for await (const chunk of stream) { bytes += chunk.length; if (bytes > limit) fail('The saved activity file exceeds its bound.'); digest.update(chunk); }
  } finally { stream.destroy?.(); }
  return { bytes, sha256: digest.digest('hex') };
}
export async function assertPersistedIFrameTextAssets(editor, contentId, document, user) {
  const { assets } = verifyTypedIFrameAssets(document);
  const saved = await editor.getContent(contentId, user);
  if (saved?.library !== document.library) fail('The saved native activity changed its root library.');
  const checked = verifyTypedIFrameAssets({ library: document.library, parameters: saved.params.params,
    packaging: { textAssets: assets } });
  for (const asset of checked.assets) {
    const actual = await streamDigest(editor.contentManager, contentId, asset.path, user, asset.bytes.length);
    if (actual.bytes !== asset.bytes.length || actual.sha256 !== asset.sha256) fail('The permanent reading file changed or is missing.');
  }
  return checked;
}

/** Root-agnostic permanent TXT save. The injected initial saver may preserve
 * normal media first; scalar `source` must never enter the `.path` tmp copier. */
export async function saveIFrameTextDocument(editor, document, user, { saveInitial, assertActive = async () => {}, signal } = {}) {
  const { assets } = verifyTypedIFrameAssets(document), manager = editor?.contentManager;
  if (!assets.length || !manager?.addContentFile || !manager.listContentFiles || !manager.getContentFileStream
    || !editor?.saveOrUpdateContentReturnMetaData || !editor.getContent || !editor.deleteContent) fail('The permanent reading save API is unavailable.');
  if (!saveInitial && document.packaging?.mediaAssets?.length) fail('Save the original media through its owned media saver first.');
  const fresh = async () => { signal?.throwIfAborted(); await assertActive(); signal?.throwIfAborted(); };
  let saved;
  try {
    await fresh();
    saved = saveInitial ? await saveInitial(document) : await editor.saveOrUpdateContentReturnMetaData(undefined,
      structuredClone(document.parameters), structuredClone(document.metadata), document.library, user);
    await fresh();
    const files = await manager.listContentFiles(saved.id, user);
    if (!Array.isArray(files) || files.length > 1000) fail('The activity has too many stored files.');
    const original = new Map(); let total = 0;
    for (const file of files) {
      const digest = await streamDigest(manager, saved.id, file, user, 50 * 1024 * 1024 - total);
      total += digest.bytes; original.set(file, digest);
    }
    for (const asset of assets) { await fresh(); await manager.addContentFile(saved.id, asset.path, Readable.from([asset.bytes]), user); }
    await fresh();
    const current = await editor.getContent(saved.id, user);
    verifyTypedIFrameAssets({ library: document.library, parameters: current.params.params, packaging: { textAssets: assets } });
    if (current.library !== document.library) fail('The saved native activity changed its root library.');
    const baseline = structuredClone(current.params);
    await editor.saveOrUpdateContentReturnMetaData(saved.id, current.params.params, current.params.metadata, document.library, user);
    await fresh(); await assertPersistedIFrameTextAssets(editor, saved.id, document, user);
    const reopened = await editor.getContent(saved.id, user);
    if (reopened.library !== document.library || !sameIFrameTextJSON(reopened.params, baseline)) {
      fail('Saving the reading changed the activity parameters.');
    }
    for (const [file, expected] of original) {
      const actual = await streamDigest(manager, saved.id, file, user, expected.bytes);
      if (!sameIFrameTextJSON(actual, expected)) fail('Saving the reading changed an existing activity file.');
    }
    await fresh(); return saved;
  } catch (error) {
    if (saved?.id) { try { await editor.deleteContent(saved.id, user); } catch { error.cleanupFailed = true; } }
    throw error;
  }
}
export async function saveIFrameTextDocumentAndRecord({ editor, document, user, cleanupUser = user, createRecord, ...options }) {
  if (typeof createRecord !== 'function') fail('Provide an owned reading record factory.');
  const result = await saveIFrameTextDocument(editor, document, user, options);
  try { return { result, record: await createRecord(result, document) }; }
  catch (error) { try { await editor.deleteContent(result.id, cleanupUser); } catch { error.cleanupFailed = true; } throw error; }
}
