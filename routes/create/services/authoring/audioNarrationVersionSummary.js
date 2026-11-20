import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import H5PContent from '../../models/H5PContent.js';
import { getEditor, toLumiUser } from '../lumiService.js';
import { readCompletedAudioNarration } from '../audioNarrationGenerationService.js';
import { readSynthesizedAudio } from '../durableAudioSynthesisService.js';
import { createAudioNarrationDocumentService } from '../audioNarrationDocumentService.js';
import { AUDIO_NARRATION_LIBRARY } from '../audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE, AUDIO_SYNTHESIS_LIMITS, inspectSynthesizedWav } from '../audioSynthesisService.js';
import { assertAudioNarrationNativeReference } from './audioNarrationNativeAuthoring.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const failures = new WeakSet();
function unavailable(aborted = false) {
  const error = Object.assign(new Error(aborted ? 'Audio narration validation was cancelled.'
    : 'The narration for this saved Audio version could not be verified. Refresh the activity before reviewing its text.'),
  { code: aborted ? 'AUTHORING_AUDIO_SUMMARY_ABORTED' : 'AUTHORING_AUDIO_SUMMARY_UNAVAILABLE', status: aborted ? 499 : 422 });
  failures.add(error); return error;
}
function abort(signal) { if (signal?.aborted) throw unavailable(true); }
async function wait(invoke, signal) {
  abort(signal);
  if (!signal) return invoke();
  return new Promise((resolve, reject) => {
    const cancel = () => reject(unavailable(true));
    signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve().then(() => { abort(signal); return invoke(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', cancel));
    if (signal.aborted) cancel();
  });
}
const binding = version => ({ id: String(version._id), owner: String(version.owner), sessionId: String(version.sessionId),
  contentId: version.contentId, library: version.library, representation: version.representation,
  audioNarration: clone(version.nativeSourceContract?.audioNarration ?? null) });

/** Read-only projection of one exact saved version, including historical
 * versions. Only a completed, independently reviewed narration and its owned
 * WAV can supply text. Labels, filenames and the latest version are never a
 * transcript source. No synthesis or model operation is invoked here. */
export function createAudioNarrationVersionSummaryResolver({
  findSession = query => AuthoringSession.findOne(query).select('_id owner'),
  findVersion = query => AuthoringVersion.findOne(query),
  readNarration = readCompletedAudioNarration, readAudio = readSynthesizedAudio,
  readNativeContent = async (contentId, owner) => {
    if (!await H5PContent.findOne({ lumiContentId: contentId, owner })) throw unavailable();
    const editor = getEditor(); if (!editor) throw unavailable();
    return editor.getContent(contentId, toLumiUser({ id: owner }));
  },
  readContentFile = async ({ contentId, filename, owner }) => {
    const editor = getEditor(); if (!editor) throw unavailable();
    return editor.contentManager.getContentFileStream(contentId, filename, toLumiUser({ id: owner }));
  }, buildReference = createAudioNarrationDocumentService({ readAudio }).buildReferenceDocument
} = {}) {
  return async function resolveAudioNarrationVersionSummary({ owner, sessionId, versionId,
    expectedContentId, expectedAudioReference, signal } = {}) {
    try {
      if (!id(owner) || !id(sessionId) || !id(versionId) || signal !== undefined && !(signal instanceof AbortSignal)) throw unavailable();
      const ownedSession = async () => {
        const session = await wait(() => findSession({ _id: sessionId, owner }), signal);
        if (!session || String(session._id) !== sessionId || String(session.owner) !== owner) throw unavailable();
        return session;
      };
      const session = await ownedSession();
      const query = { _id: versionId, owner, sessionId };
      const version = await wait(() => findVersion(query), signal);
      if (!version || String(version._id) !== versionId || String(version.owner) !== owner || String(version.sessionId) !== sessionId
        || version.library !== AUDIO_NARRATION_LIBRARY || version.representation !== 'native-fork'
        || typeof version.contentId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/u.test(version.contentId)
        || expectedContentId !== undefined && version.contentId !== expectedContentId
        || expectedAudioReference !== undefined && !isDeepStrictEqual(clone(version.nativeSourceContract?.audioNarration ?? null), clone(expectedAudioReference))) throw unavailable();
      const initialBinding = binding(version);
      let reference;
      try { reference = clone(assertAudioNarrationNativeReference({ session, contract: version.nativeSourceContract })); }
      catch { throw unavailable(); }
      const scope = { owner, scopeKind: 'authoring-session', scopeId: sessionId };
      // The owned reader validates the original pre-review checkpoint, all six
      // checks and required goals, rather than accepting an after-edit digest.
      const narration = await wait(() => readNarration({ ...scope, receiptId: reference.generationReceiptId, signal }), signal);
      if (narration?.receiptId !== reference.generationReceiptId || narration.scriptSHA256 !== reference.scriptSHA256
        || narration.questionData?.content?.audioSynthesisReceiptId !== reference.audioSynthesisReceiptId
        || typeof narration.questionData.content.narrationText !== 'string' || sha(narration.questionData.content.narrationText) !== reference.scriptSHA256
        || typeof narration.questionData.questionText !== 'string' || typeof narration.questionData.explanation !== 'string') throw unavailable();
      const question = clone(narration.questionData);
      const audio = await wait(() => readAudio({ ...scope, receiptId: reference.audioSynthesisReceiptId, scriptSHA256: reference.scriptSHA256, signal }), signal);
      if (String(audio?.receiptId) !== reference.audioSynthesisReceiptId || audio.asset?.metadata?.scriptSHA256 !== reference.scriptSHA256
        || !Number.isSafeInteger(audio.asset.bytes) || audio.asset.bytes < 44 || audio.asset.bytes > AUDIO_SYNTHESIS_LIMITS.responseBytes) throw unavailable();
      const native = await wait(() => readNativeContent(version.contentId, owner), signal);
      if (native?.library !== AUDIO_NARRATION_LIBRARY || !native.params?.params || !native.params.metadata) throw unavailable();
      const parameters = clone(native.params.params), metadata = clone(native.params.metadata), files = parameters.files;
      if (!Array.isArray(files) || files.length !== 1 || files[0]?.mime !== 'audio/wav' || typeof files[0].path !== 'string'
        || !/^[\w.-]+(?:\/[\w.-]+)*\.wav$/iu.test(files[0].path) || files[0].path.split('/').some(part => ['.', '..'].includes(part))) throw unavailable();
      const expected = await wait(() => buildReference({ ...scope, content: question.content, title: metadata.title, signal }), signal);
      const expectedParameters = clone(expected.parameters); expectedParameters.files[0].path = files[0].path;
      if (!isDeepStrictEqual(parameters, expectedParameters)) throw unavailable();
      const stream = await wait(async () => {
        const opened = await readContentFile({ contentId: version.contentId, filename: files[0].path, owner, signal });
        // A noncooperative adapter may finish opening after cancellation.
        // Close that late handle even though the caller already stopped waiting.
        if (signal?.aborted) { opened?.destroy?.(); throw unavailable(true); }
        return opened;
      }, signal);
      if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') throw unavailable();
      const iterator = stream[Symbol.asyncIterator](), chunks = []; let size = 0;
      try {
        for (;;) {
          const { value, done } = await wait(() => iterator.next(), signal); if (done) break;
          if (!(value instanceof Uint8Array) || !value.length || (size += value.length) > audio.asset.bytes) throw unavailable();
          chunks.push(Buffer.from(value));
        }
      } finally { stream.destroy?.(); }
      const inspected = inspectSynthesizedWav(Buffer.concat(chunks, size));
      if (size !== audio.asset.bytes || inspected.sha256 !== audio.asset.sha256 || inspected.sha256 !== expected.packaging.generatedAudio.audioSHA256
        || !Buffer.isBuffer(audio.bytes) || sha(audio.bytes) !== inspected.sha256) throw unavailable();
      // Session ownership and this version's bindings must still match. A
      // different currentVersionId is valid when reading version history.
      await ownedSession();
      const after = await wait(() => findVersion(query), signal);
      if (!after || !isDeepStrictEqual(binding(after), initialBinding)) throw unavailable();
      const nativeAfter = await wait(() => readNativeContent(version.contentId, owner), signal);
      if (nativeAfter?.library !== AUDIO_NARRATION_LIBRARY || !isDeepStrictEqual(clone(nativeAfter.params?.params), parameters)
        || !isDeepStrictEqual(clone(nativeAfter.params?.metadata), metadata)) throw unavailable();
      abort(signal);
      return { available: true, questionText: question.questionText, narrationText: question.content.narrationText,
        explanation: question.explanation, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE };
    } catch (error) {
      if (failures.has(error)) throw error;
      throw unavailable();
    }
  };
}
export const resolveAudioNarrationVersionSummary = createAudioNarrationVersionSummaryResolver();

export async function ownerAudioNarrationVersionSummary(version, owner, { resolve = resolveAudioNarrationVersionSummary } = {}) {
  if (version.library !== AUDIO_NARRATION_LIBRARY) return {};
  if (String(version.owner) !== String(owner)) return { audioNarration: { available: false } };
  try {
    return { audioNarration: await resolve({ owner: String(owner), sessionId: String(version.sessionId), versionId: String(version._id),
      expectedContentId: version.contentId, expectedAudioReference: version.nativeSourceContract?.audioNarration ?? null }) };
  } catch { return { audioNarration: { available: false } }; }
}
