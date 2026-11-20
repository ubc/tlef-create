import { AsyncLocalStorage } from 'node:async_hooks';
import net from 'node:net';
import dns from 'node:dns';
import { createHash } from 'node:crypto';
import { buildOpenAIStreamingRequest, normalizeCompletionUsage } from '../routes/create/utils/openAIRequestUtils.js';

export const GROUNDED_PROVIDER_LIMITS = Object.freeze({ callsPerType: 4, draftTokens: 4000, reviewTokens: 3000,
  promptBytes: 64000, aggregatePromptBytes: 200000, responseBytes: 1024 * 1024,
  responseCharacters: 100000, requestTimeoutMs: 120000, runTimeoutMs: 600000 });
export const GROUNDED_PROVIDER_URL = 'https://api.openai.com/v1/chat/completions';
export const GROUNDED_PROVIDER_MODEL = 'gpt-4o-mini';
const ownedErrors = new WeakSet();
export const providerError = code => { const error = Object.assign(new Error(code), { code }); ownedErrors.add(error); return error; };
const assert = (value, code) => { if (!value) throw providerError(code); };
export function safeGroundedProviderError(error) {
  return { code: ownedErrors.has(error) ? error.code : error?.code === 'QUESTION_QUALITY_REVIEW' ? 'QUESTION_QUALITY_REVIEW'
    : error?.name === 'AbortError' || error?.name === 'TimeoutError' ? 'GROUNDED_PROVIDER_ABORTED' : 'GROUNDED_PROVIDER_FAILED',
  ...(error?.code === 'QUESTION_QUALITY_REVIEW' && ['REVIEW_INVALID_RESPONSE', 'REVIEW_UNAVAILABLE', 'REVIEW_LIMIT_REACHED',
    'INSTRUCTION_MISMATCH', 'EVIDENCE_INSUFFICIENT', 'CONTENT_INVALID', 'ANSWER_INCORRECT', 'RUBRIC_INAPPROPRIATE',
    'FEEDBACK_INCONSISTENT', 'REVIEW_INPUT_LIMIT'].includes(error.qualityFailureReason) ? { reason: error.qualityFailureReason } : {}) };
}
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const schemas = { 'iframe-embed': { normal: null, native: 'iframe_text_draft' },
  'ar-scavenger': { normal: 'ar_scavenger_reading_text', native: 'native_ar_scavenger_reading' } };
const sequence = ['normal:draft', 'normal:review', 'native:draft', 'native:review'];

export function createGroundedProviderCallGate({ type, invoke, write, signal } = {}) {
  assert(Object.hasOwn(schemas, type) && typeof invoke === 'function' && typeof write === 'function', 'GROUNDED_PROVIDER_GATE_INPUT');
  let cursor = 0, promptBytes = 0, closed = false;
  const records = [];
  async function complete(scope, phase, options) {
    assert(!closed && sequence[cursor] === `${scope}:${phase}`, 'GROUNDED_PROVIDER_PHASE_OR_RETRY');
    signal?.throwIfAborted(); options.signal?.throwIfAborted();
    assert(typeof options.prompt === 'string' && options.prompt.length > 0 && options.jsonMode === true,
      'GROUNDED_PROVIDER_REQUEST_SHAPE');
    const bytes = Buffer.byteLength(options.prompt), expectedSchema = phase === 'review' ? 'question_semantic_review' : schemas[type][scope];
    assert(bytes <= GROUNDED_PROVIDER_LIMITS.promptBytes && promptBytes + bytes <= GROUNDED_PROVIDER_LIMITS.aggregatePromptBytes
      && (options.jsonSchema?.name ?? null) === expectedSchema, 'GROUNDED_PROVIDER_PROMPT_OR_SCHEMA');
    assert(options.maxTokens === undefined || Number.isInteger(options.maxTokens) && options.maxTokens > 0, 'GROUNDED_PROVIDER_TOKEN_LIMIT');
    promptBytes += bytes; cursor++;
    const record = { type, scope, phase, outcome: 'started', prompt: options.prompt, promptSHA256: digest(options.prompt),
      content: '', usage: null, maxTokens: Math.min(options.maxTokens || 4000,
        phase === 'review' ? GROUNDED_PROVIDER_LIMITS.reviewTokens : GROUNDED_PROVIDER_LIMITS.draftTokens) };
    records.push(record);
    // Append-only started receipt precedes the physical request. Unknown
    // outcomes consume this phase permanently; no automatic repair/retry.
    try { await write({ ...record }); } catch (error) { closed = true; throw error; }
    let partial = '';
    try {
      const result = await invoke({ ...options, maxTokens: record.maxTokens,
        signal: AbortSignal.any([signal, options.signal].filter(Boolean)) }, chunk => {
        partial += String(chunk);
        assert(partial.length <= GROUNDED_PROVIDER_LIMITS.responseCharacters, 'GROUNDED_PROVIDER_RESPONSE_LIMIT');
      });
      assert(typeof result?.content === 'string' && result.content.length > 0
        && result.content.length <= GROUNDED_PROVIDER_LIMITS.responseCharacters, 'GROUNDED_PROVIDER_RESPONSE_LIMIT');
      record.outcome = 'returned'; record.content = result.content;
      record.model = typeof result.model === 'string' && /^gpt-4o-mini(?:-\d{4}-\d{2}-\d{2})?$/u.test(result.model) ? result.model : GROUNDED_PROVIDER_MODEL;
      record.usage = normalizeCompletionUsage(result.usage);
      await write({ ...record });
      return result;
    } catch (error) {
      closed = true; record.outcome = 'uncertain'; record.content = record.content || partial;
      record.failure = safeGroundedProviderError(error); await write({ ...record });
      throw error;
    }
  }
  return { complete, proof: () => ({ type, claimed: cursor, promptBytes, closed,
    phases: records.map(({ scope, phase, outcome, promptSHA256, maxTokens }) => ({ scope, phase, outcome, promptSHA256, maxTokens })) }) };
}

