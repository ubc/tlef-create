import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import H5PContent from '../../models/H5PContent.js';
import { getEditor, toLumiUser } from '../lumiService.js';
import { IFRAME_TEXT_LIBRARY } from '../iframeTextContracts.js';
import { buildIFrameTextDocument } from '../iframeTextDocumentService.js';
import { assertIFrameTextNativeReference } from './iframeTextNativeAuthoring.js';

export const IFRAME_TEXT_UNAVAILABLE = 'This saved reading is unavailable. Reopen the original activity or generate a new version.';
const clone = value => JSON.parse(JSON.stringify(value));
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const unavailable = () => Object.assign(new Error(IFRAME_TEXT_UNAVAILABLE), { code: 'AUTHORING_IFRAME_TEXT_SUMMARY_UNAVAILABLE', status: 422 });
const binding = version => ({ id: String(version._id), owner: String(version.owner), sessionId: String(version.sessionId),
  library: version.library, contentId: version.contentId, representation: version.representation,
  reference: clone(version.nativeSourceContract?.iframeText ?? null), reviewSummary: clone(version.reviewSummary ?? null) });
async function wait(invoke, signal) {
  signal?.throwIfAborted();
  if (!signal) return invoke();
  return new Promise((resolve, reject) => {
    const cancel = () => reject(unavailable()); signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve().then(() => { signal.throwIfAborted(); return invoke(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', cancel));
    if (signal.aborted) cancel();
  });
}
export function createIFrameTextVersionSummaryResolver({
  findSession = query => AuthoringSession.findOne(query).select('_id owner'),
  findVersion = query => AuthoringVersion.findOne(query),
  readNativeContent = async (contentId, owner) => {
    if (!await H5PContent.findOne({ lumiContentId: contentId, owner })) throw unavailable();
    const editor = getEditor(); if (!editor) throw unavailable();
    return editor.getContent(contentId, toLumiUser({ id: owner }));
  },
  readContentFile = async ({ contentId, filename, owner }) => {
    const editor = getEditor(); if (!editor) throw unavailable();
    return editor.contentManager.getContentFileStream(contentId, filename, toLumiUser({ id: owner }));
  }
} = {}) {
  return async function resolveIFrameTextVersionSummary({ owner, sessionId, versionId, expectedContentId, expectedIFrameReference, signal } = {}) {
    try {
      if (![owner, sessionId, versionId].every(id) || signal !== undefined && !(signal instanceof AbortSignal)) throw unavailable();
      const ownedSession = async () => {
        const session = await wait(() => findSession({ _id: sessionId, owner }), signal);
        if (!session || String(session._id) !== sessionId || String(session.owner) !== owner) throw unavailable();
        return session;
      };
      const session = await ownedSession(), query = { _id: versionId, sessionId, owner };
      const version = await wait(() => findVersion(query), signal);
      if (!version || String(version._id) !== versionId || String(version.sessionId) !== sessionId || String(version.owner) !== owner
        || version.library !== IFRAME_TEXT_LIBRARY || version.representation !== 'native-fork'
        || typeof version.contentId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/u.test(version.contentId)
        || expectedContentId !== undefined && expectedContentId !== version.contentId
        || expectedIFrameReference !== undefined && !isDeepStrictEqual(clone(expectedIFrameReference), clone(version.nativeSourceContract?.iframeText ?? null))) throw unavailable();
      const initial = binding(version), reference = clone(assertIFrameTextNativeReference({ session, contract: version.nativeSourceContract }));
      if (!isDeepStrictEqual(reference.reviewSummary, clone(version.reviewSummary))) throw unavailable();
      const expected = buildIFrameTextDocument({ content: reference.questionData.content });
      const native = await wait(() => readNativeContent(version.contentId, owner), signal);
      if (native?.library !== IFRAME_TEXT_LIBRARY || !isDeepStrictEqual(clone(native.params?.params), expected.parameters)) throw unavailable();
      const actualParams = clone(native.params);
      const stream = await wait(async () => {
        const opened = await readContentFile({ contentId: version.contentId, filename: expected.parameters.source, owner, signal });
        if (signal?.aborted) { opened?.destroy?.(); throw unavailable(); } return opened;
      }, signal);
      if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') throw unavailable();
      const iterator = stream[Symbol.asyncIterator](), digest = createHash('sha256'); let bytes = 0;
      try {
        for (;;) {
          const { value, done } = await wait(() => iterator.next(), signal); if (done) break;
          if (!(value instanceof Uint8Array) || !value.length || (bytes += value.length) > expected.packaging.iframeText.byteLength) throw unavailable();
          digest.update(value);
        }
      } finally { stream.destroy?.(); }
      if (bytes !== expected.packaging.iframeText.byteLength || digest.digest('hex') !== reference.fileSHA256) throw unavailable();
      await ownedSession();
      const after = await wait(() => findVersion(query), signal);
      if (!after || !isDeepStrictEqual(binding(after), initial)) throw unavailable();
      const nativeAfter = await wait(() => readNativeContent(version.contentId, owner), signal);
      if (nativeAfter?.library !== IFRAME_TEXT_LIBRARY || !isDeepStrictEqual(clone(nativeAfter.params), actualParams)) throw unavailable();
      signal?.throwIfAborted();
      return { available: true, questionText: reference.questionData.questionText, readingText: reference.questionData.content.readingText,
        explanation: reference.questionData.explanation, textSHA256: reference.textSHA256, fileSHA256: reference.fileSHA256 };
    } catch { throw unavailable(); }
  };
}
export const resolveIFrameTextVersionSummary = createIFrameTextVersionSummaryResolver();
export async function ownerIFrameTextVersionSummary(version, owner, { resolve = resolveIFrameTextVersionSummary } = {}) {
  if (version.library !== IFRAME_TEXT_LIBRARY) return {};
  const missing = { iframeText: { available: false, reason: IFRAME_TEXT_UNAVAILABLE } };
  if (String(version.owner) !== String(owner)) return missing;
  try { return { iframeText: await resolve({ owner: String(owner), sessionId: String(version.sessionId), versionId: String(version._id),
    expectedContentId: version.contentId, expectedIFrameReference: version.nativeSourceContract?.iframeText ?? null }) }; }
  catch { return missing; }
}
