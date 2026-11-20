// Native rendering and tracking remain separate gates. Never fetch or rewrite a URI.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { detectOwnedMediaFileType } from './ownedMediaFileTypes.js';
import { OWNED_MEDIA_DEFAULT_FILE_BYTES } from './ownedMediaSizeLimits.js';
import ConfigModule from '@lumieducation/h5p-server/build/src/implementation/H5PConfig.js';
const fail = message => { throw Object.assign(new Error(message), { code: 'AR_OWNED_ASSET_CLOSURE', status: 422 }); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const Config = ConfigModule.default || ConfigModule;
const sdkContentExtensions = new Set(new Config().contentWhitelist.split(/\s+/u));
export const safeArContentPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/u.test(value) && !value.split('/').some(x => x === '.' || x === '..');
export function validateArMarkerPattern(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 1024 * 1024) fail('Use real bounded owned marker bytes.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { fail('Marker pattern is not UTF-8.'); }
  if (!/^[\t\r\n 0-9]+$/u.test(text)) fail('Native marker patterns contain only decimal channel values and whitespace.');
  const numbers = text.trim().split(/\s+/u);
  if (numbers.length !== 4 * 3 * 16 * 16 || numbers.some(x => !/^\d{1,3}$/u.test(x) || Number(x) > 255)) fail('Keep the complete four-rotation, three-channel 16 by 16 native marker pattern.');
  return { kind: 'marker-pattern', mime: 'text/plain', bytes: bytes.length, sha256: hash(bytes) };
}
function jsonBytes(bytes) {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('Owned model JSON must remain valid UTF-8 glTF.'); }
}
export function readArModelDocument(filename, bytes) {
  if (!safeArContentPath(filename) || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > OWNED_MEDIA_DEFAULT_FILE_BYTES) fail('Use real bounded local model bytes.');
  let document, binaryChunkBytes = 0;
  if (filename.endsWith('.gltf')) document = jsonBytes(bytes);
  else if (filename.endsWith('.glb')) {
    if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) fail('Keep the complete GLB2 container.');
    let at = 12, jsonSeen = false, binSeen = false;
    while (at < bytes.length) {
      if (at + 8 > bytes.length) fail('Truncated GLB chunk.');
      const length = bytes.readUInt32LE(at), type = bytes.readUInt32LE(at + 4);
      if (length % 4 || at + 8 + length > bytes.length) fail('Invalid GLB chunk length.');
      const chunk = bytes.subarray(at + 8, at + 8 + length);
      if (type === 0x4e4f534a) { if (jsonSeen || at !== 12) fail('GLB has one first JSON chunk.'); document = jsonBytes(chunk); jsonSeen = true; }
      else if (type === 0x004e4942) { if (!jsonSeen || binSeen) fail('GLB has at most one following BIN chunk.'); binaryChunkBytes = length; binSeen = true; }
      // glTF permits unknown chunks. Preserve them byte-for-byte; this parser
      // does not claim that a native loader supports arbitrary extensions.
      at += 8 + length;
    }
    if (!jsonSeen || at !== bytes.length) fail('Incomplete GLB.');
  } else fail('The current native AR loader selects lowercase .gltf or .glb paths.');
  if (!document || Array.isArray(document) || document.asset?.version !== '2.0') fail('Use a glTF2 model document.');
  for (const key of ['buffers', 'images', 'bufferViews', 'extensionsRequired']) {
    if (document[key] !== undefined && (!Array.isArray(document[key]) || document[key].length > 10000)) fail('Keep bounded native glTF arrays.');
  }
  const pending = [{ value: document, depth: 0 }]; let nodes = 0;
  while (pending.length) {
    const { value, depth } = pending.pop();
    if (++nodes > 20000 || depth > 64) fail('The model document exceeds the separate AI validation budget.');
    if (typeof value === 'number' && !Number.isFinite(value)) fail('Model values must be finite JSON numbers.');
    if (!value || typeof value !== 'object') continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) fail('Unsafe model JSON key.');
      pending.push({ value: child, depth: depth + 1 });
    }
  }
  return { document, binaryChunkBytes, mime: filename.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json', sha256: hash(bytes), bytes: bytes.length };
}
function embeddedData(uri) {
  const match = /^data:([\w.+/-]+);base64,([a-z\d+/]*={0,2})$/iu.exec(uri);
  if (!match || match[2].length % 4) fail('Keep canonical base64 embedded model resources.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.toString('base64') !== match[2]) fail('Invalid embedded model resource.');
  return { mime: match[1].toLowerCase(), bytes: bytes.length, sha256: hash(bytes) };
}
export function resolveArModelResource(modelPath, uri) {
  if (typeof uri !== 'string' || !uri.length || uri.length > 10000000) fail('Keep valid model resource URIs.');
  if (uri.toLowerCase().startsWith('data:')) return { embedded: true, ...embeddedData(uri) };
  if (/^[a-z][a-z\d+.-]*:|^\/|[\\?#\u0000-\u0020]/iu.test(uri)) fail('Model resources must stay inside owned content, with no network URI.');
  let decoded;
  try { decoded = decodeURIComponent(uri); } catch { fail('Invalid encoded model path.'); }
  if (decoded.includes('%') || decoded.includes('\\') || /^[a-z][a-z\d+.-]*:|^\//iu.test(decoded)) fail('Unsafe model path encoding.');
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(modelPath), decoded));
  if (!safeArContentPath(resolved)) fail('Model resource escapes owned content.');
  return { embedded: false, path: resolved };
}
export function collectArModelResourceClosure(modelPath, files) {
  if (!(files instanceof Map) || !files.has(modelPath)) fail('Resolve the model from the owner-only file manifest.');
  const root = readArModelDocument(modelPath, files.get(modelPath)), edges = [], resources = new Map([[modelPath, { path: modelPath, kind: 'model', mime: root.mime, bytes: root.bytes, sha256: root.sha256 }]]);
  const referenced = [];
  (root.document.buffers || []).forEach((item, index) => {
    if (!Number.isSafeInteger(item?.byteLength) || item.byteLength < 1) fail('Keep valid model buffer lengths.');
    if (item.uri === undefined) { if (!modelPath.endsWith('.glb') || index !== 0 || root.binaryChunkBytes < item.byteLength || root.binaryChunkBytes > item.byteLength + 3) fail('A model buffer is missing its owned bytes.'); }
    else referenced.push({ uri: item.uri, role: 'model-buffer', expectedBytes: item.byteLength });
  });
  (root.document.images || []).forEach(item => { if (item?.uri !== undefined) referenced.push({ uri: item.uri, role: 'model-image' }); });
  for (const view of root.document.bufferViews || []) {
    const buffer = root.document.buffers?.[view?.buffer], start = view?.byteOffset ?? 0;
    if (!Number.isSafeInteger(view?.buffer) || !buffer || !Number.isSafeInteger(start) || start < 0
      || !Number.isSafeInteger(view.byteLength) || view.byteLength < 1 || start + view.byteLength > buffer.byteLength) fail('A model bufferView references missing or truncated owned bytes.');
  }
  for (const image of root.document.images || []) if (image?.uri === undefined) {
    if (!Number.isSafeInteger(image?.bufferView) || !root.document.bufferViews?.[image.bufferView]
      || !['image/png', 'image/jpeg'].includes(image.mimeType)) fail('An embedded glTF image needs its complete bufferView and native MIME.');
  }
  // Extension URIs are collected as protected resources too. Supporting their
  // bytes does not assert that every arbitrary native extension is implemented.
  function extension(value) {
    if (Array.isArray(value)) return value.forEach(extension);
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) { if (key === 'uri') referenced.push({ uri: child, role: 'model-extension-resource' }); else extension(child); }
  }
  function extensionRoots(value) {
    if (Array.isArray(value)) return value.forEach(extensionRoots);
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'extensions') extension(child);
      else extensionRoots(child);
    }
  }
  extensionRoots(root.document);
  for (const item of referenced) {
    const target = resolveArModelResource(modelPath, item.uri);
    if (target.embedded) {
      if (item.expectedBytes !== undefined && target.bytes !== item.expectedBytes) fail('Embedded model buffer length changed.');
      edges.push({ from: modelPath, uri: item.uri, role: item.role, ...target }); continue;
    }
    if (item.role === 'model-buffer') fail('External model buffer sidecars, including .bin, are not accepted by the current SDK content whitelist. Use a genuinely self-contained GLB or embedded-buffer glTF; no URI or model bytes are rewritten.');
    const bytes = files.get(target.path);
    if (!Buffer.isBuffer(bytes) || !bytes.length || item.expectedBytes !== undefined && bytes.length !== item.expectedBytes) fail('A referenced owned model sidecar is missing or truncated.');
    const prior = resources.get(target.path);
    if (prior && prior.kind !== item.role && prior.kind !== 'model-extension-resource' && item.role !== 'model-extension-resource') fail('A model path is used with conflicting typed roles.');
    resources.set(target.path, { path: target.path, kind: item.role, bytes: bytes.length, sha256: hash(bytes) });
    edges.push({ from: modelPath, uri: item.uri, role: item.role, path: target.path });
  }
  return { model: { path: modelPath, ...root, document: undefined }, resources: [...resources.values()], edges,
    pendingActualNativeModelValidation: true,
    SDKContentWhitelistExceptionsRequired: [...resources.keys()].filter(p => p.endsWith('.bin')),
    noFetchOrByteRewritePerformed: true };
}

