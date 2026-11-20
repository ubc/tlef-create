import { createHash } from 'node:crypto';
import { resolveAudioSynthesisProviderConfig } from './audioSynthesisProviderConfig.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } from './questionReviewContract.js';

export const AUDIO_SYNTHESIS_POLICY_VERSION = 'reviewed-narration-synthesis-v1';
export const AUDIO_WAV_NORMALIZATION_STREAM = 'riff-stream-lengths-v1';
export const AUDIO_AI_VOICE_DISCLOSURE = 'This audio uses an AI-generated voice.';
export const AUDIO_SYNTHESIS_LIMITS = Object.freeze({ scriptCharacters: 4000, scriptUtf8Bytes: 12000,
  responseBytes: 10 * 1024 * 1024, timeoutMs: 60000, minimumDurationSeconds: 0.1, maximumDurationSeconds: 180 });
export const AUDIO_SYNTHESIS_DEFAULTS = Object.freeze({ model: 'gpt-4o-mini-tts', voice: 'coral', responseFormat: 'wav' });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const ownErrors = new WeakSet();
const error = (code, status, message, attempted = false, uncertain = false) => {
  const result = Object.assign(new Error(message), { code, status, requestAttempted: attempted, outcomeUncertain: uncertain, retryable: false });
  ownErrors.add(result); return result;
};
const configErrors = Object.freeze({
  AUDIO_SYNTHESIS_NO_KEY: [403, 'Configure an API key with speech synthesis access before generating audio.'],
  AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE: [503, 'Audio provider configuration could not be verified. Check your account settings.'],
  AUDIO_SYNTHESIS_PROVIDER_UNSUPPORTED: [400, 'Audio generation requires a speech-capable OpenAI-compatible provider.']
});
const invalidScript = () => error('AUDIO_SYNTHESIS_SCRIPT', 400, 'Review a complete plain-text narration of at most 4,000 characters before generating audio.');
const invalidReview = () => error('AUDIO_SYNTHESIS_REVIEW', 422, 'Audio generation requires a successful current semantic review of the exact narration.');
const invalidAudio = () => error('AUDIO_SYNTHESIS_AUDIO', 502, 'The speech provider returned unsupported or incomplete audio.', true);

function pcmFormat(bytes, start) {
  const channels = bytes.readUInt16LE(start + 2), sampleRate = bytes.readUInt32LE(start + 4),
    byteRate = bytes.readUInt32LE(start + 8), blockAlign = bytes.readUInt16LE(start + 12), bitsPerSample = bytes.readUInt16LE(start + 14);
  if (bytes.readUInt16LE(start) !== 1 || ![1, 2].includes(channels) || ![16000, 22050, 24000, 44100, 48000].includes(sampleRate)
    || bitsPerSample !== 16 || blockAlign !== channels * 2 || byteRate !== sampleRate * blockAlign) throw invalidAudio();
  return { codec: 'PCM', channels, sampleRate, byteRate, blockAlign, bitsPerSample };
}
function pcmPayload(bytes, data, format) {
  if (!data.size || data.size % format.blockAlign) throw invalidAudio();
  const frames = data.size / format.blockAlign, durationSeconds = frames / format.sampleRate;
  if (durationSeconds < AUDIO_SYNTHESIS_LIMITS.minimumDurationSeconds || durationSeconds > AUDIO_SYNTHESIS_LIMITS.maximumDurationSeconds) throw invalidAudio();
  let peak = 0;
  for (let index = data.start; index < data.start + data.size; index += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(index)));
  if (!peak) throw invalidAudio();
  return { frames, durationSeconds };
}

/** The review object must come from the trusted saved generation receipt,
 * never request JSON. Normalize text before review; synthesis preserves the
 * exact approved spelling rather than silently changing it after review. */
