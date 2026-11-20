import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { AUDIO_AI_VOICE_DISCLOSURE, AUDIO_SYNTHESIS_LIMITS, AUDIO_SYNTHESIS_POLICY_VERSION, AUDIO_WAV_NORMALIZATION_STREAM,
  assertReviewedAudioScript, audioSynthesisRecipeFingerprint, createAudioSynthesisService, inspectSynthesizedWav,
  normalizeSynthesizedWavWire } from '../../services/audioSynthesisService.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';

const owner = 'abcdef123456789012345678', privateKey = 'synthetic-private-key', endpoint = 'https://speech.example.invalid/proxy/v1';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const approved = (text = 'Glideleaf uses Glidelux as energy input.\n中文 café 🌿 remains spoken text.') => ({ text, sha256: sha(Buffer.from(text)), reviewSummary: {
  kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION, mediaInspection: 'not-performed', checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) } });
const provider = () => ({ provider: 'openai', apiKey: privateKey, endpoint, credentialSource: 'user-key' });
function wav({ duration = 0.25, channels = 1, sampleRate = 24000, silent = false } = {}) {
  const frames = Math.round(sampleRate * duration), result = Buffer.alloc(44 + frames * channels * 2);
  result.write('RIFF'); result.writeUInt32LE(result.length - 8, 4); result.write('WAVEfmt ', 8); result.writeUInt32LE(16, 16);
  result.writeUInt16LE(1, 20); result.writeUInt16LE(channels, 22); result.writeUInt32LE(sampleRate, 24);
  result.writeUInt32LE(sampleRate * channels * 2, 28); result.writeUInt16LE(channels * 2, 32); result.writeUInt16LE(16, 34);
  result.write('data', 36); result.writeUInt32LE(result.length - 44, 40);
  if (!silent) for (let index = 44; index < result.length; index += 2) result.writeInt16LE(index % 4 ? 1000 : -1000, index);
  return result;
}
function appendChunk(bytes, name, payload) {
  const header = Buffer.alloc(8); header.write(name); header.writeUInt32LE(payload.length, 4);
  const result = Buffer.concat([bytes, header, payload, ...(payload.length % 2 ? [Buffer.alloc(1)] : [])]); result.writeUInt32LE(result.length - 8, 4); return result;
}
function streamingWav(options) {
  const bytes = wav(options); bytes.writeUInt32LE(0xffffffff, 4); bytes.writeUInt32LE(0xffffffff, 40); return bytes;
}
const response = (bytes = wav(), headers = {}) => new Response(bytes, { status: 200, headers: { 'content-type': 'audio/wav', ...headers } });
const args = reviewedScript => ({ userId: owner, reviewedScript: reviewedScript || approved() });
function setup({ fetch = async () => response(), resolve = async () => provider(), ...options } = {}) {
  const fetchImpl = jest.fn(fetch), resolveProviderConfig = jest.fn(resolve);
  return { fetchImpl, resolveProviderConfig, synthesize: createAudioSynthesisService({ fetchImpl, resolveProviderConfig, ...options }) };
}
afterEach(() => jest.useRealTimers());

