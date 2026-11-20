// New independent v2 probe. Default: source-only plan. Root alone executes it.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { H5P_CORE_SCRIPTS, H5P_CORE_STYLES } from '../routes/create/config/h5pRuntime.js';
import { createProcessTracker, portClosed } from '../e2e/support/audioNarrationProcessLifecycle.mjs';
import { sha, digest, boundFile, inspectPCM, inspectPackage, assertQualifiedV2, probePage,
  allowedRequest, rangeFor, pausedForward, installSocketBoundary, createCancellationScope,
  cancellableLifecycle, closeTrackedProcesses } from './support/audio-native-export-probe.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const self = 'scripts/h5p-audio-native-export-browser-probe.mjs';
const helper = 'scripts/support/audio-native-export-probe.mjs', testFile = 'scripts/tests/audio-native-export-probe.test.mjs';
const run = 'c71a71553ddc4c6da71d98c2166f4d55';
const evidenceRoot = `output/h5p-audio-native-live-acceptance/${run}`;
const qualificationPath = 'output/h5p-audio-native-live-acceptance/independent-actual-fifth-qualification-first.json';
const qualificationSHA = 'a2186db6defe9cfe04d1bb9b03e344f25066d64864efd1bf53196ccbf947f0e6';
const reportSHA = 'd68ddee6f552a32c78857b989afc79f2837eed66fdd36c9d0def2eb6b420d4c5';
const chromeBundle = '/Users/fanhaocheng/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app';
const browserExecutable = chromeBundle + '/Contents/MacOS/Google Chrome for Testing';
const browserFramework = chromeBundle + '/Contents/Frameworks/Google Chrome for Testing Framework.framework/Versions/149.0.7827.55/Google Chrome for Testing Framework';
const translationPath = 'node_modules/@lumieducation/h5p-server/build/assets/translations/client/en.json';
const outputBase = path.join(root, 'output/h5p-audio-native-export-browser');
const resources = Object.freeze({ providerCalls: 0, app: 0, authentication: 0, Mongo: 0, Qdrant: 0,
  listener: 'one owned 127.0.0.1:0', browser: 'one owned Chromium via pipe; no CDP TCP listener',
  maximumRequests: 200, workerDeadlineMs: 90000, parentDeadlineMs: 150000, retries: 0,
  temporaryParent: '/private/tmp', camera: false, microphone: false });
const args = process.argv.slice(2);
const value = key => { const index = args.indexOf(key); return index < 0 ? undefined : args[index + 1]; };
const write = (directory, name, data) => fs.writeFile(path.join(directory, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });

