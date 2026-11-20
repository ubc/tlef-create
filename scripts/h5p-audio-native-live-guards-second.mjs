import { createHash } from 'node:crypto';

export const LIMITS = Object.freeze({ llm: 8, lo: 0, normal: 0, native: 8, embeddings: 16, tts: 1,
  timeoutMs: 12 * 60_000, requestTimeoutMs: 120_000 });
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
export const safeError = error => ({ code: /^[A-Z][A-Z0-9_]{1,79}$/u.test(error?.code || '') ? error.code : 'UNCLASSIFIED_FAILURE',
  ...(Number.isInteger(error?.status) && error.status >= 100 && error.status <= 599 ? { status: error.status } : {}) });
export function projectTeacherObjectiveText(objective) {
  assert(typeof objective?.text === 'string' && objective.text === objective.text.trim() && objective.text.length > 0
    && objective.text.length <= 500, 'PRIOR_OBJECTIVE_TEXT_INVALID');
  return { text: objective.text };
}
export function assertNativeNarrationProjection(session, versionId, narration, disclosure) {
  const version = session?.versions?.find(item => item.id === String(versionId));
  const summary = version?.audioNarration, question = narration?.questionData;
  const keys = ['available', 'questionText', 'narrationText', 'explanation', 'aiGeneratedVoice', 'disclosure'].sort();
  assert(summary?.available === true && question && typeof disclosure === 'string' && typeof summary.narrationText === 'string'
    && JSON.stringify(Object.keys(summary).sort()) === JSON.stringify(keys)
    && summary.questionText === question.questionText && summary.narrationText === question.content?.narrationText
    && summary.explanation === question.explanation && summary.aiGeneratedVoice === true && summary.disclosure === disclosure
    && summary.narrationText.startsWith(disclosure + '\n\n'), 'NATIVE_HTTP_NARRATION_PROJECTION_INVALID');
  return summary;
}
export function endpoint(base, suffix) {
  const url = new URL(base);
  assert(url.origin === 'https://api.openai.com' && url.pathname.replace(/\/+$/u, '') === '/v1'
    && !url.username && !url.password && !url.search && !url.hash, 'PROVIDER_CONFIG_OUTSIDE_APPROVAL');
  url.pathname = url.pathname.replace(/\/+$/u, '') + suffix;
  return url.href;
}

/** Count real fetch dispatches, including SDK retries. Destinations and bodies
 * stay private in this closure; reports contain only counters and safe codes.
 * An uncertain/non-2xx request fingerprint cannot be automatically re-sent.
 */
