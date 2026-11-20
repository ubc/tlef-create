import http from 'node:http';
import { createIFrameTextFixtureRouter, requireFixture } from './iframeTextFixture.mjs';
import { qdrantCredentialIsScoped } from './iframeTextQdrantCredential.mjs';

export async function startIFrameTextFixtureServer() {
  const router = createIFrameTextFixtureRouter(); let closed = false;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/proof') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(router.proof())); return; }
      requireFixture(!closed && req.method === 'POST' && ['/v1/chat/completions', '/v1/embeddings'].includes(req.url)
        && ['application/json', 'application/json; charset=utf-8'].includes(req.headers['content-type']), 'IFRAME_FIXTURE_HTTP_ROUTE');
      let size = 0; const chunks = [];
      for await (const chunk of req) { requireFixture((size += chunk.length) <= 512 * 1024, 'IFRAME_FIXTURE_HTTP_BODY'); chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (req.url === '/v1/embeddings') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(router.embedding(body))); return; }
      const content = JSON.stringify(router.completion(body)), common = { id: 'iframe-ui-fixture', model: 'gpt-4o-mini', created: 0 };
      if (body.stream === true) {
        res.setHeader('Content-Type', 'text/event-stream'); res.setHeader('Cache-Control', 'no-cache');
        for (let at = 0; at < content.length; at += 128) res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: content.slice(at, at + 128) }, finish_reason: null }] }) + '\n\n');
        res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) + '\n\n'); res.end('data: [DONE]\n\n');
      } else { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...common, object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })); }
    } catch (error) {
      closed = true; const code = /^[A-Z_]+$/u.test(error?.code || '') ? error.code : 'IFRAME_FIXTURE_REJECTED'; router.noteViolation(code);
      if (res.headersSent) res.destroy(); else { res.statusCode = 422; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: { message: code } })); }
    }
  });
  await new Promise((resolve, reject) => {
    const failed = error => { server.close(); reject(error); };
    server.once('error', failed);
    server.listen(0, '127.0.0.1', () => { server.removeListener('error', failed); resolve(); });
  });
  return { origin: 'http://127.0.0.1:' + server.address().port, proof: router.proof, noteViolation: router.noteViolation,
    closeGate: () => { closed = true; }, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

export function isIFrameWorkflowFetchAllowed(urlValue, method, { fixtureOrigin, qdrantOrigin, collection, appOrigin }) {
  const loopback = value => { const target = new URL(value); return target.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && !target.username && !target.password && !target.search && !target.hash; };
  if (![fixtureOrigin, qdrantOrigin, appOrigin].every(loopback) || !/^create-iframe-ui-[a-f0-9]{32}$/u.test(collection)) return false;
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
export function installIFrameLoopbackBoundary({ fixture, qdrantOrigin, qdrantKey, collection, appOrigin }) {
  const original = globalThis.fetch;
  const guarded = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = String(options.method || input?.method || 'GET').toUpperCase();
    if (!qdrantCredentialIsScoped(input, options, { qdrantOrigin, qdrantKey })) {
      fixture.noteViolation('IFRAME_QDRANT_CREDENTIAL_SCOPE'); throw Error('IFRAME_NETWORK_BOUNDARY');
    }
    if (!isIFrameWorkflowFetchAllowed(url, method, { fixtureOrigin: fixture.origin, qdrantOrigin, collection, appOrigin })) {
      fixture.noteViolation('IFRAME_NON_LOOPBACK_OR_UNSCOPED_FETCH'); throw Error('IFRAME_NETWORK_BOUNDARY');
    }
    return original(input, { ...options, redirect: 'error', signal: AbortSignal.any([
      ...(options.signal || input?.signal ? [options.signal || input.signal] : []), AbortSignal.timeout(30000)
    ]) });
  };
  globalThis.fetch = guarded; return { guarded, restore: () => { globalThis.fetch = original; } };
}
