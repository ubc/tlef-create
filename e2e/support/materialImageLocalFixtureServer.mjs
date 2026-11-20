import http from 'node:http';
import { qdrantCredentialIsScoped } from './audioLocalQdrantCredential.mjs';
import { createMaterialImageLocalRouter, requireFixture } from './materialImageLocalFixture.mjs';

export async function startMaterialImageLocalFixtureServer(run) {
  const router = createMaterialImageLocalRouter(run);
  let dispatchClosed = false;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/proof') {
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(router.proof())); return;
      }
      requireFixture(!dispatchClosed, 'REPLAY_CLEANUP_DISPATCH_CLOSED');
      requireFixture(req.method === 'POST' && ['application/json', 'application/json; charset=utf-8'].includes(req.headers['content-type']), 'REPLAY_HTTP_REQUEST');
      let size = 0; const chunks = [];
      for await (const chunk of req) { requireFixture((size += chunk.length) <= 4 * 1024 * 1024, 'REPLAY_HTTP_BODY_BOUND'); chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (req.url === '/v1/responses') {
        const result = JSON.stringify(router.responses(body)); res.setHeader('Content-Type', 'application/json'); res.setHeader('Content-Length', Buffer.byteLength(result)); res.end(result); return;
      }
      if (req.url === '/v1/embeddings') {
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(router.embedding(body))); return;
      }
      requireFixture(req.url === '/v1/chat/completions', 'REPLAY_HTTP_ROUTE');
      const content = JSON.stringify(router.completion(body));
      const common = { id: 'audio-ui-replay', model: 'gpt-4o-mini', created: 0 };
      if (body.stream === true) {
        res.setHeader('Content-Type', 'text/event-stream'); res.setHeader('Cache-Control', 'no-cache');
        for (let offset = 0; offset < content.length; offset += 128) res.write('data: ' + JSON.stringify({ ...common,
          object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: content.slice(offset, offset + 128) }, finish_reason: null }] }) + '\n\n');
        res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) + '\n\n');
        res.end('data: [DONE]\n\n');
      } else {
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...common, object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
      }
    } catch (error) {
      dispatchClosed = true;
      const code = /^[A-Z_]+$/u.test(error?.code || '') ? error.code : 'REPLAY_REQUEST_REJECTED'; router.noteViolation(code);
      if (res.headersSent) res.destroy();
      else { res.statusCode = 422; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: { message: code, type: 'audio_ui_replay' } })); }
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { origin: 'http://127.0.0.1:' + server.address().port, proof: router.proof,
    noteViolation: router.noteViolation, closeGate: () => { dispatchClosed = true; },
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}


export function isMaterialImageLocalWorkflowFetchAllowed(urlValue, method, { fixtureOrigin, qdrantOrigin, collection, appOrigin }) {
  const loopback = value => { const target = new URL(value); return target.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && !target.username && !target.password && !target.search && !target.hash; };
  if (![fixtureOrigin, qdrantOrigin, appOrigin].every(loopback) || !/^create-material-image-local-ui-[a-f0-9]{32}$/u.test(collection)) return false;
  const url = new URL(urlValue);
  if (url.protocol !== 'http:' || url.username || url.password || url.hash) return false;
  if (url.origin === fixtureOrigin) return !url.search && (method === 'POST' && ['/v1/chat/completions', '/v1/embeddings', '/v1/responses'].includes(url.pathname)
    || method === 'GET' && url.pathname === '/proof');
  if (url.origin === qdrantOrigin) return (method === 'GET' && ['/', '/collections'].includes(url.pathname) && !url.search)
    || (url.pathname === '/collections/' + collection || url.pathname.startsWith('/collections/' + collection + '/'))
      && ['GET', 'POST', 'PUT', 'DELETE'].includes(method);
  return url.origin === appOrigin;
}
/** Set before either OpenAI SDK module system is imported. No redirects. */
export function installMaterialImageLocalLoopbackBoundary({ fixture, qdrantOrigin, qdrantKey, collection, appOrigin }) {
  const original = globalThis.fetch;
  const guarded = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = String(options.method || input?.method || 'GET').toUpperCase();
    if (!qdrantCredentialIsScoped(input, options, { qdrantOrigin, qdrantKey })) {
      fixture.noteViolation('MATERIAL_IMAGE_LOCAL_QDRANT_CREDENTIAL_SCOPE'); throw Error('MATERIAL_IMAGE_LOCAL_NETWORK_BOUNDARY');
    }
    if (!isMaterialImageLocalWorkflowFetchAllowed(url, method, { fixtureOrigin: fixture.origin, qdrantOrigin, collection, appOrigin })) {
      fixture.noteViolation('MATERIAL_IMAGE_LOCAL_NON_LOOPBACK_OR_UNSCOPED_FETCH'); throw Error('MATERIAL_IMAGE_LOCAL_NETWORK_BOUNDARY');
    }
    return original(input, { ...options, redirect: 'error', signal: AbortSignal.any([
      ...(options.signal || input?.signal ? [options.signal || input.signal] : []), AbortSignal.timeout(30000)
    ]) });
  };
  globalThis.fetch = guarded; return { guarded, restore: () => { globalThis.fetch = original; } };
}

