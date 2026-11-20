import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { getGroundedProbeInputs, runGroundedTextContractProbe, assertCompleteCedarText, digest } from '../h5p-grounded-text-provider-core.mjs';
import { normalInstruction as iframeNormal, nativeInstruction as iframeNative } from '../../e2e/support/iframeTextFixture.mjs';
import { createGroundedProviderCallGate, createGroundedProviderFetchGuard, createGroundedOpenAIInvoke,
  installGroundedProviderSocketBoundary, groundedProviderSocketTarget, publicProviderAddress,
  GROUNDED_PROVIDER_URL, safeGroundedProviderError } from '../h5p-grounded-text-provider-guard.mjs';
import { createGroundedProviderPlan, validateGroundedProviderPlan } from '../h5p-grounded-text-provider-plan.mjs';
import { createOfficialProjectOpenAICredentialLoader, resolveOfficialProjectOpenAICredential } from '../h5p-grounded-text-provider-credential.mjs';

const checks = ['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'];
function fakeCompletion(type, options = {}) {
  const inputs = getGroundedProbeInputs(type), calls = [], outputs = [];
  const body = [inputs.source.text, ...inputs.source.pdfPages, inputs.source.docx].join('\n\n');
  const invoke = async (scope, phase, request) => {
    calls.push({ scope, phase, request });
    if (phase === 'review') {
      const verdict = { ...Object.fromEntries(checks.map(check => [check, check !== options.reject])), issues: [], calculations: [] };
      if (request.jsonSchema.schema.required.includes('goalCoverage')) verdict.goalCoverage = request.jsonSchema.schema.properties.goalCoverage.items.properties.id.enum.map(id => ({ id, isCovered: true }));
      return { content: JSON.stringify(verdict) };
    }
    let draft;
    if (type === 'iframe-embed') draft = { questionText: `${scope} provider draft`, explanation: 'Use every selected source.', content: { readingText: body } };
    else {
      const slots = JSON.parse(request.prompt.split('TRUSTED EXISTING SLOTS:\n')[1].split('\n')[0]);
      draft = { questionText: `${scope} provider draft`, explanation: 'Preserve teacher keys and resources.', correctAnswer: null,
        content: { textPatches: slots.map(slot => ({ slotId: slot.slotId, text: slot.existingText + '\n\n' + body })) } };
    }
    if (options.malformed) draft.content = { inventedReplacement: true };
    outputs.push(structuredClone(draft)); return { content: JSON.stringify(draft) };
  };
  return { calls, outputs, invoke };
}

test('fixed inputs retain exact Cedar sources and never contain a generated sample body', () => {
  for (const type of ['iframe-embed', 'ar-scavenger']) {
    const inputs = getGroundedProbeInputs(type);
    assert.equal(inputs.evidence.length, 4); assert.equal(new Set(inputs.evidence.map(chunk => chunk.metadata.materialId)).size, 3);
    assert.match(inputs.source.text, /nira measures wind direction/u);
    assert.deepEqual(inputs.evidence.filter(chunk => chunk.metadata.pageNumber).map(chunk => chunk.metadata.pageNumber), [1, 2]);
    assert.equal(Object.hasOwn(inputs, 'samples'), false);
  }
});

test('AR synthetic requests explicitly require every reading mapping/time/order/literal while IFrame requests remain unchanged', () => {
  const ar = getGroundedProbeInputs('ar-scavenger');
  for (const request of [ar.normalInstruction, ar.nativeInstruction]) {
    for (const mapping of ['nira measures wind direction and is inspected at sunrise',
      'vesta records temperature and is inspected at noon', 'loren logs rainfall and is inspected at sunset',
      'inspection order sunrise, noon, sunset', 'arlen means ready, veska means wait and noren means stop',
      'exact plain-text literal "中文 café"', 'actual reading patches']) assert.ok(request.includes(mapping));
  }
  const iframe = getGroundedProbeInputs('iframe-embed');
  assert.equal(iframe.normalInstruction, iframeNormal); assert.equal(iframe.nativeInstruction, iframeNative);
});

