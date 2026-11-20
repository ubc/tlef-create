// Audio-only QA copy; original IFrame/AR sources are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readExecutionQdrantCredential, qdrantCredentialHeaders, qdrantCredentialIsScoped } from './audioLocalQdrantCredential.mjs';
import { installAudioLocalLoopbackBoundary } from './audioLocalFixtureServer.mjs';
const key = 'synthetic-local-qdrant-test-key';
const options = { qdrantOrigin: 'http://127.0.0.1:6333', qdrantKey: key };
async function* lines(values) { yield* values; }
test('execution credential reader consumes only the explicitly named field and never mutates environment', async () => {
  let invoked = 0;
  assert.equal(await readExecutionQdrantCredential({ repositoryRoot: '/explicit/repository', loadLines: root => {
    invoked++; assert.equal(root, '/explicit/repository');
    return lines(['OPENAI_API_KEY=DO_NOT_USE_THIS_OTHER_FIELD', 'export QDRANT_API_KEY="' + key + '"', 'MONGODB_URI=DO_NOT_USE_THIS_OTHER_FIELD']);
  } }), key);
  assert.equal(invoked, 1);
  assert.doesNotMatch(await fs.readFile(new URL('./audioLocalQdrantCredential.mjs', import.meta.url), 'utf8'), /process\.env/u);
});
test('missing, duplicate, malformed and dependency failures return safe constant errors without a credential/cause', async () => {
  for (const values of [[], ['QDRANT_API_KEY='], ['QDRANT_API_KEY=one', 'QDRANT_API_KEY=two'], ['QDRANT_API_KEY="bad\\nheader"']]) {
    await assert.rejects(readExecutionQdrantCredential({ repositoryRoot: '/explicit', loadLines: () => lines(values) }), error => {
      assert.match(error.code, /^AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_/); assert.equal(error.cause, undefined); return true;
    });
  }
  await assert.rejects(readExecutionQdrantCredential({ repositoryRoot: '/explicit', loadLines: async function* () {
    throw Object.assign(new Error(key), { code: 'AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_' + key, cause: key });
  } }), error => { assert.equal(error.code, 'AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_UNAVAILABLE'); assert.doesNotMatch(JSON.stringify(error), /synthetic-local/); return true; });
});
test('credential is accepted only as exact Qdrant API header; headers and Request inputs cannot leak it elsewhere', () => {
  const own = options.qdrantOrigin + '/collections/create-audio-local-ui-' + 'a'.repeat(32);
  assert.equal(qdrantCredentialIsScoped(own, { headers: qdrantCredentialHeaders(key) }, options), true);
  assert.equal(qdrantCredentialIsScoped(own, {}, options), true);
  for (const origin of ['http://localhost:8151', 'http://127.0.0.1:19001', 'https://api.openai.com'])
    assert.equal(qdrantCredentialIsScoped(new Request(origin, { headers: qdrantCredentialHeaders(key) }), {}, options), false);
  assert.equal(qdrantCredentialIsScoped(own, { headers: { 'api-key': 'another-key' } }, options), false);
  assert.equal(qdrantCredentialIsScoped(own, { headers: { authorization: 'Bearer ' + key } }, options), false);
  assert.equal(qdrantCredentialIsScoped('http://localhost:8151/?token=' + key, {}, options), false);
  assert.equal(qdrantCredentialIsScoped('http://127.0.0.1:19001/v1/chat/completions', { body: JSON.stringify({ key }) }, options), false);
});
test('guard does not inject missing actual app auth and rejects credential leakage before the injected fetch', async () => {
  const original = globalThis.fetch, calls = [], violations = [];
  globalThis.fetch = async (input, init) => { calls.push({ input, init }); return Response.json({ fixtureOnly: true }); };
  const boundary = installAudioLocalLoopbackBoundary({ fixture: { origin: 'http://127.0.0.1:19001', noteViolation: code => violations.push(code) },
    ...options, collection: 'create-audio-local-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8151' });
  try {
    await fetch(options.qdrantOrigin + '/collections');
    assert.equal(new Headers(calls[0].init.headers).has('api-key'), false);
    await fetch(options.qdrantOrigin + '/collections', { headers: qdrantCredentialHeaders(key) });
    assert.equal(new Headers(calls[1].init.headers).get('api-key'), key);
    await assert.rejects(fetch('http://127.0.0.1:19001/v1/chat/completions', { method: 'POST', headers: qdrantCredentialHeaders(key) }), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
    await assert.rejects(fetch(options.qdrantOrigin + '/collections/foreign', { headers: qdrantCredentialHeaders(key) }), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
    assert.equal(calls.length, 2); assert.deepEqual(violations, ['AUDIO_LOCAL_QDRANT_CREDENTIAL_SCOPE', 'AUDIO_LOCAL_NON_LOOPBACK_OR_UNSCOPED_FETCH']);
  } finally { boundary.restore(); globalThis.fetch = original; }
});
