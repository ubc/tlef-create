// New v2 artifact qualification for a zero-provider browser probe. No app imports.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { workflowSocketTarget } from '../../e2e/support/workflowSocketBoundary.mjs';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const digest = value => sha(JSON.stringify(canonical(value)));
export function createCancellationScope() {
  let cancelled = false, reason, notify, quarantinedDisposals = 0;
  const pending = new Set(), cancellation = new Promise(resolve => { notify = resolve; });
  const check = () => { if (cancelled) throw reason; };
  const disposeLate = async (handle, close) => {
    try { await close(handle); }
    catch {
      // An unconfirmed late close must never release the network boundary or
      // claim cleanup. The supervising parent will terminate this process.
      quarantinedDisposals++; await new Promise(() => {});
    }
  };
  return {
    cancellation, check,
    cancel(error = new Error('PROBE_CANCELLED')) {
      if (!cancelled) { cancelled = true; reason = error; notify(error); }
    },
    async checked(action) { check(); const value = await action(); check(); return value; },
    async allocate(action, close) {
      check();
      const operation = Promise.resolve().then(async () => {
        check(); const handle = await action();
        if (cancelled) { await disposeLate(handle, close); throw reason; }
        return handle;
      });
      pending.add(operation);
      try { return await operation; } finally { pending.delete(operation); }
    },
    async settle() { while (pending.size) await Promise.allSettled([...pending]); },
    proof: () => ({ cancelled, reason: reason?.message || null, pendingAllocations: pending.size, quarantinedDisposals })
  };
}
export async function cancellableLifecycle({ task, cleanup, scope = createCancellationScope(), signals = process }) {
  const handlers = Object.fromEntries(['SIGINT', 'SIGTERM'].map(signal => [signal, () => scope.cancel(new Error('PROBE_' + signal))]));
  for (const [signal, handler] of Object.entries(handlers)) signals.on(signal, handler);
  let failure;
  try { return await task(scope); }
  catch (error) { failure = error; throw error; }
  finally {
    scope.cancel(failure || new Error('PROBE_FINISHED'));
    // In particular, await late launch/context/page disposal before cleanup.
    await scope.settle();
    try { await cleanup(failure); }
    finally { for (const [signal, handler] of Object.entries(handlers)) signals.off(signal, handler); }
  }
}
export async function closeTrackedProcesses({ tracker, closed, waitForClose, delay = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const errors = [], sent = [];
  const scan = async () => { try { return await tracker.scan(); } catch { errors.push('PROCESS_SCAN'); return null; } };
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const rows = await scan();
    if (rows?.length === 0 && closed()) break;
    try { await tracker.signalAll(signal); sent.push(signal); } catch { errors.push(signal); }
    await Promise.race([waitForClose.catch(() => {}), delay(3000)]);
    // The worker may have closed stdio while a browser descendant still exits.
    if ((await scan())?.length) await delay(200);
  }
  const remaining = await scan();
  return { remainingOwnedProcesses: remaining, stdioClosed: closed(), signalsSent: sent, errors };
}
export function safeAssetPath(value) {
  return typeof value === 'string' && value.length < 300 && /^[A-Za-z0-9_./-]+$/u.test(value)
    && !value.startsWith('/') && value.split('/').every(part => part && part !== '.' && part !== '..');
}
export async function boundFile(filename, maximum = 50 * 1024 * 1024) {
  const absolute = path.resolve(filename), stat = await fs.lstat(absolute);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size <= maximum, 'FILE_BOUNDARY');
  assert.equal(await fs.realpath(absolute), absolute, 'FILE_SYMLINK');
  const bytes = await fs.readFile(absolute);
  return { bytes, binding: { path: absolute, bytes: bytes.length, sha256: sha(bytes) } };
}
export function inspectPCM(bytes) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length >= 44 && bytes.toString('ascii', 0, 4) === 'RIFF'
    && bytes.toString('ascii', 8, 12) === 'WAVE' && bytes.readUInt32LE(4) + 8 === bytes.length, 'WAV_CONTAINER');
  let fmt, data, offset = 12;
  while (offset + 8 <= bytes.length) {
    const size = bytes.readUInt32LE(offset + 4), end = offset + 8 + size;
    assert.ok(end <= bytes.length, 'WAV_CHUNK_BOUNDARY');
    const kind = bytes.toString('ascii', offset, offset + 4);
    if (kind === 'fmt ') { assert.ok(!fmt && size >= 16); fmt = bytes.subarray(offset + 8, end); }
    if (kind === 'data') { assert.ok(!data && size > 0); data = bytes.subarray(offset + 8, end); }
    offset = end + size % 2;
  }
  assert.ok(fmt && data && offset === bytes.length && fmt.readUInt16LE(0) === 1
    && fmt.readUInt16LE(2) === 1 && fmt.readUInt32LE(4) === 24000 && fmt.readUInt16LE(14) === 16
    && fmt.readUInt16LE(12) === 2 && fmt.readUInt32LE(8) === 48000 && data.length % 2 === 0, 'WAV_PCM_RECIPE');
  return { sha256: sha(bytes), bytes: bytes.length, channels: 1, sampleRate: 24000, bitsPerSample: 16,
    frames: data.length / 2, durationSeconds: data.length / 48000 };
}
export function inspectPackage(bytes, wav) {
  const zip = new AdmZip(bytes), assets = new Map(); let size = 0;
  assert.ok(zip.getEntries().length <= 1000, 'ZIP_ENTRY_CAP');
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    assert.ok(safeAssetPath(entry.entryName) && !assets.has(entry.entryName), 'ZIP_PATH');
    assert.notEqual((entry.header.attr >>> 16) & 0o170000, 0o120000, 'ZIP_SYMLINK');
    assert.ok(entry.header.size <= 30 * 1024 * 1024, 'ZIP_FILE_CAP');
    const data = entry.getData(); size += data.length; assert.ok(size <= 80 * 1024 * 1024, 'ZIP_TOTAL_CAP');
    assets.set(entry.entryName, data);
  }
  const metadata = JSON.parse(assets.get('h5p.json')), parameters = JSON.parse(assets.get('content/content.json'));
  assert.equal(metadata.mainLibrary, 'H5P.Audio');
  assert.equal(parameters.playerMode, 'full'); assert.equal(parameters.controls, true); assert.equal(parameters.autoplay, false);
  assert.equal(parameters.files.length, 1); assert.equal(parameters.files[0].mime, 'audio/wav');
  assert.ok(safeAssetPath(parameters.files[0].path));
  assert.ok(assets.get('content/' + parameters.files[0].path)?.equals(wav), 'PACKAGE_WAV_CHANGED');
  const audio = JSON.parse(assets.get('H5P.Audio-1.5/library.json'));
  assert.equal(audio.machineName, 'H5P.Audio'); assert.equal(audio.patchVersion, 28);
  const scripts = [], styles = [], seen = new Set();
  const visit = dependency => {
    const name = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    assert.ok(!name.startsWith('H5PEditor.'), 'EDITOR_RUNTIME');
    if (seen.has(name)) return; seen.add(name);
    const descriptor = JSON.parse(assets.get(name + '/library.json'));
    for (const child of descriptor.preloadedDependencies || []) visit(child);
    for (const [key, output] of [['preloadedJs', scripts], ['preloadedCss', styles]]) for (const file of descriptor[key] || []) {
      const asset = name + '/' + file.path; assert.ok(safeAssetPath(asset) && assets.has(asset), 'MISSING_RUNTIME_ASSET'); output.push('/package/' + asset);
    }
  };
  visit({ machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 });
  return { assets, metadata, parameters, scripts, styles, audioPath: '/package/content/' + parameters.files[0].path,
    packageSHA256: sha(bytes), runtimeLibraries: [...seen] };
}
export function assertQualifiedV2(report, qualification, expectedReportSHA256) {
  assert.equal(report.version, 'audio-native-live-material-acceptance-v2'); assert.equal(report.success, true);
  assert.equal(report.nativeOnly, true); assert.equal(report.syntheticOnly, true); assert.ok(!report.firstFailure);
  assert.equal(report.calls.tts, 1); assert.equal(report.calls.nativeTts, 1); assert.equal(report.calls.normal, 0); assert.equal(report.calls.lo, 0);
  assert.ok(report.calls.native <= 8 && report.calls.embeddings <= 16);
  assert.ok(report.cleanup.workersDrained && report.cleanup.loopbackClosed && report.cleanup.ownDatabaseDropped
    && report.cleanup.ownCollectionDropped && report.cleanup.ownTemporaryRemoved && report.cleanup.artifactPreservation.complete);
  assert.equal(qualification.version, 'native-audio-fifth-provider-qualification-v1');
  assert.equal(qualification.actualRunId, report.runId);
  assert.equal(qualification.decision, 'CLEAR_REAL_PROVIDER_NATIVE_HTTP_SCOPE');
  assert.equal(qualification.actualReport.sha256, expectedReportSHA256);
  assert.equal(qualification.realNativeProviderAccepted, true); assert.equal(qualification.readyForNativePlaybackProbe, true);
  assert.equal(qualification.noBrowserClaim, true); assert.equal(qualification.wholeAudioWorkflowAccepted, false);
  assert.deepEqual(qualification.blockingFindings, []);
}
const htmlText = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function probePage({ origin, archive, narration, coreScripts, coreStyles, translations }) {
  const integration = { baseUrl: origin, url: origin, siteUrl: origin, libraryUrl: origin + '/package',
    postUserStatistics: false, saveFreq: false, fullscreenDisabled: true, loadedJs: [], loadedCss: [],
    l10n: { H5P: translations }, contents: { 'cid-1': { library: 'H5P.Audio 1.5',
      jsonContent: JSON.stringify(archive.parameters), metadata: { title: 'Qualified native Audio export' },
      contentUrl: origin + '/package/content', contentUserData: { 0: { state: '{}' } },
      displayOptions: { frame: false, export: false, embed: false, icon: false, copyright: false, copy: false } } } };
  const bootstrap = Buffer.from('window.H5PIntegration=' + JSON.stringify(integration) + ';\n');
  const html = Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Qualified native Audio export</title>'
    + [...coreStyles.map(file => '/core/' + file), ...archive.styles].map(file => '<link rel="stylesheet" href="' + file + '">').join('')
    + '<link rel="stylesheet" href="/probe.css"><script src="/bootstrap.js"></script>'
    + [...coreScripts.map(file => '/core/' + file), ...archive.scripts].map(file => '<script src="' + file + '"></script>').join('')
    + '</head><body><main><h1>Actual qualified native Audio export</h1><p>Local browser playback only; no new generation or provider calls.</p><h2>'
    + htmlText(narration.questionText) + '</h2><p id="script">' + htmlText(narration.content.narrationText)
    + '</p><div class="h5p-content" data-content-id="1"></div><h2>Activity notes</h2><p>'
    + htmlText(narration.explanation) + '</p></main></body></html>');
  return { html, bootstrap };
}
export function rangeFor(header, length) {
  if (header === undefined) return { status: 200, start: 0, end: length - 1 };
  const match = /^bytes=(\d+)-(\d*)$/u.exec(header); assert.ok(match, 'SINGLE_RANGE_REQUIRED');
  const start = Number(match[1]), end = match[2] ? Number(match[2]) : length - 1;
  assert.ok(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && end < length, 'RANGE_BOUNDARY');
  return { status: 206, start, end };
}
export function allowedRequest(url, origin, paths, method = 'GET') {
  try { const parsed = new URL(url); return method === 'GET' && parsed.origin === origin && !parsed.username && !parsed.password
    && (!parsed.search || parsed.search === '?v=4.5.0' && parsed.pathname.startsWith('/package/FontAwesome-4.5/'))
    && !parsed.hash && paths.has(parsed.pathname); }
  catch { return false; }
}
export function pausedForward(before, after) {
  return before?.paused === true && after?.paused === true && Number.isFinite(before.currentTime) && Number.isFinite(after.currentTime)
    && Number.isFinite(before.duration) && before.duration > 0 && after.duration === before.duration
    && after.currentTime > before.currentTime && after.currentTime <= before.duration;
}
export function installSocketBoundary(port) {
  assert.ok(Number.isInteger(port) && port > 1024 && port <= 65535);
  const original = net.Socket.prototype.connect; let admitted = 0, denied = 0, restored = false;
  const guarded = function (...args) {
    const target = workflowSocketTarget(args);
    if (!target || target.host !== '127.0.0.1' || target.port !== port) { denied++; throw new Error('AUDIO_PROBE_SOCKET_DENIED'); }
    admitted++; return Reflect.apply(original, this, args);
  };
  net.Socket.prototype.connect = guarded;
  return { proof: () => ({ allowedPort: port, admitted, denied, restored }), restore() {
    assert.equal(net.Socket.prototype.connect, guarded); net.Socket.prototype.connect = original; restored = true;
  } };
}
