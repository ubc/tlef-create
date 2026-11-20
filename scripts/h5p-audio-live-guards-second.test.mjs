import test from 'node:test';
import strict from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDispatchGuard, LIMITS, sha256 } from './h5p-audio-live-guards-second.mjs';

const base = 'https://synthetic.invalid/v1', vector = 'http://127.0.0.1:6333';
const configured = extra => {
  const guard = createDispatchGuard({ fetchImpl: async () => new Response('{}', { status: 200 }),
    phase: () => 'normal', signal: new AbortController().signal, qdrantBase: vector, collection: 'owned', ...extra });
  guard.configure({ modelBase: base, embeddingBase: base, speechBase: base }); return guard;
};
const post = body => ({ method: 'POST', body: JSON.stringify(body) });
const narration = 'This audio uses an AI-generated voice.\n\nA talva measures wind direction.';
const speech = { model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'wav', input: narration };

test('actual installed ESM/CJS clients, production LLM/embedding/TTS services dispatch through guard, no network/DB', async () => {
  let phase = 'lo'; const realFetch = globalThis.fetch;
  const wav = Buffer.alloc(44 + 4800); wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(4800, 40); wav.writeInt16LE(1, 44);
  const guard = configured({ phase: () => phase, fetchImpl: async input => {
    if (String(input).endsWith('/embeddings')) return Response.json({ data: [{ index: 0, embedding: [0.2, 0.4] }] });
    if (String(input).endsWith('/audio/speech')) return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
    return new Response('data: ' + JSON.stringify({ id: 'synthetic', model: 'gpt-4o-mini', choices: [{ delta: { content: 'synthetic complete' }, finish_reason: null }] })
      + '\n\ndata: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  } });
  globalThis.fetch = guard.fetch;
  const saved = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  try {
    await import('openai/shims/web'); const require = createRequire(import.meta.url); require('openai/shims/web');
    const { default: OpenAI } = await import('openai'); const OpenAICJS = require('openai');
    strict.equal(new OpenAI({ apiKey: 'synthetic' }).fetch, guard.fetch);
    strict.equal(new OpenAICJS({ apiKey: 'synthetic' }).fetch, guard.fetch);
    for (const key of Object.keys(saved)) console[key] = () => {};
    const { default: llm } = await import('../routes/create/services/llmService.js');
    const config = { provider: 'openai', endpoint: base, apiKey: 'synthetic', model: 'gpt-4o-mini', credentialSource: 'authorized-environment' };
    const result = await llm.streamCompletion({ prompt: 'Synthetic only', llmConfig: config });
    strict.equal(result.content, 'synthetic complete');
    const { default: Embedding } = await import('../routes/create/services/openAIEmbeddingProvider.js');
    const embeddings = new Embedding({ endpoint: base, apiKey: 'synthetic', model: 'synthetic', dimensions: 2 });
    strict.equal(embeddings.client.fetch, guard.fetch); embeddings.client.maxRetries = 0;
    strict.deepEqual(await embeddings.embed(['synthetic']), [[0.2, 0.4]]);
    const { createAudioSynthesisService } = await import('../routes/create/services/audioSynthesisService.js');
    const { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } = await import('../routes/create/services/questionReviewContract.js');
    phase = 'normal';
    const synthesize = createAudioSynthesisService({ resolveProviderConfig: async () => config });
    const audio = await synthesize({ userId: '507f1f77bcf86cd799439011', reviewedScript: { text: narration, sha256: sha256(narration),
      reviewSummary: { kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION, mediaInspection: 'not-performed',
        checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) } } });
    strict.equal(audio.bytes.length, wav.length);
    strict.deepEqual({ llm: guard.counts.llm, embeddings: guard.counts.embeddings, tts: guard.counts.tts }, { llm: 1, embeddings: 1, tts: 1 });
  } finally { globalThis.fetch = realFetch; Object.assign(console, saved); }
});

test('real dispatch stage/overall limits stop before transport', async () => {
  let calls = 0, phase = 'lo';
  const guard = configured({ phase: () => phase, fetchImpl: async () => { calls++; return Response.json({}); } });
  for (const name of ['lo', 'normal', 'native']) {
    phase = name;
    for (let index = 0; index < LIMITS[name]; index++) await guard.fetch(base + '/chat/completions', post({ phase, index }));
    await strict.rejects(guard.fetch(base + '/chat/completions', post({ excess: name })), { code: 'LLM_DISPATCH_BUDGET' });
  }
  strict.equal(calls, 13); strict.equal(guard.counts.llm, 13);
});
test('at most one speech per route and two total; no arbitrary script or another model', async () => {
  let phase = 'normal', calls = 0;
  const guard = configured({ phase: () => phase, fetchImpl: async () => { calls++; return Response.json({}); } });
  await strict.rejects(guard.fetch(base + '/audio/speech', post({ ...speech, input: 'No disclosure' })), { code: 'TTS_REQUEST_INVALID' });
  await guard.fetch(base + '/audio/speech', post(speech));
  await strict.rejects(guard.fetch(base + '/audio/speech', post(speech)), { code: 'TTS_DISPATCH_BUDGET' });
  phase = 'native'; await guard.fetch(base + '/audio/speech', post(speech));
  await strict.rejects(guard.fetch(base + '/audio/speech', post(speech)), { code: 'TTS_DISPATCH_BUDGET' });
  strict.equal(calls, 2);
});
test('embedding requests, not facade calls, are bounded', async () => {
  let calls = 0;
  const guard = configured({ phase: () => 'materials', fetchImpl: async () => { calls++; return Response.json({}); } });
  for (let input = 0; input < 16; input++) await guard.fetch(base + '/embeddings', post({ input }));
  await strict.rejects(guard.fetch(base + '/embeddings', post({ input: 17 })), { code: 'EMBEDDING_DISPATCH_BUDGET' }); strict.equal(calls, 16);
});
test('a failed/uncertain dispatch closes further paid requests including SDK retries', async () => {
  for (const fetchImpl of [async () => Response.json({}, { status: 429 }), async () => { throw Error('synthetic'); }]) {
    const guard = configured({ fetchImpl });
    await guard.fetch(base + '/chat/completions', post({ input: 1 })).catch(() => {});
    await strict.rejects(guard.fetch(base + '/chat/completions', post({ input: 2 })), { code: 'PAID_DISPATCH_CLOSED' });
    strict.equal(guard.counts.llm, 1);
  }
});
test('foreign network/vector writes blocked; owned collection cleanup still allowed after close', async () => {
  const guard = configured();
  await strict.rejects(guard.fetch('https://other.invalid/chat/completions', post({})), { code: 'UNEXPECTED_NETWORK_DESTINATION' });
  await strict.rejects(guard.fetch(vector + '/collections/production', { method: 'DELETE' }), { code: 'UNOWNED_VECTOR_REQUEST' });
  guard.close(); await guard.fetch(vector + '/collections/owned', { method: 'DELETE' });
  await strict.rejects(guard.fetch(base + '/chat/completions', post({})), { code: 'PAID_DISPATCH_CLOSED' });
});
test('only exact Qdrant GET root server-version metadata is newly allowed', async () => {
  let dispatches = 0;
  const guard = configured({ fetchImpl: async () => { dispatches++; return Response.json({ version: 'synthetic' }); } });
  await guard.fetch(vector + '/', { method: 'GET' });
  for (const method of ['HEAD', 'POST', 'PUT', 'DELETE', 'PATCH'])
    await strict.rejects(guard.fetch(vector + '/', { method }), { code: 'UNOWNED_VECTOR_REQUEST' });
  await strict.rejects(guard.fetch(vector + '/?other=1'), { code: 'UNOWNED_VECTOR_REQUEST' });
  await strict.rejects(guard.fetch(vector + '/collections/foreign/points', post({})), { code: 'UNOWNED_VECTOR_REQUEST' });
  strict.equal(dispatches, 1); strict.equal(guard.counts.llm + guard.counts.embeddings + guard.counts.tts, 0);
});
test('cancelled scope prevents any paid dispatch', async () => {
  const controller = new AbortController(); controller.abort();
  const guard = configured({ signal: controller.signal });
  await strict.rejects(guard.fetch(base + '/embeddings', post({})), { code: 'PAID_DISPATCH_CLOSED' });
});
test('default plan-only mode cannot read .env or make network calls, and never overwrites a frozen plan', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-plan-only-test-'));
  try {
    const poison = path.join(directory, 'no-network.mjs'), target = path.join(directory, 'plan.json');
    await fs.writeFile(poison, `import fs from 'node:fs/promises'; const read = fs.readFile; fs.readFile = (...args) => {
      if (String(args[0]).endsWith('/.env')) throw Error('ENV_READ_FORBIDDEN'); return read(...args); };
      globalThis.fetch = () => { throw Error('NETWORK_FORBIDDEN'); };`);
    const driver = fileURLToPath(new URL('./h5p-audio-live-material-acceptance-second.mjs', import.meta.url));
    const run = () => promisify(execFile)(process.execPath, ['--import', poison, driver, '--plan=' + target], { timeout: 30_000, maxBuffer: 4096 });
    const result = await run(), summary = JSON.parse(result.stdout);
    strict.equal(summary.sourceOnly, true); strict.equal(summary.limits.llm, 13); strict.equal(summary.limits.tts, 2);
    const bytes = await fs.readFile(target); strict.equal(summary.sha256, sha256(bytes));
    await strict.rejects(run()); strict.equal(sha256(await fs.readFile(target)), summary.sha256);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