test('synthetic missing fact or literal remains a hard coverage rejection even without any answer or rubric field', () => {
  const input = getGroundedProbeInputs('ar-scavenger'), body = [input.source.text, ...input.source.pdfPages, input.source.docx].join('\n\n');
  assert.doesNotThrow(() => assertCompleteCedarText(body, 'ar-scavenger'));
  for (const missing of ['nira', 'vesta', 'loren', 'sunrise', 'noon', 'sunset', 'arlen', 'veska', 'noren', 'ready', 'wait', 'stop']) {
    const incomplete = body.replace(new RegExp('\\b' + missing + '\\b', 'giu'), 'omitted');
    assert.throws(() => assertCompleteCedarText(incomplete, 'ar-scavenger'), error => error.code === 'GROUNDED_PROVIDER_FACTS');
  }
  assert.throws(() => assertCompleteCedarText(body.replaceAll('中文 café', 'omitted'), 'ar-scavenger'),
    error => error.code === 'GROUNDED_PROVIDER_AR_TOPICS');
});

for (const type of ['iframe-embed', 'ar-scavenger']) test(`${type}: actual production native helper and reviewer preserve actual returned text and complete assets`, async () => {
  const fake = fakeCompletion(type), writes = [], responses = [];
  let phase;
  const gate = createGroundedProviderCallGate({ type,
    write: async record => { phase = record; responses.push(structuredClone(record)); },
    invoke: options => fake.invoke(phase.scope, phase.phase, options) });
  const boundary = installGroundedProviderSocketBoundary();
  let result;
  try { result = await runGroundedTextContractProbe({ type, complete: gate.complete,
    write: async (name, value) => writes.push({ name, value: structuredClone(value) }) }); }
  finally { boundary.restore(); }
  assert.equal(boundary.proof().admittedConnectDelegations, 0);
  assert.equal(boundary.proof().deniedConnectCalls, 0);
  assert.equal(result.completionEvidence, 'injected-contract-test'); assert.equal(result.fixtureModelUsed, true);
  assert.equal(result.savedApplicationFlowVerified, false);
  assert.equal(gate.proof().claimed, 4); assert.equal(responses.length, 8);
  assert.deepEqual(responses.map(record => record.outcome), ['started', 'returned', 'started', 'returned', 'started', 'returned', 'started', 'returned']);
  assert.equal(fake.calls[2].request.maxTokens, 4000);
  await assert.rejects(gate.complete('normal', 'draft', { prompt: 'Do not repeat.', jsonMode: true }));
  assert.deepEqual(fake.calls.map(call => `${call.scope}:${call.phase}`), ['normal:draft', 'normal:review', 'native:draft', 'native:review']);
  const nativeReview = fake.calls[3].request;
  assert.match(nativeReview.prompt, /Independently assess the ENTIRE/u);
  assert.equal(nativeReview.jsonSchema.schema.required.includes('goalCoverage'), true);
  assert.equal(fake.calls[1].request.jsonSchema.schema.required.includes('goalCoverage'), false);
  if (type === 'iframe-embed') {
    assert.equal(result.normal.question.content.readingText, fake.outputs[0].content.readingText);
    assert.equal(result.native.iframeText.questionData.content.readingText, fake.outputs[1].content.readingText);
    for (const scope of ['normal', 'native']) {
      const asset = writes.find(write => write.name === `${scope}-materialized-asset.json`).value;
      assert.equal(asset.materializationVerified, true); assert.match(asset.literalText, /<script>plain text only<\/script>/u);
      assert.equal(asset.fileSHA256, digest(Buffer.from('\ufeff' + asset.literalText)));
    }
  } else {
    assert.match(nativeReview.prompt, /Reporting hazards protects workers\./u);
    assert.match(nativeReview.prompt, /Ignoring hazards protects workers\./u);
    assert.match(nativeReview.prompt, /Teacher feedback/u);
    for (const review of [fake.calls[1].request, nativeReview]) {
      assert.match(review.prompt, /correctAnswer:null is required and does not make AR ungraded/u);
      assert.match(review.prompt, /Do not demand a new root answer, learner response field or rubric/u);
      assert.match(review.prompt, /All six false verdicts remain fatal/u);
    }
    assert.equal(result.normal.question.content.textPatches.length, 3);
    assert.equal(result.native.arScavenger.questionData.content.textPatches.length, 3);
    const before = writes.find(write => write.name === 'ar-synthetic-baseline.json').value;
    assert.equal(before.markerRecognitionCertified, false);
    for (const scope of ['normal', 'native']) {
      const asset = writes.find(write => write.name === `${scope}-materialized-assets.json`).value;
      assert.equal(asset.allOriginalBytesVerified, true); assert.equal(asset.protectedSHA256, before.protectedSHA256);
      assert.deepEqual(asset.assetManifest, before.assetManifest); assert.equal(asset.assetManifest.length, 9);
    }
  }
});

