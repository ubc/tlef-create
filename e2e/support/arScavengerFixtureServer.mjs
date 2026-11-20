import http from 'node:http';
import { createARFixtureRouter, requireFixture } from './arScavengerFixture.mjs';
import { qdrantCredentialIsScoped } from './iframeTextQdrantCredential.mjs';

/** Passive transport observation only; never return other URL/header fields. */
export function arHubMetadataRequest(urlValue, method) {
  const url = new URL(urlValue, 'http://localhost:8165');
  if (method !== 'GET' || url.origin !== 'http://localhost:8165' || url.pathname !== '/api/create/h5p-editor/runtime/ajax'
    || url.searchParams.get('action') !== 'content-hub-metadata-cache') return null;
  const values = url.searchParams.getAll('language');
  return { action: 'content-hub-metadata-cache', language: !values.length ? null : values.length === 1 && values[0] === 'en' ? 'en' : 'unsupported' };
}

export async function startARFixtureServer() {
  const router = createARFixtureRouter(), sinkRequests = [], hubMetadataRequests = []; let closed = false;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/ar-link-sink') { sinkRequests.push({ method: req.method, refererEmpty: !req.headers.referer, originEmpty: !req.headers.origin }); res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Owned AR reference</title><p>Local synthetic reference opened.</p>'); return; }
      if (req.method === 'GET' && req.url === '/proof') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...router.proof(), sinkRequests, hubMetadataRequests })); return; }
      requireFixture(!closed && req.method === 'POST' && ['/v1/chat/completions', '/v1/embeddings'].includes(req.url)
        && ['application/json', 'application/json; charset=utf-8'].includes(req.headers['content-type']), 'AR_FIXTURE_HTTP_ROUTE');
      let size = 0; const chunks = [];
      for await (const chunk of req) { requireFixture((size += chunk.length) <= 512 * 1024, 'AR_FIXTURE_HTTP_BODY'); chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (req.url === '/v1/embeddings') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(router.embedding(body))); return; }
      const content = JSON.stringify(router.completion(body)), common = { id: 'ar-ui-fixture', model: 'gpt-4o-mini', created: 0 };
      if (body.stream === true) {
        res.setHeader('Content-Type', 'text/event-stream'); res.setHeader('Cache-Control', 'no-cache');
        for (let at = 0; at < content.length; at += 128) res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: content.slice(at, at + 128) }, finish_reason: null }] }) + '\n\n');
        res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) + '\n\n'); res.end('data: [DONE]\n\n');
      } else { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...common, object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })); }
    } catch (error) {
      closed = true; const code = /^[A-Z_]+$/u.test(error?.code || '') ? error.code : 'AR_FIXTURE_REJECTED'; router.noteViolation(code);
      if (res.headersSent) res.destroy(); else { res.statusCode = 422; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: { message: code } })); }
    }
  });
  await new Promise((resolve, reject) => {
    const failed = error => { server.close(); reject(error); };
    server.once('error', failed);
    server.listen(0, '127.0.0.1', () => { server.removeListener('error', failed); resolve(); });
  });
  return { origin: 'http://127.0.0.1:' + server.address().port, proof: () => ({ ...router.proof(), sinkRequests: [...sinkRequests], hubMetadataRequests: [...hubMetadataRequests] }), noteViolation: router.noteViolation,
    noteHubMetadataRequest: request => { if (hubMetadataRequests.length < 16) hubMetadataRequests.push(request);
      if (request.language !== null || hubMetadataRequests.length >= 16) { router.noteViolation('AR_UI_UNEXPECTED_HUB_METADATA_SCOPE'); closed = true; } },
    closeGate: () => { closed = true; }, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

export function isARWorkflowFetchAllowed(urlValue, method, { fixtureOrigin, qdrantOrigin, collection, appOrigin }) {
  const loopback = value => { const target = new URL(value); return target.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && !target.username && !target.password && !target.search && !target.hash; };
  if (![fixtureOrigin, qdrantOrigin, appOrigin].every(loopback) || !/^create-ar-ui-[a-f0-9]{32}$/u.test(collection)) return false;
  const url = new URL(urlValue);
  if (url.protocol !== 'http:' || url.username || url.password || url.hash) return false;
  if (url.origin === fixtureOrigin) return !url.search && (method === 'POST' && ['/v1/chat/completions', '/v1/embeddings'].includes(url.pathname)
    || method === 'GET' && url.pathname === '/proof');
  if (url.origin === qdrantOrigin) return (method === 'GET' && ['/', '/collections'].includes(url.pathname) && !url.search)
    || (url.pathname === '/collections/' + collection || url.pathname.startsWith('/collections/' + collection + '/'))
      && ['GET', 'POST', 'PUT', 'DELETE'].includes(method);
  return url.origin === appOrigin;
}
/** Set before either OpenAI SDK module system is imported. No redirects. */
export function installARLoopbackBoundary({ fixture, qdrantOrigin, qdrantKey, collection, appOrigin }) {
  const original = globalThis.fetch;
  const guarded = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = String(options.method || input?.method || 'GET').toUpperCase();
    if (!qdrantCredentialIsScoped(input, options, { qdrantOrigin, qdrantKey })) {
      fixture.noteViolation('AR_QDRANT_CREDENTIAL_SCOPE'); throw Error('AR_NETWORK_BOUNDARY');
    }
    if (!isARWorkflowFetchAllowed(url, method, { fixtureOrigin: fixture.origin, qdrantOrigin, collection, appOrigin })) {
      fixture.noteViolation('AR_NON_LOOPBACK_OR_UNSCOPED_FETCH'); throw Error('AR_NETWORK_BOUNDARY');
    }
    return original(input, { ...options, redirect: 'error', signal: AbortSignal.any([
      ...(options.signal || input?.signal ? [options.signal || input.signal] : []), AbortSignal.timeout(30000)
    ]) });
  };
  globalThis.fetch = guarded; return { guarded, restore: () => { globalThis.fetch = original; } };
}
