import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import vm from 'node:vm';
import { installARRuntimeObserver } from '../support/ar-runtime-observer.mjs';
import { test } from 'node:test';
import { createARRuntimeCancellation } from '../support/ar-runtime-cancellation.mjs';
import { closeOwnedVirtualTourPlayback } from '../support/ar-runtime-cleanup.mjs';
import { parseARRuntimeArguments, rootAnswered, assertPriorFifthScope, FIFTH_REPORT, FIFTH_REPORT_SHA, assertOfficialMarkers, arQAMixedShellCSP, assertNativeFakeCamera, arOwnedSocketTarget, assertARRuntimeActive, makeARRuntimePlan, activate, waitForOwnedLinkDestination, sha, readBound, OFFICIAL_FIXTURE, ROOT } from '../h5p-ar-production-runtime-acceptance-seventh.mjs';

test('plan is the default and execution requires exact reviewed plan + digest', () => {
  assert.deepEqual(parseARRuntimeArguments([]), { execute: false, plan: null, planSHA: null, writePlan: null });
  assert.equal(parseARRuntimeArguments(['--write-plan', 'future.json']).execute, false);
  assert.equal(parseARRuntimeArguments(['--execute', '--plan', 'plan.json', '--plan-sha256', 'a'.repeat(64)]).execute, true);
  for (const args of [['--execute'], ['--plan', 'plan.json'], ['--execute', '--execute'], ['--plan-sha256', 'bad'], ['--wat'], ['--execute', '--plan', 'p', '--plan-sha256', 'a'.repeat(64), '--write-plan', 'x']]) assert.throws(() => parseARRuntimeArguments(args));
});
test('native controls may appear asynchronously; bounded visible readiness precedes strict identity and trusted input', async () => {
  for (const key of ['click', 'Enter']) {
    const calls = []; let ready = false;
    const locator = {
      waitFor: async options => { calls.push('wait'); assert.deepEqual(options, { state: 'visible', timeout: 30000 }); await Promise.resolve(); ready = true; },
      count: async () => { calls.push('count'); assert.equal(ready, true); return 1; },
      scrollIntoViewIfNeeded: async () => { calls.push('scroll'); }, isVisible: async () => true, isEnabled: async () => true,
      click: async () => { calls.push('trusted-click'); }, focus: async () => { calls.push('focus'); }, evaluate: async () => true,
      press: async observed => { assert.equal(observed, 'Enter'); calls.push('trusted-enter'); }
    };
    await activate(locator, key); assert.deepEqual(calls.slice(0, 3), ['wait', 'count', 'scroll']);
    assert.equal(calls.at(-1), key === 'click' ? 'trusted-click' : 'trusted-enter');
  }
});
test('readiness timeout, duplicate or disabled native controls stop without any trusted input', async () => {
  let inputs = 0, counts = 0;
  const base = { waitFor: async () => {}, count: async () => { counts++; return 1; }, scrollIntoViewIfNeeded: async () => {}, isVisible: async () => true, isEnabled: async () => true, click: async () => { inputs++; } };
  await assert.rejects(activate({ ...base, waitFor: async () => { throw new Error('NATIVE_READY_TIMEOUT'); } }), /NATIVE_READY_TIMEOUT/u); assert.equal(counts, 0);
  await assert.rejects(activate({ ...base, count: async () => 2 }));
  await assert.rejects(activate({ ...base, isEnabled: async () => false }));
  assert.equal(inputs, 0);
});
test('root evidence rejects child/unbound/wrong-score statements without editing native events', () => {
  const identity = { library: 'H5P.ARScavenger 1.4', contentId: 'mixed-qa', subContentId: 'preview-container', activityId: 'http://127.0.0.1/qa/player/mixed?subContentId=preview-container' };
  const statement = { verb: { id: 'http://adlnet.gov/expapi/verbs/answered' }, object: { id: identity.activityId, definition: { extensions: { 'http://h5p.org/x-api/h5p-local-content-id': identity.contentId, 'http://h5p.org/x-api/h5p-subContentId': identity.subContentId } } }, context: { contextActivities: { category: [{ id: 'http://h5p.org/libraries/H5P.ARScavenger-1.4' }] } }, result: { score: { raw: 1, max: 2 } } };
  assert.equal(rootAnswered(statement, identity, 1), true);
  for (const alter of [value => { value.object.id += '/child'; }, value => { value.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'] = 'child'; }, value => { value.context.contextActivities.parent = []; }, value => { value.context.contextActivities.category[0].id += '.1'; }, value => { value.result.score.max = 0; }, value => { value.result.score.raw = '1'; }, value => { value.verb.id = 'http://adlnet.gov/expapi/verbs/completed'; }]) { const changed = structuredClone(statement); alter(changed); assert.equal(rootAnswered(changed, identity, 1), false); }
});
test('prior FIFTH exact receipt proves only three passing scopes while preserving original Link failure', async () => {
  const bytes = await readBound(FIFTH_REPORT); assert.equal(sha(bytes), FIFTH_REPORT_SHA);
  const report = JSON.parse(bytes), scope = assertPriorFifthScope(report);
  assert.equal(scope.originalFifthRunSuccess, false); assert.equal(scope.combinedAcceptance, false); assert.equal(scope.nativeLinkPopupPassed, false);
  assert.equal(scope.passedProfiles.length, 3);
  for (const alter of [value => { value.success = true; }, value => { value.failure.phase = 'normal-native-graded-retry'; }, value => { value.profiles[0].full.score = 1; }, value => { value.profiles[0].reset.snapshot.answer = true; }, value => { value.submissions[1].score = 1; }, value => { value.cleanup.verified = false; }, value => { value.changed.push('source'); }]) {
    const changed = structuredClone(report); alter(changed); assert.throws(() => assertPriorFifthScope(changed));
  }
});
test('popup destination wait must finish exact owned URL navigation before subsequent URL or DOM reads', async () => {
  const calls = [], target = 'http://127.0.0.1:12345/qa/link-sink'; let release, finished = false, url = '';
  const popup = { waitForURL(expected, options) { calls.push({ expected, options }); return new Promise(resolve => { release = () => { url = target; resolve(); }; }); }, url() { calls.push('url-read'); return url; } };
  const waiting = waitForOwnedLinkDestination(popup, target).then(() => { finished = true; });
  await Promise.resolve(); assert.equal(finished, false); assert.equal(url, '');
  assert.deepEqual(calls, [{ expected: target, options: { waitUntil: 'domcontentloaded', timeout: 10000 } }]);
  release(); await waiting; assert.equal(finished, true); assert.equal(popup.url(), target); assert.equal(calls.at(-1), 'url-read');
});
test('popup destination timeout propagates without navigation, load-state fallback or DOM evaluation', async () => {
  const failure = new Error('owned URL deadline'), calls = [];
  const popup = { waitForURL(expected, options) { calls.push({ expected, options }); return Promise.reject(failure); } };
  await assert.rejects(waitForOwnedLinkDestination(popup, 'http://127.0.0.1:12345/qa/link-sink'), error => error === failure);
  assert.equal(calls.length, 1); assert.equal(calls[0].options.timeout, 10000);
});
test('QA Mixed shell policy only grants origin and popups from exact certified booleans', () => {
  const base = "sandbox allow-scripts; default-src 'self'; script-src 'self' 'unsafe-inline'";
  assert.equal(arQAMixedShellCSP(base, { camera: false, popups: true }), base);
  assert.equal(arQAMixedShellCSP(base, { camera: 'true', popups: true }), base);
  assert.equal(arQAMixedShellCSP(base, { camera: true, popups: false }), base.replace('allow-scripts;', 'allow-scripts allow-same-origin;'));
  assert.equal(arQAMixedShellCSP(base, { camera: true, popups: true }), base.replace('allow-scripts;', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox;'));
});
test('observed camera must be live decoded video from the exact owned Y4M path', () => {
  const good = [{ width: 320, height: 240, ready: 4, time: 1, tracks: [{ label: '/owned/camera.y4m', state: 'live' }] }];
  assertNativeFakeCamera(good, '/owned/camera.y4m');
  for (const alter of [value => { value[0].tracks[0].label = 'Physical camera'; }, value => { value[0].tracks[0].state = 'ended'; }, value => { value[0].ready = 0; }, value => { value[0].width = 0; }]) { const changed = structuredClone(good); alter(changed); assert.throws(() => assertNativeFakeCamera(changed, '/owned/camera.y4m')); }
  assert.throws(() => assertNativeFakeCamera([], '/owned/camera.y4m'));
});
test('owned socket guard handles actual Node normalized arrays, object and positional overloads', () => {
  const expected = { host: '127.0.0.1', port: 12345, key: '127.0.0.1:12345' };
  for (const args of [[{ host: '127.0.0.1', port: 12345 }], [{ host: '127.0.0.1', port: '12345' }], [[{ host: '127.0.0.1', port: 12345 }, () => {}]], [12345, '127.0.0.1'], ['12345', '127.0.0.1']]) assert.deepEqual(arOwnedSocketTarget(args), expected);
  for (const args of [[{ host: '127.0.0.1', port: 12345 }], [12345, '127.0.0.1'], ['12345', '127.0.0.1']]) assert.deepEqual(arOwnedSocketTarget([net._normalizeArgs(args)]), expected);
  assert.deepEqual(arOwnedSocketTarget([{ host: '[::1]', port: '12345' }]), { host: '::1', port: 12345, key: '::1:12345' });
  for (const args of [[{ host: 'example.com', port: 12345 }], [{ path: '/tmp/not-owned', port: 12345 }], ['/tmp/not-owned'], [net._normalizeArgs(['/tmp/not-owned'])], [{ host: '127.0.0.1', port: 'bad' }], [{ port: 0 }], [{ port: 65536 }], [[[]]]]) assert.equal(arOwnedSocketTarget(args), null);
  assert.equal(new Set(['127.0.0.1:23456']).has(arOwnedSocketTarget([{ host: '127.0.0.1', port: 12345 }]).key), false);
});
test('exact owned URL keys admit TCP null/undefined path while retaining Unix/nonlocal rejection', () => {
  for (const endpoint of ['ws://[::1]:64333/own', 'ws://127.0.0.1:64333/own', 'ws://localhost:64333/own']) {
    const url = new URL(endpoint), owned = arOwnedSocketTarget([{ host: url.hostname, port: url.port }]), allowed = new Set([owned.key]);
    for (const pathValue of [undefined, null]) {
      const options = { host: url.hostname.replace(/^\[|\]$/gu, ''), port: url.port, path: pathValue };
      assert.equal(allowed.has(arOwnedSocketTarget([net._normalizeArgs([options])]).key), true);
      assert.equal(allowed.has(arOwnedSocketTarget([{ ...options, port: 64334 }]).key), false);
    }
    for (const pathValue of ['', '/tmp/not-owned', 'relative.sock']) assert.equal(arOwnedSocketTarget([{ host: url.hostname, port: url.port, path: pathValue }]), null);
  }
  assert.equal(arOwnedSocketTarget([{ host: 'example.com', port: 64333, path: null }]), null);
});
test('actual installed ws/http Agent options are captured before any socket and pass exact owned guard', { timeout: 5000 }, async () => {
  const require = createRequire(import.meta.url), { ws: WebSocket } = require('../../node_modules/playwright-core/lib/utilsBundle.js');
  const connect = net.Socket.prototype.connect, socketCalls = [];
  net.Socket.prototype.connect = function() { socketCalls.push('unexpected'); throw new Error('NO_SOCKET_ALLOWED_IN_PURE_AGENT_PROBE'); };
  try {
    for (const endpoint of ['ws://[::1]:64333/owned-qa-probe', 'ws://127.0.0.1:64333/owned-qa-probe', 'ws://localhost:64333/owned-qa-probe']) {
      const url = new URL(endpoint), expected = arOwnedSocketTarget([{ host: url.hostname, port: url.port }]); let captured;
      const agent = new http.Agent(); agent.createConnection = (options, callback) => {
        captured = { host: options.host, port: options.port, path: options.path, hasPath: Object.hasOwn(options, 'path') };
        assert.equal(captured.hasPath, true); assert.equal(captured.path, null);
        assert.equal(arOwnedSocketTarget([net._normalizeArgs([options])]).key, expected.key);
        queueMicrotask(() => callback(new Error('PURE_PROBE_STOP_BEFORE_SOCKET')));
      };
      const socket = new WebSocket(endpoint, [], { agent });
      await new Promise(resolve => { socket.on('error', () => {}); socket.on('close', resolve); }); agent.destroy();
      assert.ok(captured); assert.equal(captured.host, expected.host);
    }
    assert.deepEqual(socketCalls, []);
  } finally { net.Socket.prototype.connect = connect; }
});
test('a cancellation or deadline must reject subsequent owned allocations', () => {
  assert.doesNotThrow(() => assertARRuntimeActive(null));
  for (const reason of ['OWNED_AR_SIGINT', 'OWNED_AR_SIGTERM', 'OWNED_AR_600S_DEADLINE']) assert.throws(() => assertARRuntimeActive(reason), { name: 'ARRuntimeAbortError', message: reason });
});
test('same driver signal/deadline control preserves first cause and tears down only injected owned handles', async () => {
  for (const first of ['SIGINT', 'SIGTERM', 'deadline']) {
    const signals = new EventEmitter(), calls = [], ownChild = { exitCode: null, signalCode: null, stdio: [] }, socket = { destroyed: false }, foreign = { closed: false };
    let tick, timerCleared = false, ownerClosed = false, browserConnected = true, allocations = 0;
    const context = { close: async () => { calls.push('context.close'); } }, page = { close: async () => { calls.push('page.close'); } };
    const ffmpeg = { kill: signal => { calls.push('own.ffmpeg.' + signal); } };
    const control = createARRuntimeCancellation({ signals, deadlineMs: 600000, schedule: callback => { tick = callback; return 17; }, cancelTimer: id => { assert.equal(id, 17); timerCleared = true; }, getOwnedResources: () => ({ page, context, children: new Set([ffmpeg]) }) });
    assert.equal(signals.listenerCount('SIGINT'), 1); assert.equal(signals.listenerCount('SIGTERM'), 1);
    if (first === 'deadline') tick(); else signals.emit(first);
    assert.throws(() => { control.assertActive(); allocations++; }); assert.equal(allocations, 0);
    const reason = first === 'deadline' ? 'OWNED_AR_600S_DEADLINE' : 'OWNED_AR_' + first;
    assert.equal(control.reason, reason); signals.emit('SIGINT'); signals.emit('SIGTERM'); tick(); assert.equal(control.reason, reason); assert.equal(control.timedOut, true);
    const browserServer = { close: async () => { ownChild.exitCode = 0; ownerClosed = true; }, process: () => ownChild, kill: async () => { ownChild.signalCode = 'SIGKILL'; } };
    const browser = { close: async () => { browserConnected = false; }, isConnected: () => browserConnected };
    const server = { listening: true, close(callback) { this.listening = false; socket.destroyed = true; callback(); } };
    const cleanup = await closeOwnedVirtualTourPlayback({ context, browser, browserServer, server, ownedSockets: new Set([socket]), isBrowserServerClosed: () => ownerClosed });
    control.dispose(); control.dispose(); assert.equal(timerCleared, true); assert.equal(signals.listenerCount('SIGINT'), 0); assert.equal(signals.listenerCount('SIGTERM'), 0);
    assert.equal(cleanup.verified, true); assert.equal(foreign.closed, false); assert.ok(calls.includes('page.close')); assert.ok(calls.includes('context.close')); assert.ok(calls.includes('own.ffmpeg.SIGKILL'));
  }
});
test('frozen official marker inputs have exact index/count/pattern grammar', async () => {
  const generated = JSON.parse(await readBound(OFFICIAL_FIXTURE + '/generated-official-markers.json'));
  assert.equal(assertOfficialMarkers(generated), generated);
  const changed = structuredClone(generated); changed.markers[1].pattern += ' 256'; assert.throws(() => assertOfficialMarkers(changed));
  const duplicate = structuredClone(generated); duplicate.markers[1].index = 0; assert.throws(() => assertOfficialMarkers(duplicate));
});
test('default CLI plans without app/RAG environment and binds exact cancellation/support source', async () => {
  const child = spawnSync(process.execPath, ['scripts/h5p-ar-production-runtime-acceptance-seventh.mjs'], { cwd: ROOT, env: {}, encoding: 'utf8', timeout: 30000 });
  assert.equal(child.status, 0, child.stderr); assert.equal(child.stderr, '');
  const value = JSON.parse(child.stdout); assert.equal(value.stage, 'PREPARED_ONLY'); assert.deepEqual(value.profiles, ['native-link-popup']); assert.ok(value.sourceCount > 300);
  const plan = await makeARRuntimePlan();
  assert.equal(plan.scope, 'native-link-popup-supplement-only'); assert.equal(plan.wholeRunSuccess, false); assert.equal(plan.combinedAcceptance, false);
  assert.equal(plan.sourceBindings[FIFTH_REPORT], FIFTH_REPORT_SHA); assert.equal(plan.priorEvidence.success, false);
  for (const file of ['scripts/support/ar-runtime-observer.mjs', 'scripts/support/ar-runtime-cancellation.mjs', 'scripts/support/ar-runtime-cleanup.mjs', 'scripts/support/ar-runtime-fixture.mjs', 'scripts/support/ar-runtime-offline-transport.mjs', 'routes/create/services/arScavengerLinkSupport.js']) assert.equal(plan.sourceBindings[file], sha(await readBound(file)));
  assert.equal(plan.sourceBindings['node_modules/playwright-core/lib/utilsBundle.js'], sha(await readBound('node_modules/playwright-core/lib/utilsBundle.js')));
});
test('offline real store pin/create/materialization/seal/signed closure works without browser or DB', async () => {
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-production-offline-test-')); let fixture;
  const originalConnect = net.Socket.prototype.connect, originalFetch = globalThis.fetch, connections = [];
  net.Socket.prototype.connect = function() { connections.push('blocked'); throw new Error('OFFLINE_TEST_FORBIDS_ALL_NETWORK'); };
  globalThis.fetch = async () => { connections.push('fetch-blocked'); throw new Error('OFFLINE_TEST_FORBIDS_ALL_NETWORK'); };
  try {
    const { createOfflineARRuntimeFixture, AR_QA_OWNER, AR_QA_QUIZ } = await import('../support/ar-runtime-fixture.mjs');
    const generated = assertOfficialMarkers(JSON.parse(await readBound(OFFICIAL_FIXTURE + '/generated-official-markers.json')));
    const linkURL = 'http://127.0.0.1:12345/qa/link-sink';
    fixture = await createOfflineARRuntimeFixture({ storageRoot, generated, linkURL });
    assert.equal(fixture.records.length, 4); assert.equal(fixture.transportCalls.length, 2);
    assert.deepEqual(fixture.document.parameters, fixture.activity.parameters); assert.deepEqual(fixture.activity.metadata, fixture.template.metadata);
    assert.equal(fixture.document.packaging.arAssets.length, 9);
    assert.equal(fixture.link.document.packaging.arAssets.length, 8);
    assert.equal(fixture.link.document.parameters.markers[3].interaction.interaction.library, 'H5P.Link 1.3');
    assert.equal(fixture.link.document.parameters.markers[3].interaction.interaction.params.linkWidget.url, linkURL);
    assert.deepEqual(fixture.link.document.parameters, fixture.link.template.parameters);
    assert.deepEqual(fixture.link.activity.metadata, fixture.link.template.metadata);
    const profile = fixture.policy.prepareArScavengerPreviewDocument(fixture.document), linkProfile = fixture.policy.prepareArScavengerPreviewDocument(fixture.link.document);
    assert.equal(profile.popups, false); assert.deepEqual(profile.linkURLs, []);
    assert.equal(linkProfile.popups, true); assert.deepEqual(linkProfile.linkURLs, [linkURL]);
    assert.equal(fixture.policy.arScavengerPreviewSandbox(false, false), 'allow-scripts allow-same-origin');
    assert.equal(fixture.policy.arScavengerPreviewSandbox(false, true), 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    for (const selected of [fixture, fixture.link]) for (const asset of selected.activity.typedAssets) {
      const url = new URL(selected.mediaUrls[asset.path], 'http://127.0.0.1'); const parts = url.pathname.split('/');
      const file = await fixture.resolveAsset(parts[6], { versionId: parts[5], filename: parts.slice(7).join('/') });
      assert.equal(file.sha256, asset.sha256); assert.deepEqual(file.bytes, selected.activity.files.get(asset.path));
    }
    const media = fixture.activity.typedAssets[0], url = new URL(fixture.mediaUrls[media.path], 'http://127.0.0.1'), parts = url.pathname.split('/');
    await assert.rejects(fixture.resolveAsset(parts[6] + 'x', { versionId: parts[5], filename: media.path }));
    assert.equal(fixture.authorizationCalls.every(value => value.userId === AR_QA_OWNER && value.quizId === AR_QA_QUIZ), true);
    const html = await fixture.preview.renderNativeH5PPreview(fixture.document, { contentId: 'mixed-' + fixture.question._id, mediaUrls: fixture.mediaUrls, xapiBridge: { questionId: fixture.question._id } });
    assert.match(html, /ar-scavenger-native-v1/u); assert.match(html, /originalNativeReset/u); assert.match(html, /tlef:h5p-xapi/u); assert.match(html, /ar-assets/u);
    const mixed = fixture.preview.renderMixedActivityPreview({ items: [{ url: '/qa/player/mixed', ...fixture.scoring.arScavengerMixedScoringAttributes(fixture.question, { contentId: 'mixed-' + fixture.question._id }) }], scoreEndpoint: '/qa/aggregate' });
    assert.match(mixed, /data-scored="pending"/u); assert.match(mixed, /allow-scripts allow-same-origin/u); assert.match(mixed, /\/qa\/aggregate/u);
    // Serving one valid marker must still reject any changed model/pattern in
    // the whole store closure; do not conceal a broken package behind one file.
    const pattern = fixture.activity.assets.find(value => value.path.endsWith('.txt'));
    await fs.writeFile(path.join(storageRoot, fixture.activity.id, pattern.storageFile), Buffer.from('changed'));
    await assert.rejects(fixture.resolveAsset(parts[6], { versionId: parts[5], filename: media.path }));
    assert.deepEqual(connections, []);
  } finally { fixture?.dispose(); net.Socket.prototype.connect = originalConnect; globalThis.fetch = originalFetch; await fs.rm(storageRoot, { recursive: true, force: true }); }
});

// Pure fake targets model document replacement/listener loss without browser,
// camera, native event injection, server or network. Actual driver never emits.
function observerHarness() {
  class Target {
    constructor(properties = {}) { Object.assign(this, properties); this.listeners = new Map(); }
    addEventListener(type, listener) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(listener); }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
    emit(type, event = {}) { for (const listener of [...this.listeners.get(type) || []]) listener({ type, ...event }); }
    count(type) { return this.listeners.get(type)?.size || 0; }
  }
  const marker = new Target({ id: '0', getAttribute: name => name === 'url' ? '/patterns/placeholder-0.txt' : null });
  const doc = name => new Target({ URL: 'http://127.0.0.1/' + name, readyState: 'complete', querySelectorAll: selector => selector === 'a-marker' ? [marker] : [] });
  const documentA = doc('document-a'), window = new Target({ location: { href: documentA.URL }, performance: { timeOrigin: 1 } });
  const dispatcher = new Target(); dispatcher.on = dispatcher.addEventListener.bind(dispatcher); dispatcher.off = dispatcher.removeEventListener.bind(dispatcher);
  window.H5P = { externalDispatcher: dispatcher }; let timerId = 0; const timers = new Map();
  const context = vm.createContext({ window, document: documentA, setInterval: callback => { timers.set(++timerId, callback); return timerId; }, clearInterval: id => timers.delete(id) });
  const install = options => new vm.Script('(' + installARRuntimeObserver.toString() + ')(' + JSON.stringify(options) + ')').runInContext(context);
  const button = { textContent: 'Start', tagName: 'BUTTON', className: 'native', closest() { return this; }, getAttribute: () => null };
  return { Target, doc, marker, dispatcher, documentA, window, context, timers, install, button };
}
test('read-only observer registration is idempotent and preserves observed event inputs unchanged', () => {
  const h = observerHarness(), first = h.install({ reason: 'context-init' });
  assert.equal(first.reused, false); assert.equal(first.currentDocumentMatches, true); assert.equal(h.documentA.count('click'), 1); assert.equal(h.timers.size, 1); assert.equal(h.dispatcher.count('xAPI'), 1);
  const second = h.install({ reason: 'repeat' }); assert.equal(second.reused, true); assert.equal(h.documentA.count('click'), 1); assert.equal(h.timers.size, 1); assert.equal(h.dispatcher.count('xAPI'), 1);
  const statement = { result: { score: { raw: 1, max: 2 } } }, before = JSON.stringify(statement);
  h.documentA.emit('click', { target: h.button, isTrusted: true }); h.marker.emit('markerFound'); h.dispatcher.emit('xAPI', { data: { statement } });
  assert.equal(h.window.__AR_PRODUCTION_QA.trusted.length, 1); assert.equal(h.window.__AR_PRODUCTION_QA.markers.length, 1); assert.equal(h.window.__AR_PRODUCTION_QA.statements.length, 1); assert.equal(JSON.stringify(statement), before);
  h.window.__AR_PRODUCTION_QA_REGISTRATION.dispose(); assert.equal(h.documentA.count('click'), 0); assert.equal(h.marker.count('markerFound'), 0); assert.equal(h.timers.size, 0); assert.equal(h.dispatcher.count('xAPI'), 0);
});
test('explicit live-document rebind restores lost listeners even when Document identity is unchanged', () => {
  const h = observerHarness(); h.install({ reason: 'early' }); h.documentA.listeners.clear();
  h.documentA.emit('click', { target: h.button, isTrusted: true }); assert.equal(h.window.__AR_PRODUCTION_QA.trusted.length, 0);
  const rebound = h.install({ force: true, reason: 'live-native-ready-before-start' });
  assert.equal(rebound.previousSameDocument, true); assert.equal(rebound.generation, 2); assert.equal(rebound.previous.counts.trusted, 0);
  assert.equal(h.documentA.count('click'), 1); assert.equal(h.dispatcher.count('xAPI'), 1); assert.equal(h.timers.size, 1);
  h.documentA.emit('click', { target: h.button, isTrusted: true }); assert.equal(h.window.__AR_PRODUCTION_QA.trusted.length, 1);
  h.window.__AR_PRODUCTION_QA_REGISTRATION.dispose();
});
test('observer records replaced Document lifecycle, detaches old targets and sees only the new document', () => {
  const h = observerHarness(); h.install({ reason: 'early' });
  const documentB = h.doc('document-b'); h.context.document = documentB; h.window.location.href = documentB.URL;
  for (const callback of h.timers.values()) callback(); assert.equal(h.window.__AR_PRODUCTION_QA.lifecycle.observedDocumentChange, true);
  const rebound = h.install({ force: true, reason: 'live-native-ready-before-start' });
  assert.equal(rebound.previousSameDocument, false); assert.equal(rebound.previous.documentURLAtInstall, h.documentA.URL); assert.equal(rebound.documentURLAtInstall, documentB.URL); assert.equal(rebound.previous.observedDocumentChange, true);
  assert.equal(h.documentA.count('click'), 0); assert.equal(documentB.count('click'), 1); assert.equal(h.timers.size, 1); assert.equal(h.dispatcher.count('xAPI'), 1);
  h.documentA.emit('click', { target: h.button, isTrusted: true }); assert.equal(h.window.__AR_PRODUCTION_QA.trusted.length, 0);
  documentB.emit('click', { target: h.button, isTrusted: true }); assert.equal(h.window.__AR_PRODUCTION_QA.trusted.length, 1);
  h.window.emit('pagehide'); assert.equal(h.window.__AR_PRODUCTION_QA_REGISTRATION.active, false); assert.equal(h.timers.size, 0);
});