for (const type of ['iframe-embed', 'ar-scavenger']) test(`${type}: real reviewer rejection stops before native draft with no replacement`, async () => {
  const fake = fakeCompletion(type, { reject: 'followsInstructorRequest' }), writes = [];
  await assert.rejects(runGroundedTextContractProbe({ type, complete: fake.invoke,
    write: async (name, value) => writes.push({ name, value }) }), error => error.code === 'QUESTION_QUALITY_REVIEW');
  assert.deepEqual(fake.calls.map(call => `${call.scope}:${call.phase}`), ['normal:draft', 'normal:review']);
  assert.deepEqual(writes.find(write => write.name === 'normal-actual-draft.json').value.content, fake.outputs[0].content);
  assert.equal(writes.some(write => write.name === 'normal-accepted-contract.json'), false);
});

test('invalid actual draft fails before review and cannot be replaced by a known sample', async () => {
  const fake = fakeCompletion('iframe-embed', { malformed: true });
  await assert.rejects(runGroundedTextContractProbe({ type: 'iframe-embed', complete: fake.invoke }));
  assert.equal(fake.calls.length, 1);
});

const draftOptions = { prompt: 'Fixed synthetic source data.', jsonMode: true, maxTokens: 12000 };
test('phase gate reserves before request, clamps native source budget and retains uncertain partial output without retry', async () => {
  const writes = []; let invoked = 0;
  const gate = createGroundedProviderCallGate({ type: 'iframe-embed', write: async value => writes.push(structuredClone(value)),
    invoke: async (options, partial) => { invoked++; assert.equal(writes[0].outcome, 'started'); assert.equal(options.maxTokens, 4000);
      partial('actual partial'); throw Object.assign(new Error('private provider body'), { code: 'FORGED_PROVIDER_DETAIL' }); } });
  await assert.rejects(gate.complete('normal', 'draft', draftOptions));
  assert.equal(writes[1].outcome, 'uncertain'); assert.equal(writes[1].content, 'actual partial');
  assert.deepEqual(writes[1].failure, { code: 'GROUNDED_PROVIDER_FAILED' });
  await assert.rejects(gate.complete('normal', 'draft', draftOptions));
  await assert.rejects(gate.complete('normal', 'review', { ...draftOptions, jsonSchema: { name: 'question_semantic_review' } }));
  assert.equal(invoked, 1); assert.equal(gate.proof().claimed, 1);
});
test('a receipt write failure and wrong schema both prevent every provider invocation', async () => {
  let invoked = 0;
  const gate = createGroundedProviderCallGate({ type: 'iframe-embed', invoke: async () => { invoked++; },
    write: async () => { throw new Error('storage unavailable'); } });
  await assert.rejects(gate.complete('normal', 'draft', draftOptions));
  await assert.rejects(gate.complete('normal', 'review', { ...draftOptions, jsonSchema: { name: 'question_semantic_review' } }));
  const wrong = createGroundedProviderCallGate({ type: 'ar-scavenger', invoke: async () => { invoked++; }, write: async () => {} });
  await assert.rejects(wrong.complete('normal', 'draft', draftOptions)); assert.equal(invoked, 0);
});

