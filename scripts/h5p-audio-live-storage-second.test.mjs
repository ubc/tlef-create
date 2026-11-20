import test from 'node:test';
import strict from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { preflightAudioStorage, preserveAudioRun } from './h5p-audio-live-storage-second.mjs';
import { sha256 } from './h5p-audio-live-guards-second.mjs';
const owner = '1'.repeat(24), scopeId = '2'.repeat(24), nativeId = '3'.repeat(24), generationId = '4'.repeat(32), synthesisId = '5'.repeat(32), assetId = '6'.repeat(32);
const text = 'This audio uses an AI-generated voice.\n\nSynthetic source recap.';
async function fixture() {
  const root = await fs.realpath(await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'audio-preserve-test-')));
  const audioRoot = path.join(root, 'private'), output = path.join(root, 'output'); await fs.mkdir(output);
  const directory = path.join(audioRoot, owner, 'quiz', scopeId); await fs.mkdir(directory, { recursive: true });
  const bytes = Buffer.alloc(100, 1), filename = path.join(directory, assetId + '.wav'); await fs.writeFile(filename, bytes);
  const generation = { _id: generationId, owner, scopeKind: 'quiz', scopeId, phase: 'completed', inputHash: '7'.repeat(64),
    preReviewScriptSHA256: sha256(text), reviewedDraft: { questionText: 'Listen', content: { narrationText: text }, reviewSummary: { kind: 'semantic' } },
    audioSynthesisReceiptId: synthesisId, rawDraft: 'synthetic raw draft', preReviewDraft: { content: { narrationText: text } } };
  const synthesis = { _id: synthesisId, owner, scopeKind: 'quiz', scopeId, phase: 'completed', operationId: 'audio-narration:' + generationId,
    scriptSHA256: sha256(text), generationSignature: generation.inputHash, asset: { id: assetId, bytes: bytes.length, sha256: sha256(bytes) } };
  const snapshot = { generation: [generation], synthesis: [synthesis], jobs: [], authoringRuns: [], questions: [] };
  const verifyScript = input => strict.equal(sha256(input.text), input.sha256);
  const readAudio = async query => { strict.equal(query.owner, owner); strict.equal(query.receiptId, synthesisId);
    return { receiptId: synthesisId, bytes: await fs.readFile(filename) }; };
  return { root, audioRoot, output, directory, filename, bytes, generation, synthesis, snapshot, verifyScript, readAudio,
    options: () => ({ owner, audioRoot, output, snapshot, verifyScript, readAudio }), cleanup: () => fs.rm(root, { recursive: true, force: true }) };
}
test('canonical exact-scope write/read/unlink preflight leaves no fake WAVs', async () => {
  const f = await fixture();
  try {
    const result = await preflightAudioStorage({ directories: [f.root, f.output], audioRoot: f.audioRoot,
      scopes: [{ owner, scopeKind: 'quiz', scopeId }, { owner, scopeKind: 'authoring-session', scopeId: nativeId }] });
    strict.equal(result.exclusiveWriteReadDelete, true); strict.equal(result.verifiedDirectories, 4);
    strict.deepEqual(await fs.readdir(f.directory), [assetId + '.wav']);
    strict.deepEqual(await fs.readdir(path.join(f.audioRoot, owner, 'authoring-session', nativeId)), []);
  } finally { await f.cleanup(); }
});
test('symlinked storage ancestor rejects before writing through alias', async () => {
  const f = await fixture();
  try {
    const alias = path.join(f.root, 'alias'); await fs.symlink(f.output, alias);
    await strict.rejects(preflightAudioStorage({ directories: [alias], audioRoot: f.audioRoot,
      scopes: [{ owner, scopeKind: 'quiz', scopeId }, { owner, scopeKind: 'authoring-session', scopeId: nativeId }] }), { code: 'QA_STORAGE_SYMLINK_OR_NON_DIRECTORY' });
    strict.deepEqual(await fs.readdir(f.output), []);
  } finally { await f.cleanup(); }
});
test('preserves exact completed script/WAV plus complete raw receipts and explicit empty Question rows before deletion', async () => {
  const f = await fixture();
  try {
    const result = await preserveAudioRun(f.options()); strict.equal(result.complete, true); strict.equal(result.questionRows, 0);
    strict.equal(result.audio.length, 1); strict.equal(result.orphanWaves.length, 0);
    strict.equal(await fs.readFile(path.join(f.output, result.scripts[0].filename), 'utf8'), text);
    strict.deepEqual(await fs.readFile(path.join(f.output, result.audio[0].filename)), f.bytes);
    strict.deepEqual(JSON.parse(await fs.readFile(path.join(f.output, 'private-paid-checkpoints-final.json'), 'utf8')), f.snapshot);
    strict.deepEqual(await fs.readFile(f.filename), f.bytes);
  } finally { await f.cleanup(); }
});
test('completed asset missing/read failure is explicit and incomplete; originals remain available', async () => {
  const f = await fixture();
  try {
    const result = await preserveAudioRun({ ...f.options(), readAudio: async () => { throw Object.assign(Error(), { code: 'AUDIO_SYNTHESIS_STORAGE' }); } });
    strict.equal(result.complete, false); strict.equal(result.absent.some(item => item.reason === 'completed-asset-not-preserved'), true);
    strict.equal(result.orphanWaves.length, 1); strict.equal(result.orphanWaves[0].usableForPlaybackOrResume, false);
    strict.deepEqual(await fs.readFile(f.filename), f.bytes);
  } finally { await f.cleanup(); }
});
test('receipt CAS failure orphan is retained as unverified forensic WAV, never claimed reusable', async () => {
  const f = await fixture();
  try {
    f.generation.phase = 'review-completed'; delete f.generation.audioSynthesisReceiptId;
    f.synthesis.phase = 'indeterminate'; delete f.synthesis.asset;
    const result = await preserveAudioRun({ ...f.options(), readAudio: () => { throw Error('Must not read incomplete receipt'); } });
    strict.equal(result.complete, true); strict.equal(result.audio.length, 0); strict.equal(result.orphanWaves.length, 1);
    strict.equal(result.orphanWaves[0].verifiedOwnedReceipt, false); strict.equal(result.orphanWaves[0].usableForPlaybackOrResume, false);
    strict.deepEqual(await fs.readFile(path.join(f.output, result.orphanWaves[0].filename)), f.bytes);
  } finally { await f.cleanup(); }
});
test('review-only result without synthesis states absent WAV explicitly', async () => {
  const f = await fixture();
  try {
    f.generation.phase = 'review-completed'; f.snapshot.synthesis = []; await fs.unlink(f.filename);
    const result = await preserveAudioRun(f.options()); strict.equal(result.complete, true); strict.equal(result.audio.length, 0);
    strict.equal(result.absent.some(item => item.reason === 'no-synthesis-receipt'), true);
  } finally { await f.cleanup(); }
});
test('symlink/unbounded orphan private file scan is incomplete and cannot trigger original deletion', async () => {
  for (const kind of ['symlink', 'oversize']) {
    const f = await fixture();
    try {
      if (kind === 'symlink') { await fs.unlink(f.filename); await fs.symlink(path.join(f.output, 'foreign'), f.filename); }
      else await fs.truncate(f.filename, 10 * 1024 * 1024 + 1);
      const result = await preserveAudioRun({ ...f.options(), readAudio: async () => { throw Error(); } }); strict.equal(result.complete, false);
      strict.equal((await fs.lstat(f.filename)).isSymbolicLink(), kind === 'symlink');
    } finally { await f.cleanup(); }
  }
});