export function groundedProviderSocketTarget(args) {
  const values = Array.isArray(args[0]) ? args[0] : args, first = values[0];
  const options = first && typeof first === 'object' ? first : typeof first === 'number'
    ? { port: first, host: values[1] } : null;
  if (!options || options.path != null || options.fd != null || options.handle != null || Number(options.port) !== 443
    || options.host !== 'api.openai.com' || options.servername !== undefined && options.servername !== 'api.openai.com') return null;
  return options;
}
export function publicProviderAddress(address) {
  if (net.isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return a > 0 && a < 224 && ![10, 127].includes(a) && !(a === 169 && b === 254)
      && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) && !(a === 100 && b >= 64 && b <= 127)
      && !(a === 198 && [18, 19].includes(b)) && !(a === 192 && b === 0)
      && !(a === 198 && b === 51 && c === 100) && !(a === 203 && b === 0 && c === 113);
  }
  return net.isIP(address) === 6 && /^[23]/u.test(address.toLowerCase()) && !/^2001:db8:/iu.test(address);
}

// This process has no app/backing-service use. All sockets are denied except
// official-host TLS connections causally inside the validated fetch dispatch.
export function installGroundedProviderSocketBoundary() {
  const context = new AsyncLocalStorage(), prototype = net.Socket.prototype, original = prototype.connect;
  let admitted = 0, denied = 0, lookupDenied = 0, restored = false;
  const guarded = function (...args) {
    const target = groundedProviderSocketTarget(args);
    if (!context.getStore() || !target) { denied++; throw providerError('GROUNDED_PROVIDER_SOCKET_DENIED'); }
    if (target.lookup !== undefined) { denied++; throw providerError('GROUNDED_PROVIDER_CUSTOM_LOOKUP'); }
    const lookup = (hostname, options, callback) => {
      if (typeof options === 'function') { callback = options; options = undefined; }
      const checked = (error, address, family) => {
        const values = Array.isArray(address) ? address.map(item => item.address) : [address];
        if (!error && (!values.length || values.some(value => !publicProviderAddress(value)))) {
          lookupDenied++; callback(providerError('GROUNDED_PROVIDER_LOOKUP_DENIED')); return;
        }
        callback(error, address, family);
      };
      return options === undefined ? dns.lookup(hostname, checked) : dns.lookup(hostname, options, checked);
    };
    admitted++;
    return Reflect.apply(original, this, [{ ...target, lookup }, ...net._normalizeArgs(Array.isArray(args[0]) ? args[0] : args).slice(1)]);
  };
  prototype.connect = guarded;
  return { withinOfficialFetch: work => context.run(true, work),
    proof: () => ({ admittedConnectDelegations: admitted, deniedConnectCalls: denied, deniedLookups: lookupDenied, restored }),
    restore() { if (restored) return; assert(prototype.connect === guarded, 'GROUNDED_PROVIDER_SOCKET_RESTORE'); prototype.connect = original; restored = true; } };
}

