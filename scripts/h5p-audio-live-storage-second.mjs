import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assert, safeError, sha256 } from './h5p-audio-live-guards-second.mjs';

const id = value => /^[a-f0-9]{24}$/u.test(String(value || ''));
const receiptId = value => /^[a-f0-9]{32}$/u.test(String(value || ''));
async function strictDirectory(directory, create = false) {
  const absolute = path.resolve(directory); let current = path.parse(absolute).root;
  for (const part of absolute.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    if (create) await fs.mkdir(current, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const stat = await fs.lstat(current); assert(stat.isDirectory() && !stat.isSymbolicLink(), 'QA_STORAGE_SYMLINK_OR_NON_DIRECTORY');
  }
  return absolute;
}

/** Exercise actual durable-store scope directories, not only access(W_OK).
 * Exclusive private probe uses the producer's filename shape and is removed
 * before any model/embedding/speech dispatch is admitted by the driver phase.
 */
export async function preflightAudioStorage({ directories, audioRoot, scopes }) {
  assert(scopes.length === 2 && scopes.every(scope => id(scope.owner) && id(scope.scopeId)
    && ['quiz', 'authoring-session'].includes(scope.scopeKind)), 'QA_STORAGE_SCOPE_INVALID');
  const targets = [...directories, ...scopes.map(scope => path.join(audioRoot, scope.owner, scope.scopeKind, scope.scopeId))];
  for (const directory of targets) {
    await strictDirectory(directory, true);
    const filename = path.join(directory, randomUUID().replaceAll('-', '') + '.wav'), probe = Buffer.from('CREATE synthetic Audio storage preflight');
    let handle, created = false;
    try {
      handle = await fs.open(filename, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
      created = true;
      await handle.writeFile(probe); await handle.sync(); await handle.close(); handle = undefined;
      assert((await fs.readFile(filename)).equals(probe), 'QA_STORAGE_PROBE_MISMATCH');
    } finally { await handle?.close(); if (created) await fs.unlink(filename).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    await assertMissing(filename);
  }
  return { verifiedDirectories: targets.length, exactScopes: scopes.map(({ scopeKind }) => scopeKind),
    allAncestorsNoSymlinks: true, exclusiveWriteReadDelete: true };
}
async function assertMissing(filename) {
  try { await fs.lstat(filename); assert(false, 'QA_STORAGE_PROBE_REMAINED'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
async function verifiedWrite(directory, name, bytes) {
  assert(/^[A-Za-z0-9._-]+$/u.test(name), 'QA_PRESERVE_FILENAME_INVALID');
  const filename = path.join(directory, name); await fs.writeFile(filename, bytes, { mode: 0o600, flag: 'wx' });
  const stored = await fs.readFile(filename);
  assert(stored.length === bytes.length && sha256(stored) === sha256(bytes), 'QA_PRESERVE_VERIFY_FAILED');
  return { filename: name, bytes: stored.length, sha256: sha256(stored) };
}
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

/** Read-only preservation after all owned workers drain. It cannot generate or
 * synthesize. Completed assets use the production owned reader and reviewed
 * script verifier; orphan WAVs are forensic evidence, never usable receipts.
 * The caller must keep original DB/temp if this manifest is not complete.
 */
export async function preserveAudioRun({ owner, audioRoot, output, snapshot, readAudio, verifyScript }) {
  assert(id(owner) && typeof readAudio === 'function' && typeof verifyScript === 'function', 'QA_PRESERVE_INPUT_INVALID');
  await strictDirectory(output);
  const manifest = { complete: true, scripts: [], audio: [], orphanWaves: [], absent: [], failures: [], questionRows: snapshot.questions.length };
  const fail = (code, selected) => { manifest.complete = false; manifest.failures.push({ ...safeError({ code }), ...(selected ? { receiptId: selected } : {}) }); };
  await verifiedWrite(output, 'private-paid-checkpoints-final.json', jsonBytes(snapshot));
  const generations = new Map(), verifiedPaths = new Set();
  for (const generation of snapshot.generation) {
    assert(String(generation.owner) === owner && receiptId(generation._id), 'QA_PRESERVE_SCOPE_INVALID');
    if (!['review-completed', 'completed'].includes(generation.phase)) continue;
    try {
      const draft = generation.reviewedDraft, text = draft?.content?.narrationText;
      verifyScript({ text, sha256: generation.preReviewScriptSHA256, reviewSummary: draft?.reviewSummary });
      const record = await verifiedWrite(output, 'preserved-generation-' + generation._id + '.txt', Buffer.from(text));
      await verifiedWrite(output, 'preserved-reviewed-' + generation._id + '.json', jsonBytes(draft));
      generations.set(String(generation._id), generation);
      manifest.scripts.push({ generationReceiptId: String(generation._id), phase: generation.phase, ...record });
    } catch (error) { fail(error.code || 'QA_PRESERVE_SCRIPT_FAILED', String(generation._id)); }
  }
  for (const synthesis of snapshot.synthesis) {
    assert(String(synthesis.owner) === owner && receiptId(synthesis._id) && id(synthesis.scopeId)
      && ['quiz', 'authoring-session'].includes(synthesis.scopeKind), 'QA_PRESERVE_SCOPE_INVALID');
    if (synthesis.phase !== 'completed') {
      manifest.absent.push({ synthesisReceiptId: String(synthesis._id), phase: synthesis.phase, reason: 'no-completed-owned-asset-receipt',
        synthesisConfirmed: synthesis.failure?.synthesisConfirmed === true });
      continue;
    }
    try {
      const generation = generations.get(String(synthesis.operationId || '').replace(/^audio-narration:/u, ''));
      assert(generation && String(generation.scopeId) === String(synthesis.scopeId) && generation.scopeKind === synthesis.scopeKind
        && generation.preReviewScriptSHA256 === synthesis.scriptSHA256 && generation.inputHash === synthesis.generationSignature,
      'QA_PRESERVE_SCRIPT_RECEIPT_MISMATCH');
      const audio = await readAudio({ owner, scopeKind: synthesis.scopeKind, scopeId: String(synthesis.scopeId),
        receiptId: String(synthesis._id), scriptSHA256: synthesis.scriptSHA256 });
      assert(Buffer.isBuffer(audio.bytes) && String(audio.receiptId) === String(synthesis._id)
        && audio.bytes.length === synthesis.asset?.bytes && sha256(audio.bytes) === synthesis.asset?.sha256
        && receiptId(synthesis.asset?.id), 'QA_PRESERVE_AUDIO_MISMATCH');
      const record = await verifiedWrite(output, 'preserved-audio-' + synthesis._id + '.wav', audio.bytes);
      manifest.audio.push({ synthesisReceiptId: String(synthesis._id), generationReceiptId: String(generation._id),
        scriptSHA256: synthesis.scriptSHA256, verifiedOwnedReceipt: true, ...record });
      verifiedPaths.add([owner, synthesis.scopeKind, String(synthesis.scopeId), synthesis.asset.id + '.wav'].join('/'));
    } catch (error) {
      manifest.absent.push({ synthesisReceiptId: String(synthesis._id), phase: synthesis.phase, reason: 'completed-asset-not-preserved' });
      fail(error.code || 'QA_PRESERVE_AUDIO_FAILED', String(synthesis._id));
    }
  }
  for (const [selected, generation] of generations) {
    const matching = snapshot.synthesis.find(synthesis => synthesis.operationId === 'audio-narration:' + selected);
    if (matching && (generation.phase !== 'completed' || matching.phase === 'completed'
      && String(generation.audioSynthesisReceiptId) === String(matching._id))) continue;
    manifest.absent.push({ generationReceiptId: selected, phase: generation.phase, reason: 'no-synthesis-receipt' });
    if (generation.phase === 'completed') fail('QA_PRESERVE_COMPLETED_SYNTHESIS_MISSING', selected);
  }
  // A crash/CAS failure can leave a valid WAV on disk before any asset field is
  // saved. Scan only this fresh run's private root, bounded by the two TTS cap.
  let files = 0, entries = 0;
  async function scan(directory, relative = '') {
    const stat = await fs.lstat(directory); assert(stat.isDirectory() && !stat.isSymbolicLink(), 'QA_PRESERVE_SYMLINK');
    for (const name of await fs.readdir(directory)) {
      assert(++entries <= 64, 'QA_PRESERVE_SCAN_LIMIT');
      const filename = path.join(directory, name), child = relative ? relative + '/' + name : name;
      const info = await fs.lstat(filename); assert(!info.isSymbolicLink(), 'QA_PRESERVE_SYMLINK');
      if (info.isDirectory()) { assert(child.split('/').length <= 3, 'QA_PRESERVE_SCAN_SCOPE'); await scan(filename, child); continue; }
      assert(info.isFile() && ++files <= 2 && info.size >= 44 && info.size <= 10 * 1024 * 1024
        && new RegExp('^' + owner + '/(?:quiz|authoring-session)/[a-f0-9]{24}/[a-f0-9]{32}\\.wav$').test(child), 'QA_PRESERVE_SCAN_SCOPE');
      if (verifiedPaths.has(child)) continue;
      const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
      let bytes;
      try {
        const opened = await handle.stat(); assert(opened.isFile() && opened.size === info.size, 'QA_PRESERVE_ORPHAN_CHANGED');
        bytes = Buffer.alloc(opened.size); let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          assert(read.bytesRead > 0, 'QA_PRESERVE_ORPHAN_CHANGED'); offset += read.bytesRead;
        }
        assert((await handle.read(Buffer.alloc(1), 0, 1, bytes.length)).bytesRead === 0, 'QA_PRESERVE_ORPHAN_CHANGED');
      } finally { await handle.close(); }
      const record = await verifiedWrite(output, 'forensic-unverified-' + name, bytes);
      manifest.orphanWaves.push({ relativePath: child, verifiedOwnedReceipt: false, usableForPlaybackOrResume: false, ...record });
    }
  }
  try {
    await scan(audioRoot);
    if (!files && snapshot.synthesis.length) manifest.absent.push({ reason: 'no-private-wave-files-exist' });
  } catch (error) { if (error.code !== 'ENOENT') fail(error.code || 'QA_PRESERVE_SCAN_FAILED');
    else manifest.absent.push({ reason: 'private-audio-root-absent' }); }
  await verifiedWrite(output, 'paid-artifact-preservation.json', jsonBytes(manifest));
  return manifest;
}
