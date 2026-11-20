import { createHash } from 'node:crypto';
import { resolveMaterialImageVisionProviderConfig } from './materialImageVisionProviderConfig.js';
import { withModelTokenReceipt } from './authoring/authoringTokenUsage.js';
import { extractResponsesOutputText, isGpt5Family, normalizeCompletionUsage } from '../utils/openAIRequestUtils.js';

export const MATERIAL_IMAGE_VISION_POLICY_VERSION = 'owned-material-image-responses-v1';
export const MATERIAL_IMAGE_VISION_LIMITS = Object.freeze({ images: 2, imageBytes: 2 * 1024 * 1024,
  totalImageBytes: 4 * 1024 * 1024, promptCharacters: 32000, systemPromptCharacters: 16000,
  schemaBytes: 64 * 1024, responseBytes: 2 * 1024 * 1024, outputCharacters: 100000,
  timeoutMs: 90000, maxOutputTokens: 24000 });

const ownFailures = new WeakSet();
const failure = (code, status, message, requestAttempted = false, outcomeUncertain = false) => {
  const result = Object.assign(new Error(message), { code, status, requestAttempted, outcomeUncertain, retryable: false });
  ownFailures.add(result); return result;
};
const invalid = () => failure('MATERIAL_IMAGE_VISION_INPUT', 400,
  'Image generation requires one or two verified PNG or JPEG material images and a bounded text request.');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const badText = value => typeof value !== 'string' || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);

function requestImages(images) {
  if (!Array.isArray(images) || !images.length || images.length > MATERIAL_IMAGE_VISION_LIMITS.images) throw invalid();
  let total = 0;
  return images.map(image => {
    if (!image || !Buffer.isBuffer(image.bytes) || !['image/png', 'image/jpeg'].includes(image.mime)
      || Object.hasOwn(image, 'url') || Object.hasOwn(image, 'image_url') || Object.hasOwn(image, 'file_id')
      || image.bytes.length < 8 || image.bytes.length > MATERIAL_IMAGE_VISION_LIMITS.imageBytes
      || (total += image.bytes.length) > MATERIAL_IMAGE_VISION_LIMITS.totalImageBytes
      || typeof image.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(image.sha256) || sha(image.bytes) !== image.sha256) throw invalid();
    const png = image.bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = image.bytes[0] === 255 && image.bytes[1] === 216 && image.bytes[2] === 255
      && image.bytes.at(-2) === 255 && image.bytes.at(-1) === 217;
    if (image.mime === 'image/png' ? !png : !jpeg) throw invalid();
    // Ownership and full image decoding belong to the material image store.
    // Copy before any await so another task cannot mutate verified pixels.
    const bytes = Buffer.from(image.bytes);
    return { mime: image.mime, sha256: image.sha256, bytes: bytes.length,
      input: { type: 'input_image', image_url: `data:${image.mime};base64,${bytes.toString('base64')}`, detail: 'high' } };
  });
}

function responsesUrl(config) {
  if (config?.provider !== 'openai' || typeof config.model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,179}$/u.test(config.model)
    || typeof config.apiKey !== 'string' || !config.apiKey || config.apiKey.length > 4096 || /[\u0000-\u0020\u007f]/u.test(config.apiKey)
    || !['user-key', 'authorized-environment'].includes(config.credentialSource)
    || typeof config.endpoint !== 'string' || !config.endpoint || config.endpoint.length > 2048 || /[\u0000-\u0020\u007f]/u.test(config.endpoint)) {
    throw failure('MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', 503, 'The image model configuration could not be verified. Check your account settings.');
  }
  let url;
  try { url = new URL(config.endpoint); } catch {
    throw failure('MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', 503, 'The image model configuration could not be verified. Check your account settings.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) {
    throw failure('MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', 503, 'The image model configuration could not be verified. Check your account settings.');
  }
  url.pathname = url.pathname.replace(/\/+$/u, '') + '/responses';
  return url.href;
}

