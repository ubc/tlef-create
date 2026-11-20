import { IFRAME_TEXT_LIBRARY, IFRAME_TEXT_LIMITS } from './iframeTextContracts.js';
import { buildIFrameTextAsset, iframeTextSourceSlots, sameIFrameTextJSON } from './iframeTextDocumentService.js';
import { sendOwnedMediaResponse } from '../utils/ownedMediaResponse.js';

const sourcePath = /^iframe-text\/(?:(?<questionId>[a-f0-9]{24})-)?reading-[a-f0-9]{64}\.txt$/u;
const roots = new Set([IFRAME_TEXT_LIBRARY, 'H5P.Column 1.18', 'H5P.InteractiveBook 1.11']);
export const isSavedIFrameTextSource = filename => typeof filename === 'string' && sourcePath.test(filename);
const unavailable = () => Object.assign(new Error('The saved plain reading no longer matches its text file.'),
  { code: 'IFRAME_TEXT_PREVIEW_FILE', status: 422 });

function exactAsset(bytes, filename) {
  if (!Buffer.isBuffer(bytes) || bytes.length > IFRAME_TEXT_LIMITS.readingUtf8Bytes + 3
    || bytes.subarray(0, 3).toString('hex') !== 'efbbbf') throw unavailable();
  const match = filename === undefined ? null : sourcePath.exec(filename);
  if (filename !== undefined && !match) throw unavailable();
  let asset;
  try { asset = buildIFrameTextAsset({ readingText: bytes.subarray(3).toString('utf8') },
    match?.groups?.questionId ? { questionId: match.groups.questionId } : {}); }
  catch { throw unavailable(); }
  if (!asset.bytes.equals(bytes) || filename !== undefined && asset.path !== filename) throw unavailable();
  return asset;
}

/** Call only after the existing signed/owned resolver. The reading remains an
 * inert sandboxed TXT document; XFO cannot compare an opaque preview ancestor. */
export function sendVerifiedIFrameTextResponse(req, res, file) {
  const asset = exactAsset(file?.bytes);
  if (file.mime !== asset.mime || file.sha256 !== asset.sha256) throw unavailable();
  res.removeHeader('X-Frame-Options');
  return sendOwnedMediaResponse(req, res, file);
}

/** The official SDK file endpoint must authorize this request first. Read the
 * complete bounded file and saved root before granting its framing exception. */
export async function readSavedIFrameTextResponse(editor, { contentId, filename, user }) {
  if (!isSavedIFrameTextSource(filename)) return null;
  const saved = await editor.getContent(contentId, user);
  if (!roots.has(saved?.library)) return null;
  const slots = iframeTextSourceSlots({ library: saved.library, parameters: saved.params?.params });
  if (!slots.some(slot => slot.source === filename)) return null;
  const snapshot = structuredClone(saved.params);
  const stream = await editor.getContentFileStream(contentId, filename, user), chunks = [];
  let length = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.from(chunk); length += bytes.length;
      if (length > IFRAME_TEXT_LIMITS.readingUtf8Bytes + 3) throw unavailable();
      chunks.push(bytes);
    }
  } finally { stream.destroy(); }
  const asset = exactAsset(Buffer.concat(chunks), filename);
  const current = await editor.getContent(contentId, user);
  if (current?.library !== saved.library || !sameIFrameTextJSON(current.params, snapshot)) throw unavailable();
  return { bytes: asset.bytes, mime: asset.mime, sha256: asset.sha256 };
}