export function assertReviewedAudioScript(reviewedScript) {
  const text = reviewedScript?.text;
  if (typeof text !== 'string' || !text || text !== text.trim() || text !== text.normalize('NFC')
    || text.length > AUDIO_SYNTHESIS_LIMITS.scriptCharacters
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)
    || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text)) throw invalidScript();
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > AUDIO_SYNTHESIS_LIMITS.scriptUtf8Bytes) throw invalidScript();
  const digest = sha(bytes), review = reviewedScript.reviewSummary;
  if (reviewedScript.sha256 !== digest || review?.kind !== 'semantic' || review.policyVersion !== QUESTION_REVIEW_POLICY_VERSION
    || review.mediaInspection !== 'not-performed' || QUESTION_REVIEW_VERDICT_FIELDS.some(field => review.checks?.[field] !== true)) throw invalidReview();
  return { text, sha256: digest, characters: text.length, utf8Bytes: bytes.length };
}

/** Container/header checks only. This does not certify speech intelligibility,
 * script/audio alignment, voice quality or the educational content of audio. */
export function inspectSynthesizedWav(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 44 || bytes.length > AUDIO_SYNTHESIS_LIMITS.responseBytes
    || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE'
    || bytes.readUInt32LE(4) + 8 !== bytes.length) throw invalidAudio();
  let offset = 12, format, data, framesDeclared, chunks = 0;
  while (offset < bytes.length) {
    if (++chunks > 32 || offset + 8 > bytes.length) throw invalidAudio();
    const name = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), start = offset + 8;
    if (size > bytes.length - start || start + size + (size % 2) > bytes.length) throw invalidAudio();
    if (name === 'fmt ') {
      if (format || data || ![16, 18].includes(size) || bytes.readUInt16LE(start) !== 1
        || size === 18 && bytes.readUInt16LE(start + 16) !== 0) throw invalidAudio();
      format = pcmFormat(bytes, start);
    } else if (name === 'data') {
      if (!format || data || !size || size % format.blockAlign) throw invalidAudio();
      data = { start, size };
    } else if (name === 'fact') {
      if (framesDeclared !== undefined || size !== 4) throw invalidAudio();
      framesDeclared = bytes.readUInt32LE(start);
    } else if (!['LIST', 'JUNK'].includes(name) || size > 65536) throw invalidAudio();
    offset = start + size + (size % 2);
  }
  if (offset !== bytes.length || !format || !data) throw invalidAudio();
  const { frames, durationSeconds } = pcmPayload(bytes, data, format);
  if (framesDeclared !== undefined && framesDeclared !== frames) throw invalidAudio();
  return { codec: format.codec, channels: format.channels, sampleRate: format.sampleRate, bitsPerSample: format.bitsPerSample,
    frames, durationSeconds, bytes: bytes.length, sha256: sha(bytes), mime: 'audio/wav' };
}

/** A completed provider stream may use unknown-length RIFF/data sentinels.
 * Accept only the exact 44-byte PCM16 streaming header: no extra RIFF chunks,
 * alternative headers or partial length repair. EOF bounds the PCM payload.
 * Validate all PCM constraints before copying and replacing the two lengths.
 * The strict canonical inspector above never accepts these wire sentinels. */
export function normalizeSynthesizedWavWire(providerBytes, { responseComplete = false } = {}) {
  if (responseComplete !== true || !Buffer.isBuffer(providerBytes) || providerBytes.length < 44
    || providerBytes.length > AUDIO_SYNTHESIS_LIMITS.responseBytes) throw invalidAudio();
  const providerAudioSHA256 = sha(providerBytes), providerAudioBytes = providerBytes.length;
  const riffSentinel = providerBytes.readUInt32LE(4) === 0xffffffff;
  let bytes, audioNormalization = 'none';
  if (riffSentinel) {
    if (providerBytes.readUInt32LE(40) !== 0xffffffff || providerBytes.toString('ascii', 0, 4) !== 'RIFF'
      || providerBytes.toString('ascii', 8, 16) !== 'WAVEfmt ' || providerBytes.readUInt32LE(16) !== 16
      || providerBytes.toString('ascii', 36, 40) !== 'data') throw invalidAudio();
    const format = pcmFormat(providerBytes, 20);
    pcmPayload(providerBytes, { start: 44, size: providerBytes.length - 44 }, format);
    bytes = Buffer.from(providerBytes);
    bytes.writeUInt32LE(bytes.length - 8, 4); bytes.writeUInt32LE(bytes.length - 44, 40);
    audioNormalization = AUDIO_WAV_NORMALIZATION_STREAM;
  } else bytes = Buffer.from(providerBytes);
  const inspection = inspectSynthesizedWav(bytes);
  return { bytes, inspection, providerAudioSHA256, providerAudioBytes, audioNormalization };
}

