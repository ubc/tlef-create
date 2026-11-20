import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';
import { AUDIO_NARRATION_LIBRARY, normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE, inspectSynthesizedWav } from './audioSynthesisService.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const failure = message => Object.assign(new Error(message), { code: 'AUDIO_NARRATION_DOCUMENT', status: 422 });
export const AUDIO_DOCUMENT_REFERENCE_VERSION = 'owned-generated-audio-v1';

function assertScope({ owner, scopeKind, scopeId }) {
  if (!id(owner) || !id(scopeId) || !['quiz', 'authoring-session'].includes(scopeKind)) {
    throw failure('Choose an owned saved Audio activity.');
  }
}
function titleText(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200
    || /[\u0000-\u001f\u007f<>]/u.test(value)
    || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw failure('Provide a complete plain-text Audio title within 200 characters.');
  }
  const normalized = value.trim().normalize('NFC');
  if (normalized.length > 200) throw failure('Provide a complete plain-text Audio title within 200 normalized characters.');
  return normalized;
}
function parametersFor(reference) {
  return { files: [{ path: `audio/generated-${reference.receiptId}-${reference.audioSHA256}.wav`, mime: 'audio/wav' }],
    playerMode: 'full', fitToWrapper: true, controls: true, autoplay: false,
    playAudio: 'Play audio', pauseAudio: 'Pause audio', contentName: 'Audio',
    audioNotSupported: 'Your browser does not support this audio' };
}
function metadataFor(title) {
  return { title, language: 'en', mainLibrary: 'H5P.Audio', embedTypes: ['iframe'], license: 'U',
    preloadedDependencies: [{ machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 }] };
}
function assertReference(reference, scope) {
  if (!reference || Object.keys(reference).sort().join(',') !== 'audioBytes,audioSHA256,receiptId,scopeId,scopeKind,scriptSHA256,version'
    || reference.version !== AUDIO_DOCUMENT_REFERENCE_VERSION || reference.scopeKind !== scope.scopeKind
    || reference.scopeId !== scope.scopeId || !/^[a-f0-9]{32}$/u.test(reference.receiptId || '')
    || !hash(reference.scriptSHA256) || !hash(reference.audioSHA256)
    || !Number.isSafeInteger(reference.audioBytes) || reference.audioBytes < 44 || reference.audioBytes > 10 * 1024 * 1024) {
    throw failure('The saved Audio reference is incomplete or belongs to another activity.');
  }
}
function assertAsset(result, reference) {
  let audio;
  try { audio = inspectSynthesizedWav(result?.bytes); }
  catch { throw failure('The saved Audio bytes are unavailable or incomplete.'); }
  if (String(result.receiptId) !== reference.receiptId || result.asset?.sha256 !== audio.sha256
    || result.asset.bytes !== audio.bytes || result.asset.mime !== 'audio/wav'
    || result.asset.metadata?.scriptSHA256 !== reference.scriptSHA256
    || result.asset.metadata.aiGeneratedVoice !== true || result.asset.metadata.disclosure !== AUDIO_AI_VOICE_DISCLOSURE
    || audio.sha256 !== reference.audioSHA256 || audio.bytes !== reference.audioBytes) {
    throw failure('The saved Audio bytes do not match the reviewed narration.');
  }
  return audio;
}

/** A JSON-only checkpoint keeps file bytes and private storage paths out of
 * authoring jobs. It is a reference, not proof of authorization. Materializing
 * it always resolves the completed receipt in the caller's authenticated scope.
 * Neither operation can synthesize speech or recover a missing file by buying
 * another provider request. This module does not register an activity type. */
export function createAudioNarrationDocumentService({ readAudio = readSynthesizedAudio } = {}) {
  if (typeof readAudio !== 'function') throw new TypeError('Provide an owned Audio asset reader.');
  const resolve = async (scope, reference, signal) => {
    const result = await readAudio({ ...scope, receiptId: reference.receiptId,
      scriptSHA256: reference.scriptSHA256, signal });
    assertAsset(result, reference);
    return result;
  };
  async function buildReferenceDocument({ owner, scopeKind, scopeId, content, title, signal } = {}) {
    const scope = { owner, scopeKind, scopeId }; assertScope(scope);
    const normalized = normalizeAudioNarrationContent(content);
    if (normalized.narrationText !== content.narrationText) {
      throw failure('Save and review the exact canonical narration before creating its Audio document.');
    }
    const scriptSHA256 = sha(normalized.narrationText), safeTitle = titleText(title);
    const result = await readAudio({ ...scope, receiptId: normalized.audioSynthesisReceiptId, scriptSHA256, signal });
    const reference = { version: AUDIO_DOCUMENT_REFERENCE_VERSION, scopeKind, scopeId,
      receiptId: normalized.audioSynthesisReceiptId, scriptSHA256,
      audioSHA256: result?.asset?.sha256, audioBytes: result?.asset?.bytes };
    assertReference(reference, scope); assertAsset(result, reference);
    return { library: AUDIO_NARRATION_LIBRARY, parameters: parametersFor(reference), metadata: metadataFor(safeTitle),
      packaging: { generatedAudio: reference } };
  }
  async function materializeDocument(document, { owner, scopeKind, scopeId, signal } = {}) {
    const scope = { owner, scopeKind, scopeId }; assertScope(scope);
    const reference = document?.packaging?.generatedAudio; assertReference(reference, scope);
    const title = titleText(document?.metadata?.title);
    if (document.library !== AUDIO_NARRATION_LIBRARY || !isDeepStrictEqual(document.parameters, parametersFor(reference))
      || !isDeepStrictEqual(document.metadata, metadataFor(title))
      || Object.keys(document.packaging).length !== 1) {
      throw failure('The saved Audio document changed. Rebuild it from its owned narration.');
    }
    const result = await resolve(scope, reference, signal);
    return { library: document.library, metadata: structuredClone(document.metadata),
      parameters: structuredClone(document.parameters), packaging: {
        generatedAudio: structuredClone(reference), mediaAssets: [{ path: document.parameters.files[0].path,
          sha256: reference.audioSHA256, mime: 'audio/wav', bytes: Buffer.from(result.bytes) }] } };
  }
  return { buildReferenceDocument, materializeDocument };
}

export const { buildReferenceDocument: buildAudioNarrationReferenceDocument,
  materializeDocument: materializeAudioNarrationDocument } = createAudioNarrationDocumentService();
