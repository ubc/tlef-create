// Transient model-service failures (network drops, gateway errors, timeouts)
// should not end a teaching task. Retries stay bounded and never cover quota,
// authentication or truncation errors, which a repeat request cannot fix.
const TRANSIENT_STATUS = new Set([408, 409, 425, 500, 502, 503, 504, 520, 522, 524]);
const TRANSIENT_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', 'ECONNABORTED',
  'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);
const TRANSIENT_NAMES = new Set(['APIConnectionError', 'APIConnectionTimeoutError', 'InternalServerError']);
const TRANSIENT_MESSAGE = /\b(?:terminated|socket hang up|fetch failed|premature close|other side closed)\b|completed without returning output text/i;
const DEFAULT_DELAYS_MS = [1000, 3000];

const chain = error => [error, error?.cause, error?.cause?.cause].filter(Boolean);
const statusOf = value => Number(value?.status ?? value?.statusCode ?? value?.response?.status) || 0;

export function isTransientModelError(error) {
  if (!error || error.name === 'AbortError' || error.code === 'MODEL_SERVICE_LIMIT_REACHED') return false;
  return chain(error).some(value => TRANSIENT_STATUS.has(statusOf(value)) || TRANSIENT_CODES.has(value.code)
    || TRANSIENT_NAMES.has(value.name) || TRANSIENT_MESSAGE.test(String(value.message || '')));
}

// A short, credential-free reason. Raw provider messages can echo request
// details, so only status, error code and error class are reported.
export function describeModelFailure(error) {
  if (!error) return '';
  const values = chain(error);
  const status = values.map(statusOf).find(Boolean);
  const code = values.map(value => value.code).find(value => typeof value === 'string' && value);
  if (code === 'OPENAI_MAX_OUTPUT_TOKENS') return 'The model used its output budget before finishing its response.';
  if (code === 'OPENAI_RESPONSE_INCOMPLETE') return 'The model returned an incomplete response.';
  if (status) return `The model service returned HTTP ${status}.`;
  if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)) return `CREATE could not reach the model service (${code}). Check that the configured model endpoint is running.`;
  if (/TIMEOUT|ETIMEDOUT/.test(code || '') || values.some(value => value.name === 'APIConnectionTimeoutError')) return 'The model service timed out.';
  if (code && TRANSIENT_CODES.has(code)) return `The connection to the model service dropped (${code}).`;
  if (values.some(value => /completed without returning output text/i.test(String(value.message || '')))) return 'The model returned an empty response.';
  if (values.some(value => TRANSIENT_NAMES.has(value.name) || TRANSIENT_MESSAGE.test(String(value.message || '')))) return 'The connection to the model service dropped.';
  return '';
}

const wait = (ms, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const timer = setTimeout(() => { signal?.removeEventListener?.('abort', onAbort); resolve(); }, ms);
  timer.unref?.();
  const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
  signal?.addEventListener?.('abort', onAbort, { once: true });
});

export async function withTransientModelRetry(call, { signal, guard = async () => {}, delaysMs = DEFAULT_DELAYS_MS, onRetry } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (signal?.aborted || attempt >= delaysMs.length || !isTransientModelError(error)) throw error;
      onRetry?.({ attempt: attempt + 1, error });
      await wait(delaysMs[attempt], signal);
      // The lease or the instructor's stop request may have changed meanwhile.
      await guard();
    }
  }
}
