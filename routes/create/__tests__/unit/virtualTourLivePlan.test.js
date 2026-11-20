import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, jest, test } from '@jest/globals';
import { VIRTUAL_TOUR_LIVE_PLAN as plan, getVirtualTourLivePlan, createVirtualTourCallGate,
  createVirtualTourEmbeddingGate, virtualTourLiveDatabaseName } from '../../../../scripts/h5p-live-virtual-tour-plan.mjs';

const request = (scope, review = false) => ({ jsonSchema: { name: review ? 'question_semantic_review'
  : scope === 'normal' ? 'virtual_tour_reading_text' : 'studio_virtual_tour_reading_text' }, maxTokens: 9000 });

test('actual plan CLI cannot execute a provider or load an environment file, even with invalid service environment', () => {
  const script = path.resolve('../../scripts/h5p-live-virtual-tour-plan.mjs');
  const env = { PATH: process.env.PATH, MONGODB_URI: 'forbidden-plan-database', QDRANT_URL: 'forbidden-plan-vector' };
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8', env });
  expect(result.status).toBe(0); expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toMatchObject({ batch: 18, type: 'virtual-tour', syntheticOnly: true,
    graded: false, maximumModelCalls: 4, maximumEmbeddingCalls: 16, maxRetries: 0, textSlots: 4 });
  expect(result.stdout).not.toContain('forbidden-plan');
  const execute = spawnSync(process.execPath, [script, '--execute'], { encoding: 'utf8', env });
  expect(execute.status).toBe(1); expect(JSON.parse(execute.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('normal and native each buy only one draft and one review, with zero hidden retries', async () => {
  const invoke = jest.fn(async () => ({ content: '{}', usage: { totalTokens: 12 } }));
  const receipts = [], write = jest.fn(async record => { receipts.push(structuredClone(record)); }), gate = createVirtualTourCallGate({ invoke, write });
  for (const scope of ['normal', 'native']) for (const review of [false, true]) {
    await gate.complete(scope, request(scope, review));
    await expect(gate.complete(scope, request(scope, review))).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  }
  expect(gate.total()).toBe(4); expect(invoke).toHaveBeenCalledTimes(4);
  for (const [options] of invoke.mock.calls) expect(options).toMatchObject({ maxTokens: 4000, maxRetries: 0, timeout: 120000 });
  expect(receipts.filter(record => record.outcome === 'returned')).toHaveLength(4);
  expect(receipts.filter(record => record.outcome === 'started')).toHaveLength(4);
});

test('uncertain transport failure still consumes its reserved phase and cannot be retried', async () => {
  const invoke = jest.fn(async () => { throw Object.assign(new Error('Synthetic transport failure'), { code: 'SYNTHETIC_FAILURE' }); });
  const records = [], gate = createVirtualTourCallGate({ invoke, write: async record => { records.push(structuredClone(record)); } });
  await expect(gate.complete('normal', request('normal'))).rejects.toMatchObject({ code: 'SYNTHETIC_FAILURE' });
  await expect(gate.complete('normal', request('normal'))).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1); expect(records.map(record => record.outcome)).toEqual(['started', 'uncertain']);
});

test.each(['normal', 'native'])('single %s scope cannot purchase the other scope or an unapproved schema', scope => {
  const invoke = jest.fn(), gate = createVirtualTourCallGate({ invoke, normalOnly: scope === 'normal', nativeOnly: scope === 'native' });
  expect(() => gate.complete(scope === 'normal' ? 'native' : 'normal', request(scope))).toThrow('MODEL_SCOPE_DISABLED');
  expect(() => gate.complete(scope, { jsonSchema: { name: 'foreign_schema' } })).toThrow('MODEL_SCHEMA_NOT_APPROVED');
  expect(gate.total()).toBe(0); expect(invoke).not.toHaveBeenCalled();
  expect(getVirtualTourLivePlan({ normalOnly: scope === 'normal', nativeOnly: scope === 'native' }).maximumModelCalls).toBe(2);
});

test('an already-aborted caller cannot reach transport when the independent run signal is still alive', async () => {
  const run = new AbortController(), caller = new AbortController();
  caller.abort(Object.assign(new Error('Synthetic caller cancellation'), { code: 'CALLER_CANCELLED' }));
  const invoke = jest.fn(async () => ({ content: '{}' })), gate = createVirtualTourCallGate({ invoke, signal: run.signal });
  await expect(gate.complete('normal', { ...request('normal'), signal: caller.signal })).rejects.toMatchObject({ code: 'CALLER_CANCELLED' });
  expect(invoke).not.toHaveBeenCalled();
});

test('an already-aborted run refuses before phase reservation and model invocation', async () => {
  const run = new AbortController(); run.abort(Object.assign(new Error('Synthetic run cancellation'), { code: 'RUN_CANCELLED' }));
  const invoke = jest.fn(), gate = createVirtualTourCallGate({ invoke, signal: run.signal });
  await expect(gate.complete('normal', request('normal'))).rejects.toMatchObject({ code: 'RUN_CANCELLED' });
  expect(gate.total()).toBe(0); expect(invoke).not.toHaveBeenCalled();
});

test.each([0, -1, 120001, NaN])('a model deadline of%s cannot relax the120s upper bound', requestTimeoutMs => {
  expect(() => createVirtualTourCallGate({ invoke: jest.fn(), requestTimeoutMs })).toThrow('INVALID_MODEL_REQUEST_TIMEOUT');
});

test('split embedding batches count physical SDK calls rather than logical embed calls', async () => {
  const raw = jest.fn(async () => ({ data: [] })), client = { maxRetries: 2, embeddings: { create: raw } };
  const gate = createVirtualTourEmbeddingGate({ client, embed: async () => {
    await client.embeddings.create({ input: ['first'] }); await client.embeddings.create({ input: ['second'] }); return [];
  } });
  for (let i = 0; i < 8; i++) await gate.embed(['synthetic']);
  expect(gate.total()).toBe(16); expect(gate.logicalTotal()).toBe(8); expect(client.maxRetries).toBe(0);
  await expect(gate.embed(['over budget'])).rejects.toMatchObject({ code: 'EMBEDDING_CALL_BUDGET' });
  expect(raw).toHaveBeenCalledTimes(16);
  for (const [, options] of raw.mock.calls) expect(options).toMatchObject({ maxRetries: 0, timeout: 120000 });
});

test('an uncertain physical embedding attempt consumes budget and never silently retries', async () => {
  const raw = jest.fn(async () => { throw new Error('Synthetic SDK failure'); }), client = { embeddings: { create: raw } };
  const gate = createVirtualTourEmbeddingGate({ client, embed: () => client.embeddings.create({ input: ['text'] }) });
  await expect(gate.embed(['text'])).rejects.toThrow('Synthetic SDK failure');
  expect(gate.total()).toBe(1); expect(raw).toHaveBeenCalledTimes(1);
});

test('live database identity is strictly scoped and fits the MongoDB namespace bound', () => {
  const namespace = virtualTourLiveDatabaseName('a'.repeat(32));
  expect(namespace).toBe(`create_live_virtual_tour_${'a'.repeat(32)}`); expect(Buffer.byteLength(namespace)).toBeLessThanOrEqual(63);
  for (const value of ['', '../outside', 'A'.repeat(32), 'a'.repeat(31), {}, null])
    expect(() => virtualTourLiveDatabaseName(value)).toThrow('INVALID_LIVE_RUN_ID');
  expect(() => getVirtualTourLivePlan({ normalOnly: true, nativeOnly: true })).toThrow('CONFLICTING_SCOPE_FLAGS');
  expect(plan.mediaInspection).toContain('no image, audio or video bytes');
});