function schemaFormat(jsonSchema) {
  if (jsonSchema === undefined || jsonSchema === null) return null;
  if (!jsonSchema || typeof jsonSchema !== 'object' || Array.isArray(jsonSchema)
    || typeof jsonSchema.name !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/u.test(jsonSchema.name)
    || !jsonSchema.schema || typeof jsonSchema.schema !== 'object' || Array.isArray(jsonSchema.schema)) throw invalid();
  let serialized;
  try { serialized = JSON.stringify(jsonSchema.schema); } catch { throw invalid(); }
  if (Buffer.byteLength(serialized) > MATERIAL_IMAGE_VISION_LIMITS.schemaBytes) throw invalid();
  return { type: 'json_schema', name: jsonSchema.name, strict: true, schema: JSON.parse(serialized) };
}

function abortRace(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Server-only single-call transport. Callers must resolve images from an owned
 * material store, then independently inspect generated answers against these
 * same pixel hashes. This primitive is neither an ownership grant nor a
 * semantic review. It never fetches image URLs, retries or switches models. */
export function createMaterialImageVisionService({ resolveProviderConfig = resolveMaterialImageVisionProviderConfig,
  fetchImpl = globalThis.fetch, recordTokenUsage = withModelTokenReceipt,
  timeoutMs = MATERIAL_IMAGE_VISION_LIMITS.timeoutMs } = {}) {
  if (typeof resolveProviderConfig !== 'function' || typeof fetchImpl !== 'function' || typeof recordTokenUsage !== 'function'
    || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MATERIAL_IMAGE_VISION_LIMITS.timeoutMs) throw new TypeError('Invalid trusted material image transport configuration.');
  return async function completeMaterialImageVision({ userId, prompt, systemPrompt = '', images, jsonSchema,
    maxTokens = 8000, reasoningEffort = undefined, signal } = {}) {
    if (typeof userId !== 'string' || !/^[a-f0-9]{24}$/iu.test(userId) || badText(prompt) || !prompt.trim()
      || prompt.length > MATERIAL_IMAGE_VISION_LIMITS.promptCharacters || badText(systemPrompt)
      || systemPrompt.length > MATERIAL_IMAGE_VISION_LIMITS.systemPromptCharacters || signal !== undefined && !(signal instanceof AbortSignal)
      || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MATERIAL_IMAGE_VISION_LIMITS.maxOutputTokens
      || reasoningEffort !== undefined && !['none', 'minimal', 'low', 'medium', 'high'].includes(reasoningEffort)) throw invalid();
    const verifiedImages = requestImages(images), format = schemaFormat(jsonSchema);
    if (signal?.aborted) throw failure('MATERIAL_IMAGE_VISION_ABORTED', 499, 'Image question generation was cancelled.');
    const controller = new AbortController(); let timedOut = false, attempted = false, bodyComplete = false, reader, response;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const config = await abortRace(resolveProviderConfig({ userId: userId.toLowerCase() }), controller.signal), url = responsesUrl(config);
      controller.signal.throwIfAborted();
      const request = { model: config.model, store: false, stream: false, max_output_tokens: maxTokens,
        input: [...(systemPrompt ? [{ role: 'system', content: [{ type: 'input_text', text: systemPrompt }] }] : []),
          { role: 'user', content: [{ type: 'input_text', text: prompt }, ...verifiedImages.map(image => image.input)] }],
        ...(format ? { text: { format } } : {}),
        ...(isGpt5Family(config.model) ? { reasoning: { effort: reasoningEffort || 'low' } } : {}) };
      return await recordTokenUsage({ provider: config.provider, model: config.model }, async receipt => {
        controller.signal.throwIfAborted(); attempted = true;
        response = await abortRace(fetchImpl(url, { method: 'POST', redirect: 'error', signal: controller.signal,
          headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'identity' },
          body: JSON.stringify(request) }), controller.signal);
        if (!response || response.status !== 200 || response.ok !== true) {
          if (response?.status === 429) throw failure('MODEL_SERVICE_LIMIT_REACHED', 429,
            'The AI service reached a rate limit or usage allowance. Check the provider allowance or wait before retrying. No automatic retry was started.', true);
          throw failure('MATERIAL_IMAGE_VISION_PROVIDER', 502,
            'The image provider did not accept this request. Check image input and Responses access for the configured model.', true);
        }
        const mime = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase();
        const length = response.headers?.get('content-length');
        if (mime !== 'application/json' || ![null, 'identity'].includes(response.headers.get('content-encoding'))
          || length !== null && (!/^\d{1,12}$/u.test(length) || Number(length) > MATERIAL_IMAGE_VISION_LIMITS.responseBytes)
          || typeof response.body?.getReader !== 'function') throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image provider returned an unsupported or oversized response.', true);
        reader = response.body.getReader(); const chunks = []; let total = 0;
        for (;;) {
          const { done, value } = await abortRace(reader.read(), controller.signal);
          if (done) { bodyComplete = true; break; }
          if (!(value instanceof Uint8Array) || !value.length || (total += value.length) > MATERIAL_IMAGE_VISION_LIMITS.responseBytes) {
            throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image provider returned an unsupported or oversized response.', true);
          }
          chunks.push(Buffer.from(value));
        }
        controller.signal.throwIfAborted();
        if (length !== null && Number(length) !== total) throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image provider returned an incomplete response.', true);
        let result;
        try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total))); }
        catch { throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image provider returned an invalid response.', true); }
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image provider returned an invalid response.', true);
        receipt.capture({ usage: result.usage, responseId: result.id, model: result.model });
        if (result.status !== 'completed' || result.error || result.incomplete_details
          || Array.isArray(result.output) && result.output.some(item => Array.isArray(item?.content) && item.content.some(part => part?.type === 'refusal'))) {
          throw failure('MATERIAL_IMAGE_VISION_INCOMPLETE', 502, 'The image model did not complete its answer. No automatic retry was started.', true);
        }
        const content = extractResponsesOutputText(result);
        if (badText(content) || !content.trim() || content.length > MATERIAL_IMAGE_VISION_LIMITS.outputCharacters) {
          throw failure('MATERIAL_IMAGE_VISION_RESPONSE', 502, 'The image model did not return a usable text answer.', true);
        }
        return { content, model: config.model, usage: normalizeCompletionUsage(result.usage), metadata: {
          policyVersion: MATERIAL_IMAGE_VISION_POLICY_VERSION, provider: 'openai-compatible', model: config.model,
          credentialSource: config.credentialSource, imageSHA256s: verifiedImages.map(image => image.sha256),
          imageCount: verifiedImages.length, imageBytes: verifiedImages.reduce((sum, image) => sum + image.bytes, 0),
          requestCount: 1, retries: 0 } };
      });
    } catch (caught) {
      if (controller.signal.aborted) throw failure(timedOut ? 'MATERIAL_IMAGE_VISION_TIMEOUT' : 'MATERIAL_IMAGE_VISION_ABORTED', timedOut ? 504 : 499,
        timedOut ? 'Image question generation exceeded its time limit. Check the saved operation before another attempt.'
          : 'Image question generation was cancelled. Check the saved operation before another attempt.', attempted, attempted);
      if (ownFailures.has(caught)) throw caught;
      const configErrors = { MATERIAL_IMAGE_VISION_NO_KEY: [403, 'Configure an API key with image input access before generating questions from material images.'],
        MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE: [503, 'The image model configuration could not be verified. Check your account settings.'],
        MATERIAL_IMAGE_VISION_PROVIDER_UNSUPPORTED: [400, 'Material image generation requires a vision-capable OpenAI-compatible Responses provider.'] };
      if (!attempted && Object.hasOwn(configErrors, caught?.code)) {
        const [status, message] = configErrors[caught.code]; throw failure(caught.code, status, message);
      }
      throw failure('MATERIAL_IMAGE_VISION_REQUEST_FAILED', 502,
        'Image question generation could not be completed. Check the saved operation before starting another attempt.', attempted, attempted);
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', abort);
      // Abort the request before releasing references. A custom stream's
      // cancellation promise must not extend the bounded operation forever.
      controller.abort();
      if (!bodyComplete) try { Promise.resolve(reader ? reader.cancel() : response?.body?.cancel()).catch(() => {}); }
      catch { /* A broken cancellation hook cannot expose provider diagnostics. */ }
      try { reader?.releaseLock(); } catch { /* The stream may already be unlocked. */ }
    }
  };
}

export const completeMaterialImageVision = createMaterialImageVisionService();
