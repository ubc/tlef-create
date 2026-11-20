// Audio-only QA copy; original IFrame/AR sources are unchanged.
// Bounded infrastructure diagnostics, never raw environment/authentication data.
import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const audioLocalWorkflowRoot = configURL => path.resolve(path.dirname(fileURLToPath(configURL)), '..');
export function safeBrowserRequestFailure({ url, method, errorText }) {
  let destination = 'unrecognized';
  try {
    const target = new URL(url);
    if (['http://localhost:8151', 'http://localhost:8152'].includes(target.origin)) destination = target.pathname === '/api/create/auth/me'
      ? 'browser-auth' : target.pathname.startsWith('/api/create/') ? 'application-api' : 'application-resource';
  } catch { /* Do not retain a malformed URL or any query/authentication values. */ }
  const knownCodes = new Set(['net::ERR_FAILED', 'net::ERR_ABORTED', 'net::ERR_CONNECTION_REFUSED',
    'net::ERR_CONNECTION_RESET', 'net::ERR_EMPTY_RESPONSE', 'net::ERR_BLOCKED_BY_CLIENT', 'net::ERR_TIMED_OUT']);
  return { destination, method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].includes(method) ? method : 'unknown',
    code: knownCodes.has(errorText) ? errorText : 'BROWSER_REQUEST_FAILED' };
}
const sensitive = /authorization|cookies?|connect\.sid|api[ _-]?key|session[ _-]?secret|process\.env|mongodb(?:\+srv)?:\/\/|-----BEGIN|\bBearer\s|[?&](?:token|key|secret)=/iu;
function diagnosticLine(line) {
  line = line.replace(/\u001b\[[0-9;]*m/gu, '');
  if (sensitive.test(line)) return '[sensitive configuration/authentication line omitted]';
  // Keep startup failures and infrastructure stacks. Other output can include
  // source excerpts or successful responses and is omitted even in this
  // synthetic fixture run. Playwright retains its structured assertion report.
  const plain = line.replace(/^\[(?:WebServer|AudioLocal UI isolated API|AudioLocal UI real frontend)\]\s*/u, '');
  if (!/^\s*(?:\w*Error\b|Error:|Warning:|node:|Node\.js\b|at\s|throw\s|\^|code:|requireStack:|[\]}],?$|Running \d+ tests?\b|\d+ (?:passed|failed|skipped)\b|✘|✓)/u.test(plain)) return null;
  return line.slice(0, 2000);
}
export function createBoundedDiagnosticCapture({ maximumBytes = 64 * 1024, maximumLineCharacters = 4096 } = {}) {
  const decoder = new StringDecoder('utf8'); let pending = '', output = '', bytes = 0, omittedLines = 0, truncated = false;
  const append = line => {
    const safe = diagnosticLine(line);
    if (safe === null) { omittedLines++; return; }
    const chunk = Buffer.from(safe + '\n'), remaining = maximumBytes - bytes;
    if (chunk.length > remaining) { truncated = true; return; }
    output += chunk.toString('utf8'); bytes += chunk.length;
  };
  const feed = text => {
    for (const character of text) {
      if (character === '\n') { append(pending); pending = ''; }
      else if (pending.length < maximumLineCharacters) pending += character;
      else truncated = true;
    }
  };
  let finished = false;
  return { push: chunk => { if (!finished) feed(decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))); },
    finish: () => { if (!finished) { feed(decoder.end()); if (pending) append(pending); pending = ''; finished = true; }
      return { text: output, bytes, omittedLines, truncated, redactedInfrastructureOnly: true }; }
  };
}
export function firstPlaywrightFailure(report) {
  const initial = report?.errors?.find(error => typeof error?.message === 'string');
  if (initial) return { code: /(?:config\.webServer|web.?server)/iu.test(initial.message)
    ? 'AUDIO_LOCAL_UI_WEB_SERVER_STARTUP' : 'AUDIO_LOCAL_UI_PLAYWRIGHT_STARTUP', message: safeFailure(initial.message) };
  const visit = suites => {
    for (const suite of suites || []) {
      for (const spec of suite.specs || []) for (const test of spec.tests || []) for (const result of test.results || []) {
        if (['failed', 'timedOut', 'interrupted'].includes(result.status)) return { code: result.status === 'timedOut'
          ? 'AUDIO_LOCAL_UI_TEST_TIMEOUT' : 'AUDIO_LOCAL_UI_TEST_FAILED', message: safeFailure(result.error?.message || result.errors?.[0]?.message || result.status),
        testTitle: String(spec.title || '').slice(0, 300) };
      }
      const nested = visit(suite.suites); if (nested) return nested;
    }
    return null;
  };
  return visit(report?.suites);
}
function safeFailure(message) {
  const first = String(message).split('\n').find(line => line.trim()) || 'Application test failed.';
  return sensitive.test(first) ? 'Sensitive failure detail omitted; inspect the scoped structured report.' : first.slice(0, 1000);
}

const startupStages = new Set(['prepare_temporary', 'qdrant_credential', 'fixture_listen', 'socket_boundary', 'mongo_connect',
  'baseline_qdrant_first', 'baseline_mongo_names', 'baseline_qdrant_second', 'namespace_probe', 'namespace_claim',
  'storage_preflight', 'sdk_transport', 'application_import', 'bootstrap_wait', 'ready']);
const startupCodes = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'ENOENT', 'EACCES',
  'AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_REQUIRED', 'AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_UNAVAILABLE', 'AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_AMBIGUOUS',
  'AUDIO_LOCAL_UI_BASELINE_VECTOR', 'AUDIO_LOCAL_UI_BASELINE_CHANGED', 'AUDIO_LOCAL_UI_NAMESPACE_COLLISION', 'AUDIO_LOCAL_UI_DATABASE_COLLISION',
  'AUDIO_LOCAL_UI_COLLECTION_COLLISION', 'AUDIO_LOCAL_UI_STORAGE_PREFLIGHT', 'AUDIO_LOCAL_UI_PARSER_BINDING_CHANGED',
  'AUDIO_LOCAL_UI_PARSER_PATH_MISMATCH', 'AUDIO_LOCAL_UI_PARSER_NOT_ON_PATH', 'AUDIO_LOCAL_UI_SDK_TRANSPORT',
  'AUDIO_LOCAL_UI_BOOTSTRAP_NOT_CONFIRMED', 'AUDIO_LOCAL_UI_BOOTSTRAP_READ_UNCERTAIN', 'AUDIO_LOCAL_UI_BOOTSTRAP_RECORD_UNCERTAIN',
  'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_IDENTITY', 'WORKFLOW_SOCKET_SCOPE_INVALID', 'WORKFLOW_SOCKET_ALREADY_INSTALLED',
  'WORKFLOW_SOCKET_DESTINATION_DENIED', 'WORKFLOW_SOCKET_LOOKUP_DENIED']);
export function safeStartupFailure({ stage, error, httpStatus }) {
  return { stage: startupStages.has(stage) ? stage : 'unclassified',
    code: startupCodes.has(error?.code) ? error.code : 'AUDIO_LOCAL_UI_STARTUP_UNAVAILABLE',
    ...(Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {}),
    ...(['MongoServerError', 'MongoNetworkError', 'MongoServerSelectionError'].includes(error?.name)
      && [6, 7, 13, 18, 89, 91].includes(error?.code) ? { mongoCode: error.code } : {}) };
}
