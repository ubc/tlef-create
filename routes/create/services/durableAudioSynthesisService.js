import fs from 'node:fs/promises';
import { constants as fileFlags } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import AudioSynthesisReceipt from '../models/AudioSynthesisReceipt.js';
import { resolveAudioSynthesisProviderConfig } from './audioSynthesisProviderConfig.js';
import { assertReviewedAudioScript, audioSynthesisRecipeFingerprint, createAudioSynthesisService,
  inspectSynthesizedWav, AUDIO_SYNTHESIS_DEFAULTS, AUDIO_SYNTHESIS_POLICY_VERSION,
  AUDIO_AI_VOICE_DISCLOSURE, AUDIO_SYNTHESIS_LIMITS, AUDIO_WAV_NORMALIZATION_STREAM } from './audioSynthesisService.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const fail = (code, status, message) => Object.assign(new Error(message), { code, status, retryable: false });
const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function audioProvenance(bytes, metadata) {
  if (!digest(metadata?.providerAudioSHA256) || metadata.providerAudioBytes !== bytes.length
    || !['none', AUDIO_WAV_NORMALIZATION_STREAM].includes(metadata.audioNormalization)) throw Error('INVALID_AUDIO_PROVENANCE');
  let providerHash = sha(bytes);
  if (metadata.audioNormalization === AUDIO_WAV_NORMALIZATION_STREAM) {
    if (bytes.toString('ascii', 12, 16) !== 'fmt ' || bytes.readUInt32LE(16) !== 16
      || bytes.toString('ascii', 36, 40) !== 'data') throw Error('INVALID_AUDIO_NORMALIZATION');
    const wire = Buffer.from(bytes); wire.writeUInt32LE(0xffffffff, 4); wire.writeUInt32LE(0xffffffff, 40);
    providerHash = sha(wire);
  }
  if (providerHash !== metadata.providerAudioSHA256) throw Error('INVALID_PROVIDER_AUDIO_HASH');
  return { providerAudioSHA256: metadata.providerAudioSHA256, providerAudioBytes: metadata.providerAudioBytes,
    audioNormalization: metadata.audioNormalization };
}
function beforeDispatch(task, signal, deadline) {
  if (signal?.aborted) return Promise.reject(fail('AUDIO_SYNTHESIS_ABORTED', 499, 'Audio generation was cancelled before dispatch.'));
  if (Date.now() >= deadline) return Promise.reject(fail('AUDIO_SYNTHESIS_PREFLIGHT_TIMEOUT', 504, 'Audio preparation exceeded its time limit. No speech request was sent.'));
  return new Promise((resolve, reject) => {
    let settled = false, timer;
    const finish = (caught, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (caught) reject(caught); else resolve(value);
    };
    const abort = () => finish(fail('AUDIO_SYNTHESIS_ABORTED', 499, 'Audio generation was cancelled before dispatch.'));
    timer = setTimeout(() => finish(fail('AUDIO_SYNTHESIS_PREFLIGHT_TIMEOUT', 504,
      'Audio preparation exceeded its time limit. No speech request was sent.')), deadline - Date.now());
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    Promise.resolve().then(() => settled ? undefined : task()).then(value => finish(null, value), caught => finish(caught));
  });
}
const safeFailure = (caught, attempted, confirmed) => ({
  code: /^AUDIO_SYNTHESIS_[A-Z_]+$/u.test(caught?.code || '') ? caught.code : 'AUDIO_SYNTHESIS_PERSISTENCE',
  requestAttempted: typeof caught?.requestAttempted === 'boolean' ? caught.requestAttempted : attempted,
  outcomeUncertain: typeof caught?.outcomeUncertain === 'boolean' ? caught.outcomeUncertain : attempted && !confirmed,
  synthesisConfirmed: confirmed
});

async function directoryWithoutSymlinks(directory, { create = true } = {}) {
  const absolute = path.resolve(directory);
  let current = path.parse(absolute).root;
  for (const component of absolute.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, component);
    if (create) {
      try { await fs.mkdir(current, { mode: 0o700 }); }
      catch (caught) { if (caught?.code !== 'EEXIST') throw caught; }
    }
    const info = await fs.lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The private audio store is unavailable.');
  }
  return absolute;
}