describe('exact reviewed script and provider recipe before any paid request', () => {
  test('preserves exact normalized multiline UTF-8 narration', () => {
    const input = approved(), before = structuredClone(input); expect(assertReviewedAudioScript(input)).toEqual({
      text: input.text, sha256: input.sha256, characters: input.text.length, utf8Bytes: Buffer.byteLength(input.text) });
    expect(input).toEqual(before);
  });
  test.each(['x'.repeat(4000), '中'.repeat(4000)])('accepts the actual 4,000-character boundary', text => {
    expect(assertReviewedAudioScript(approved(text)).characters).toBe(4000);
  });
  test.each(['', ' space', 'space ', 'e\u0301', 'x'.repeat(4001), 'control\u0000text', 'bad\ud800', 'bad\udc00'])('does not normalize or accept a malformed reviewed narration', async text => {
    const state = setup(); await expect(state.synthesize(args(approved(text)))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_SCRIPT' });
    expect(state.fetchImpl).not.toHaveBeenCalled(); expect(state.resolveProviderConfig).not.toHaveBeenCalled();
  });
  test.each(QUESTION_REVIEW_VERDICT_FIELDS)('a false %s semantic verdict prevents synthesis', async field => {
    const draft = approved(); draft.reviewSummary.checks[field] = false; const state = setup();
    await expect(state.synthesize(args(draft))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_REVIEW' }); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test.each(['hash', 'policy', 'kind', 'media'])('rejects a stale or unbound %s review before spending', async change => {
    const draft = approved(); if (change === 'hash') draft.text += ' Changed.';
    if (change === 'policy') draft.reviewSummary.policyVersion = 'old-policy';
    if (change === 'kind') draft.reviewSummary.kind = 'feedback';
    if (change === 'media') draft.reviewSummary.mediaInspection = 'performed';
    const state = setup(); await expect(state.synthesize(args(draft))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_REVIEW' }); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('the recipe binds narration, model, configured endpoint and authority, while never returning credentials or endpoint', () => {
    const input = { reviewedScript: approved(), providerConfig: provider() }, first = audioSynthesisRecipeFingerprint(input);
    expect(first.sha256).toMatch(/^[a-f0-9]{64}$/u); expect(first.recipe.policyVersion).toBe(AUDIO_SYNTHESIS_POLICY_VERSION);
    expect(JSON.stringify(first)).not.toContain(privateKey); expect(JSON.stringify(first)).not.toContain(endpoint);
    expect(audioSynthesisRecipeFingerprint({ ...input, providerConfig: { ...provider(), apiKey: 'synthetic-rotated-key' } })).toEqual(first);
    for (const changed of [{ ...input, reviewedScript: approved('Changed narration.') }, { ...input, model: 'synthetic-model-2' },
      { ...input, providerConfig: { ...provider(), endpoint: endpoint + '/different' } },
      { ...input, providerConfig: { ...provider(), credentialSource: 'authorized-environment' } }]) expect(audioSynthesisRecipeFingerprint(changed).sha256).not.toBe(first.sha256);
  });
  test.each(['http://speech.example.invalid/v1', 'file:///tmp/audio', 'https://a:b@speech.example.invalid/v1', 'https://speech.example.invalid/v1?token=hidden',
    'https://speech.example.invalid/v1#fragment', 'https://speech.example.invalid/v1\n', {}])('independently rejects unsafe request/fingerprint endpoint', async value => {
    const config = { ...provider(), endpoint: value }, state = setup({ resolve: async () => config });
    expect(() => audioSynthesisRecipeFingerprint({ reviewedScript: approved(), providerConfig: config })).toThrow();
    await expect(state.synthesize(args())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_CONFIG', requestAttempted: false }); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
});

describe('bounded complete native PCM WAV representation', () => {
  test.each([[16000, 1], [24000, 1], [44100, 2], [48000, 2]])('accepts valid %i Hz / %i channel PCM16 bytes without changing them', (sampleRate, channels) => {
    const bytes = wav({ sampleRate, channels }), before = Buffer.from(bytes), result = inspectSynthesizedWav(bytes);
    expect(result).toMatchObject({ codec: 'PCM', sampleRate, channels, bitsPerSample: 16, durationSeconds: 0.25, mime: 'audio/wav', sha256: sha(bytes) });
    expect(bytes).toEqual(before);
  });
  test('preserves harmless RIFF metadata chunks and padding rather than rewriting provider bytes', () => {
    const bytes = appendChunk(appendChunk(wav(), 'LIST', Buffer.from('INFO')), 'JUNK', Buffer.from('x'));
    expect(inspectSynthesizedWav(bytes).sha256).toBe(sha(bytes));
  });
  test.each([
    ['wrong signature', bytes => { bytes.write('RIFX'); return bytes; }],
    ['wrong RIFF size', bytes => { bytes.writeUInt32LE(bytes.length, 4); return bytes; }],
    ['truncated data', bytes => bytes.subarray(0, -1)],
    ['float codec', bytes => { bytes.writeUInt16LE(3, 20); return bytes; }],
    ['unsupported sample rate', bytes => { bytes.writeUInt32LE(8000, 24); return bytes; }],
    ['wrong byte rate', bytes => { bytes.writeUInt32LE(123, 28); return bytes; }],
    ['wrong frame alignment', bytes => { bytes.writeUInt16LE(1, 32); return bytes; }],
    ['wrong sample width', bytes => { bytes.writeUInt16LE(32, 34); return bytes; }],
    ['odd data length', bytes => { bytes.writeUInt32LE(bytes.length - 45, 40); return bytes; }],
    ['duplicate data', bytes => appendChunk(bytes, 'data', Buffer.from([1, 0]))],
    ['unknown active container kind', bytes => appendChunk(bytes, 'html', Buffer.from('<script>not audio</script>'))],
    ['lying fact sample count', bytes => { const payload = Buffer.alloc(4); payload.writeUInt32LE(1); return appendChunk(bytes, 'fact', payload); }]
  ])('rejects %s', (_name, mutate) => expect(() => inspectSynthesizedWav(mutate(wav()))).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' })));
  test.each([Buffer.alloc(0), Buffer.from('<html>not audio</html>'), wav({ duration: 0.01 }), wav({ silent: true }), wav({ duration: 181 }), Buffer.alloc(AUDIO_SYNTHESIS_LIMITS.responseBytes + 1)]
    .map((bytes, index) => [index, bytes]))('rejects empty, silent, short, oversized or excessively long output: case %i', (_index, bytes) => {
    expect(() => inspectSynthesizedWav(bytes)).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' }));
  });
});

describe('narrow complete streaming-WAV length normalization', () => {
  test('keeps strict canonical inspection strict and records raw and canonical provenance with only two repaired fields', () => {
    const wire = streamingWav(), before = Buffer.from(wire), canonical = wav();
    expect(() => inspectSynthesizedWav(wire)).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' }));
    const result = normalizeSynthesizedWavWire(wire, { responseComplete: true });
    expect(result.bytes).toEqual(canonical); expect(wire).toEqual(before); expect(result.bytes).not.toBe(wire);
    expect(result).toMatchObject({ providerAudioSHA256: sha(wire), providerAudioBytes: wire.length,
      audioNormalization: AUDIO_WAV_NORMALIZATION_STREAM, inspection: { sha256: sha(canonical), durationSeconds: 0.25 } });
    for (const [start, end] of [[0, 4], [8, 40], [44, wire.length]]) expect(result.bytes.subarray(start, end)).toEqual(wire.subarray(start, end));
  });
  test('leaves already valid canonical bytes unchanged and labels the transformation none', () => {
    const canonical = appendChunk(wav(), 'LIST', Buffer.from('INFO')), result = normalizeSynthesizedWavWire(canonical, { responseComplete: true });
    expect(result.bytes).toEqual(canonical); expect(result.bytes).not.toBe(canonical);
    expect(result).toMatchObject({ audioNormalization: 'none', providerAudioSHA256: sha(canonical), providerAudioBytes: canonical.length,
      inspection: { sha256: sha(canonical) } });
  });
  test('does not treat bytes at offset40 inside a valid canonical metadata chunk as a streaming data sentinel', () => {
    const original = wav(), chunk = Buffer.alloc(32); chunk.write('JUNK'); chunk.writeUInt32LE(24, 4); chunk.fill(0xff, 28, 32);
    const canonical = Buffer.concat([original.subarray(0, 12), chunk, original.subarray(12)]); canonical.writeUInt32LE(canonical.length - 8, 4);
    expect(canonical.readUInt32LE(40)).toBe(0xffffffff); expect(inspectSynthesizedWav(canonical).sha256).toBe(sha(canonical));
    const result = normalizeSynthesizedWavWire(canonical, { responseComplete: true });
    expect(result.bytes.equals(canonical)).toBe(true); expect(result.audioNormalization).toBe('none'); expect(result.providerAudioSHA256).toBe(sha(canonical));
  });
  test.each([undefined, false, 'true', 1])('requires explicit trusted stream completion: %s', responseComplete => {
    expect(() => normalizeSynthesizedWavWire(streamingWav(), { responseComplete })).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' }));
  });
  test.each([
    ['only RIFF sentinel', bytes => { bytes.writeUInt32LE(bytes.length - 44, 40); return bytes; }],
    ['only data sentinel', bytes => { bytes.writeUInt32LE(bytes.length - 8, 4); return bytes; }],
    ['contradictory non-sentinel length', bytes => { bytes.writeUInt32LE(12, 40); return bytes; }],
    ['extra fmt payload', bytes => { bytes.writeUInt32LE(18, 16); return bytes; }],
    ['a metadata chunk header instead of immediate data', bytes => { bytes.write('LIST', 36); return bytes; }],
    ['another container signature', bytes => { bytes.write('RIFX'); return bytes; }],
    ['non-PCM codec', bytes => { bytes.writeUInt16LE(3, 20); return bytes; }],
    ['unsupported rate', bytes => { bytes.writeUInt32LE(8000, 24); return bytes; }],
    ['inconsistent byte rate', bytes => { bytes.writeUInt32LE(1, 28); return bytes; }],
    ['inconsistent alignment', bytes => { bytes.writeUInt16LE(1, 32); return bytes; }],
    ['odd PCM EOF', bytes => bytes.subarray(0, -1)]
  ])('rejects %s without modifying provider bytes', (_name, mutate) => {
    const wire = mutate(streamingWav()), before = Buffer.from(wire);
    expect(() => normalizeSynthesizedWavWire(wire, { responseComplete: true })).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' }));
    expect(wire).toEqual(before);
  });
  test.each([streamingWav({ duration: 0 }), streamingWav({ duration: 0.01 }), streamingWav({ duration: 181 }), streamingWav({ silent: true }),
    Buffer.alloc(AUDIO_SYNTHESIS_LIMITS.responseBytes + 1)].map((bytes, index) => [index, bytes]))('rejects empty, short, long, silent or oversized PCM before normalization: %i', (_index, bytes) => {
    const before = Buffer.from(bytes);
    expect(() => normalizeSynthesizedWavWire(bytes, { responseComplete: true })).toThrow(expect.objectContaining({ code: 'AUDIO_SYNTHESIS_AUDIO' })); expect(bytes.equals(before)).toBe(true);
  });
});

describe('one bounded synthesis request, exact bytes and safe diagnostics', () => {
  test('posts the exact reviewed script once to the configured prefix, disables redirects and returns disclosure/provenance', async () => {
    const bytes = wav(), state = setup({ fetch: async () => response(bytes, { 'content-length': String(bytes.length) }) }), input = approved();
    const result = await state.synthesize({ userId: owner.toUpperCase(), reviewedScript: input });
    expect(state.resolveProviderConfig).toHaveBeenCalledWith({ userId: owner }); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
    const [url, request] = state.fetchImpl.mock.calls[0]; expect(url).toBe(endpoint + '/audio/speech');
    expect(request).toMatchObject({ method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer ' + privateKey, 'Accept-Encoding': 'identity' } });
    expect(JSON.parse(request.body)).toEqual({ model: 'gpt-4o-mini-tts', voice: 'coral', input: input.text, response_format: 'wav' });
    expect(result.bytes).toEqual(bytes); expect(result.sha256).toBe(sha(bytes)); expect(result.metadata).toMatchObject({
      aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE, requestCount: 1, retries: 0, scriptSHA256: input.sha256,
      recipeSHA256: audioSynthesisRecipeFingerprint({ reviewedScript: input, providerConfig: provider() }).sha256, audioInspection: 'not-performed',
      providerAudioSHA256: sha(bytes), providerAudioBytes: bytes.length, audioSHA256: sha(bytes), audioBytes: bytes.length, audioNormalization: 'none' });
    const stored = JSON.stringify(result.metadata); expect(stored).not.toContain(privateKey); expect(stored).not.toContain(endpoint); expect(stored).not.toContain(input.text);
  });
  test('normalizes only after actual reader EOF and returns both raw and immutable canonical hashes', async () => {
    const wire = streamingWav(), canonical = wav();
    const body = new ReadableStream({ start(controller) { controller.enqueue(wire.subarray(0, 37)); controller.enqueue(wire.subarray(37)); controller.close(); } });
    const state = setup({ fetch: async () => new Response(body, { headers: { 'content-type': 'audio/wav' } }) });
    const result = await state.synthesize(args());
    expect(state.fetchImpl).toHaveBeenCalledTimes(1); expect(result.bytes).toEqual(canonical); expect(result.sha256).toBe(sha(canonical));
    expect(result.metadata).toMatchObject({ providerAudioSHA256: sha(wire), providerAudioBytes: wire.length,
      audioSHA256: sha(canonical), audioBytes: canonical.length, audioNormalization: AUDIO_WAV_NORMALIZATION_STREAM });
    expect(inspectSynthesizedWav(result.bytes).sha256).toBe(result.sha256);
  });
  test('never repairs a streamed header when the transport errors before confirmed EOF', async () => {
    let pulls = 0;
    const body = new ReadableStream({ pull(controller) { if (!pulls++) controller.enqueue(streamingWav()); else controller.error(new Error(privateKey + endpoint)); } });
    const state = setup({ fetch: async () => new Response(body, { headers: { 'content-type': 'audio/wav' } }) });
    const caught = await state.synthesize(args()).catch(error => error);
    expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_TRANSPORT', requestAttempted: true, outcomeUncertain: true, retryable: false });
    expect(caught.message).not.toContain(privateKey); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test.each([302, 401, 429, 500])('does not follow redirects, retry or expose the %i response body', async status => {
    const cancel = jest.fn(), body = new ReadableStream({ cancel });
    const state = setup({ fetch: async () => new Response(body, { status, headers: { location: 'https://foreign.example.invalid', 'content-type': 'application/json' } }) });
    const caught = await state.synthesize(args()).catch(error => error);
    expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_PROVIDER', requestAttempted: true, outcomeUncertain: false, retryable: false });
    expect(state.fetchImpl).toHaveBeenCalledTimes(1); expect(cancel).toHaveBeenCalled(); expect(caught.cause).toBeUndefined();
  });
  test.each([
    { 'content-type': 'text/html' }, { 'content-type': 'application/octet-stream' }, { 'content-encoding': 'gzip' },
    { 'content-length': '99999999999' }, { 'content-length': '1e6' }, { 'content-length': '20' }, { 'content-length': '1000' }
  ])('rejects invalid MIME/encoding/declared length without retry', async headers => {
    const state = setup({ fetch: async () => response(wav(), headers) });
    await expect(state.synthesize(args())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_AUDIO', requestAttempted: true, retryable: false });
    expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test('caps chunked output while reading rather than calling an unbounded arrayBuffer', async () => {
    const cancel = jest.fn(); let supplied = false;
    const body = new ReadableStream({ pull(controller) { if (!supplied) { supplied = true; controller.enqueue(new Uint8Array(AUDIO_SYNTHESIS_LIMITS.responseBytes + 1)); } }, cancel });
    const state = setup({ fetch: async () => new Response(body, { headers: { 'content-type': 'audio/wav' } }) });
    await expect(state.synthesize(args())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_AUDIO' }); expect(cancel).toHaveBeenCalled(); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test('a network error keeps the paid outcome uncertain and hides URL, key, script and cause', async () => {
    const state = setup({ fetch: async () => { throw Object.assign(new Error(privateKey + endpoint + approved().text), { cause: privateKey }); } });
    const caught = await state.synthesize(args()).catch(error => error);
    expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_TRANSPORT', requestAttempted: true, outcomeUncertain: true, retryable: false });
    expect(JSON.stringify(caught) + caught.message + caught.stack).not.toContain(privateKey); expect(caught.message).not.toContain(endpoint); expect(caught.cause).toBeUndefined();
    expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test('a forged dependency error with a familiar code still cannot inject private diagnostics', async () => {
    const state = setup({ resolve: async () => { throw Object.assign(new Error(privateKey + endpoint), { code: 'AUDIO_SYNTHESIS_NO_KEY' }); } });
    const caught = await state.synthesize(args()).catch(error => error);
    expect(caught.code).toBe('AUDIO_SYNTHESIS_NO_KEY'); expect(caught.message).not.toContain(privateKey); expect(caught.message).not.toContain(endpoint); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('an already aborted request spends nothing', async () => {
    const controller = new AbortController(); controller.abort(new Error(privateKey)); const state = setup();
    await expect(state.synthesize({ ...args(), signal: controller.signal })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_ABORTED', requestAttempted: false });
    expect(state.resolveProviderConfig).not.toHaveBeenCalled(); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('deadline covers a noncooperative provider request and never starts a second request', async () => {
    jest.useFakeTimers(); const state = setup({ timeoutMs: 50, fetch: () => new Promise(() => {}) });
    const assertion = expect(state.synthesize(args())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_TIMEOUT', requestAttempted: true, outcomeUncertain: true });
    await jest.advanceTimersByTimeAsync(50); await assertion;
    expect(state.fetchImpl).toHaveBeenCalledTimes(1); expect(state.fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  });
  test('deadline also bounds configuration resolution, before any paid request', async () => {
    jest.useFakeTimers(); const state = setup({ timeoutMs: 50, resolve: () => new Promise(() => {}) });
    const assertion = expect(state.synthesize(args())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_TIMEOUT', requestAttempted: false, outcomeUncertain: false });
    await jest.advanceTimersByTimeAsync(50); await assertion; expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('caller cancellation interrupts a stalled audio body without waiting on a stalled cancel callback', async () => {
    const controller = new AbortController(); let requested;
    const started = new Promise(resolve => { requested = resolve; });
    const cancel = jest.fn(() => new Promise(() => {})); const body = new ReadableStream({ pull: () => new Promise(() => {}), cancel });
    const state = setup({ fetch: async () => { requested(); return new Response(body, { headers: { 'content-type': 'audio/wav' } }); } });
    const work = state.synthesize({ ...args(), signal: controller.signal });
    await started; await Promise.resolve(); controller.abort(new Error(privateKey));
    await expect(work).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_ABORTED', requestAttempted: true, outcomeUncertain: true }); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test.each([{ timeoutMs: 0 }, { timeoutMs: 60001 }, { voice: 'custom-cloned-person' }, { model: '../unsafe' }])('rejects unsafe trusted factory configuration', options => {
    expect(() => setup(options)).toThrow(TypeError);
  });
});