export function createDispatchGuard({ fetchImpl, phase, signal, qdrantBase, collection }) {
  let routes = new Map(), loopbackOrigin, closed = false, firstFailure = null;
  const failed = new Set(), inFlight = new Set();
  const counts = { llm: 0, lo: 0, normal: 0, native: 0, embeddings: 0, tts: 0, normalTts: 0, nativeTts: 0 };
  const q = new URL(qdrantBase), ownPath = `/collections/${collection}`;
  const configure = ({ modelBase, embeddingBase, speechBase, model, embeddingModel, speechModel, voice, responseFormat }) => {
    assert(!routes.size, 'PROVIDER_ALREADY_CONFIGURED');
    assert(model === 'gpt-6-luna' && embeddingModel === 'text-embedding-3-small'
      && speechModel === 'gpt-4o-mini-tts' && voice === 'coral' && responseFormat === 'wav', 'PROVIDER_MODELS_OUTSIDE_APPROVAL');
    for (const [url, kind] of [[endpoint(modelBase, '/responses'), 'llm'],
      [endpoint(embeddingBase, '/embeddings'), 'embeddings'], [endpoint(speechBase, '/audio/speech'), 'tts']]) {
      assert(!routes.has(url), 'PROVIDER_ROUTE_COLLISION'); routes.set(url, kind);
    }
  };
  async function dispatch(input, init = {}) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = (init.method || input?.method || 'GET').toUpperCase(), kind = routes.get(url.href);
    if (!kind) {
      if (url.origin === q.origin) {
        assert((url.pathname === '/' && !url.search && !url.hash || url.pathname === '/collections') && method === 'GET'
          || (url.pathname === ownPath || url.pathname.startsWith(ownPath + '/')) && ['GET', 'POST', 'PUT', 'DELETE'].includes(method), 'UNOWNED_VECTOR_REQUEST');
      } else assert(loopbackOrigin && url.origin === loopbackOrigin, 'UNEXPECTED_NETWORK_DESTINATION');
      return fetchImpl(input, { ...init, signal: AbortSignal.any([...(init.signal ? [init.signal] : []),
        AbortSignal.timeout(url.origin === q.origin ? 15_000 : 360_000)]) });
    }
    assert(!closed && !signal.aborted && method === 'POST', 'PAID_DISPATCH_CLOSED');
    const current = phase();
    assert((kind === 'embeddings' ? ['materials', 'retrieve', 'native'] : ['native']).includes(current), 'PAID_PHASE_INVALID');
    const body = typeof init.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : null;
    assert(typeof body === 'string' && Buffer.byteLength(body) <= 2 * 1024 * 1024, 'PAID_REQUEST_BODY_INVALID');
    let request;
    try { request = JSON.parse(body); } catch { assert(false, 'PAID_REQUEST_BODY_INVALID'); }
    assert(request && !Array.isArray(request) && typeof request === 'object', 'PAID_REQUEST_BODY_INVALID');
    const fingerprint = sha256(kind + '\n' + body);
    assert(!failed.has(fingerprint) && !inFlight.has(fingerprint), 'PAID_REPLAY_BLOCKED');
    if (kind === 'llm') {
      assert(request.model === 'gpt-6-luna', 'LLM_MODEL_OUTSIDE_APPROVAL');
      assert(counts.llm < LIMITS.llm && counts[current] < LIMITS[current], 'LLM_DISPATCH_BUDGET');
      counts.llm++; counts[current]++;
    } else if (kind === 'embeddings') {
      assert(request.model === 'text-embedding-3-small', 'EMBEDDING_MODEL_OUTSIDE_APPROVAL');
      assert(counts.embeddings < LIMITS.embeddings, 'EMBEDDING_DISPATCH_BUDGET'); counts.embeddings++;
    } else {
      assert(current === 'native' && counts.tts < LIMITS.tts && counts.nativeTts === 0, 'TTS_DISPATCH_BUDGET');
      assert(request.model === 'gpt-4o-mini-tts' && request.voice === 'coral' && request.response_format === 'wav'
        && typeof request.input === 'string' && request.input.startsWith('This audio uses an AI-generated voice.\n\n')
        && request.input.length <= 4000 && Buffer.byteLength(request.input) <= 12000, 'TTS_REQUEST_INVALID');
      counts.tts++; counts[current + 'Tts']++;
    }
    inFlight.add(fingerprint);
    try {
      const response = await fetchImpl(input, { ...init, redirect: 'error',
        signal: AbortSignal.any([signal, ...(init.signal ? [init.signal] : []), AbortSignal.timeout(LIMITS.requestTimeoutMs)]) });
      if (!response.ok) { failed.add(fingerprint); closed = true;
        firstFailure ||= { code: 'PROVIDER_HTTP_FAILED', status: response.status }; }
      return response;
    } catch (error) { failed.add(fingerprint); closed = true; throw error; }
    finally { inFlight.delete(fingerprint); }
  }
  async function guardedFetch(input, init) {
    try { return await dispatch(input, init); }
    catch (error) { firstFailure ||= safeError(error); throw error; }
  }
  return { fetch: guardedFetch, configure, counts, close: () => { closed = true; },
    get firstFailure() { return firstFailure; },
    setLoopback: origin => { assert(new URL(origin).hostname === '127.0.0.1', 'LOOPBACK_REQUIRED'); loopbackOrigin = origin; } };
}
