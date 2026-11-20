import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { MATERIAL_IMAGE_VISION_LIMITS, MATERIAL_IMAGE_VISION_POLICY_VERSION, createMaterialImageVisionService } from '../../services/materialImageVisionService.js';

const owner = 'abcdef123456789012345678', privateKey = 'synthetic-private-vision-key', endpoint = 'https://vision.example.invalid/proxy/v1';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6f7n0AAAAASUVORK5CYII=', 'base64');
const image = () => ({ bytes: Buffer.from(pngBytes), mime: 'image/png', sha256: sha(pngBytes) });
const args = extra => ({ userId: owner, prompt: 'Describe the pixels and generate the requested activity.', images: [image()], ...extra });
const config = () => ({ provider: 'openai', model: 'gpt-6-luna', apiKey: privateKey, endpoint, credentialSource: 'user-key' });
const result = extra => ({ id: 'synthetic-response', model: 'gpt-6-luna', status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: '{"caption":"a synthetic pixel"}' }] }],
  usage: { input_tokens: 12, output_tokens: 8, total_tokens: 20 }, ...extra });
const response = (value = result(), headers = {}) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json', ...headers } });
function setup({ resolve = async () => config(), fetch = async () => response(), ...options } = {}) {
  const resolveProviderConfig = jest.fn(resolve), fetchImpl = jest.fn(fetch), capture = jest.fn();
  const recordTokenUsage = jest.fn(async (_metadata, work) => work({ capture }));
  return { resolveProviderConfig, fetchImpl, capture, recordTokenUsage,
    complete: createMaterialImageVisionService({ resolveProviderConfig, fetchImpl, recordTokenUsage, ...options }) };
}
afterEach(() => jest.useRealTimers());

