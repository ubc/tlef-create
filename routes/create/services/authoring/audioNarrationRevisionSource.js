import { createHash } from 'node:crypto';
import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import H5PContent from '../../models/H5PContent.js';
import { getEditor, toLumiUser } from '../lumiService.js';
import { readCompletedAudioNarration } from '../audioNarrationGenerationService.js';
import { readSynthesizedAudio } from '../durableAudioSynthesisService.js';
import { createAudioNarrationDocumentService } from '../audioNarrationDocumentService.js';
import { AUDIO_NARRATION_LIBRARY } from '../audioNarrationContracts.js';
import { inspectSynthesizedWav, AUDIO_SYNTHESIS_LIMITS } from '../audioSynthesisService.js';
import { assertAudioNarrationNativeReference } from './audioNarrationNativeAuthoring.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => sha(JSON.stringify(canonical(value)));
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const ownFailures = new WeakSet();
const safeError = (code, status, message) => {
  const error = Object.assign(new Error(message), { code, status, retryable: false }); ownFailures.add(error); return error;
};
const fail = () => safeError('AUTHORING_AUDIO_REVISION_SOURCE', 422,
  'This Audio version has no verified matching saved narration. Use a generated Audio version whose narration, file and player settings are unchanged.');
function aborted(signal) {
  if (signal?.aborted) throw safeError('AUTHORING_AUDIO_REVISION_ABORTED', 499, 'Audio revision source validation was cancelled.');
}
async function wait(invoke, signal) {
  aborted(signal);
  if (!signal) return invoke();
  return new Promise((resolve, reject) => {
    const abort = () => { try { aborted(signal); } catch (caught) { reject(caught); } };
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(() => { aborted(signal); return invoke(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
}

/** Resolve the original reviewed narration only through an owned completed
 * generation receipt, then prove the current SDK content still carries its
 * exact canonical WAV and application-owned player parameters. Imported or
 * manually changed audio has no inferred transcript. This is read-only. */
export function createAudioNarrationRevisionSourceResolver({
  findVersion = query => AuthoringVersion.findOne(query),
  isCurrent = query => AuthoringSession.exists(query),
  readNarration = readCompletedAudioNarration, readAudio = readSynthesizedAudio,
  readNativeContent = async (contentId, owner) => {
    if (!await H5PContent.findOne({ lumiContentId: contentId, owner })) throw fail();
    const editor = getEditor(); if (!editor) throw fail();
    return editor.getContent(contentId, toLumiUser({ id: owner }));
  },
  readContentFile = async ({ contentId, filename, owner }) => {
    const editor = getEditor(); if (!editor) throw fail();
    return editor.contentManager.getContentFileStream(contentId, filename, toLumiUser({ id: owner }));
  }, buildReference = createAudioNarrationDocumentService({ readAudio }).buildReferenceDocument
} = {}) {
  return async function resolveAudioNarrationRevisionSource({ session, baseVersionId = String(session?.currentVersionId || ''),
    expectedContentId, guard = async () => {}, signal } = {}) {
    const guardFailures = new WeakSet();
    try {
    const owner = String(session?.owner || ''), sessionId = String(session?._id || '');
    if (!id(owner) || !id(sessionId) || !id(baseVersionId) || String(session.currentVersionId) !== baseVersionId
      || typeof guard !== 'function' || signal !== undefined && !(signal instanceof AbortSignal)) throw fail();
    const fresh = async () => {
      aborted(signal);
      try { await wait(guard, signal); }
      catch (caught) { if (caught && typeof caught === 'object') guardFailures.add(caught); throw caught; }
      if (!await wait(() => isCurrent({ _id: sessionId, owner, currentVersionId: baseVersionId }), signal)) throw fail();
      aborted(signal);
    };
    await fresh();
    const version = await wait(() => findVersion({ _id: baseVersionId, owner, sessionId }), signal);
    if (!version || String(version._id) !== baseVersionId || String(version.owner) !== owner || String(version.sessionId) !== sessionId
      || version.library !== AUDIO_NARRATION_LIBRARY || typeof version.contentId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/u.test(version.contentId)
      || expectedContentId !== undefined && version.contentId !== expectedContentId) throw fail();
    let reference;
    try { reference = assertAudioNarrationNativeReference({ session, contract: version.nativeSourceContract }); }
    catch { throw fail(); }
    const scope = { owner, scopeKind: 'authoring-session', scopeId: sessionId };
    const narration = await wait(() => readNarration({ ...scope, receiptId: reference.generationReceiptId, signal }), signal);
    if (narration?.receiptId !== reference.generationReceiptId || narration.scriptSHA256 !== reference.scriptSHA256
      || narration.questionData?.content?.audioSynthesisReceiptId !== reference.audioSynthesisReceiptId
      || typeof narration.questionData.content.narrationText !== 'string' || sha(narration.questionData.content.narrationText) !== reference.scriptSHA256) throw fail();
    const audio = await wait(() => readAudio({ ...scope, receiptId: reference.audioSynthesisReceiptId, scriptSHA256: reference.scriptSHA256, signal }), signal);
    if (String(audio?.receiptId) !== reference.audioSynthesisReceiptId || audio.asset?.metadata?.scriptSHA256 !== reference.scriptSHA256
      || !Number.isSafeInteger(audio.asset.bytes) || audio.asset.bytes < 44 || audio.asset.bytes > AUDIO_SYNTHESIS_LIMITS.responseBytes) throw fail();
    const native = await wait(() => readNativeContent(version.contentId, owner), signal);
    if (native?.library !== AUDIO_NARRATION_LIBRARY || !native.params?.params || !native.params.metadata) throw fail();
    const parameters = json(native.params.params), files = parameters.files;
    if (!Array.isArray(files) || files.length !== 1 || files[0]?.mime !== 'audio/wav' || typeof files[0].path !== 'string'
      || !/^[\w.-]+(?:\/[\w.-]+)*\.wav$/iu.test(files[0].path) || files[0].path.split('/').some(part => ['.', '..'].includes(part))) throw fail();
    const expected = await wait(() => buildReference({ ...scope, content: narration.questionData.content, title: native.params.metadata.title, signal }), signal);
    const expectedParameters = json(expected.parameters); expectedParameters.files[0].path = files[0].path;
    if (digest(parameters) !== digest(expectedParameters)) throw fail();
    const stream = await wait(() => readContentFile({ contentId: version.contentId, filename: files[0].path, owner, signal }), signal);
    if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') throw fail();
    const iterator = stream[Symbol.asyncIterator](), chunks = []; let size = 0;
    try {
      for (;;) {
        const { value, done } = await wait(() => iterator.next(), signal); if (done) break;
        if (!(value instanceof Uint8Array) || !value.length || (size += value.length) > audio.asset.bytes) throw fail();
        chunks.push(Buffer.from(value));
      }
    } finally { stream.destroy?.(); }
    const bytes = Buffer.concat(chunks, size); let inspected;
    try { inspected = inspectSynthesizedWav(bytes); } catch { throw fail(); }
    if (size !== audio.asset.bytes || inspected.sha256 !== audio.asset.sha256 || inspected.sha256 !== expected.packaging.generatedAudio.audioSHA256
      || !Buffer.isBuffer(audio.bytes) || sha(audio.bytes) !== inspected.sha256) throw fail();
    await fresh();
    const fingerprint = digest({ baseVersionId, contentId: version.contentId, reference, audioSHA256: inspected.sha256,
      parameters, metadata: json(native.params.metadata) });
    return { version: 'verified-native-audio-revision-v1', baseVersionId, contentId: version.contentId, fingerprint,
      questionData: json(narration.questionData), scriptSHA256: reference.scriptSHA256,
      generationReceiptId: reference.generationReceiptId, audioSynthesisReceiptId: reference.audioSynthesisReceiptId, audioSHA256: inspected.sha256 };
    } catch (caught) {
      if (ownFailures.has(caught) || guardFailures.has(caught)) throw caught;
      throw fail();
    }
  };
}
export const resolveAudioNarrationRevisionSource = createAudioNarrationRevisionSourceResolver();