async function sources() {
  const files = new Set([self, helper, testFile, 'package-lock.json', translationPath, 'routes/create/config/h5pRuntime.js',
    'e2e/support/audioNarrationProcessLifecycle.mjs', 'e2e/support/workflowSocketBoundary.mjs']);
  async function walk(relative) {
    for (const item of await fs.readdir(path.join(root, relative), { withFileTypes: true })) {
      assert.ok(!item.isSymbolicLink(), 'SOURCE_SYMLINK');
      if (item.name.startsWith('.env')) continue;
      const name = relative + '/' + item.name;
      if (item.isDirectory()) await walk(name); else if (item.isFile()) files.add(name);
    }
  }
  for (const relative of ['routes/create/h5p-core', 'node_modules/playwright', 'node_modules/playwright-core', 'node_modules/adm-zip']) await walk(relative);
  const rows = [];
  for (const name of [...files].sort()) { const file = await boundFile(path.join(root, name)); rows.push({ path: name, bytes: file.bytes.length, sha256: sha(file.bytes) }); }
  return rows;
}
async function build() {
  const qualified = await boundFile(path.join(root, qualificationPath)); assert.equal(sha(qualified.bytes), qualificationSHA);
  const qualification = JSON.parse(qualified.bytes), reportFile = await boundFile(path.join(root, evidenceRoot, 'report.json'));
  assert.equal(sha(reportFile.bytes), reportSHA); const report = JSON.parse(reportFile.bytes);
  assertQualifiedV2(report, qualification, reportSHA); assert.equal(report.runId, run);
  const evidence = [qualified.binding];
  for (const binding of qualification.artifactBindings) {
    assert.equal(path.posix.dirname(binding.path), evidenceRoot, 'QUALIFIED_ARTIFACT_SCOPE');
    const file = await boundFile(path.join(root, binding.path));
    assert.equal(file.binding.sha256, binding.sha256); assert.equal(file.binding.bytes, binding.bytes); evidence.push(file.binding);
  }
  const detail = await boundFile(path.join(root, qualification.detailedIndependentAudit.path));
  assert.equal(detail.binding.sha256, qualification.detailedIndependentAudit.sha256); evidence.push(detail.binding);
  const wav = (await boundFile(path.join(root, evidenceRoot, 'native-audio.wav'))).bytes;
  const archive = inspectPackage((await boundFile(path.join(root, evidenceRoot, 'native-audio.h5p'))).bytes, wav);
  const pcm = inspectPCM(wav), narrationFile = await boundFile(path.join(root, evidenceRoot, 'native-reviewed-narration.json'));
  const narration = JSON.parse(narrationFile.bytes).questionData;
  const script = (await boundFile(path.join(root, evidenceRoot, 'native-narration.txt'))).bytes;
  assert.equal(narration.content.narrationText, script.toString('utf8')); assert.equal(sha(script), qualification.scriptSHA256);
  assert.equal(pcm.sha256, qualification.audioSHA256); assert.equal(pcm.bytes, qualification.audioBytes);
  assert.equal(pcm.durationSeconds, qualification.durationSeconds); assert.equal(archive.packageSHA256, qualification.packageSHA256);
  const sourceBindings = await sources(), core = new Map();
  for (const item of sourceBindings.filter(item => item.path.startsWith('routes/create/h5p-core/'))) {
    core.set('/core/' + item.path.slice('routes/create/h5p-core/'.length), (await boundFile(path.join(root, item.path))).bytes);
  }
  const tools = {};
  for (const [name, filename, maximum] of [['node', process.execPath, 150e6], ['browser', browserExecutable, 150e6], ['browserFramework', browserFramework, 350e6]]) {
    const file = await boundFile(filename, maximum); assert.ok((await fs.stat(filename)).mode & 0o111); tools[name] = file.binding;
  }
  const template = probePage({ origin: 'http://127.0.0.1:0', archive, narration,
    coreScripts: H5P_CORE_SCRIPTS, coreStyles: H5P_CORE_STYLES, translations: JSON.parse((await boundFile(path.join(root, translationPath))).bytes) });
  const plan = { version: 'audio-native-export-browser-probe-v1', sourceOnly: true, readyForReview: true, accepted: false,
    evidenceRunId: run, evidence, tools, sourceBindings, resources, audio: pcm,
    scriptSHA256: sha(script), packageSHA256: archive.packageSHA256, runtimeLibraries: archive.runtimeLibraries,
    templateSHA256: { html: sha(template.html), bootstrap: sha(template.bootstrap) },
    qualification: 'Browser decoding/native controls for the exact independently qualified new native H5P export. No app/authentication/DB/RAG/generation replay, provider dispatch, waveform transcription, acoustic quality or audio/text alignment claim.' };
  return { plan, archive, narration, wav, core };
}
async function verifyPlan(filename, expectedSHA) {
  assert.match(expectedSHA || '', /^[a-f0-9]{64}$/u); const bytes = (await boundFile(filename)).bytes;
  assert.equal(sha(bytes), expectedSHA, 'PLAN_SHA_CHANGED'); const current = await build();
  assert.deepEqual(JSON.parse(bytes), current.plan, 'PLAN_SOURCE_ARTIFACT_OR_TOOL_DRIFT'); return current;
}
const mime = name => ({ '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wav': 'audio/wav',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.html': 'text/html' })[path.extname(name)] || 'application/octet-stream';

async function worker() {
  const out = path.resolve(value('--worker')), id = path.basename(out);
  assert.equal(path.dirname(out), outputBase); assert.match(id, /^[a-f0-9]{32}$/u);
  const launch = JSON.parse((await boundFile(path.join(out, 'launch.json'))).bytes);
  assert.equal(launch.parentPID, process.ppid); assert.equal(launch.runId, id);
  const temporary = launch.temporary; assert.equal(await fs.realpath(temporary), temporary);
  assert.ok(temporary.startsWith('/private/tmp/create-audio-native-export-' + id + '-'));
  assert.equal(await fs.readFile(path.join(temporary, '.owned-native-export'), 'utf8'), id);
  const current = await verifyPlan(launch.planFile, launch.planSHA256), sockets = new Set(), denied = [], errors = [], events = [];
  let browser, context, server, guard, port, deadline, failure;
  const scope = createCancellationScope();
  const cleanup = { contextClosed: false, browserClosed: false, listenerClosed: false, socketRestored: false };
  const result = { version: 'audio-native-export-browser-worker-v1', runId: id, success: false, externalProviderRequests: 0 };
  await cancellableLifecycle({ scope, task: async () => { try {
    deadline = setTimeout(() => scope.cancel(new Error('PROBE_DEADLINE')), resources.workerDeadlineMs);
    const assets = new Map(current.core);
    for (const [name, bytes] of current.archive.assets) assets.set('/package/' + name, bytes);
    assets.set('/favicon.ico', Buffer.alloc(0)); assets.set('/probe.css', Buffer.from('body{font:18px/1.5 system-ui;margin:30px auto;max-width:1000px;padding:0 25px}#script{white-space:pre-wrap}.h5p-content{margin:25px 0}'));
    let origin; const requests = [];
    scope.check(); server = http.createServer((req, res) => {
      const url = new URL(req.url, origin);
      if (requests.length >= resources.maximumRequests || !allowedRequest(url.href, origin, assets, req.method)) {
        denied.push('HTTP_PATH_OR_METHOD'); res.writeHead(403).end(); return;
      }
      requests.push({ method: req.method, path: url.pathname, range: req.headers.range || null });
      const bytes = assets.get(url.pathname);
      try {
        const range = rangeFor(req.headers.range, bytes.length);
        res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', url.pathname === '/' ? 'text/html' : mime(url.pathname));
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
        res.setHeader('Permissions-Policy', 'camera=(), microphone=()'); res.setHeader('X-Content-Type-Options', 'nosniff');
        if (!bytes.length) { res.writeHead(204).end(); return; }
        res.setHeader('Content-Length', range.end - range.start + 1); res.setHeader('Accept-Ranges', 'bytes');
        if (range.status === 206) res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${bytes.length}`);
        res.writeHead(range.status).end(bytes.subarray(range.start, range.end + 1));
      } catch { denied.push('HTTP_RANGE'); res.writeHead(416).end(); }
    });
    server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
    await scope.allocate(async () => {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); return server;
    }, late => new Promise(resolve => late.close(resolve))); scope.check();
    port = server.address().port; origin = `http://127.0.0.1:${port}`; await write(out, 'listener.json', { port, host: '127.0.0.1' });
    const pageFiles = probePage({ origin, archive: current.archive, narration: current.narration, coreScripts: H5P_CORE_SCRIPTS,
      coreStyles: H5P_CORE_STYLES, translations: JSON.parse((await boundFile(path.join(root, translationPath))).bytes) });
    assets.set('/', pageFiles.html); assets.set('/bootstrap.js', pageFiles.bootstrap);
    scope.check(); guard = installSocketBoundary(port); scope.check();
    const { chromium } = await scope.checked(() => import('playwright'));
    const steps = async () => {
      browser = await scope.allocate(() => chromium.launch({ executablePath: current.plan.tools.browser.path, headless: true,
        env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: temporary, TMPDIR: temporary },
        args: ['--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--no-first-run', '--disable-sync', '--disable-audio-input'] }), late => late.close()); scope.check();
      context = await scope.allocate(() => browser.newContext({ viewport: { width: 1280, height: 850 }, serviceWorkers: 'block', permissions: [] }), late => late.close()); scope.check();
      await context.route('**/*', async route => {
        if (!allowedRequest(route.request().url(), origin, assets, route.request().method())) { denied.push('BROWSER_DESTINATION'); return route.abort(); }
        return route.continue();
      });
      const page = await scope.allocate(() => context.newPage(), late => late.close()); scope.check(); page.on('pageerror', error => errors.push(error.name));
      await page.goto(origin + '/', { waitUntil: 'networkidle', timeout: 30000 });
      scope.check();
      await page.waitForFunction(() => window.H5P?.instances?.length === 1 && document.querySelector('audio.h5p-audio')?.readyState >= 2);
      assert.equal(await page.locator('#script').textContent(), current.narration.content.narrationText);
      const audio = page.locator('audio.h5p-audio'); assert.equal(await audio.count(), 1); assert.ok(await audio.isVisible());
      const initial = await audio.evaluate(element => ({ duration: element.duration, paused: element.paused, controls: element.controls,
        autoplay: element.autoplay, src: element.currentSrc, nativePlay: /\[native code\]/.test(String(HTMLMediaElement.prototype.play)),
        nativeTime: /\[native code\]/.test(String(Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime').set)),
        ownPlay: Object.hasOwn(element, 'play'), ownTime: Object.hasOwn(element, 'currentTime'), library: H5P.instances[0].libraryInfo.versionedName }));
      assert.ok(initial.nativePlay && initial.nativeTime && !initial.ownPlay && !initial.ownTime && initial.paused && initial.controls && !initial.autoplay);
      assert.equal(initial.library, 'H5P.Audio 1.5'); assert.ok(Math.abs(initial.duration - current.plan.audio.durationSeconds) < 0.05);
      assert.equal(initial.src, origin + current.archive.audioPath);
      const response = await fetch(initial.src, { redirect: 'error', signal: AbortSignal.timeout(10000) }); assert.equal(response.status, 200);
      assert.equal(sha(Buffer.from(await response.arrayBuffer())), current.plan.audio.sha256);
      await audio.evaluate(element => { window.__audioProbeEvents = []; for (const name of ['playing', 'pause', 'seeking', 'seeked', 'keydown']) element.addEventListener(name,
        event => window.__audioProbeEvents.push({ kind: event.type, trusted: event.isTrusted, key: event.key, time: element.currentTime })); });
      const state = () => scope.checked(() => audio.evaluate(element => ({ duration: element.duration, currentTime: element.currentTime, paused: element.paused })));
      const playing = () => scope.checked(() => page.waitForFunction(() => { const a = document.querySelector('audio.h5p-audio'); return !a.paused && a.currentTime > 0.2; }));
      const paused = () => scope.checked(() => page.waitForFunction(() => document.querySelector('audio.h5p-audio').paused));
      const press = key => scope.checked(() => audio.press(key));
      await press('Space'); await playing(); await press('Space'); await paused(); const before = await state();
      await press('ArrowRight'); await scope.checked(() => page.waitForFunction(before => { const a = document.querySelector('audio.h5p-audio'); return a.paused && a.currentTime > before.currentTime && a.duration === before.duration; }, before));
      const after = await state(); assert.ok(pausedForward(before, after));
      await press('Home'); await scope.checked(() => page.waitForFunction(() => document.querySelector('audio.h5p-audio').currentTime < 0.2));
      const homeState = await state(); assert.ok(homeState.paused && homeState.currentTime < 0.2);
      await press('Space'); await playing(); await press('Space'); await paused();
      events.push(...await page.evaluate(() => window.__audioProbeEvents));
      for (const key of [' ', 'ArrowRight', 'Home']) assert.ok(events.some(event => event.kind === 'keydown' && event.trusted && event.key === key));
      assert.ok(events.filter(event => event.kind === 'playing' && event.trusted).length >= 2);
      assert.equal(await page.locator('.h5p-placeholder').count(), 0); assert.deepEqual(errors, []); assert.deepEqual(denied, []);
      scope.check(); await page.screenshot({ path: path.join(out, 'native-export-playback.png'), fullPage: true }); scope.check();
      result.playback = { initial, pausedSeek: { before, after, deltaSeconds: after.currentTime - before.currentTime }, home: homeState, replay: true,
        byteSHA256: current.plan.audio.sha256, browserVersion: browser.version(), trustedEvents: events, requests };
      result.executedBrowser = current.plan.tools.browser;
    };
    // No race abandons steps: pending allocations settle (and close if late)
    // before cleanup can close the listener or restore the socket boundary.
    await steps(); scope.check();
    assert.deepEqual((await scope.checked(build)).plan, current.plan, 'POST_RUN_SOURCE_ARTIFACT_DRIFT'); result.success = true;
  } catch (error) { failure = { code: String(error.code || error.message || 'PROBE_FAILED').slice(0, 300) }; result.failure = failure; }
  }, cleanup: async () => {
    clearTimeout(deadline);
    try { if (context) await context.close(); cleanup.contextClosed = true; } catch { cleanup.contextClosed = false; }
    try { if (browser) await browser.close(); cleanup.browserClosed = true; } catch { cleanup.browserClosed = false; }
    if (server) {
      if (!server.listening) cleanup.listenerClosed = true;
      else await new Promise(resolve => { server.close(() => { cleanup.listenerClosed = true; resolve(); }); for (const socket of sockets) socket.destroy(); });
    }
    try { if (guard) { guard.restore(); cleanup.socketRestored = true; result.socketBoundary = guard.proof(); } } catch { cleanup.socketRestored = false; }
    result.cleanup = cleanup; result.denied = denied; result.pageErrors = errors; result.cancellation = scope.proof();
    result.success &&= Object.values(cleanup).every(Boolean) && denied.length === 0 && errors.length === 0
      && result.socketBoundary?.denied === 0 && result.socketBoundary.admitted > 0;
    await write(out, 'worker-report.json', result);
  } });
  if (!result.success) process.exitCode = 1;
}

async function execute() {
  assert.equal(process.versions.node.split('.')[0], '22');
  const planFile = path.resolve(value('--plan')), planSHA256 = value('--plan-sha256');
  const scope = createCancellationScope(), id = randomUUID().replaceAll('-', '');
  let out, temporary, child, tracker, timer, deadline, scanning, trackingFailed = false, closed = false;
  let stdout = '', stderr = '', outcome = { error: 'NOT_STARTED' }, exit, report;
  const scan = () => scanning ||= tracker.scan().catch(() => { trackingFailed = true; return []; }).finally(() => { scanning = null; });
  try {
    await cancellableLifecycle({ scope, task: async () => {
      await scope.checked(() => verifyPlan(planFile, planSHA256));
      out = path.join(outputBase, id); await scope.checked(() => fs.mkdir(outputBase, { recursive: true, mode: 0o700 }));
      assert.equal(await fs.realpath(outputBase), outputBase); scope.check(); await fs.mkdir(out, { mode: 0o700 }); scope.check();
      temporary = await scope.allocate(() => fs.mkdtemp('/private/tmp/create-audio-native-export-' + id + '-'), late => fs.rmdir(late)); scope.check();
      await scope.checked(() => fs.writeFile(path.join(temporary, '.owned-native-export'), id, { flag: 'wx', mode: 0o600 }));
      await scope.checked(() => write(out, 'launch.json', { runId: id, parentPID: process.pid, temporary, planFile, planSHA256 }));
      scope.check(); child = spawn(process.execPath, [path.join(root, self), '--worker', out], { cwd: root, detached: true,
        env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: temporary, TMPDIR: temporary }, stdio: ['ignore', 'pipe', 'pipe'] });
      outcome = {};
      // Observe close/error and drain both pipes immediately, before ANY await.
      exit = new Promise(resolve => {
        child.once('error', error => { outcome = { error: error.code }; });
        child.once('close', (code, signal) => { closed = true; outcome = { ...outcome, code, signal }; resolve(outcome); });
      });
      child.stdout.on('data', bytes => { stdout = (stdout + bytes.toString()).slice(-64000); });
      child.stderr.on('data', bytes => { stderr = (stderr + bytes.toString()).slice(-64000); });
      tracker = createProcessTracker({ rootPID: child.pid }); timer = setInterval(scan, 100);
      deadline = setTimeout(() => scope.cancel(new Error('PARENT_DEADLINE')), resources.parentDeadlineMs);
      await scan(); scope.check();
      await Promise.race([exit, scope.cancellation.then(error => { throw error; })]); scope.check();
    }, cleanup: async failure => {
      clearTimeout(deadline);
      let teardown = { remainingOwnedProcesses: null, stdioClosed: closed, signalsSent: [], errors: [] };
      try {
        if (tracker) teardown = await closeTrackedProcesses({ tracker, closed: () => closed, waitForClose: exit });
        else if (child && !closed) { try { child.kill('SIGTERM'); } catch { /* No positive identity proof: retain. */ } }
      } finally { clearInterval(timer); if (scanning) await scanning; }
      let listener, workerReport;
      if (out) {
        await fs.writeFile(path.join(out, 'child-stdout.log'), stdout, { flag: 'wx', mode: 0o600 });
        await fs.writeFile(path.join(out, 'child-stderr.log'), stderr, { flag: 'wx', mode: 0o600 });
        try { listener = JSON.parse(await fs.readFile(path.join(out, 'listener.json'))); } catch { /* Unknown port is not closure proof. */ }
        try { workerReport = JSON.parse(await fs.readFile(path.join(out, 'worker-report.json'))); } catch { /* Preserve failure. */ }
      }
      const portIsClosed = listener ? await portClosed(listener.port, listener.host) : false;
      const processProof = { rootObserved: tracker?.rootSeen || false, trackingFailed, stdioClosed: closed,
        observedProcesses: tracker?.knownCount || 0, ...teardown, outcome, port: listener, portClosed: portIsClosed };
      const safe = processProof.rootObserved && processProof.observedProcesses >= 2 && !trackingFailed && closed
        && teardown.errors.length === 0 && teardown.remainingOwnedProcesses?.length === 0 && portIsClosed;
      let temporaryRemoved = false;
      if (safe && temporary) {
        assert.equal(await fs.realpath(temporary), temporary);
        assert.equal(await fs.readFile(path.join(temporary, '.owned-native-export'), 'utf8'), id);
        await fs.rm(temporary, { recursive: true }); temporaryRemoved = true;
      }
      report = { version: 'audio-native-export-browser-probe-result-v1', runId: id, planSHA256, externalProviderRequests: 0,
        success: !failure && outcome.code === 0 && workerReport?.success === true && safe && temporaryRemoved,
        parentFailure: failure ? String(failure.code || failure.message).slice(0, 300) : null, processProof,
        temporaryRemoved, retainedTemporary: temporaryRemoved ? null : temporary, worker: workerReport,
        qualification: 'Exact qualified native export browser controls only; no app/DB/provider or acoustic/word-alignment claim.' };
      if (out) await write(out, 'report.json', report);
    } });
  } catch (error) {
    if (!report) process.stderr.write(JSON.stringify({ failure: String(error.code || error.message).slice(0, 300), cleanupAcceptanceUnconfirmed: true }) + '\n');
    process.exitCode = 1;
  }
  if (out) process.stdout.write(JSON.stringify({ report: path.join(out, 'report.json'), success: report?.success === true }) + '\n');
  if (!report?.success) process.exitCode = 1;
}

if (args.includes('--worker')) {
  assert.deepEqual(args, ['--worker', value('--worker')]); await worker();
} else if (args.includes('--execute')) {
  assert.deepEqual(args, ['--execute', '--plan', value('--plan'), '--plan-sha256', value('--plan-sha256')]); await execute();
} else {
  assert.deepEqual(args, ['--plan-out', value('--plan-out')]); assert.ok(value('--plan-out'));
  const current = await build(), filename = path.resolve(value('--plan-out')); await fs.mkdir(path.dirname(filename), { recursive: true });
  await fs.writeFile(filename, JSON.stringify(current.plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ sourceOnly: true, readyForReview: true, plan: filename, sha256: sha(await fs.readFile(filename)), sources: current.plan.sourceBindings.length }) + '\n');
}
