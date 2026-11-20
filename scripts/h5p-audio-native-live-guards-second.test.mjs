import test from 'node:test';
import strict from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDispatchGuard, LIMITS, sha256, projectTeacherObjectiveText, assertNativeNarrationProjection } from './h5p-audio-native-live-guards-second.mjs';

const base = 'https://api.openai.com/v1', vector = 'http://127.0.0.1:6333';
const approvedModels = { model: 'gpt-6-luna', embeddingModel: 'text-embedding-3-small',
  speechModel: 'gpt-4o-mini-tts', voice: 'coral', responseFormat: 'wav' };
const configured = extra => {
  const guard = createDispatchGuard({ fetchImpl: async () => new Response('{}', { status: 200 }),
    phase: () => 'native', signal: new AbortController().signal, qdrantBase: vector, collection: 'owned', ...extra });
  guard.configure({ ...approvedModels, modelBase: base, embeddingBase: base, speechBase: base }); return guard;
};
const post = body => ({ method: 'POST', body: JSON.stringify(body) });
const narration = 'This audio uses an AI-generated voice.\n\nA talva measures wind direction.';
const speech = { model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'wav', input: narration };

test('all three configured bases must be exact official origin and /v1; configuration failure sends nothing', () => {
  let calls = 0;
  for (const key of ['modelBase', 'embeddingBase', 'speechBase']) for (const changed of [
    'https://proxy.invalid/v1', 'http://api.openai.com/v1', 'https://api.openai.com/v2',
    'https://api.openai.com/v1/other', 'https://api.openai.com/v1?other=1', 'https://api.openai.com/v1#other',
    'https://synthetic:private@api.openai.com/v1', 'https://api.openai.com.evil.invalid/v1']) {
    const guard = createDispatchGuard({ fetchImpl: async () => { calls++; return Response.json({}); },
      phase: () => 'native', signal: new AbortController().signal, qdrantBase: vector, collection: 'owned' });
    strict.throws(() => guard.configure({ ...approvedModels, modelBase: base, embeddingBase: base, speechBase: base, [key]: changed }),
      { code: 'PROVIDER_CONFIG_OUTSIDE_APPROVAL' });
    strict.equal(guard.counts.llm + guard.counts.embeddings + guard.counts.tts, 0);
  }
  strict.equal(calls, 0);
});

test('resolved model/voice/format changes reject configuration before any material embeddings or other dispatch', () => {
  let calls = 0;
  for (const key of Object.keys(approvedModels)) for (const changed of [undefined, 'other']) {
    const guard = createDispatchGuard({ fetchImpl: async () => { calls++; return Response.json({}); },
      phase: () => 'materials', signal: new AbortController().signal, qdrantBase: vector, collection: 'owned' });
    strict.throws(() => guard.configure({ ...approvedModels, modelBase: base, embeddingBase: base, speechBase: base,
      [key]: changed }), { code: 'PROVIDER_MODELS_OUTSIDE_APPROVAL' });
    strict.equal(guard.counts.llm + guard.counts.embeddings + guard.counts.tts, 0);
  }
  strict.equal(calls, 0);
});

test('only Responses and approved model names reach transport; trailing base slash preserves exact official destinations', async () => {
  let calls = 0;
  const guard = createDispatchGuard({ fetchImpl: async () => { calls++; return Response.json({}); },
    phase: () => 'native', signal: new AbortController().signal, qdrantBase: vector, collection: 'owned' });
  guard.configure({ ...approvedModels, modelBase: base + '/', embeddingBase: base + '/', speechBase: base + '/' });
  await strict.rejects(guard.fetch(base + '/chat/completions', post({ model: 'gpt-6-luna' })), { code: 'UNEXPECTED_NETWORK_DESTINATION' });
  for (const model of [undefined, 'gpt-4o-mini', 'gpt-6-luna-other'])
    await strict.rejects(guard.fetch(base + '/responses', post({ model })), { code: 'LLM_MODEL_OUTSIDE_APPROVAL' });
  for (const model of [undefined, 'text-embedding-3-large', 'text-embedding-3-small-other'])
    await strict.rejects(guard.fetch(base + '/embeddings', post({ model })), { code: 'EMBEDDING_MODEL_OUTSIDE_APPROVAL' });
  for (const change of [{ model: 'other' }, { voice: 'other' }, { response_format: 'mp3' }])
    await strict.rejects(guard.fetch(base + '/audio/speech', post({ ...speech, ...change })), { code: 'TTS_REQUEST_INVALID' });
  strict.equal(calls, 0); strict.equal(guard.counts.llm + guard.counts.embeddings + guard.counts.tts, 0);
  await guard.fetch(base + '/responses', post({ model: 'gpt-6-luna', input: 'synthetic' }));
  await guard.fetch(base + '/embeddings', post({ model: 'text-embedding-3-small', input: 'synthetic' }));
  await guard.fetch(base + '/audio/speech', post(speech));
  strict.equal(calls, 3);
});

