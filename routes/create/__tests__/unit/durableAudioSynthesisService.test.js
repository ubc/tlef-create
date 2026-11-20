import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AudioSynthesisReceipt from '../../models/AudioSynthesisReceipt.js';
import { createDurableAudioSynthesisService, createAudioSynthesisAssetReader } from '../../services/durableAudioSynthesisService.js';
import { audioSynthesisRecipeFingerprint } from '../../services/audioSynthesisService.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const owner = '507f1f77bcf86cd799439012', scopeId = '507f1f77bcf86cd799439011';
function script(text = 'Synthetic source: inspections reduce workplace risks.') {
  return { text, sha256: hash(text), reviewSummary: { kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION,
    mediaInspection: 'not-performed', checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(key => [key, true])) } };
}
function wav() {
  const bytes = Buffer.alloc(44 + 4800 * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); bytes.writeInt16LE(1200, 44);
  return bytes;
}
function memoryReceipts() {
  const records = new Map();
  const key = value => JSON.stringify([value.owner, value.scopeKind, value.scopeId, value.operationId]);
  return { records,
    createIndexes: jest.fn(async () => {}),
    findOne: jest.fn(async query => structuredClone(query._id
      ? [...records.values()].find(record => record._id === query._id && record.owner === query.owner
        && record.scopeKind === query.scopeKind && record.scopeId === query.scopeId) || null
      : records.get(key(query)) || null)),
    create: jest.fn(async value => {
      if (records.has(key(value))) throw Object.assign(new Error('duplicate fixture claim'), { code: 11000 });
      records.set(key(value), structuredClone(value)); return structuredClone(value);
    }),
    updateOne: jest.fn(async (query, update) => {
      const current = [...records.values()].find(value => value._id === query._id && value.claimToken === query.claimToken
        && (typeof query.phase === 'string' ? value.phase === query.phase : query.phase.$in.includes(value.phase)));
      if (!current) return { matchedCount: 0 };
      Object.assign(current, structuredClone(update.$set)); return { matchedCount: 1 };
    }) };
}