function speechUrl(config) {
  if (config?.provider !== 'openai' || typeof config.apiKey !== 'string' || !config.apiKey.trim()
    || config.apiKey.length > 4096 || /[\u0000-\u0020\u007f]/u.test(config.apiKey)
    || !['user-key', 'authorized-environment'].includes(config.credentialSource)) throw error('AUDIO_SYNTHESIS_CONFIG', 403, 'A speech-capable API key is required.');
  if (typeof config.endpoint !== 'string' || !config.endpoint || config.endpoint.length > 2048 || /[\u0000-\u0020\u007f]/u.test(config.endpoint)) {
    throw error('AUDIO_SYNTHESIS_CONFIG', 503, 'Audio provider configuration is invalid.');
  }
  let url;
  try { url = new URL(config.endpoint); } catch { throw error('AUDIO_SYNTHESIS_CONFIG', 503, 'Audio provider configuration is invalid.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) {
    throw error('AUDIO_SYNTHESIS_CONFIG', 503, 'Audio provider configuration is invalid.');
  }
  url.pathname = url.pathname.replace(/\/+$/u, '') + '/audio/speech';
  return url.href;
}
function assertRecipe(model, voice) {
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u.test(model)
    || voice !== AUDIO_SYNTHESIS_DEFAULTS.voice) throw new TypeError('Invalid trusted audio synthesis recipe.');
}
/** Private receipt identity binds the configured destination, without returning
 * its URL or a credential/hash of a credential. Key rotation does not purchase
 * a completed narration again. Owner/source/operation scope belongs to the
 * durable receipt and must not be replaced by this recipe hash alone. */