function audioAssetPath(store, scope, assetId) {
  if (!/^[a-f0-9]{32}$/u.test(assetId || '')) throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The private audio record is invalid.');
  return path.join(store, scope.owner, scope.scopeKind, scope.scopeId, assetId + '.wav');
}
async function preflightAudioStore(store, scope) {
  let handle, probe;
  try {
    const directory = await directoryWithoutSymlinks(path.dirname(audioAssetPath(store, scope, randomUUID().replaceAll('-', ''))));
    const filename = path.join(directory, '.audio-preflight-' + randomUUID().replaceAll('-', ''));
    handle = await fs.open(filename, fileFlags.O_RDWR | fileFlags.O_CREAT | fileFlags.O_EXCL | fileFlags.O_NOFOLLOW, 0o600);
    probe = filename;
    const marker = Buffer.from([1]);
    await handle.writeFile(marker);
    await handle.sync();
    const read = Buffer.alloc(1);
    if ((await handle.read(read, 0, 1, 0)).bytesRead !== 1 || !read.equals(marker)) throw Error('PRIVATE_AUDIO_STORE_PROBE');
    await handle.close(); handle = undefined;
    await fs.unlink(probe); probe = undefined;
  } catch {
    throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The private audio store is unavailable. No speech request was sent.');
  } finally {
    // A preparation timeout can settle before non-cooperative filesystem work.
    // Its eventual completion must still close and remove the private probe.
    await handle?.close().catch(() => {});
    if (probe) await fs.unlink(probe).catch(() => {});
  }
}
async function readCompletedAudioRecord(record, scope, store) {
  if (!record || String(record.owner) !== scope.owner || record.scopeKind !== scope.scopeKind
    || String(record.scopeId) !== scope.scopeId) throw fail('AUDIO_SYNTHESIS_NOT_FOUND', 404, 'The owned audio was not found.');
  if (!digest(record.scriptSHA256) || !digest(record.recipeSHA256)) {
    throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The saved audio receipt is incomplete.');
  }
  if (record.phase !== 'completed') throw fail('AUDIO_SYNTHESIS_RECOVERY_REQUIRED', 409,
    'This audio operation has no confirmed saved result. Check it before explicitly starting a new operation.');
  const filename = audioAssetPath(store, scope, record.asset?.id);
  try { await directoryWithoutSymlinks(path.dirname(filename), { create: false }); }
  catch { throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The saved audio is unavailable or incomplete.'); }
  let handle, bytes;
  try {
    handle = await fs.open(filename, fileFlags.O_RDONLY | fileFlags.O_NOFOLLOW);
    const info = await handle.stat(), size = record.asset?.bytes;
    if (!info.isFile() || !Number.isSafeInteger(size) || size < 44
      || size > AUDIO_SYNTHESIS_LIMITS.responseBytes || info.size !== size) throw Error('INVALID_PRIVATE_AUDIO_SIZE');
    bytes = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const read = await handle.read(bytes, offset, size - offset, offset);
      if (!read.bytesRead) throw Error('TRUNCATED_PRIVATE_AUDIO');
      offset += read.bytesRead;
    }
    if ((await handle.read(Buffer.alloc(1), 0, 1, size)).bytesRead) throw Error('GROWN_PRIVATE_AUDIO');
  } catch { throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The saved audio is unavailable or incomplete.'); }
  finally { await handle?.close(); }
  let audio;
  const metadata = record.asset.metadata;
  try { audio = inspectSynthesizedWav(bytes); audioProvenance(bytes, metadata); }
  catch { throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The saved audio or its provenance is incomplete.'); }
  if (audio.sha256 !== record.asset.sha256 || bytes.length !== record.asset.bytes
    || metadata?.recipeSHA256 !== record.recipeSHA256 || metadata.scriptSHA256 !== record.scriptSHA256
    || metadata.policyVersion !== AUDIO_SYNTHESIS_POLICY_VERSION || metadata.aiGeneratedVoice !== true
    || metadata.disclosure !== AUDIO_AI_VOICE_DISCLOSURE || metadata.model !== AUDIO_SYNTHESIS_DEFAULTS.model
    || metadata.voice !== AUDIO_SYNTHESIS_DEFAULTS.voice || metadata.responseFormat !== 'wav'
    || metadata.provider !== 'openai-compatible' || metadata.credentialSource !== record.recipe?.credentialSource
    || metadata.sampleRate !== audio.sampleRate || metadata.channels !== audio.channels
    || metadata.bitsPerSample !== audio.bitsPerSample || metadata.codec !== audio.codec
    || metadata.durationSeconds !== audio.durationSeconds) {
    throw fail('AUDIO_SYNTHESIS_STORAGE', 503, 'The saved audio does not match its generation receipt.');
  }
  return { receiptId: record._id, asset: structuredClone(record.asset), bytes };
}

/** A persistent claim prevents automatic re-purchase after an uncertain request.
 * This is not an external exactly-once guarantee: a crash after dispatch leaves
 * the operation pending for explicit recovery, never eligible for lease expiry
 * or automatic retries. Callers enforce owner/scope authorization and supply a
 * signature of the approved source/teaching contract before invoking it.
 * No route or question type is exposed by this service alone.
 */
export function createDurableAudioSynthesisService({ receipts = AudioSynthesisReceipt,
  storageRoot = path.join(process.env.H5P_STORAGE_ROOT || path.join(base, 'uploads'), 'h5p-private-audio'),
  resolveProviderConfig = resolveAudioSynthesisProviderConfig,
  preflightTimeoutMs = 30000,
  createSynthesizer = config => createAudioSynthesisService({ resolveProviderConfig: async () => config }) } = {}) {
  if (!Number.isInteger(preflightTimeoutMs) || preflightTimeoutMs < 1 || preflightTimeoutMs > 60000) throw new TypeError('Invalid audio preparation deadline.');
  const store = path.resolve(storageRoot);
  let claimIndex;
  const ensureClaimIndex = async () => {
    // Explicitly create the unique claim index even when deployment disables
    // Mongoose autoIndex. No provider dispatch may precede this database gate.
    claimIndex ||= Promise.resolve().then(() => receipts.createIndexes());
    try { await claimIndex; }
    catch { throw fail('AUDIO_SYNTHESIS_RECEIPT', 503, 'The unique audio claim index could not be verified. No speech request was sent.'); }
  };
  const lookup = async scope => {
    try { return await receipts.findOne(scope); }
    catch { throw fail('AUDIO_SYNTHESIS_RECEIPT', 503, 'The saved audio operation could not be verified. No speech request was sent.'); }
  };
  const location = (scope, assetId) => audioAssetPath(store, scope, assetId);
  const replay = async (record, scope, inputHash) => {
    if (!record || record.inputHash !== inputHash) throw fail('AUDIO_SYNTHESIS_OPERATION_CHANGED', 409,
      'This audio operation belongs to a different approved narration. Start an explicit new operation.');
    return { ...await readCompletedAudioRecord(record, scope, store), reused: true };
  };
  return async function generateAudioOnce({ owner, scopeKind, scopeId, operationId, generationSignature,
    reviewedScript, signal } = {}) {
    const script = assertReviewedAudioScript(reviewedScript);
    if (!id(owner) || !id(scopeId) || !['quiz', 'authoring-session'].includes(scopeKind)
      || typeof operationId !== 'string' || !/^[A-Za-z0-9_:-]{1,180}$/u.test(operationId)
      || !digest(generationSignature) || signal !== undefined && !(signal instanceof AbortSignal)) {
      throw fail('AUDIO_SYNTHESIS_INPUT', 400, 'Choose an owned activity and an approved audio generation operation.');
    }
    const scope = { owner, scopeKind, scopeId, operationId };
    const preflightDeadline = Date.now() + preflightTimeoutMs;
    const inputHash = sha(JSON.stringify({ ...scope, generationSignature, scriptSHA256: script.sha256,
      reviewPolicyVersion: reviewedScript.reviewSummary.policyVersion }));
    await beforeDispatch(ensureClaimIndex, signal, preflightDeadline);
    const existing = await beforeDispatch(() => lookup(scope), signal, preflightDeadline);
    if (existing) return replay(existing, scope, inputHash);
    // Check the exact owned destination before resolving credentials or making
    // a durable claim. Keep the final write checks too: this is no disk lease.
    await beforeDispatch(() => preflightAudioStore(store, scope), signal, preflightDeadline);
    const config = await beforeDispatch(() => resolveProviderConfig({ userId: owner }), signal, preflightDeadline);
    const fingerprint = audioSynthesisRecipeFingerprint({ reviewedScript, providerConfig: config });
    const claimToken = randomUUID().replaceAll('-', '');
    let record;
    try {
      record = await beforeDispatch(() => receipts.create({ _id: randomUUID().replaceAll('-', ''), ...scope, inputHash,
        scriptSHA256: script.sha256, generationSignature, recipeSHA256: fingerprint.sha256,
        recipe: fingerprint.recipe, claimToken, phase: 'claimed' }), signal, preflightDeadline);
    } catch (caught) {
      if (caught?.code === 11000) return replay(await beforeDispatch(() => lookup(scope), signal, preflightDeadline), scope, inputHash);
      if (['AUDIO_SYNTHESIS_ABORTED', 'AUDIO_SYNTHESIS_PREFLIGHT_TIMEOUT'].includes(caught?.code)) throw caught;
      throw fail('AUDIO_SYNTHESIS_RECEIPT', 503, 'The audio operation could not be saved. No speech request was sent.');
    }
    let attempted = false, confirmed = false;
    try {
      const claimed = await beforeDispatch(() => receipts.updateOne({ _id: record._id, claimToken, phase: 'claimed' },
        { $set: { phase: 'requesting' } }), signal, preflightDeadline);
      if (claimed.matchedCount !== 1) throw fail('AUDIO_SYNTHESIS_RECEIPT', 409, 'The audio operation is already owned by another request.');
      const synthesize = createSynthesizer(config);
      attempted = true;
      const result = await synthesize({ userId: owner, reviewedScript, signal });
      confirmed = true;
      const audio = inspectSynthesizedWav(result.bytes);
      let provenance;
      try { provenance = audioProvenance(result.bytes, result.metadata); }
      catch { throw fail('AUDIO_SYNTHESIS_AUDIO', 502, 'The returned audio has no valid provider-byte provenance.'); }
      if (result.sha256 !== audio.sha256 || result.mime !== 'audio/wav'
        || result.metadata?.recipeSHA256 !== fingerprint.sha256 || result.metadata.scriptSHA256 !== script.sha256) {
        throw fail('AUDIO_SYNTHESIS_AUDIO', 502, 'The returned audio does not match the approved synthesis recipe.');
      }
      const assetId = randomUUID().replaceAll('-', ''), filename = location(scope, assetId);
      await directoryWithoutSymlinks(path.dirname(filename));
      await fs.writeFile(filename, result.bytes, { flag: 'wx', mode: 0o600 });
      const asset = { id: assetId, mime: 'audio/wav', sha256: audio.sha256, bytes: audio.bytes,
        metadata: { policyVersion: AUDIO_SYNTHESIS_POLICY_VERSION, recipeSHA256: fingerprint.sha256,
          ...provenance,
          scriptSHA256: script.sha256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE,
          model: AUDIO_SYNTHESIS_DEFAULTS.model, voice: AUDIO_SYNTHESIS_DEFAULTS.voice, responseFormat: 'wav',
          provider: 'openai-compatible', credentialSource: fingerprint.recipe.credentialSource,
          sampleRate: audio.sampleRate, channels: audio.channels, bitsPerSample: audio.bitsPerSample,
          codec: audio.codec, durationSeconds: audio.durationSeconds, requestCount: 1, retries: 0,
          audioInspection: 'not-performed' } };
      const saved = await receipts.updateOne({ _id: record._id, claimToken, phase: 'requesting' }, { $set: { phase: 'completed', asset } });
      if (saved.matchedCount !== 1) throw fail('AUDIO_SYNTHESIS_PERSISTENCE', 503, 'The generated audio has no confirmed saved receipt.');
      return { receiptId: record._id, asset, bytes: result.bytes, reused: false };
    } catch (caught) {
      const failure = safeFailure(caught, attempted, confirmed);
      await receipts.updateOne({ _id: record._id, claimToken, phase: { $in: ['claimed', 'requesting'] } },
        { $set: { phase: failure.outcomeUncertain || confirmed ? 'indeterminate' : 'failed', failure } }).catch(() => {});
      const error = fail(failure.code, caught?.status || 503,
        'Audio generation has no confirmed saved result. Check this operation before explicitly starting another attempt.');
      Object.assign(error, failure);
      throw error;
    }
  };
}

export const generateAudioOnce = createDurableAudioSynthesisService();

/** Read an already authorized scope's completed private asset. Callers still
 * verify the current question/version refers to this receipt before serving it.
 * Reading never resolves a key, changes a receipt or calls a speech provider. */
export function createAudioSynthesisAssetReader({ receipts = AudioSynthesisReceipt,
  storageRoot = path.join(process.env.H5P_STORAGE_ROOT || path.join(base, 'uploads'), 'h5p-private-audio') } = {}) {
  const store = path.resolve(storageRoot);
  return async function readSynthesizedAudio({ owner, scopeKind, scopeId, receiptId, scriptSHA256, signal } = {}) {
    if (!id(owner) || !id(scopeId) || !['quiz', 'authoring-session'].includes(scopeKind)
      || typeof receiptId !== 'string' || !/^[a-f0-9]{32}$/u.test(receiptId)
      || scriptSHA256 !== undefined && !digest(scriptSHA256)
      || signal !== undefined && !(signal instanceof AbortSignal)) {
      throw fail('AUDIO_SYNTHESIS_INPUT', 400, 'Choose an owned saved audio asset.');
    }
    const scope = { owner, scopeKind, scopeId };
    let record;
    try { record = await beforeDispatch(() => receipts.findOne({ ...scope, _id: receiptId }), signal, Date.now() + 30000); }
    catch { throw fail('AUDIO_SYNTHESIS_RECEIPT', 503, 'The owned audio receipt could not be verified.'); }
    if (!record || record._id !== receiptId || scriptSHA256 !== undefined && record.scriptSHA256 !== scriptSHA256) {
      throw fail('AUDIO_SYNTHESIS_NOT_FOUND', 404, 'The owned audio was not found.');
    }
    return readCompletedAudioRecord(record, scope, store);
  };
}
export const readSynthesizedAudio = createAudioSynthesisAssetReader();