test('actual installed ESM/CJS clients, production LLM/embedding/TTS services dispatch through guard, no network/DB', async () => {
  let phase = 'native'; const realFetch = globalThis.fetch;
  const wav = Buffer.alloc(44 + 4800); wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(4800, 40); wav.writeInt16LE(1, 44);
  const guard = configured({ phase: () => phase, fetchImpl: async input => {
    if (String(input).endsWith('/embeddings')) return Response.json({ data: [{ index: 0, embedding: [0.2, 0.4] }] });
    if (String(input).endsWith('/audio/speech')) return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
    return new Response('data: ' + JSON.stringify({ type: 'response.output_text.delta', delta: 'synthetic complete' })
      + '\n\ndata: ' + JSON.stringify({ type: 'response.output_text.done', text: 'synthetic complete' })
      + '\n\ndata: ' + JSON.stringify({ type: 'response.completed', response: { id: 'synthetic', model: 'gpt-6-luna', status: 'completed', output: [] } })
      + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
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
    const config = { provider: 'openai', endpoint: base, apiKey: 'synthetic', model: 'gpt-6-luna', credentialSource: 'authorized-environment' };
    const result = await llm.streamCompletion({ prompt: 'Synthetic only', llmConfig: config });
    strict.equal(result.content, 'synthetic complete');
    const { default: Embedding } = await import('../routes/create/services/openAIEmbeddingProvider.js');
    const embeddings = new Embedding({ endpoint: base, apiKey: 'synthetic', model: 'text-embedding-3-small', dimensions: 2 });
    strict.equal(embeddings.client.fetch, guard.fetch); embeddings.client.maxRetries = 0;
    strict.deepEqual(await embeddings.embed(['synthetic']), [[0.2, 0.4]]);
    const { createAudioSynthesisService } = await import('../routes/create/services/audioSynthesisService.js');
    const { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } = await import('../routes/create/services/questionReviewContract.js');
    phase = 'native';
    const synthesize = createAudioSynthesisService({ resolveProviderConfig: async () => config });
    const audio = await synthesize({ userId: '507f1f77bcf86cd799439011', reviewedScript: { text: narration, sha256: sha256(narration),
      reviewSummary: { kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION, mediaInspection: 'not-performed',
        checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) } } });
    strict.equal(audio.bytes.length, wav.length);
    strict.deepEqual({ llm: guard.counts.llm, embeddings: guard.counts.embeddings, tts: guard.counts.tts }, { llm: 1, embeddings: 1, tts: 1 });
  } finally { globalThis.fetch = realFetch; Object.assign(console, saved); }
});

test('native-only dispatch permits at most8 completions,16 embeddings and1 speech; normal/LO paid phases fail before transport', async () => {
  let phase = 'native', calls = 0;
  const guard = configured({ phase: () => phase, fetchImpl: async () => { calls++; return Response.json({}); } });
  for (let index = 0; index < LIMITS.native; index++) await guard.fetch(base + '/responses', post({ model: 'gpt-6-luna', index }));
  await strict.rejects(guard.fetch(base + '/responses', post({ model: 'gpt-6-luna', excess: true })), { code: 'LLM_DISPATCH_BUDGET' });
  for (const disallowed of ['normal', 'lo']) {
    phase = disallowed;
    for (const [route, body] of [['/responses', {}], ['/audio/speech', speech], ['/embeddings', {}]])
      await strict.rejects(guard.fetch(base + route, post(body)), { code: 'PAID_PHASE_INVALID' });
  }
  phase = 'materials';
  for (let index = 0; index < LIMITS.embeddings; index++) await guard.fetch(base + '/embeddings', post({ model: 'text-embedding-3-small', index }));
  await strict.rejects(guard.fetch(base + '/embeddings', post({ model: 'text-embedding-3-small', excess: true })), { code: 'EMBEDDING_DISPATCH_BUDGET' });
  phase = 'native';
  await guard.fetch(base + '/audio/speech', post(speech));
  await strict.rejects(guard.fetch(base + '/audio/speech', post(speech)), { code: 'TTS_DISPATCH_BUDGET' });
  strict.equal(calls, 25); strict.equal(guard.counts.normal + guard.counts.lo + guard.counts.normalTts, 0);
  strict.deepEqual([guard.counts.llm, guard.counts.embeddings, guard.counts.tts], [8, 16, 1]);
});

test('teacher import preserves full Unicode text while dropping all prior owner/material/objective IDs and references', () => {
  const text = 'Explain Lumen readiness markers: faren＝ready；vesten＝wait；lumet＝stop。🌱';
  strict.deepEqual(projectTeacherObjectiveText({ text, _id: 'old', quiz: 'old', createdBy: 'old', generatedFrom: ['old'],
    generationMetadata: { sourceReferences: [{ materialId: 'old' }] } }), { text });
  for (const value of [null, {}, { text: ' ' }, { text: ' leading' }, { text: 'x'.repeat(501) }])
    strict.throws(() => projectTeacherObjectiveText(value), { code: 'PRIOR_OBJECTIVE_TEXT_INVALID' });
});

test('HTTP narration projection must match the exact reviewed task, full Unicode script, notes and disclosure without private fields', () => {
  const disclosure = 'This audio uses an AI-generated voice.';
  const draft = { questionData: { questionText: 'Listen to the complete recap.',
    content: { narrationText: disclosure + '\n\n' + '完整讲稿 🌱 '.repeat(150) }, explanation: 'Ungraded listening.' } };
  const summary = { available: true, questionText: draft.questionData.questionText,
    narrationText: draft.questionData.content.narrationText, explanation: draft.questionData.explanation,
    aiGeneratedVoice: true, disclosure };
  const session = value => ({ versions: [{ id: 'owned-version', audioNarration: value }] });
  strict.equal(assertNativeNarrationProjection(session(summary), 'owned-version', draft, disclosure), summary);
  for (const changed of [{ ...summary, available: false }, { ...summary, narrationText: summary.narrationText.slice(0, 100) },
    { ...summary, questionText: 'Other' }, { ...summary, explanation: 'Other' }, { ...summary, disclosure: 'Other' },
    { ...summary, receiptId: 'private' }, { ...summary, path: '/private' }, { ...summary, bytes: [1] }])
    strict.throws(() => assertNativeNarrationProjection(session(changed), 'owned-version', draft, disclosure), { code: 'NATIVE_HTTP_NARRATION_PROJECTION_INVALID' });
  strict.throws(() => assertNativeNarrationProjection(session(summary), 'different-version', draft, disclosure), { code: 'NATIVE_HTTP_NARRATION_PROJECTION_INVALID' });
});

test('unknown/non-2xx paid outcomes close the scope rather than dispatching a new retry', async () => {
  for (const fail of [async () => Response.json({}, { status: 429 }), async () => { throw Error('synthetic'); }]) {
    let calls = 0;
    const guard = configured({ fetchImpl: (...args) => { calls++; return fail(...args); } });
    await guard.fetch(base + '/responses', post({ model: 'gpt-6-luna', input: 1 })).catch(() => {});
    await strict.rejects(guard.fetch(base + '/responses', post({ model: 'gpt-6-luna', input: 2 })), { code: 'PAID_DISPATCH_CLOSED' });
    strict.equal(calls, 1);
  }
});

test('only exact Qdrant GET root and owned collections are allowed; cancellation closes paid dispatch', async () => {
  const controller = new AbortController(), guard = configured({ signal: controller.signal });
  await guard.fetch(vector + '/', { method: 'GET' });
  for (const [url, method] of [[vector + '/', 'POST'], [vector + '/?other=1', 'GET'], [vector + '/collections/foreign', 'DELETE']])
    await strict.rejects(guard.fetch(url, { method }), { code: 'UNOWNED_VECTOR_REQUEST' });
  await strict.rejects(guard.fetch('https://foreign.invalid/embeddings', post({})), { code: 'UNEXPECTED_NETWORK_DESTINATION' });
  controller.abort();
  await strict.rejects(guard.fetch(base + '/audio/speech', post(speech)), { code: 'PAID_DISPATCH_CLOSED' });
  await guard.fetch(vector + '/collections/owned', { method: 'DELETE' });
});

test('default native-only plan reads no environment or network and does not overwrite a frozen plan', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-native-plan-only-test-'));
  try {
    const poison = path.join(directory, 'no-network.mjs'), target = path.join(directory, 'plan.json');
    await fs.writeFile(poison, `import fs from 'node:fs/promises'; const read = fs.readFile; fs.readFile = (...args) => {
      if (String(args[0]).endsWith('/.env')) throw Error('ENV_READ_FORBIDDEN'); return read(...args); };
      globalThis.fetch = () => { throw Error('NETWORK_FORBIDDEN'); };`);
    const driver = fileURLToPath(new URL('./h5p-audio-native-live-material-acceptance-second.mjs', import.meta.url));
    const run = () => promisify(execFile)(process.execPath, ['--import', poison, driver, '--plan=' + target], { timeout: 30_000, maxBuffer: 4096 });
    const result = await run(), summary = JSON.parse(result.stdout);
    strict.equal(summary.sourceOnly, true); strict.deepEqual([summary.limits.llm, summary.limits.lo, summary.limits.normal,
      summary.limits.tts], [8, 0, 0, 1]);
    const bytes = await fs.readFile(target); strict.equal(summary.sha256, sha256(bytes));
    await strict.rejects(run()); strict.equal(sha256(await fs.readFile(target)), summary.sha256);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

