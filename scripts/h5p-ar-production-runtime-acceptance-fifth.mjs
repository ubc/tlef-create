// FIFTH QA-only revision waits for native ARIA on the exact originally selected node.
// All original FIRST/SECOND/THIRD/FOURTH drivers and actual failures remain unchanged.
// New production-path acceptance. Default is source-only preparation; only the
// explicit, hash-bound --execute branch imports production or browser modules.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { closeOwnedVirtualTourPlayback } from './support/ar-runtime-cleanup.mjs';
import { createARRuntimeCancellation } from './support/ar-runtime-cancellation.mjs';
import { installARRuntimeObserver } from './support/ar-runtime-observer.mjs';
export { assertARRuntimeActive } from './support/ar-runtime-cancellation.mjs';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUTPUT = 'output/h5p-ar-production-runtime-preparation';
export const OFFICIAL_FIXTURE = 'output/h5p-ar-preparation/native-foundation-candidate-second-fc48ee3c14454226819ad892ff68b81f';
const own = path.relative(ROOT, fileURLToPath(import.meta.url));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const TOOLS = { node: '/Users/fanhaocheng/.nvm/versions/node/v22.22.3/bin/node', chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ffmpeg: '/usr/local/bin/ffmpeg' };
export const LIMITS = { deadlineMs: 600000, maximumRequests: 2000, maximumBodyBytes: 1024, maximumY4MBytes: 100 * 1024 * 1024, markerWaitMs: 90000 };
export function parseARRuntimeArguments(args) {
  const result = { execute: false, plan: null, planSHA: null, writePlan: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--execute' && !result.execute) result.execute = true;
    else if (args[i] === '--plan' && !result.plan && args[i + 1]) result.plan = args[++i];
    else if (args[i] === '--plan-sha256' && !result.planSHA && /^[a-f0-9]{64}$/u.test(args[i + 1] || '')) result.planSHA = args[++i];
    else if (args[i] === '--write-plan' && !result.writePlan && args[i + 1]) result.writePlan = args[++i];
    else throw new Error('UNKNOWN_OR_DUPLICATE_AR_RUNTIME_ARGUMENT');
  }
  assert.ok(result.execute ? result.plan && result.planSHA && !result.writePlan : !result.plan && !result.planSHA);
  return result;
}
export async function readBound(relative) {
  assert.ok(relative && !path.isAbsolute(relative) && !relative.split('/').some(part => !part || part === '.' || part === '..' || part === '.env' || part.startsWith('.env.')));
  const absolute = path.join(ROOT, relative); assert.equal(await fs.realpath(absolute), absolute); assert.ok((await fs.lstat(absolute)).isFile()); return fs.readFile(absolute);
}
async function filesUnder(relative) {
  const files = [];
  for (const entry of await fs.readdir(path.join(ROOT, relative), { withFileTypes: true })) {
    assert.equal(entry.isSymbolicLink(), false);
    if (entry.isDirectory()) files.push(...await filesUnder(relative + '/' + entry.name));
    else if (entry.isFile()) files.push(relative + '/' + entry.name);
  }
  return files;
}
async function libraryClosure() {
  const queue = ['H5P.ARScavenger-1.4', 'H5P.AdvancedText-1.1', 'H5P.SingleChoiceSet-1.11', 'H5P.Link-1.3'], result = new Map();
  while (queue.length) {
    const name = queue.shift(); if (result.has(name)) continue;
    const descriptor = JSON.parse(await readBound('routes/create/h5p-libs/' + name + '/library.json'));
    assert.equal(name, `${descriptor.machineName}-${descriptor.majorVersion}.${descriptor.minorVersion}`); result.set(name, descriptor);
    for (const dep of [...descriptor.preloadedDependencies || [], ...descriptor.editorDependencies || []]) queue.push(`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`);
  }
  assert.equal(result.get('H5P.ARScavenger-1.4').patchVersion, 1);
  return result;
}
export function assertOfficialMarkers(generated) {
  assert.ok(generated && Array.isArray(generated.markers)); assert.equal(generated.markers.length, 4);
  assert.deepEqual(generated.markers.map(value => value.index), [0, 1, 2, 3]);
  for (const marker of generated.markers) {
    for (const key of ['original', 'bordered']) { assert.match(marker[key], /^data:image\/png;base64,[A-Za-z0-9+/=]+$/u); assert.ok(Buffer.from(marker[key].split(',')[1], 'base64').length > 100); }
    const values = marker.pattern.trim().split(/\s+/u); assert.equal(values.length, 3072); assert.ok(values.every(value => /^\d{1,3}$/u.test(value) && Number(value) <= 255));
  }
  assert.match(generated.blank, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/u);
  return generated;
}
export function rootAnswered(statement, identity, score) {
  const extensions = statement?.object?.definition?.extensions, activities = statement?.context?.contextActivities;
  return identity?.library === 'H5P.ARScavenger 1.4' && statement?.verb?.id === 'http://adlnet.gov/expapi/verbs/answered'
    && statement.object?.id === identity.activityId
    && extensions?.['http://h5p.org/x-api/h5p-local-content-id'] === identity.contentId
    && extensions?.['http://h5p.org/x-api/h5p-subContentId'] === identity.subContentId
    && Array.isArray(activities?.category) && activities.category.length === 1
    && activities.category[0]?.id === 'http://h5p.org/libraries/H5P.ARScavenger-1.4' && !Object.hasOwn(activities || {}, 'parent')
    && Number.isFinite(statement.result?.score?.raw) && Number.isFinite(statement.result?.score?.max)
    && statement.result.score.raw === score && statement.result.score.max === 2;
}
export function assertAggregate(bytes) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= LIMITS.maximumBodyBytes);
  const value = JSON.parse(bytes); assert.deepEqual(Object.keys(value).sort(), ['maxScore', 'score']);
  assert.ok(Number.isSafeInteger(value.score) && [1, 2].includes(value.score)); assert.equal(value.maxScore, 2); return value;
}
export function arQAMixedShellCSP(base, profile) {
  let value = base;
  if (profile.camera === true) value = value.replace('sandbox allow-scripts;', 'sandbox allow-scripts allow-same-origin;');
  if (profile.camera === true && profile.popups === true) value = value.replace(/^(sandbox [^;]+);/u, '$1 allow-popups allow-popups-to-escape-sandbox;');
  return value;
}
export function assertNativeFakeCamera(observed, cameraPath) {
  assert.ok(Array.isArray(observed) && observed.length > 0);
  const tracks = observed.flatMap(video => video.tracks || []); assert.ok(tracks.length > 0);
  assert.ok(tracks.every(track => track.label === cameraPath && track.state === 'live'));
  assert.ok(observed.some(video => video.width === 320 && video.height === 240 && video.ready >= 2 && video.time >= 0));
}
export function arOwnedSocketTarget(args) {
  const normalized = Array.isArray(args[0]) ? args[0] : args, first = normalized[0];
  const options = first && typeof first === 'object' && !Array.isArray(first) ? first
    : typeof first === 'number' || typeof first === 'string' && /^\d+$/u.test(first) ? { port: first, host: typeof normalized[1] === 'string' ? normalized[1] : 'localhost' } : null;
  if (!options || options.path !== undefined && options.path !== null) return null;
  const port = typeof options.port === 'string' && !/^\d+$/u.test(options.port) ? NaN : Number(options.port);
  const host = String(options.host || 'localhost').replace(/^\[([^\]]+)\]$/u, '$1');
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !['127.0.0.1', 'localhost', '::1'].includes(host)) return null;
  return { host, port, key: `${host}:${port}` };
}
export async function makeARRuntimePlan() {
  const files = new Set([own, 'scripts/tests/h5p-ar-production-runtime-acceptance-fifth.test.mjs', 'scripts/support/ar-runtime-fixture.mjs',
    'scripts/support/ar-runtime-offline-transport.mjs', 'scripts/support/ar-runtime-cleanup.mjs', 'package.json', 'package-lock.json',
    OFFICIAL_FIXTURE + '/generated-official-markers.json', OFFICIAL_FIXTURE + '/synthetic-fixture.json',
    'output/h5p-ar-preparation/ar-link-popup-handoff-first.json', 'routes/create/controllers/h5pPreviewController.js',
    'routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json',
    'node_modules/playwright/package.json', 'node_modules/playwright-core/package.json', 'node_modules/playwright-core/lib/coreBundle.js', 'node_modules/playwright-core/lib/utilsBundle.js']);
  const queue = [own, 'scripts/support/ar-runtime-fixture.mjs', 'routes/create/services/h5pExportService.js',
    'routes/create/services/h5pNativePreviewService.js', 'routes/create/services/arScavengerPreviewAssets.js',
    'routes/create/services/arScavengerPreviewPolicy.js', 'routes/create/services/arScavengerScoringPolicy.js',
    'routes/create/utils/ownedMediaResponse.js', 'routes/create/middleware/h5pAssetHeaders.js'];
  const seen = new Set();
  while (queue.length) {
    const file = queue.shift(); if (seen.has(file)) continue; seen.add(file); files.add(file);
    for (const match of (await readBound(file)).toString().matchAll(/(?:\b(?:import|export)\s+(?:[^;'"\n]+?\s+from\s*)?|\bimport\s*\()\s*['"](\.[^'"]+)['"]/gu)) {
      const relative = path.relative(ROOT, path.resolve(ROOT, path.dirname(file), match[1])); files.add(relative); if (/\.[cm]?js$/u.test(relative)) queue.push(relative);
    }
  }
  // Catalog admission sees installed semantics/descriptors, not just runtime JS.
  for (const entry of await fs.readdir(path.join(ROOT, 'routes/create/h5p-libs'), { withFileTypes: true })) if (entry.isDirectory()) {
    for (const name of ['library.json', 'semantics.json']) { const file = `routes/create/h5p-libs/${entry.name}/${name}`; if (await fs.stat(path.join(ROOT, file)).catch(() => null)) files.add(file); }
  }
  for (const folder of ['routes/create/h5p-core', 'node_modules/@lumieducation/h5p-server', 'node_modules/@lumieducation/h5p-express',
    ...[...(await libraryClosure()).keys()].map(name => 'routes/create/h5p-libs/' + name)]) for (const file of await filesUnder(folder)) files.add(file);
  const sourceBindings = Object.fromEntries(await Promise.all([...files].sort().map(async file => [file, sha(await readBound(file))])));
  assertOfficialMarkers(JSON.parse(await readBound(OFFICIAL_FIXTURE + '/generated-official-markers.json')));
  return { version: 'ar-production-runtime-acceptance-v1', preparedOnly: true, defaultPlanOnly: true, accepted: false,
    tools: TOOLS, limits: LIMITS, sourceBindings,
    profiles: ['normal-native-graded-retry', 'mixed-native-aggregate-retry', 'opaque-camera-deny', 'native-link-popup'],
    productionPath: ['real createMediaVersionStore with owned offline repository and ephemeral private file storage',
      'actual template pin and reading-only activity version', 'actual buildNativeH5PDocument and materialization/seal',
      'actual renderNativeH5PPreview and renderMixedActivityPreview', 'actual signed asset resolver + asset middleware + HTTP response helper'],
    fixtureBoundary: 'One Node22 module hook substitutes only h5pMediaMaterialization singleton resolver transport with the actual offline factory. Signed route is a QA mount of production resolver/middleware/response primitives; authenticated controller and Mongo are not exercised.',
    grading: 'Trusted native wrongA+correctB→Show results→Quit1/2; actual endscreen Retry→native0/2→Start→correctA+B→Quit2/2. Mixed must submit exactly those two aggregates via its actual fetch bridge; no grade/event/state injection.',
    camera: 'Official previous canvas output reused as frozen computational input; ffmpeg regular owned Y4M completed and validated before mandatory fake-file Chrome launch. No getUserMedia replacement or physical device.',
    permission: 'Same-origin grant only from certified AR profile; opaque sandbox deny baseline must show actual native camera failure. All browser and Node non-owned network attempts abort.',
    popup: 'Separate certified Link template to exact owned loopback sink; actual native anchor must have noopener noreferrer and no-referrer before trusted activation, every outer/inner sandbox grants only certified popup flags, actual popup must have null opener and empty referrer.',
    resources: { listener: 'one owned 127.0.0.1:0', browser: 'one owned fresh muted Chrome, own context/profile', storage: 'one unique create-ar-production-* temp directory', provider: 0, Mongo: 0, Qdrant: 0, physicalCamera: false, microphone: false, appPorts: [] },
    limitations: ['No RAG, AI semantic-review/provider or authenticated-controller acceptance.', 'Native/Mixed preview Link only; the Studio SDK renderer popup lane is not executed by this driver.', 'No model meaning/visibility claim; existing self-contained GLB bytes remain in closure.', 'First failure stops; preserve every attempt. No automatic rerun or relaxed gate.'] };
}
export async function activate(locator, key = 'click') {
  await locator.waitFor({ state: 'visible', timeout: 30000 });
  assert.equal(await locator.count(), 1); await locator.scrollIntoViewIfNeeded(); assert.equal(await locator.isVisible(), true); assert.equal(await locator.isEnabled(), true);
  if (key === 'click') await locator.click(); else { await locator.focus(); assert.equal(await locator.evaluate(node => node === document.activeElement), true); await locator.press(key); }
}
async function bindReadyNativeObserver(frame) {
  await frame.getByRole('button', { name: 'Start', exact: true }).waitFor({ state: 'visible', timeout: 30000 });
  const binding = await frame.evaluate(installARRuntimeObserver, { force: true, reason: 'live-native-ready-before-start' });
  assert.equal(binding.active, true); assert.equal(binding.currentDocumentMatches, true); assert.ok(binding.scanCount >= 1);
  return binding;
}
async function startNative(frame) {
  const before = await frame.evaluate(() => window.__AR_PRODUCTION_QA.trusted.length);
  await activate(frame.getByRole('button', { name: 'Start', exact: true }));
  await frame.waitForFunction(before => { const root = H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger');
    return window.__AR_PRODUCTION_QA.trusted.slice(before).some(event => event.trusted && event.type === 'click' && event.text === root.params.l10n.start);
  }, before, { polling: 50, timeout: 5000 });
}
async function snapshot(frame) {
  return frame.evaluate(() => {
    const root = window.H5P?.instances?.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger');
    const identity = root && { library: root.libraryInfo.versionedName, contentId: root.contentId, subContentId: root.subContentId,
      activityId: H5P.XAPIEvent.prototype.getContentXAPIId(root) };
    return { identity, score: root?.getScore(), max: root?.getMaxScore(), answer: root?.getAnswerGiven(), state: root?.getCurrentState(),
      currentMarker: root?.content?.currentInstanceId, markersFound: root?.content?.markersFound,
      children: root?.content?.instances?.map(value => ({ library: value?.libraryInfo?.versionedName, score: value?.getScore?.(), max: value?.getMaxScore?.() })),
      probe: window.__AR_PRODUCTION_QA, body: document.body.innerText,
      camera: [...document.querySelectorAll('iframe')].flatMap(frame => { try { return [...frame.contentDocument.querySelectorAll('video')].map(video => ({ width: video.videoWidth, height: video.videoHeight, ready: video.readyState, time: video.currentTime, tracks: video.srcObject?.getVideoTracks().map(track => ({ label: track.label, state: track.readyState, settings: track.getSettings() })) })); } catch { return []; } }) };
  });
}
async function waitMarker(frame, index) {
  await frame.waitForFunction(index => {
    const root = window.H5P?.instances?.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger');
    return root?.content?.currentInstanceId === index && window.__AR_PRODUCTION_QA.markers.some(value => value.type === 'markerFound' && (value.id === String(index) || value.pattern?.includes(`placeholder-${index}.txt`)));
  }, index, { polling: 100, timeout: LIMITS.markerWaitMs });
}
async function answer(frame, index, correct) {
  await waitMarker(frame, index);
  const child = frame.locator('.h5p-ar-scavenger-content-action-library-wrapper .h5p-sc-set-wrapper:visible');
  const radio = child.getByRole('radio', { name: correct ? 'Reporting hazards protects workers.' : 'Ignoring hazards protects workers.', exact: true });
  const selectedNode = await radio.elementHandle(); assert.ok(selectedNode);
  await activate(radio, 'Space');
  await frame.waitForFunction(({ index, correct }) => { const root = H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'), child = root.content.instances[index]; return child.getAnswerGiven() && child.getScore() === (correct ? 1 : 0); }, { index, correct }, { polling: 100 });
  await frame.waitForFunction(node => node.isConnected && node.getAttribute('role') === 'radio' && node.getAttribute('aria-checked') === 'true', selectedNode, { polling: 50, timeout: 5000 });
  assert.equal(await selectedNode.evaluate(node => node.getAttribute('aria-checked')), 'true');
  await activate(child.getByRole('button', { name: 'Show results', exact: true }), 'Enter');
  await frame.waitForFunction(index => H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger').content.markersFound[index]?.completed === true, index, { polling: 100 });
}
async function quit(frame, expected) {
  const before = await snapshot(frame), startCount = before.probe.statements.length;
  await frame.waitForFunction(() => H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger').content.titlebar.buttons.quit.isDisabled() === false, null, { timeout: 20000 });
  await activate(frame.getByRole('button', { name: 'Quit and show evaluation', exact: true }), 'Enter');
  let result; const until = Date.now() + 10000;
  while (Date.now() < until) { result = await snapshot(frame); if (result.probe.statements.slice(startCount).some(value => rootAnswered(value, result.identity, expected))) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.equal(result.score, expected); assert.equal(result.max, 2);
  assert.ok(result.probe.statements.slice(startCount).some(value => rootAnswered(value, result.identity, expected)));
  return result;
}
async function retry(frame) {
  const button = frame.locator('.h5p-ar-scavenger-screen-end .h5p-ar-scavenger-screen-button-close');
  const observation = await button.evaluate(node => { const root = H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'), owned = root.content.screenEnd.button; return { actualRootButton: node === (owned?.jquery ? owned.get(0) : owned), text: node.textContent, expected: root.params.l10n.retry, tag: node.tagName, disabled: node.disabled, outerHTML: node.outerHTML }; });
  assert.equal(observation.actualRootButton, true); assert.equal(observation.tag, 'BUTTON'); assert.equal(observation.disabled, false); assert.equal(observation.text, observation.expected);
  await activate(button);
  await frame.waitForFunction(() => { const root = H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'); return root.getScore() === 0 && root.getMaxScore() === 2 && root.getAnswerGiven() === false; }, null, { polling: 100 });
  return { observation, snapshot: await snapshot(frame) };
}
async function ffmpeg(args, children, assertActive) {
  assertActive();
  const child = spawn(TOOLS.ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] }); children.add(child); let error = '';
  child.stderr.on('data', bytes => { error = (error + bytes).slice(-20000); });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 30000);
  try { await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', code => code === 0 ? resolve() : reject(new Error('FFMPEG_FAILED:' + code + ':' + error))); }); }
  finally { clearTimeout(timeout); children.delete(child); }
}
async function cameraFixture(storage, generated, children, assertActive) {
  for (const marker of generated.markers) { assertActive(); await fs.writeFile(path.join(storage, `marker-${marker.index}.png`), Buffer.from(marker.bordered.split(',')[1], 'base64'), { flag: 'wx' }); }
  await fs.writeFile(path.join(storage, 'blank.png'), Buffer.from(generated.blank.split(',')[1], 'base64'), { flag: 'wx' });
  const sequence = [['blank.png', 2], ['marker-0.png', 5], ['blank.png', 2], ['marker-1.png', 16], ['blank.png', 2], ['marker-2.png', 16], ['blank.png', 2], ['marker-3.png', 5], ['blank.png', 2]];
  const concat = path.join(storage, 'frames.txt'), camera = path.join(storage, 'camera.y4m');
  await fs.writeFile(concat, sequence.map(([name, duration]) => `file '${path.join(storage, name)}'\nduration ${duration}`).join('\n') + `\nfile '${path.join(storage, 'marker-3.png')}'\n`, { flag: 'wx' });
  await ffmpeg(['-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concat, '-vf', 'scale=224:224,pad=320:240:(ow-iw)/2:(oh-ih)/2:white', '-r', '10', '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', '-y', camera], children, assertActive);
  assertActive();
  const stat = await fs.lstat(camera), bytes = await fs.readFile(camera); assert.ok(stat.isFile() && !stat.isSymbolicLink() && bytes.length < LIMITS.maximumY4MBytes); assert.match(bytes.subarray(0,100).toString(), /^YUV4MPEG2 W320 H240 F10:1 /u);
  return { camera, bytes: bytes.length, sha256: sha(bytes), sequence, completedBeforeChrome: true };
}
export async function executeARRuntime(plan) {
  assert.equal(process.versions.node.split('.')[0], '22'); assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
  assert.equal(plan.version, 'ar-production-runtime-acceptance-v1');
  const runId = randomUUID().replaceAll('-', ''), out = path.join(ROOT, OUTPUT, 'run-' + runId); await fs.mkdir(out, { recursive: false });
  const write = (name, value) => fs.writeFile(path.join(out, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  await write('plan.json', plan); await write('source-before.json', plan.sourceBindings);
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'create-ar-production-' + runId + '-'));
  console.log(JSON.stringify({ stage: 'ALLOCATED', output: path.relative(ROOT, out), runId, nodePID: process.pid }));
  const errors = [], external = [], requests = [], submissions = [], profiles = [], served = [], consoleMessages = [], popupRequests = [], children = new Set(), sockets = new Set(), allowedSockets = new Set();
  let phase = 'preflight', failure, fixture, server, browserServer, browser, context, page, chromeClosed = false, origin, success = false;
  const cancellation = createARRuntimeCancellation({ deadlineMs: LIMITS.deadlineMs, getOwnedResources: () => ({ page, context, children }) });
  const assertActive = cancellation.assertActive;
  const originalConnect = net.Socket.prototype.connect, originalFetch = globalThis.fetch;
  net.Socket.prototype.connect = function(...args) {
    const target = arOwnedSocketTarget(args);
    if (!target || !allowedSockets.has(target.key)) { external.push({ phase, process: 'Node', destination: target?.key || 'disallowed-non-loopback-or-unix' }); throw new Error('NON_OWNED_NODE_NETWORK_BLOCKED'); }
    return originalConnect.apply(this, args);
  };
  globalThis.fetch = async () => { external.push({ phase, process: 'Node', api: 'fetch' }); throw new Error('NODE_FETCH_FORBIDDEN'); };
  try {
    for (const [file, hash] of Object.entries(plan.sourceBindings)) { assertActive(); assert.equal(sha(await readBound(file)), hash, 'Source changed: ' + file); }
    assertActive();
    const generated = assertOfficialMarkers(JSON.parse(await readBound(OFFICIAL_FIXTURE + '/generated-official-markers.json')));
    phase = 'camera-fixture'; const camera = await cameraFixture(storage, generated, children, assertActive); assertActive(); await write('camera-fixture.json', camera);
    console.log(JSON.stringify({ stage: 'FAKE_CAMERA_FILE_READY_BEFORE_CHROME', bytes: camera.bytes, sha256: camera.sha256 }));
    assertActive(); const [{ default: express }, { createOfflineARRuntimeFixture }, { allowSandboxedH5PAsset }, { sendOwnedMediaResponse }, { chromium }, { generatedPreviewContentSecurityPolicy }] = await Promise.all([
      import('express'), import('./support/ar-runtime-fixture.mjs'), import('../routes/create/middleware/h5pAssetHeaders.js'), import('../routes/create/utils/ownedMediaResponse.js'), import('playwright'), import('../routes/create/services/h5pAudioRecorderPreviewPolicy.js')
    ]);
    assertActive();
    const app = express();
    app.use((req, res, next) => {
      if (requests.length >= LIMITS.maximumRequests) return next(new Error('AR_REQUEST_BUDGET_EXCEEDED'));
      const record = { phase, method: req.method, path: req.path }; requests.push(record);
      res.on('finish', () => { record.status = res.statusCode; record.csp = res.getHeader('Content-Security-Policy'); record.permissions = res.getHeader('Permissions-Policy'); if (res.statusCode >= 400) errors.push({ ...record }); }); next();
    });
    app.get('/favicon.ico', (_req, res) => res.status(204).end());
    app.get('/qa/link-sink', (req, res) => { popupRequests.push({ method: req.method, referer: req.headers.referer || '', origin: req.headers.origin || '' }); res.type('html').send('<!doctype html><title>Owned local AR Link sink</title><p>Local synthetic reference opened.</p>'); });
    app.post('/qa/aggregate', express.raw({ type: 'application/json', limit: LIMITS.maximumBodyBytes }), (req, res, next) => {
      try { assert.equal(phase, 'mixed-native-aggregate-retry'); const value = assertAggregate(req.body); submissions.push({ sequence: submissions.length + 1, ...value, raw: req.body.toString(), at: new Date().toISOString() }); res.json({ success: true }); } catch (error) { next(error); }
    });
    app.get('/api/create/h5p-preview/ar-assets/:versionId/:token/*', allowSandboxedH5PAsset, async (req, res, next) => {
      try { const filename = req.params[0], file = await fixture.resolveAsset(req.params.token, { versionId: req.params.versionId, filename }); served.push({ phase, filename, bytes: file.bytes.length, sha256: sha(file.bytes), signed: true }); sendOwnedMediaResponse(req, res, file); } catch (error) { next(error); }
    });
    const mime = { '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject' };
    for (const [prefix, directory] of [['libs','h5p-libs'], ['core','h5p-core']]) app.get('/api/create/h5p-preview/' + prefix + '/*', allowSandboxedH5PAsset, async (req, res, next) => {
      try { const relative = `routes/create/${directory}/${req.params[0]}`, bytes = await readBound(relative); assert.equal(sha(bytes), plan.sourceBindings[relative]); served.push({ phase, source: relative, sha256: sha(bytes), bytes: bytes.length }); res.type(mime[path.extname(relative)] || 'application/octet-stream').send(bytes); } catch (error) { next(error); }
    });
    app.get('/qa/player/:profile', async (req, res, next) => {
      try {
        assert.ok(['normal', 'mixed', 'deny', 'link'].includes(req.params.profile)); const selected = req.params.profile === 'link' ? fixture.link : fixture;
        const contentId = ['mixed', 'link'].includes(req.params.profile) ? 'mixed-' + selected.question._id : 'text-' + fixture.quiz._id;
        const html = await fixture.preview.renderNativeH5PPreview(selected.document, { contentId, mediaUrls: fixture.createMediaURLs(selected.document),
          ...(['mixed', 'link'].includes(req.params.profile) && { xapiBridge: { questionId: selected.question._id } }) });
        const profile = fixture.policy.prepareArScavengerPreviewDocument(selected.document); assert.equal(profile.camera, true); assert.equal(profile.recording, false); assert.equal(profile.popups, req.params.profile === 'link');
        res.set('Cache-Control', 'private, no-store'); res.set('Permissions-Policy', fixture.policy.arScavengerPreviewPermissionsPolicy(profile.recording));
        res.set('Content-Security-Policy', 'sandbox ' + fixture.policy.arScavengerPreviewSandbox(profile.recording, profile.popups)); res.type('html').send(html);
      } catch (error) { next(error); }
    });
    app.get('/qa/view/:profile', (req, res, next) => {
      try {
        assert.ok(['normal', 'mixed', 'deny', 'link'].includes(req.params.profile)); res.set('Permissions-Policy', 'camera=(self), microphone=()');
        if (['mixed', 'link'].includes(req.params.profile)) {
          const selected = req.params.profile === 'link' ? fixture.link : fixture, profile = fixture.policy.prepareArScavengerPreviewDocument(selected.document);
          res.set('Content-Security-Policy', arQAMixedShellCSP(generatedPreviewContentSecurityPolicy(profile.recording), profile));
          return res.type('html').send(fixture.preview.renderMixedActivityPreview({ title: 'Synthetic AR Mixed production bridge', scoreEndpoint: req.params.profile === 'mixed' ? '/qa/aggregate' : '', items: [{ title: 'Synthetic AR native task', url: '/qa/player/' + req.params.profile, ...fixture.scoring.arScavengerMixedScoringAttributes(selected.question, { contentId: 'mixed-' + selected.question._id }), camera: profile.camera, microphone: false, recording: profile.recording, popups: profile.popups }] }));
        }
        const sandbox = req.params.profile === 'deny' ? 'allow-scripts' : fixture.policy.arScavengerPreviewSandbox(false);
        res.type('html').send(`<!doctype html><iframe title="AR production runtime" sandbox="${sandbox}" allow="camera; microphone 'none'" src="/qa/player/${req.params.profile}" style="width:100%;height:1100px;border:0"></iframe>`);
      } catch (error) { next(error); }
    });
    app.get('/qa/outer/link', (_req, res) => {
      const profile = fixture.policy.prepareArScavengerPreviewDocument(fixture.link.document); assert.equal(profile.popups, true);
      res.set('Permissions-Policy', 'camera=(self), microphone=()'); res.type('html').send(`<!doctype html><iframe title="AR popup ancestor" sandbox="${fixture.policy.arScavengerPreviewSandbox(profile.recording, profile.popups)}" allow="camera; microphone 'none'" src="/qa/view/link" style="width:100%;height:1100px;border:0"></iframe>`);
    });
    app.use((error, req, res, _next) => { errors.push({ phase, path: req.path, message: error.message, code: error.code }); if (!res.headersSent) res.status(500).end('Owned AR QA route failed'); });
    assertActive(); server = http.createServer(app); server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
    assertActive();
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); origin = `http://127.0.0.1:${server.address().port}`;
    const listenerTarget = arOwnedSocketTarget([{ host: '127.0.0.1', port: server.address().port }]); assert.ok(listenerTarget); allowedSockets.add(listenerTarget.key);
    assertActive(); phase = 'offline-materialization'; fixture = await createOfflineARRuntimeFixture({ storageRoot: path.join(storage, 'private-store'), generated, linkURL: origin + '/qa/link-sink' }); assertActive();
    await write('actual-store-materialization.json', { templateId: fixture.template.id, activityId: fixture.activity.id, records: fixture.records.length,
      parameters: fixture.document.parameters, metadata: fixture.document.metadata, sourceMetadata: fixture.activity.metadata,
      typedAssets: fixture.activity.typedAssets, previewProfile: fixture.policy.prepareArScavengerPreviewDocument(fixture.document), transportCalls: fixture.transportCalls,
      qualification: 'Synthetic offline owned records, real production store pin/create/complete-files and materializer; no DB, AI review or RAG.' });
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + camera.camera,
      '--disable-audio-input', '--mute-audio', '--disable-background-networking', '--disable-component-update', '--no-first-run'];
    assert.ok((await fs.lstat(camera.camera)).isFile()); assert.ok(args.includes('--use-file-for-fake-video-capture=' + camera.camera));
    assertActive(); phase = 'owned-chrome'; browserServer = await chromium.launchServer({ channel: 'chrome', headless: true, args }); browserServer.once('close', () => { chromeClosed = true; }); assertActive();
    const endpoint = new URL(browserServer.wsEndpoint()), endpointTarget = arOwnedSocketTarget([{ host: endpoint.hostname, port: endpoint.port }]); assert.ok(endpointTarget); allowedSockets.add(endpointTarget.key);
    assertActive(); browser = await chromium.connect(browserServer.wsEndpoint(), { timeout: 30000 }); assertActive(); context = await browser.newContext({ viewport: { width: 1440, height: 1100 } }); assertActive();
    await context.addInitScript(installARRuntimeObserver, { reason: 'context-init' }); await context.grantPermissions(['camera'], { origin });
    await context.route('**/*', route => { const url = new URL(route.request().url()); if (url.origin === origin || ['data:', 'blob:', 'about:'].includes(url.protocol)) return route.continue(); external.push({ phase, process: 'Chrome', origin: url.origin, path: url.pathname }); return route.abort(); });
    await write('allocation.json', { runId, nodePID: process.pid, chromePID: browserServer.process().pid, browserVersion: browser.version(), origin, storage, args, fakeCameraOnly: true });
    console.log(JSON.stringify({ stage: 'OWNED_CHROME_READY', chromePID: browserServer.process().pid, origin }));
    context.on('page', observed => { observed.on('pageerror', error => errors.push({ phase, pageerror: error.message })); observed.on('console', message => { if (message.type() === 'error') consoleMessages.push({ phase, type: message.type(), text: message.text().slice(0, 16000) }); }); });
    const open = async name => { assertActive(); page = await context.newPage(); assertActive(); await page.goto(origin + '/qa/view/' + name); assertActive(); const element = await page.locator('iframe').elementHandle(), frame = await element.contentFrame(); await frame.waitForFunction(() => window.H5P?.instances?.some(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'), null, { polling: 100 }); assertActive(); return frame; };
    for (const [name, profile] of [['normal', 'normal-native-graded-retry'], ['mixed', 'mixed-native-aggregate-retry']]) {
      phase = profile; const frame = await open(name);
      if (name === 'mixed') await page.evaluate(installARRuntimeObserver, { force: true, reason: 'live-mixed-parent-before-native-start' });
      const observerBinding = await bindReadyNativeObserver(frame); await write(name + '-observer-binding.json', observerBinding);
      await startNative(frame); await waitMarker(frame, 0); await frame.getByText('Safety inspections reduce risks.', { exact: false }).waitFor();
      await answer(frame, 1, false); await answer(frame, 2, true); const partial = await quit(frame, 1);
      assertNativeFakeCamera(partial.camera, camera.camera); console.log(JSON.stringify({ phase, stage: 'ACTUAL_NATIVE_ROOT_QUIT', score: partial.score, max: partial.max }));
      if (name === 'mixed') { await page.waitForFunction(() => window.__AR_PRODUCTION_QA.messages.some(entry => entry.data?.type === 'tlef:h5p-xapi' && entry.data.statement?.result?.score?.raw === 1)); const until = Date.now() + 5000; while (submissions.length < 1 && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50)); assert.deepEqual(submissions.map(({ score, maxScore }) => ({ score, maxScore })), [{ score: 1, maxScore: 2 }]); }
      await write(name + '-partial.json', partial); await page.screenshot({ path: path.join(out, name + '-partial.png'), fullPage: true });
      const reset = await retry(frame); await write(name + '-retry.json', reset);
      if (name === 'mixed') { await page.waitForFunction(() => document.querySelector('.mixed-item-frame').dataset.scoreAttempt === '1'); assert.equal(submissions.length, 1); }
      await startNative(frame); await answer(frame, 1, true); await answer(frame, 2, true); const full = await quit(frame, 2);
      assertNativeFakeCamera(full.camera, camera.camera); console.log(JSON.stringify({ phase, stage: 'ACTUAL_NATIVE_ROOT_QUIT_AFTER_RETRY', score: full.score, max: full.max }));
      if (name === 'mixed') { const until = Date.now() + 5000; while (submissions.length < 2 && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50)); assert.deepEqual(submissions.map(({ score, maxScore }) => ({ score, maxScore })), [{ score: 1, maxScore: 2 }, { score: 2, maxScore: 2 }]); }
      assert.ok(full.probe.trusted.some(event => event.trusted && event.type === 'keydown' && event.key === ' '));
      assert.ok(full.probe.trusted.some(event => event.trusted && event.type === 'click' && event.text === reset.observation.expected));
      profiles.push({ name: profile, partial, reset, full, ...(name === 'mixed' && { parentMessages: await page.evaluate(() => window.__AR_PRODUCTION_QA.messages), aggregateSubmissions: [...submissions] }) });
      await write(name + '-full.json', full); await page.screenshot({ path: path.join(out, name + '-full.png'), fullPage: true }); await page.close(); page = undefined;
    }
    phase = 'opaque-camera-deny'; const denied = await open('deny'); await denied.getByText(/Could not access camera|does not seem to support a camera/).waitFor({ timeout: 20000 });
    const deniedObserver = await denied.evaluate(installARRuntimeObserver, { force: true, reason: 'live-native-denial-document' }); await write('denied-observer-binding.json', deniedObserver);
    const denial = await snapshot(denied); assert.equal(denial.camera.length, 0); profiles.push({ name: phase, expectedDenied: true, snapshot: denial }); await page.screenshot({ path: path.join(out, 'opaque-denied.png'), fullPage: true }); await page.close(); page = undefined;
    phase = 'native-link-popup'; assertActive(); page = await context.newPage(); assertActive(); await page.goto(origin + '/qa/outer/link'); assertActive();
    const outer = page.locator('iframe'), shell = await (await outer.elementHandle()).contentFrame(); await shell.locator('iframe').waitFor();
    const inner = shell.locator('iframe'), linkFrame = await (await inner.elementHandle()).contentFrame();
    await linkFrame.waitForFunction(() => window.H5P?.instances?.some(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'), null, { polling: 100 });
    const expectedSandbox = fixture.policy.arScavengerPreviewSandbox(false, true);
    assert.equal(await outer.getAttribute('sandbox'), expectedSandbox); assert.equal(await inner.getAttribute('sandbox'), expectedSandbox);
    assert.equal(requests.find(value => value.path === '/qa/player/link')?.csp, 'sandbox ' + expectedSandbox);
    assert.equal(requests.find(value => value.path === '/qa/view/link')?.csp, arQAMixedShellCSP(generatedPreviewContentSecurityPolicy(false), { camera: true, popups: true }));
    const linkObserver = await bindReadyNativeObserver(linkFrame); await write('link-observer-binding.json', linkObserver);
    await startNative(linkFrame); await waitMarker(linkFrame, 3);
    const anchor = linkFrame.locator('.h5p-ar-scavenger-content-action-library-wrapper .h5p-link a:visible'); assert.equal(await anchor.count(), 1);
    const anchorBefore = await anchor.evaluate(node => {
      const root = H5P.instances.find(value => value.libraryInfo?.machineName === 'H5P.ARScavenger'), child = root.content.instances[3];
      return { library: child.libraryInfo.versionedName, nativeURL: child.getUrl(), currentMarker: root.content.currentInstanceId,
        href: node.href, target: node.target, rel: node.getAttribute('rel'), referrerPolicy: node.referrerPolicy, text: node.textContent, outerHTML: node.outerHTML };
    });
    assert.equal(anchorBefore.library, 'H5P.Link 1.3'); assert.equal(anchorBefore.currentMarker, 3); assert.equal(anchorBefore.nativeURL, origin + '/qa/link-sink');
    assert.equal(anchorBefore.href, origin + '/qa/link-sink'); assert.equal(anchorBefore.target, '_blank'); assert.equal(anchorBefore.rel, 'noopener noreferrer'); assert.equal(anchorBefore.referrerPolicy, 'no-referrer'); assert.equal(anchorBefore.text, 'Open local safety reference');
    await write('link-anchor-before-activation.json', anchorBefore); await page.screenshot({ path: path.join(out, 'link-before.png'), fullPage: true });
    const popupEvent = context.waitForEvent('page', { timeout: 10000 }); await activate(anchor); const popup = await popupEvent; await popup.waitForLoadState('domcontentloaded');
    assert.equal(popup.url(), origin + '/qa/link-sink'); const popupState = await popup.evaluate(() => ({ openerNull: window.opener === null, referrer: document.referrer, text: document.body.innerText, origin: location.origin }));
    assert.equal(popupState.openerNull, true); assert.equal(popupState.referrer, ''); assert.equal(popupState.origin, origin); assert.match(popupState.text, /Local synthetic reference opened\./u);
    assert.deepEqual(popupRequests, [{ method: 'GET', referer: '', origin: '' }]);
    const linkSnapshot = await snapshot(linkFrame); assert.ok(linkSnapshot.probe.trusted.some(event => event.trusted && event.type === 'click' && event.text === anchorBefore.text));
    assertNativeFakeCamera(linkSnapshot.camera, camera.camera);
    profiles.push({ name: phase, anchorBefore, popupState, popupRequests, ancestorSandboxes: [await outer.getAttribute('sandbox'), await inner.getAttribute('sandbox')], snapshot: linkSnapshot });
    await popup.screenshot({ path: path.join(out, 'link-popup.png'), fullPage: true }); await popup.close(); await page.close(); page = undefined;
    assert.deepEqual(profiles.map(value => value.name), plan.profiles); assert.deepEqual(external, []); assert.deepEqual(errors, []);
    assert.deepEqual(consoleMessages.filter(value => value.phase !== 'opaque-camera-deny' || !/camera|NotAllowed|SecurityError/iu.test(value.text)), []);
    assert.equal(submissions.length, 2); assert.ok(served.some(value => value.signed)); success = true;
  } catch (error) {
    failure ||= { phase, name: cancellation.reason ? 'ARRuntimeAbortError' : error.name, message: cancellation.reason || error.message, stack: error.stack };
    if (page && !page.isClosed()) { await page.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); const frame = page.frames().find(value => value.url().includes('/qa/player/')); if (frame) await write('failure-native.json', await snapshot(frame).catch(error => ({ error: error.message }))); }
    await write('failure.json', { failure, profiles, submissions, errors, external, requests, consoleMessages, popupRequests });
  } finally {
    for (const child of children) child.kill('SIGKILL');
    const cleanup = await closeOwnedVirtualTourPlayback({ context, browser, browserServer, server, ownedSockets: sockets, isBrowserServerClosed: () => chromeClosed }).catch(error => ({ verified: false, error: error.message }));
    try { fixture?.dispose(); } catch (error) { cleanup.fixtureDisposeError = error.message; cleanup.verified = false; }
    finally { net.Socket.prototype.connect = originalConnect; globalThis.fetch = originalFetch; cancellation.dispose(); }
    await fs.rm(storage, { recursive: true, force: true }).catch(error => { cleanup.tempError = error.message; }); cleanup.tempAbsent = !(await fs.stat(storage).catch(() => null)); cleanup.ffmpegChildren = children.size;
    const after = {}, changed = []; for (const [file, hash] of Object.entries(plan.sourceBindings)) { after[file] = await readBound(file).then(sha).catch(() => null); if (after[file] !== hash) changed.push(file); }
    await write('source-after.json', after);
    const unexpectedConsoleErrors = consoleMessages.filter(value => value.phase !== 'opaque-camera-deny' || !/camera|NotAllowed|SecurityError/iu.test(value.text));
    const complete = success && !failure && !cancellation.timedOut && !cancellation.reason && !changed.length && !errors.length && !external.length && !unexpectedConsoleErrors.length && cleanup.verified && cleanup.tempAbsent && children.size === 0;
    await write('report.json', { version: plan.version, runId, complete, accepted: false, success, failure, timedOut: cancellation.timedOut, cancellationReason: cancellation.reason, profiles, submissions, cleanup, changed, errors, external, requests, served, consoleMessages, popupRequests, providerCalls: 0, databaseConnections: 0, physicalCamera: false, microphone: false, qualifications: plan.limitations });
    console.log(JSON.stringify({ output: path.relative(ROOT, out), complete, failure, cleanup, changed })); process.exitCode = complete ? 0 : 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = parseARRuntimeArguments(process.argv.slice(2));
  if (options.execute) { const bytes = await readBound(options.plan); assert.equal(sha(bytes), options.planSHA); await executeARRuntime(JSON.parse(bytes)); }
  else { const plan = await makeARRuntimePlan(); if (options.writePlan) { const filename = path.join(ROOT, options.writePlan); assert.ok(filename.startsWith(path.join(ROOT, OUTPUT) + path.sep)); await fs.mkdir(path.dirname(filename), { recursive: true }); await fs.writeFile(filename, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ stage: 'PREPARED_ONLY', path: options.writePlan, sha256: sha(await fs.readFile(filename)), sourceCount: Object.keys(plan.sourceBindings).length })); } else console.log(JSON.stringify({ stage: 'PREPARED_ONLY', version: plan.version, profiles: plan.profiles, sourceCount: Object.keys(plan.sourceBindings).length })); }
}