export function createGroundedProviderFetchGuard({ apiKey, fetchImpl, withinOfficialFetch = work => work(), signal } = {}) {
  assert(typeof apiKey === 'string' && apiKey.length > 0 && typeof fetchImpl === 'function', 'GROUNDED_PROVIDER_TRANSPORT_INPUT');
  let allowed = null, dispatched = 0, closed = false;
  const authorize = request => {
    assert(!closed && !allowed && dispatched < 4, 'GROUNDED_PROVIDER_PHYSICAL_BUDGET');
    allowed = { digest: digest(request), used: false };
  };
  const guardedFetch = async (input, init = {}) => {
    try {
      const url = typeof input === 'string' || input instanceof URL ? String(input) : input?.url;
      assert(url === GROUNDED_PROVIDER_URL && (init.method || input?.method || 'GET').toUpperCase() === 'POST', 'GROUNDED_PROVIDER_DESTINATION');
      const raw = typeof init.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : null;
      assert(typeof raw === 'string' && Buffer.byteLength(raw) <= GROUNDED_PROVIDER_LIMITS.promptBytes + 20000, 'GROUNDED_PROVIDER_BODY');
      let body; try { body = JSON.parse(raw); } catch { throw providerError('GROUNDED_PROVIDER_BODY'); }
      const headers = new Headers(init.headers || input?.headers);
      assert(headers.get('authorization') === 'Bearer ' + apiKey && body.model === GROUNDED_PROVIDER_MODEL
        && allowed && !allowed.used && digest(body) === allowed.digest, 'GROUNDED_PROVIDER_UNAUTHORIZED_REQUEST');
      allowed.used = true; dispatched++;
      const response = await withinOfficialFetch(() => fetchImpl(input, { ...init, redirect: 'error',
        signal: AbortSignal.any([signal, init.signal, AbortSignal.timeout(GROUNDED_PROVIDER_LIMITS.requestTimeoutMs)].filter(Boolean)) }));
      if (!response.ok) { await response.body?.cancel().catch(() => {}); throw providerError('GROUNDED_PROVIDER_HTTP_FAILED'); }
      if (response.headers.get('content-type')?.split(';')[0].trim() !== 'text/event-stream' || !response.body) {
        await response.body?.cancel().catch(() => {}); throw providerError('GROUNDED_PROVIDER_RESPONSE_MIME');
      }
      let bytes = 0;
      const reader = response.body.getReader();
      const bodyStream = new ReadableStream({
        async pull(controller) {
          try { const next = await reader.read(); if (next.done) { controller.close(); return; }
            bytes += next.value.byteLength; assert(bytes <= GROUNDED_PROVIDER_LIMITS.responseBytes, 'GROUNDED_PROVIDER_RESPONSE_LIMIT');
            controller.enqueue(next.value);
          } catch (error) { closed = true; await reader.cancel().catch(() => {}); controller.error(error); }
        }, cancel: reason => reader.cancel(reason)
      });
      return new Response(bodyStream, { status: response.status, headers: response.headers });
    } catch (error) { closed = true; throw error; }
  };
  return { fetch: guardedFetch, authorize, close: () => { closed = true; allowed = null; },
    finish: () => { assert(allowed?.used, 'GROUNDED_PROVIDER_NO_DISPATCH'); allowed = null; },
    proof: () => ({ physicalDispatches: dispatched, closed, officialURL: GROUNDED_PROVIDER_URL, model: GROUNDED_PROVIDER_MODEL }) };
}

export async function createGroundedOpenAIInvoke({ apiKey, fetchImpl, boundary, signal } = {}) {
  const OpenAI = (await import('openai')).default;
  const { Agent } = await import('undici');
  const dispatcher = new Agent({ connections: 1, pipelining: 0, keepAliveTimeout: 1000, keepAliveMaxTimeout: 1000 });
  const transport = createGroundedProviderFetchGuard({ apiKey,
    fetchImpl: (input, init) => fetchImpl(input, { ...init, dispatcher }), withinOfficialFetch: boundary.withinOfficialFetch, signal });
  const client = new OpenAI({ apiKey, organization: null, project: null, baseURL: 'https://api.openai.com/v1', maxRetries: 0,
    timeout: GROUNDED_PROVIDER_LIMITS.requestTimeoutMs, fetch: transport.fetch });
  return { transport, close: async () => {
    transport.close();
    let timer;
    try { await Promise.race([dispatcher.close(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(providerError('GROUNDED_PROVIDER_TRANSPORT_CLOSE')), 5000); timer.unref();
    })]); } catch (error) { await dispatcher.destroy(); throw error; } finally { clearTimeout(timer); }
  }, invoke: async (options, partial) => {
    const request = buildOpenAIStreamingRequest({ ...options, model: GROUNDED_PROVIDER_MODEL, useResponsesApi: false });
    transport.authorize(request);
    const stream = await client.chat.completions.create(request, { signal: options.signal });
    let content = '', usage, model, finishReason;
    for await (const chunk of stream) {
      options.signal?.throwIfAborted();
      const text = chunk.choices?.[0]?.delta?.content || ''; content += text;
      assert(content.length <= GROUNDED_PROVIDER_LIMITS.responseCharacters, 'GROUNDED_PROVIDER_RESPONSE_LIMIT');
      if (text) partial?.(text); if (chunk.usage) usage = chunk.usage; if (chunk.model) model = chunk.model;
      if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;
    }
    assert(finishReason === 'stop', 'GROUNDED_PROVIDER_INCOMPLETE_STREAM');
    assert(typeof model === 'string' && /^gpt-4o-mini(?:-\d{4}-\d{2}-\d{2})?$/u.test(model), 'GROUNDED_PROVIDER_RESPONSE_MODEL');
    transport.finish(); return { content, usage, model };
  } };
}