describe('durable Audio synthesis claims and private bytes', () => {
  let directory, receipts, provider, calls, resolveConfig, createSynthesizer, generate;
  const input = (overrides = {}) => ({ owner, scopeKind: 'quiz', scopeId, operationId: 'normal-job:synthetic-audio',
    generationSignature: 'a'.repeat(64), reviewedScript: script(), ...overrides });
  const assetPath = async result => path.join(directory, owner, 'quiz', scopeId, result.asset.id + '.wav');
  beforeEach(async () => {
    directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'create-audio-receipt-test-')));
    receipts = memoryReceipts(); calls = [];
    provider = { provider: 'openai', apiKey: 'synthetic-private-key', endpoint: 'https://synthetic-provider.invalid/v1', credentialSource: 'user-key' };
    resolveConfig = jest.fn(async () => provider);
    createSynthesizer = config => async ({ reviewedScript }) => {
      calls.push(reviewedScript.sha256); const bytes = wav();
      return { bytes, sha256: hash(bytes), mime: 'audio/wav', metadata: {
        recipeSHA256: audioSynthesisRecipeFingerprint({ reviewedScript, providerConfig: config }).sha256,
        scriptSHA256: reviewedScript.sha256, providerAudioSHA256: hash(bytes), providerAudioBytes: bytes.length, audioNormalization: 'none',
        accidentallyInjectedSecret: 'must never be persisted' } };
    };
    generate = createDurableAudioSynthesisService({ receipts, storageRoot: directory, resolveProviderConfig: resolveConfig,
      createSynthesizer: config => createSynthesizer(config) });
  });
  afterEach(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });

  test('saves immutable WAV then a completed replay reads identical private bytes with zero new provider/key lookups', async () => {
    const first = await generate(input());
    expect(first.reused).toBe(false); expect(calls).toHaveLength(1);
    expect((await fs.stat(await assetPath(first))).mode & 0o777).toBe(0o600);
    resolveConfig.mockRejectedValue(new Error('key was removed after completion'));
    const again = await generate(input());
    expect(again.reused).toBe(true); expect(again.receiptId).toBe(first.receiptId);
    expect(again.asset).toEqual(first.asset); expect(again.bytes).toEqual(first.bytes);
    expect(calls).toHaveLength(1); expect(resolveConfig).toHaveBeenCalledTimes(1);
    expect(await fs.readdir(path.dirname(await assetPath(first)))).toEqual([first.asset.id + '.wav']);
    const stored = JSON.stringify([...receipts.records.values()]);
    for (const privateValue of ['synthetic-private-key', 'synthetic-provider.invalid', 'must never be persisted', input().reviewedScript.text]) {
      expect(stored).not.toContain(privateValue);
    }
    expect(first.asset.metadata).toMatchObject({ aiGeneratedVoice: true, retries: 0, audioInspection: 'not-performed' });
  });

  test.each([
    ['script', { reviewedScript: script('A different approved narration.') }],
    ['source contract', { generationSignature: 'b'.repeat(64) }]
  ])('same operation with changed %s fails without another request', async (_label, change) => {
    await generate(input()); await expect(generate(input(change))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_OPERATION_CHANGED' });
    expect(calls).toHaveLength(1);
  });

  test('new explicit operation can generate another result without replacing the first file', async () => {
    const first = await generate(input()); const second = await generate(input({ operationId: 'explicit-new-operation' }));
    expect(first.asset.id).not.toBe(second.asset.id); expect(calls).toHaveLength(2);
    expect(await fs.readFile(await assetPath(first))).toEqual(first.bytes);
  });

  test('uncertain transport failure stays indeterminate and replay cannot dispatch again', async () => {
    createSynthesizer = () => async () => {
      calls.push('request'); throw Object.assign(new Error('do not persist secret provider body'), {
        code: 'AUDIO_SYNTHESIS_TRANSPORT', status: 502, requestAttempted: true, outcomeUncertain: true });
    };
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_TRANSPORT', outcomeUncertain: true, retryable: false });
    expect([...receipts.records.values()][0]).toMatchObject({ phase: 'indeterminate', failure: { requestAttempted: true, outcomeUncertain: true } });
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECOVERY_REQUIRED' });
    expect(calls).toHaveLength(1); expect(JSON.stringify([...receipts.records.values()])).not.toContain('provider body');
  });

  test('concurrent same-operation callers purchase once; the competing caller must wait for the saved result', async () => {
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const original = createSynthesizer;
    createSynthesizer = config => async args => { entered(); await gate; return original(config)(args); };
    const first = generate(input()); await started;
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECOVERY_REQUIRED' });
    release(); await first; expect(calls).toHaveLength(1);
    expect((await generate(input())).reused).toBe(true); expect(calls).toHaveLength(1);
  });

  test('missing or corrupted saved bytes fail closed without synthesizing replacements', async () => {
    const result = await generate(input()); const filename = await assetPath(result);
    const altered = Buffer.from(result.bytes); altered.writeInt16LE(999, 44); await fs.writeFile(filename, altered);
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    await fs.unlink(filename);
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(calls).toHaveLength(1);
  });

  test('oversized saved files are rejected before allocating or reading their body', async () => {
    const result = await generate(input());
    await fs.truncate(await assetPath(result), 10 * 1024 * 1024 + 1);
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(calls).toHaveLength(1);
  });

  test.each(['scriptSHA256', 'model', 'voice', 'disclosure'])('damaged saved %s provenance cannot be returned as a valid replay', async field => {
    await generate(input());
    [...receipts.records.values()][0].asset.metadata[field] = 'damaged';
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(calls).toHaveLength(1);
  });

  test('stream-length normalization retains independently verifiable original and canonical hashes on replay', async () => {
    const original = createSynthesizer;
    createSynthesizer = config => async args => {
      const result = await original(config)(args), raw = Buffer.from(result.bytes);
      raw.writeUInt32LE(0xffffffff, 4); raw.writeUInt32LE(0xffffffff, 40);
      result.metadata.providerAudioSHA256 = hash(raw); result.metadata.audioNormalization = 'riff-stream-lengths-v1';
      return result;
    };
    const result = await generate(input());
    expect(result.asset.metadata.providerAudioSHA256).not.toBe(result.asset.sha256);
    expect((await generate(input())).asset).toEqual(result.asset);
    [...receipts.records.values()][0].asset.metadata.providerAudioSHA256 = 'f'.repeat(64);
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(calls).toHaveLength(1);
  });

  test('failed durable completion after successful synthesis never automatically purchases the operation again', async () => {
    const update = receipts.updateOne;
    receipts.updateOne = jest.fn(async (query, change) => change.$set.phase === 'completed'
      ? { matchedCount: 0 } : update(query, change));
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_PERSISTENCE', synthesisConfirmed: true });
    expect([...receipts.records.values()][0].phase).toBe('indeterminate');
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECOVERY_REQUIRED' });
    expect(calls).toHaveLength(1);
  });

  test('failed receipt lookup/claim sends no request and does not expose database diagnostics', async () => {
    receipts.findOne.mockRejectedValueOnce(new Error('private database diagnostics'));
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECEIPT' });
    receipts.create.mockRejectedValueOnce(new Error('private database diagnostics'));
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECEIPT' });
    expect(calls).toHaveLength(0);
  });

  test('a failed unique-index gate prevents dispatch even when automatic indexes are unavailable', async () => {
    receipts.createIndexes.mockRejectedValue(new Error('index diagnostics must remain private'));
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_RECEIPT' });
    expect(receipts.create).not.toHaveBeenCalled(); expect(calls).toHaveLength(0);
  });

  test('a symlinked store fails before credentials, claims or synthesis and creates no target files', async () => {
    const outside = path.join(directory, 'outside'), link = path.join(directory, 'linked-store');
    await fs.mkdir(outside); await fs.symlink(outside, link);
    const linked = createDurableAudioSynthesisService({ receipts, storageRoot: link, resolveProviderConfig: resolveConfig, createSynthesizer });
    await expect(linked(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(await fs.readdir(outside)).toEqual([]);
    await expect(linked(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(calls).toHaveLength(0); expect(resolveConfig).not.toHaveBeenCalled(); expect(receipts.create).not.toHaveBeenCalled();
  });

  test.each(['store', 'parent'])('a regular-file %s fails before credentials, claims or synthesis', async kind => {
    const occupied = path.join(directory, 'occupied'); await fs.writeFile(occupied, 'private fixture');
    const blocked = createDurableAudioSynthesisService({ receipts,
      storageRoot: kind === 'store' ? occupied : path.join(occupied, 'audio'), resolveProviderConfig: resolveConfig, createSynthesizer });
    await expect(blocked(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE', retryable: false });
    expect(calls).toHaveLength(0); expect(resolveConfig).not.toHaveBeenCalled(); expect(receipts.create).not.toHaveBeenCalled();
    expect(await fs.readFile(occupied, 'utf8')).toBe('private fixture');
  });

  test('an unwritable destination fails safely before credentials, claims or synthesis', async () => {
    const open = fs.open.bind(fs);
    jest.spyOn(fs, 'open').mockImplementation((filename, ...args) => String(filename).includes('.audio-preflight-')
      ? Promise.reject(Object.assign(new Error('private filesystem path: ' + directory), { code: 'EACCES' })) : open(filename, ...args));
    let caught;
    try { await generate(input()); } catch (error) { caught = error; }
    expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE', status: 503, retryable: false });
    expect(caught.message).toContain('No speech request was sent'); expect(caught.message).not.toContain(directory);
    expect(caught.cause).toBeUndefined(); expect(calls).toHaveLength(0);
    expect(resolveConfig).not.toHaveBeenCalled(); expect(receipts.create).not.toHaveBeenCalled();
    expect(await fs.readdir(path.join(directory, owner, 'quiz', scopeId))).toEqual([]);
  });

  test('a completed replay never performs a new storage write probe', async () => {
    const first = await generate(input()), open = fs.open.bind(fs);
    const probe = jest.fn();
    jest.spyOn(fs, 'open').mockImplementation((filename, ...args) => {
      if (String(filename).includes('.audio-preflight-')) { probe(); return Promise.reject(new Error('store is read-only now')); }
      return open(filename, ...args);
    });
    expect((await generate(input())).bytes).toEqual(first.bytes);
    expect(probe).not.toHaveBeenCalled(); expect(calls).toHaveLength(1); expect(resolveConfig).toHaveBeenCalledTimes(1);
  });

  test('a failed exclusive probe open cannot remove a file that it did not create', async () => {
    const open = fs.open.bind(fs);
    let occupied;
    jest.spyOn(fs, 'open').mockImplementation(async (filename, ...args) => {
      if (!String(filename).includes('.audio-preflight-')) return open(filename, ...args);
      occupied = filename; await fs.writeFile(filename, 'existing private file');
      throw Object.assign(new Error('exclusive open collision'), { code: 'EEXIST' });
    });
    await expect(generate(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    expect(await fs.readFile(occupied, 'utf8')).toBe('existing private file');
    expect(calls).toHaveLength(0); expect(resolveConfig).not.toHaveBeenCalled(); expect(receipts.create).not.toHaveBeenCalled();
  });

  test('cancellation during a delayed storage probe prevents dispatch and eventually removes the probe', async () => {
    const open = fs.open.bind(fs), unlink = fs.unlink.bind(fs);
    let release, entered, cleaned;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const removed = new Promise(resolve => { cleaned = resolve; });
    jest.spyOn(fs, 'open').mockImplementation(async (filename, ...args) => {
      const handle = await open(filename, ...args);
      if (!String(filename).includes('.audio-preflight-')) return handle;
      const write = handle.writeFile.bind(handle);
      handle.writeFile = async value => { entered(); await gate; return write(value); };
      return handle;
    });
    jest.spyOn(fs, 'unlink').mockImplementation(async filename => {
      await unlink(filename); if (String(filename).includes('.audio-preflight-')) cleaned();
    });
    const abort = new AbortController(), pending = generate(input({ signal: abort.signal }));
    await started; abort.abort();
    await expect(pending).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_ABORTED' });
    release(); await removed;
    expect(await fs.readdir(path.join(directory, owner, 'quiz', scopeId))).toEqual([]);
    expect(calls).toHaveLength(0); expect(resolveConfig).not.toHaveBeenCalled(); expect(receipts.create).not.toHaveBeenCalled();
  });

  test('invalid review and pre-abort have no receipt or provider side effects', async () => {
    const reviewedScript = script(); reviewedScript.reviewSummary.checks[QUESTION_REVIEW_VERDICT_FIELDS[0]] = false;
    await expect(generate(input({ reviewedScript }))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_REVIEW' });
    await expect(generate(input({ signal: AbortSignal.abort() }))).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_ABORTED' });
    expect(receipts.records.size).toBe(0); expect(resolveConfig).not.toHaveBeenCalled(); expect(calls).toHaveLength(0);
  });

  test('hanging credential preparation reaches its deadline before claiming or dispatching', async () => {
    const bounded = createDurableAudioSynthesisService({ receipts, storageRoot: directory, preflightTimeoutMs: 10,
      resolveProviderConfig: () => new Promise(() => {}), createSynthesizer });
    await expect(bounded(input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_PREFLIGHT_TIMEOUT' });
    expect(receipts.records.size).toBe(0); expect(calls).toHaveLength(0);
  });

  test('schema keeps synthesis receipts separate from owned-template receipts', async () => {
    await generate(input()); const saved = [...receipts.records.values()][0];
    const document = new AudioSynthesisReceipt(saved); await document.validate();
    expect(document.toObject()).toMatchObject({ owner: expect.anything(), phase: 'completed', scopeKind: 'quiz' });
    expect(document.toObject()).not.toHaveProperty('templateVersionId');
  });

  test('asset reads require the exact owned scope and script while performing no key lookup or synthesis', async () => {
    const generated = await generate(input()), source = input();
    const read = createAudioSynthesisAssetReader({ receipts, storageRoot: directory });
    const reference = { owner, scopeKind: 'quiz', scopeId, receiptId: generated.receiptId, scriptSHA256: source.reviewedScript.sha256 };
    const saved = await read(reference);
    expect(saved.bytes).toEqual(generated.bytes); expect(saved.asset).toEqual(generated.asset);
    for (const change of [{ owner: 'b'.repeat(24) }, { scopeId: 'c'.repeat(24) }, { scopeKind: 'authoring-session' }, { scriptSHA256: 'd'.repeat(64) }]) {
      await expect(read({ ...reference, ...change })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
    }
    expect(calls).toHaveLength(1); expect(resolveConfig).toHaveBeenCalledTimes(1);
  });

  test('missing asset directories fail without creating replacements or exposing private paths', async () => {
    const generated = await generate(input());
    await fs.rm(path.join(directory, owner), { recursive: true });
    const read = createAudioSynthesisAssetReader({ receipts, storageRoot: directory });
    let caught;
    try { await read({ owner, scopeKind: 'quiz', scopeId, receiptId: generated.receiptId }); } catch (error) { caught = error; }
    expect(caught).toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' }); expect(caught.message).not.toContain(directory);
    expect(await fs.readdir(directory)).toEqual([]); expect(calls).toHaveLength(1);
  });
});