const request = { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'Synthetic course only.' }], max_completion_tokens: 4000, stream: true };
const response = () => new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
test('physical fetch guard binds URL, body and key exactly and prevents SDK retry/redirect', async () => {
  let calls = 0;
  const transport = createGroundedProviderFetchGuard({ apiKey: 'synthetic-unit-key', fetchImpl: async (_url, init) => {
    calls++; assert.equal(init.redirect, 'error'); return response();
  } });
  transport.authorize(request);
  const options = { method: 'POST', headers: { authorization: 'Bearer synthetic-unit-key' }, body: JSON.stringify(request) };
  await transport.fetch(GROUNDED_PROVIDER_URL, options); transport.finish();
  assert.equal(calls, 1);
  await assert.rejects(transport.fetch(GROUNDED_PROVIDER_URL, options)); assert.equal(calls, 1);
});
for (const bad of ['https://api.openai.com/v1/responses', 'https://api.openai.com/v1/chat/completions?x=1',
  'https://api.openai.com.evil.invalid/v1/chat/completions', 'http://api.openai.com/v1/chat/completions',
  'https://example.invalid/v1/chat/completions']) test(`reject destination ${bad}`, async () => {
  let calls = 0;
  const transport = createGroundedProviderFetchGuard({ apiKey: 'synthetic-unit-key', fetchImpl: async () => { calls++; return response(); } });
  transport.authorize(request);
  await assert.rejects(transport.fetch(bad, { method: 'POST', headers: { authorization: 'Bearer synthetic-unit-key' }, body: JSON.stringify(request) }));
  assert.equal(calls, 0);
});
test('a changed model/body or wrong credential is denied before dispatch', async () => {
  for (const changed of ['model', 'prompt', 'key']) {
    let calls = 0;
    const transport = createGroundedProviderFetchGuard({ apiKey: 'synthetic-unit-key', fetchImpl: async () => { calls++; return response(); } });
    transport.authorize(request);
    const body = structuredClone(request);
    if (changed === 'model') body.model = 'different'; if (changed === 'prompt') body.messages[0].content = 'different';
    await assert.rejects(transport.fetch(GROUNDED_PROVIDER_URL, { method: 'POST', body: JSON.stringify(body),
      headers: { authorization: changed === 'key' ? 'Bearer wrong' : 'Bearer synthetic-unit-key' } }));
    assert.equal(calls, 0);
  }
});
test('non-success provider responses fail closed without reading or exposing error bodies', async () => {
  const transport = createGroundedProviderFetchGuard({ apiKey: 'synthetic-unit-key',
    fetchImpl: async () => new Response('private marker that must not appear', { status: 429 }) });
  transport.authorize(request);
  const error = await transport.fetch(GROUNDED_PROVIDER_URL, { method: 'POST', body: JSON.stringify(request), headers: { authorization: 'Bearer synthetic-unit-key' } }).catch(error => error);
  assert.deepEqual(safeGroundedProviderError(error), { code: 'GROUNDED_PROVIDER_HTTP_FAILED' });
  assert.equal(transport.proof().closed, true);
});
test('a response stream above its byte cap is canceled and closes the physical dispatch gate', async () => {
  let canceled = false;
  const transport = createGroundedProviderFetchGuard({ apiKey: 'synthetic-unit-key',
    fetchImpl: async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); },
      cancel() { canceled = true; } }), { headers: { 'content-type': 'text/event-stream' } }) });
  transport.authorize(request);
  const result = await transport.fetch(GROUNDED_PROVIDER_URL, { method: 'POST', body: JSON.stringify(request), headers: { authorization: 'Bearer synthetic-unit-key' } });
  await assert.rejects(result.text()); assert.equal(canceled, true); assert.equal(transport.proof().closed, true);
});
test('actual OpenAI SDK receives only injected fake fetch and returns exact stream text/usage', async () => {
  let fetches = 0;
  const engine = await createGroundedOpenAIInvoke({ apiKey: 'synthetic-unit-key', boundary: { withinOfficialFetch: work => work() },
    fetchImpl: async (url, options) => { fetches++; assert.equal(String(url), GROUNDED_PROVIDER_URL);
      const body = JSON.parse(options.body); assert.equal(body.model, 'gpt-4o-mini'); assert.equal(body.max_completion_tokens, 4000);
      const events = [{ id: 'synthetic-response', model: 'gpt-4o-mini-2024-07-18', choices: [{ index: 0, delta: { content: '{"actual":' }, finish_reason: null }] },
        { id: 'synthetic-response', model: 'gpt-4o-mini-2024-07-18', choices: [{ index: 0, delta: { content: 'true}' }, finish_reason: 'stop' }] },
        { id: 'synthetic-response', model: 'gpt-4o-mini-2024-07-18', choices: [], usage: { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 } }];
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('') + 'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } }); } });
  try { const result = await engine.invoke({ prompt: 'Synthetic source.', jsonMode: true, maxTokens: 4000, signal: new AbortController().signal });
    assert.equal(result.content, '{"actual":true}'); assert.equal(result.usage.total_tokens, 7); assert.equal(fetches, 1); }
  finally { await engine.close(); }
});
test('a complete-looking JSON response with finish_reason length remains an incomplete provider result', async () => {
  const engine = await createGroundedOpenAIInvoke({ apiKey: 'synthetic-unit-key', boundary: { withinOfficialFetch: work => work() },
    fetchImpl: async () => new Response('data: ' + JSON.stringify({ model: 'gpt-4o-mini', choices: [{ index: 0,
      delta: { content: '{"actual":true}' }, finish_reason: 'length' }] }) + '\n\ndata: [DONE]\n\n',
    { headers: { 'content-type': 'text/event-stream' } }) });
  try { await assert.rejects(engine.invoke({ prompt: 'Synthetic source.', jsonMode: true, maxTokens: 4000,
    signal: new AbortController().signal }), error => safeGroundedProviderError(error).code === 'GROUNDED_PROVIDER_INCOMPLETE_STREAM'); }
  finally { await engine.close(); }
});
test('socket admission requires exact official host/443 and public DNS results; pure delegation creates no socket', () => {
  assert.equal(groundedProviderSocketTarget([{ host: 'localhost', port: 443 }]), null);
  assert.equal(groundedProviderSocketTarget([{ host: 'api.openai.com', port: 443, path: '/tmp/socket' }]), null);
  assert.equal(groundedProviderSocketTarget([{ host: 'api.openai.com', port: 443, servername: 'evil.invalid' }]), null);
  for (const address of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '198.51.100.1', '203.0.113.1',
    '::1', 'fd00::1', '::ffff:127.0.0.1', '2001:db8::1']) assert.equal(publicProviderAddress(address), false);
  assert.equal(publicProviderAddress('104.18.33.45'), true); assert.equal(publicProviderAddress('2606:4700::1'), true);
  const original = net.Socket.prototype.connect; let delegated = 0;
  net.Socket.prototype.connect = function () { delegated++; return this; };
  const boundary = installGroundedProviderSocketBoundary();
  try {
    assert.throws(() => net.Socket.prototype.connect.call({}, { host: 'api.openai.com', port: 443 }));
    boundary.withinOfficialFetch(() => net.Socket.prototype.connect.call({}, { host: 'api.openai.com', port: 443, servername: 'api.openai.com' }));
    assert.equal(delegated, 1); assert.equal(boundary.proof().deniedConnectCalls, 1);
  } finally { boundary.restore(); net.Socket.prototype.connect = original; }
});
test('dependency-forged safe codes and private causes never survive error redaction', () => {
  const error = Object.assign(new Error('private marker'), { code: 'GROUNDED_PROVIDER_HTTP_FAILED', cause: { body: 'private marker' } });
  assert.deepEqual(safeGroundedProviderError(error), { code: 'GROUNDED_PROVIDER_FAILED' });
});
test('plan and execution source keep the isolated project credential read after exact validation and claim', async () => {
  const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const planSource = await fs.readFile(path.join(directory, 'h5p-grounded-text-provider-plan.mjs'), 'utf8');
  const executable = await fs.readFile(path.join(directory, 'h5p-grounded-text-provider-probe.mjs'), 'utf8');
  assert.equal(planSource.includes('project .env parsed privately'), true); // descriptive string only
  assert.equal(planSource.includes('= process.env.'), false);
  assert.equal(executable.includes('process.env.OPENAI_API_KEY'), false);
  assert.equal(executable.match(/await loadOfficialProjectOpenAICredential\(\)/gu)?.length, 1);
  assert.ok(executable.indexOf('await validateGroundedProviderPlan(plan)') < executable.indexOf('await loadOfficialProjectOpenAICredential()'));
  assert.ok(executable.indexOf("filename + '.execution-claim.json'") < executable.indexOf('await loadOfficialProjectOpenAICredential()'));
  assert.equal(executable.includes('dotenv'), false);
});

test('execute credential loader parses only injected fixed project-file bytes without touching global environment', async () => {
  const originalEnvironment = process.env, privateValue = 'synthetic-unit-key-not-a-real-credential';
  let readPath, parsed, source;
  const load = createOfficialProjectOpenAICredentialLoader({
    readFile: async filename => { readPath = filename;
      source = Buffer.from(`OPENAI_API_KEY=${privateValue}\nUNRELATED_PRIVATE_FIELD=synthetic-unrelated\n`); return source; },
    parseConfig: bytes => { assert.equal(bytes, source); parsed = dotenv.parse(bytes); return parsed; }
  });
  const credential = await load();
  assert.equal(path.basename(readPath), '.env');
  assert.equal(path.dirname(readPath), path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
  assert.equal(credential.apiKey, privateValue); assert.equal(credential.endpoint, 'https://api.openai.com/v1');
  assert.equal(credential.source, 'project-env-official-openai'); assert.equal(Object.isFrozen(credential), true);
  assert.equal(Object.getOwnPropertyDescriptor(credential, 'apiKey').enumerable, false);
  assert.equal(JSON.stringify(credential).includes(privateValue), false);
  assert.deepEqual(Object.keys(credential), ['provider', 'endpoint', 'source']);
  assert.deepEqual(Object.keys(parsed), []); assert.equal(source.every(byte => byte === 0), true);
  assert.equal(process.env, originalEnvironment);
});

test('actual dotenv parser ignores synthetic ambient vault/debug settings and never calls its file/config entry points', () => {
  const code = `
    import dotenv from 'dotenv';
    import { createOfficialProjectOpenAICredentialLoader } from './scripts/h5p-grounded-text-provider-credential.mjs';
    for (const method of ['config', 'configDotenv', '_configVault']) dotenv[method] = () => { throw new Error('CONFIG_ENTRY_FORBIDDEN'); };
    let reads = 0;
    const load = createOfficialProjectOpenAICredentialLoader({ readFile: async filename => {
      if (!filename.endsWith('/.env')) throw new Error('WRONG_FILE'); reads++;
      return Buffer.from('OPENAI_API_KEY=synthetic-parser-unit-key\\nDOTENV_KEY=synthetic-file-vault-key\\nDOTENV_CONFIG_DEBUG=true\\nDOTENV_CONFIG_QUIET=false\\n');
    } });
    const credential = await load();
    if (credential.apiKey !== 'synthetic-parser-unit-key') throw new Error('WRONG_KEY');
    console.log(JSON.stringify({ reads, provider: credential.provider, enumerable: Object.keys(credential) }));
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), encoding: 'utf8',
    env: { DOTENV_KEY: 'synthetic-ambient-vault-key', DOTENV_CONFIG_DEBUG: 'true', DOTENV_CONFIG_QUIET: 'false' }
  });
  assert.equal(child.status, 0); assert.equal(child.stderr, '');
  assert.deepEqual(JSON.parse(child.stdout), { reads: 1, provider: 'openai', enumerable: ['provider', 'endpoint', 'source'] });
});

test('nonofficial project provider or endpoint is rejected before reading a key', () => {
  const configurations = [
    { LLM_PROVIDER: 'ollama' }, { LLM_PROVIDER: 'openai-compatible' }, { LLM_PROVIDER: ' openai' },
    ...['http://api.openai.com/v1', 'https://custom.invalid/v1', 'https://api.openai.com.evil.invalid/v1',
      'https://api.openai.com:444/v1', 'https://user:secret@api.openai.com/v1', 'https://api.openai.com/v1?x=1',
      'https://api.openai.com/v1?', 'https://api.openai.com/v1#', 'https://api.openai.com/v1/chat/completions',
      'https://api.openai.com/%76%31', ' https://api.openai.com/v1', 'https://api.openai.com/v1 ',
      'https://api.openai.com/\nv1', 'https://api.openai.com\\v1'].map(OPENAI_API_ENDPOINT => ({ OPENAI_API_ENDPOINT }))
  ];
  for (const config of configurations) {
    let keyReads = 0;
    Object.defineProperty(config, 'OPENAI_API_KEY', { get() { keyReads++; throw new Error('must never select key'); } });
    assert.throws(() => resolveOfficialProjectOpenAICredential(config),
      error => safeGroundedProviderError(error).code === 'GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL');
    assert.equal(keyReads, 0);
  }
  const accepted = resolveOfficialProjectOpenAICredential({ LLM_PROVIDER: 'openai',
    OPENAI_API_ENDPOINT: 'https://api.openai.com/v1/', OPENAI_API_KEY: 'synthetic-unit-key' });
  assert.equal(accepted.endpoint, 'https://api.openai.com/v1');
});

test('project credential has no alternate or inherited key and rejects malformed key bytes', () => {
  for (const config of [{ API_KEY: 'synthetic-alternate' }, { OPENAI_KEY: 'synthetic-alternate' },
    Object.create({ OPENAI_API_KEY: 'synthetic-inherited' }),
    ...[undefined, '', null, 7, 'contains space', 'contains\nnewline', 'contains\u00a0space', 'contains\u200bformat',
      'x'.repeat(4097)].map(OPENAI_API_KEY => ({ OPENAI_API_KEY }))]) {
    assert.throws(() => resolveOfficialProjectOpenAICredential(config),
      error => safeGroundedProviderError(error).code === 'GROUNDED_PROVIDER_KEY_UNAVAILABLE');
  }
});

test('credential loader scrubs parsed maps on rejected configuration and never exposes forged dependency errors', async () => {
  let parsed;
  const rejected = createOfficialProjectOpenAICredentialLoader({ readFile: async () => Buffer.from('synthetic'), parseConfig: () => {
    parsed = { LLM_PROVIDER: 'other', OPENAI_API_KEY: 'synthetic-private' }; return parsed;
  } });
  await assert.rejects(rejected(), error => safeGroundedProviderError(error).code === 'GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL');
  assert.deepEqual(Object.keys(parsed), []);
  const privateError = Object.assign(new Error('synthetic-private-dependency-body'), {
    code: 'GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL', cause: { body: 'synthetic-private-cause' }
  });
  for (const failAt of ['reader', 'parser', 'getter', 'cleanup']) {
    let parses = 0;
    const load = createOfficialProjectOpenAICredentialLoader({
      readFile: async () => { if (failAt === 'reader') throw privateError; return Buffer.from('synthetic'); },
      parseConfig: () => {
        parses++; if (failAt === 'parser') throw privateError;
        const config = { OPENAI_API_KEY: 'synthetic-unit-key' };
        if (failAt === 'getter') Object.defineProperty(config, 'LLM_PROVIDER', { get() { throw privateError; }, configurable: true, enumerable: true });
        return failAt === 'cleanup' ? Object.freeze(config) : config;
      }
    });
    await assert.rejects(load(), error => {
      assert.deepEqual(safeGroundedProviderError(error), { code: 'GROUNDED_PROVIDER_PROJECT_FILE' });
      assert.equal(error.cause, undefined); assert.equal(error.message.includes('synthetic-private'), false); return true;
    });
    assert.equal(parses, failAt === 'reader' ? 0 : 1);
  }
});

test('invalid project-file bytes are refused before invoking any parser', async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.alloc(128 * 1024 + 1), 'not a byte buffer']) {
    let parses = 0;
    const load = createOfficialProjectOpenAICredentialLoader({ readFile: async () => bytes, parseConfig: () => { parses++; return {}; } });
    await assert.rejects(load(), error => safeGroundedProviderError(error).code === 'GROUNDED_PROVIDER_PROJECT_FILE');
    assert.equal(parses, 0);
  }
});
test('source-only plans and full binding validation use no socket, bind exact payloads, and reject changed request scope', async () => {
  const boundary = installGroundedProviderSocketBoundary();
  try {
    for (const type of ['iframe-embed', 'ar-scavenger']) {
      const plan = await createGroundedProviderPlan(type);
      assert.equal(plan.sourceOnly, true); assert.equal(plan.actualExecuted, false);
      assert.equal(plan.provider.url, GROUNDED_PROVIDER_URL); assert.equal(plan.provider.model, 'gpt-4o-mini');
      assert.equal(plan.aggregateBothTypes.maximumCalls, 8); assert.equal(plan.provider.externalEmbeddingRequests, 0);
      assert.equal(plan.inputsSHA256, digest(getGroundedProbeInputs(type)));
      assert.ok(plan.sources.length > 1000); assert.equal(plan.sources.some(row => row.path.split('/').some(part => part.startsWith('.env'))), false);
      await validateGroundedProviderPlan(plan);
      for (const change of ['destination', 'model', 'budget', 'payload']) {
        const changed = structuredClone(plan);
        if (change === 'destination') changed.provider.url = 'https://example.invalid/v1/chat/completions';
        if (change === 'model') changed.provider.model = 'different';
        if (change === 'budget') changed.limits.callsPerType = 5;
        if (change === 'payload') changed.inputs.source.text += ' changed';
        await assert.rejects(validateGroundedProviderPlan(changed));
      }
    }
    assert.equal(boundary.proof().admittedConnectDelegations, 0); assert.equal(boundary.proof().deniedConnectCalls, 0);
  } finally { boundary.restore(); }
});
