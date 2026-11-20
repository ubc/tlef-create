// Exercise the real Vite development/production-preview middleware ordering.
// Only ephemeral local servers and read-only OPTIONS requests; no API or model.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, preview } from 'vite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(root, 'vite.config.mts');
const checks = [];
const assert = (value, code) => { if (!value) throw new Error(code); };
for (const mode of ['development', 'preview']) {
  let server;
  try {
    server = mode === 'development'
      ? await createServer({ configFile, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } })
      : await preview({ configFile, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } });
    if (mode === 'development') await server.listen();
    const address = server.httpServer.address();
    assert(address && typeof address !== 'string', 'LOCAL_SERVER_ADDRESS_REQUIRED');
    const base = `http://127.0.0.1:${address.port}`;
    for (const [endpoint, method, headers, allowed] of [
      ['/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', 'GET', 'content-type', true],
      ['/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', 'HEAD', 'x-requested-with, content-type', true],
      ['/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', 'POST', 'content-type', false],
      ['/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', 'GET', 'authorization', false],
      ['/api/create/materials/private', 'GET', 'content-type', false]
    ]) {
      const response = await fetch(`${base}${endpoint}`, { method: 'OPTIONS', headers: {
        Origin: 'null', 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': headers
      }, signal: AbortSignal.timeout(10000) });
      assert(allowed ? response.status === 204 && response.headers.get('Access-Control-Allow-Origin') === '*'
        && response.headers.get('Access-Control-Allow-Credentials') === null
        : response.headers.get('Access-Control-Allow-Origin') === null, 'PREFLIGHT_POLICY_FAILED');
      checks.push({ mode, publicLibrary: endpoint.includes('/libs/'), method, requestedHeaders: headers, status: response.status, allowed });
    }
  } finally {
    if (server) {
      if (mode === 'development') await server.close();
      else await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
    }
  }
}
const report = { success: checks.length === 10, actualViteMiddleware: true, opaqueOrigin: true, checks, ownedServersStopped: true };
await fs.writeFile(path.join(root, 'output/h5p-ai-batch4/vite-preflight-probe.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ success: report.success, checks: checks.length, ownedServersStopped: true }));