describe('private bounded pixel input and one Responses request', () => {
  test('sends the exact verified PNG pixels inline, never external media URLs, and captures provider usage', async () => {
    const state = setup(), input = args({ systemPrompt: 'Use the visible evidence only.', maxTokens: 9000 }), before = Buffer.from(input.images[0].bytes);
    const output = await state.complete(input);
    expect(state.fetchImpl).toHaveBeenCalledTimes(1); expect(state.resolveProviderConfig).toHaveBeenCalledWith({ userId: owner });
    const [url, init] = state.fetchImpl.mock.calls[0], request = JSON.parse(init.body);
    expect(url).toBe(endpoint + '/responses'); expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(init.headers.Authorization).toBe('Bearer ' + privateKey);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, stream: false, max_output_tokens: 9000, reasoning: { effort: 'low' } });
    expect(request.input[0]).toEqual({ role: 'system', content: [{ type: 'input_text', text: input.systemPrompt }] });
    expect(request.input[1].content[1]).toEqual({ type: 'input_image', detail: 'high', image_url: 'data:image/png;base64,' + pngBytes.toString('base64') });
    expect(input.images[0].bytes).toEqual(before);
    expect(output).toMatchObject({ content: '{"caption":"a synthetic pixel"}', usage: { promptTokens: 12, completionTokens: 8, totalTokens: 20 },
      metadata: { policyVersion: MATERIAL_IMAGE_VISION_POLICY_VERSION, model: 'gpt-6-luna', imageCount: 1, imageSHA256s: [sha(pngBytes)], requestCount: 1, retries: 0 } });
    expect(state.capture).toHaveBeenCalledWith({ usage: result().usage, responseId: 'synthetic-response', model: 'gpt-6-luna' });
    expect(JSON.stringify(output)).not.toContain(privateKey); expect(JSON.stringify(output)).not.toContain(endpoint); expect(JSON.stringify(output)).not.toContain(pngBytes.toString('base64'));
  });
  test('copies verified image bytes before awaiting account configuration', async () => {
    const input = args(), state = setup({ resolve: async () => { input.images[0].bytes.fill(0); return config(); } });
    await state.complete(input);
    expect(JSON.parse(state.fetchImpl.mock.calls[0][1].body).input[0].content[1].image_url).toBe('data:image/png;base64,' + pngBytes.toString('base64'));
  });
  test('accepts two PNG/JPEG inputs and a cloned bounded strict schema', async () => {
    const bytes = Buffer.from([255, 216, 255, 224, 0, 2, 255, 217]);
    const jsonSchema = { name: 'image_candidate', schema: { type: 'object', properties: { caption: { type: 'string' } }, required: ['caption'], additionalProperties: false } };
    const state = setup(); await state.complete(args({ images: [image(), { bytes, mime: 'image/jpeg', sha256: sha(bytes) }], jsonSchema }));
    const request = JSON.parse(state.fetchImpl.mock.calls[0][1].body);
    expect(request.input[0].content).toHaveLength(3); expect(request.input[0].content[2].image_url).toBe('data:image/jpeg;base64,' + bytes.toString('base64'));
    expect(request.text.format).toEqual({ type: 'json_schema', name: 'image_candidate', strict: true, schema: jsonSchema.schema });
  });
  test('does not send reasoning parameters to older configured models or replace the model', async () => {
    const state = setup({ resolve: async () => ({ ...config(), model: 'gpt-4o-mini' }) }); await state.complete(args());
    expect(JSON.parse(state.fetchImpl.mock.calls[0][1].body).model).toBe('gpt-4o-mini');
    expect(JSON.parse(state.fetchImpl.mock.calls[0][1].body)).not.toHaveProperty('reasoning');
  });
  test.each([
    { userId: '' }, { prompt: '' }, { prompt: 'x'.repeat(MATERIAL_IMAGE_VISION_LIMITS.promptCharacters + 1) },
    { systemPrompt: 'x'.repeat(MATERIAL_IMAGE_VISION_LIMITS.systemPromptCharacters + 1) }, { prompt: 'bad\u0000text' }, { prompt: 'bad\ud800' },
    { images: [] }, { images: [image(), image(), image()] }, { images: [{ url: 'https://private.invalid/image.png' }] },
    { images: [{ bytes: pngBytes.toString('base64'), mime: 'image/png', sha256: sha(pngBytes) }] },
    { images: [{ ...image(), sha256: '0'.repeat(64) }] }, { images: [{ ...image(), mime: 'image/svg+xml' }] },
    { images: [{ ...image(), mime: 'image/jpeg' }] }, { images: [{ ...image(), image_url: 'https://private.invalid' }] },
    { images: [{ bytes: Buffer.alloc(MATERIAL_IMAGE_VISION_LIMITS.imageBytes + 1), mime: 'image/png', sha256: '0'.repeat(64) }] },
    { maxTokens: 0 }, { maxTokens: MATERIAL_IMAGE_VISION_LIMITS.maxOutputTokens + 1 }, { reasoningEffort: 'unbounded' },
    { jsonSchema: { name: 'bad name', schema: {} } }, { jsonSchema: { name: 'valid', schema: null } }, { signal: {} }
  ].map((value, index) => [index, value]))('rejects invalid input case %i before account or network access', async (_index, changed) => {
    const state = setup(); await expect(state.complete(args(changed))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_INPUT', requestAttempted: false });
    expect(state.fetchImpl).not.toHaveBeenCalled(); expect(state.resolveProviderConfig).not.toHaveBeenCalled();
  });
  test('rejects cyclic or excessively large schemas before spending', async () => {
    const schema = {}; schema.self = schema;
    for (const jsonSchema of [{ name: 'cycle', schema }, { name: 'large', schema: { description: 'x'.repeat(MATERIAL_IMAGE_VISION_LIMITS.schemaBytes) } }]) {
      const state = setup(); await expect(state.complete(args({ jsonSchema }))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_INPUT' });
      expect(state.fetchImpl).not.toHaveBeenCalled();
    }
  });
  test.each(['http://vision.example.invalid/v1', 'file:///tmp/image', endpoint + '?hidden=1', endpoint + '#fragment', 'https://a:b@vision.example.invalid/v1'])('independently rejects unsafe trusted config endpoint %s', async value => {
    const state = setup({ resolve: async () => ({ ...config(), endpoint: value }) });
    await expect(state.complete(args())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', requestAttempted: false });
    expect(state.fetchImpl).not.toHaveBeenCalled();
  });
});

describe('bounded response, refusal, failures and cancellation without retry', () => {
  test.each([
    ['incomplete', () => response(result({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })), 'MATERIAL_IMAGE_VISION_INCOMPLETE'],
    ['refused', () => response(result({ output: [{ content: [{ type: 'refusal', refusal: 'private provider diagnostics' }] }] })), 'MATERIAL_IMAGE_VISION_INCOMPLETE'],
    ['empty', () => response(result({ output: [] })), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['oversized text', () => response(result({ output_text: 'x'.repeat(MATERIAL_IMAGE_VISION_LIMITS.outputCharacters + 1) })), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['wrong mime', () => response(result(), { 'content-type': 'text/html' }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['compressed', () => response(result(), { 'content-encoding': 'gzip' }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['oversized declaration', () => response(result(), { 'content-length': String(MATERIAL_IMAGE_VISION_LIMITS.responseBytes + 1) }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['truncated declaration', () => response(result(), { 'content-length': '100' }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['bad json', () => new Response('{unfinished', { headers: { 'content-type': 'application/json' } }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['null json', () => response(null), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['malformed utf8', () => new Response(Buffer.from([255]), { headers: { 'content-type': 'application/json' } }), 'MATERIAL_IMAGE_VISION_RESPONSE'],
    ['provider error', () => new Response(privateKey + endpoint, { status: 400 }), 'MATERIAL_IMAGE_VISION_PROVIDER'],
    ['rate limit', () => new Response(privateKey + endpoint, { status: 429 }), 'MODEL_SERVICE_LIMIT_REACHED'],
    ['oversized body', () => new Response('x'.repeat(MATERIAL_IMAGE_VISION_LIMITS.responseBytes + 1), { headers: { 'content-type': 'application/json' } }), 'MATERIAL_IMAGE_VISION_RESPONSE']
  ])('rejects %s with one request and private provider diagnostics', async (_name, fetch, code) => {
    const state = setup({ fetch }), caught = await state.complete(args()).catch(error => error);
    expect(caught).toMatchObject({ code, requestAttempted: true, retryable: false }); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
    expect(caught.cause).toBeUndefined(); expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(privateKey);
    expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(endpoint);
  });
  test('captures known usage even when a completed body reports incomplete output', async () => {
    const state = setup({ fetch: async () => response(result({ status: 'incomplete' })) });
    await expect(state.complete(args())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_INCOMPLETE' });
    expect(state.capture).toHaveBeenCalledTimes(1);
  });
  test('redacts network failure details and marks the attempted outcome uncertain', async () => {
    const state = setup({ fetch: async () => { throw new Error(privateKey + endpoint); } });
    const caught = await state.complete(args()).catch(error => error);
    expect(caught).toMatchObject({ code: 'MATERIAL_IMAGE_VISION_REQUEST_FAILED', requestAttempted: true, outcomeUncertain: true });
    expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(privateKey); expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test('a pre-cancelled call does not read account configuration or spend', async () => {
    const controller = new AbortController(); controller.abort(); const state = setup();
    await expect(state.complete(args({ signal: controller.signal }))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_ABORTED', requestAttempted: false });
    expect(state.resolveProviderConfig).not.toHaveBeenCalled(); expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('times out pending account resolution before the first paid attempt', async () => {
    jest.useFakeTimers(); const state = setup({ resolve: () => new Promise(() => {}), timeoutMs: 20 });
    const pending = state.complete(args()).catch(error => error); await jest.advanceTimersByTimeAsync(21);
    expect(await pending).toMatchObject({ code: 'MATERIAL_IMAGE_VISION_TIMEOUT', requestAttempted: false, outcomeUncertain: false });
    expect(state.fetchImpl).not.toHaveBeenCalled();
  });
  test('cancels a pending paid request without automatically starting a second request', async () => {
    const controller = new AbortController(), state = setup({ fetch: async () => { controller.abort(); return new Promise(() => {}); } });
    await expect(state.complete(args({ signal: controller.signal }))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_VISION_ABORTED', requestAttempted: true, outcomeUncertain: true });
    expect(state.fetchImpl).toHaveBeenCalledTimes(1);
  });
  test('times out an uncompleted response body and cancels its reader', async () => {
    jest.useFakeTimers(); const cancel = jest.fn(), body = new ReadableStream({ pull() { return new Promise(() => {}); }, cancel });
    const state = setup({ timeoutMs: 20, fetch: async () => new Response(body, { headers: { 'content-type': 'application/json' } }) });
    const pending = state.complete(args()).catch(error => error); await jest.advanceTimersByTimeAsync(21);
    expect(await pending).toMatchObject({ code: 'MATERIAL_IMAGE_VISION_TIMEOUT', requestAttempted: true, outcomeUncertain: true }); expect(cancel).toHaveBeenCalledTimes(1);
  });
  test('a nonsettling cancellation hook cannot hold the operation past its deadline', async () => {
    jest.useFakeTimers(); const cancel = jest.fn(() => new Promise(() => {})), body = new ReadableStream({ pull() { return new Promise(() => {}); }, cancel });
    const state = setup({ timeoutMs: 20, fetch: async () => new Response(body, { headers: { 'content-type': 'application/json' } }) });
    const pending = state.complete(args()).catch(error => error); await jest.advanceTimersByTimeAsync(21);
    expect(await pending).toMatchObject({ code: 'MATERIAL_IMAGE_VISION_TIMEOUT' }); expect(cancel).toHaveBeenCalledTimes(1);
  });
});