export function audioSynthesisRecipeFingerprint({ reviewedScript, providerConfig,
  model = AUDIO_SYNTHESIS_DEFAULTS.model, voice = AUDIO_SYNTHESIS_DEFAULTS.voice } = {}) {
  const script = assertReviewedAudioScript(reviewedScript), configuredSpeechUrl = speechUrl(providerConfig);
  assertRecipe(model, voice);
  const recipe = Object.freeze({ policyVersion: AUDIO_SYNTHESIS_POLICY_VERSION, scriptSHA256: script.sha256,
    model, voice, responseFormat: 'wav', provider: 'openai-compatible', credentialSource: providerConfig.credentialSource,
    scriptReviewPolicyVersion: QUESTION_REVIEW_POLICY_VERSION });
  return { sha256: sha(Buffer.from(JSON.stringify({ ...recipe, configuredSpeechUrl }))), recipe };
}
function abortRace(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Single-call primitive shared by normal generation and native candidates.
 * Durable phase ownership belongs to the Audio generation receipt. Calling
 * this primitive again is a new paid attempt; there is no automatic retry,
 * fallback provider, redirect, process-only cache or exactly-once claim here. */
export function createAudioSynthesisService({ resolveProviderConfig = resolveAudioSynthesisProviderConfig,
  fetchImpl = globalThis.fetch, timeoutMs = AUDIO_SYNTHESIS_LIMITS.timeoutMs,
  model = AUDIO_SYNTHESIS_DEFAULTS.model, voice = AUDIO_SYNTHESIS_DEFAULTS.voice } = {}) {
  if (typeof resolveProviderConfig !== 'function' || typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs)
    || timeoutMs < 1 || timeoutMs > AUDIO_SYNTHESIS_LIMITS.timeoutMs) throw new TypeError('Invalid trusted audio synthesis configuration.');
  assertRecipe(model, voice);
  return async function synthesizeReviewedAudio({ userId, reviewedScript, signal } = {}) {
    const script = assertReviewedAudioScript(reviewedScript);
    if (typeof userId !== 'string' || !/^[a-f0-9]{24}$/iu.test(userId)
      || signal !== undefined && !(signal instanceof AbortSignal)) throw error('AUDIO_SYNTHESIS_INPUT', 400, 'Audio generation requires an authenticated owner and a valid request.');
    userId = userId.toLowerCase();
    if (signal?.aborted) throw error('AUDIO_SYNTHESIS_ABORTED', 499, 'Audio generation was cancelled.');
    const controller = new AbortController(); let timedOut = false, attempted = false, reader, response;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const config = await abortRace(resolveProviderConfig({ userId }), controller.signal);
      const url = speechUrl(config), fingerprint = audioSynthesisRecipeFingerprint({ reviewedScript, providerConfig: config, model, voice });
      controller.signal.throwIfAborted();
      attempted = true;
      response = await abortRace(fetchImpl(url, { method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json', Accept: 'audio/wav', 'Accept-Encoding': 'identity' },
        body: JSON.stringify({ model, voice, input: script.text, response_format: 'wav' }) }), controller.signal);
      if (!response || response.status !== 200 || response.ok !== true) throw error('AUDIO_SYNTHESIS_PROVIDER', 502,
        'The speech provider did not accept this request. Check speech access and the configured model.', true);
      const mime = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (!['audio/wav', 'audio/x-wav'].includes(mime) || ![null, 'identity'].includes(response.headers.get('content-encoding'))) throw invalidAudio();
      const length = response.headers.get('content-length');
      if (length !== null && (!/^\d{1,12}$/u.test(length) || Number(length) < 44 || Number(length) > AUDIO_SYNTHESIS_LIMITS.responseBytes)) throw invalidAudio();
      if (typeof response.body?.getReader !== 'function') throw invalidAudio();
      reader = response.body.getReader(); const chunks = []; let total = 0;
      for (;;) {
        const { done, value } = await abortRace(reader.read(), controller.signal);
        if (done) break;
        if (!(value instanceof Uint8Array) || !value.length || (total += value.length) > AUDIO_SYNTHESIS_LIMITS.responseBytes) throw invalidAudio();
        chunks.push(Buffer.from(value));
      }
      controller.signal.throwIfAborted();
      if (length !== null && Number(length) !== total) throw invalidAudio();
      const normalized = normalizeSynthesizedWavWire(Buffer.concat(chunks, total), { responseComplete: true });
      const { bytes, inspection: audio, providerAudioSHA256, providerAudioBytes, audioNormalization } = normalized;
      return { bytes, mime: audio.mime, sha256: audio.sha256, metadata: {
        policyVersion: AUDIO_SYNTHESIS_POLICY_VERSION, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE,
        recipeSHA256: fingerprint.sha256,
        model, voice, responseFormat: 'wav', provider: 'openai-compatible', credentialSource: config.credentialSource,
        scriptSHA256: script.sha256, scriptCharacters: script.characters, scriptUtf8Bytes: script.utf8Bytes,
        audioSHA256: audio.sha256, audioBytes: audio.bytes, providerAudioSHA256, providerAudioBytes, audioNormalization,
        codec: audio.codec, channels: audio.channels,
        sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample, durationSeconds: audio.durationSeconds,
        requestCount: 1, retries: 0, scriptReviewPolicyVersion: QUESTION_REVIEW_POLICY_VERSION, audioInspection: 'not-performed' } };
    } catch (caught) {
      if (controller.signal.aborted) throw error(timedOut ? 'AUDIO_SYNTHESIS_TIMEOUT' : 'AUDIO_SYNTHESIS_ABORTED', timedOut ? 504 : 499,
        timedOut ? 'Audio generation exceeded its time limit. Check the saved operation before starting another attempt.' : 'Audio generation was cancelled. Check the saved operation before starting another attempt.', attempted, attempted);
      if (ownErrors.has(caught)) {
        throw error(caught.code, caught.status || 502, caught.message, attempted, caught.outcomeUncertain === true);
      }
      if (Object.hasOwn(configErrors, caught?.code)) {
        const [status, message] = configErrors[caught.code]; throw error(caught.code, status, message, attempted);
      }
      throw error('AUDIO_SYNTHESIS_TRANSPORT', 502, 'Audio generation did not return a confirmed result. Check the saved operation before starting another attempt.', attempted, attempted);
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', abort);
      controller.abort();
      if (reader) { void reader.cancel().catch(() => {}); try { reader.releaseLock(); } catch { /* An aborted read may still be settling. */ } }
      else { try { void response?.body?.cancel().catch(() => {}); } catch { /* A rejected response body is never inspected or logged. */ } }
    }
  };
}

export const synthesizeReviewedAudio = createAudioSynthesisService();