/** Resolve only caller-owned files. No URI is fetched and no source is edited. */
export async function admitArScavengerOwnedAssets({ media, kinds, readAsset } = {}) {
  if (!(media instanceof Map) || !media.size || media.size > 500 || !(kinds instanceof Map) || typeof readAsset !== 'function') fail('Resolve the owner-authorized AR file inventory within the separate AI budget before generation.');
  const files = new Map(), assets = new Map(), embeddedResources = [];
  let total = 0;
  const load = async filename => {
    if (!safeArContentPath(filename)) fail('Keep local owned AR file paths.');
    if (!sdkContentExtensions.has(path.posix.extname(filename).slice(1).toLowerCase())) fail('The current native SDK content whitelist cannot preserve this owned AR file extension. No whitelist exception or file rewrite is applied.');
    if (files.has(filename)) return files.get(filename);
    const bytes = await readAsset(filename);
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > OWNED_MEDIA_DEFAULT_FILE_BYTES || (total += bytes.length) > 45 * 1024 * 1024) fail('The owned AR media exceeds the separate AI file budget; manual native capacity is unchanged.');
    files.set(filename, bytes);
    return bytes;
  };
  const addImage = async (filename, declaredMime) => {
    const bytes = await load(filename), mime = await detectOwnedMediaFileType(bytes, 'image');
    if (declaredMime !== undefined && declaredMime !== mime) fail('A declared AR image MIME does not match its owned bytes.');
    assets.set(filename, { path: filename, kind: 'image', mime, bytes: bytes.length, sha256: hash(bytes) });
  };
  for (const [filename, file] of media) {
    const kind = kinds.get(filename);
    if (kind === 'image') await addImage(filename, file.mime);
    else if (kind === 'marker-pattern') {
      if (file.mime !== 'text/plain') fail('Native AR marker patterns use text/plain.');
      assets.set(filename, { path: filename, ...validateArMarkerPattern(await load(filename)) });
    }
    else if (kind === 'audio' || kind === 'video' || kind === 'text-track') {
      const bytes = await load(filename), mime = await detectOwnedMediaFileType(bytes, kind);
      if (file.mime !== mime && !(mime === 'audio/wav' && file.mime === 'audio/x-wav')) fail('A declared native media MIME differs from its owned bytes.');
      assets.set(filename, { path: filename, kind, mime: file.mime, bytes: bytes.length, sha256: hash(bytes) });
    }
    else if (kind !== 'model') fail('The saved AR activity contains an unsupported file role.');
  }
  for (const [filename, file] of media) if (kinds.get(filename) === 'model') {
    const bytes = await load(filename), model = readArModelDocument(filename, bytes);
    if (file.mime !== model.mime && file.mime !== 'application/octet-stream') fail('Keep the saved model MIME and a matching GLB/glTF container.');
    // Sidecar images are allowed; external binary buffers are rejected before
    // any corresponding file read. Extension URIs receive the same boundary.
    const references = [];
    for (const buffer of model.document.buffers || []) if (buffer?.uri !== undefined) references.push({ uri: buffer.uri, role: 'buffer' });
    for (const image of model.document.images || []) if (image?.uri !== undefined) references.push({ uri: image.uri, role: 'image' });
    const extensions = value => {
      if (Array.isArray(value)) return value.forEach(extensions);
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        if (key === 'uri') references.push({ uri: child, role: 'image' });
        else extensions(child);
      }
    };
    const visit = value => {
      if (Array.isArray(value)) return value.forEach(visit);
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) key === 'extensions' ? extensions(child) : visit(child);
    };
    visit(model.document);
    for (const reference of references) {
      const resolved = resolveArModelResource(filename, reference.uri);
      if (resolved.embedded) {
        if (reference.role === 'image' && !/^image\/(?:png|jpeg|gif|webp|avif|bmp)$/u.test(resolved.mime)) fail('Embedded model images need supported inert image bytes.');
        if (reference.role === 'image') {
          const data = Buffer.from(reference.uri.slice(reference.uri.indexOf(',') + 1), 'base64');
          if (await detectOwnedMediaFileType(data, 'image') !== resolved.mime) fail('An embedded model image MIME differs from its bytes.');
        }
        embeddedResources.push({ from: filename, uri: reference.uri, ...resolved });
      } else {
        if (reference.role === 'buffer') fail('External model buffer sidecars, including .bin, are not accepted by the current SDK content whitelist. Save a self-contained model before using AI; no resource is dropped or rewritten.');
        if (!/\.(?:png|jpg|jpeg|gif|bmp)$/u.test(resolved.path)) fail('A model sidecar image is not supported by the current SDK content whitelist.');
        await addImage(resolved.path);
      }
    }
    const closure = collectArModelResourceClosure(filename, files);
    assets.set(filename, { path: filename, kind: 'model', mime: file.mime, bytes: bytes.length, sha256: hash(bytes) });
    if (closure.SDKContentWhitelistExceptionsRequired.length) fail('The current SDK cannot preserve a model sidecar.');
  }
  return { files, assets: [...assets.values()], embeddedResources,
    sourceBytesChanged: false, nativeModelRenderingCertified: false };
}
