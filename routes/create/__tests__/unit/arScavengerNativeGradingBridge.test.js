// Offline transport tests. Synthetic native APIs/xAPI inputs do not establish
// real camera recognition, answer playback or external Canvas grade return.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { describe, expect, jest, test } from '@jest/globals';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { certifyArScavengerPreviewDocument } from '../../services/arScavengerPreviewPolicy.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../services/h5pNativePreviewService.js';
import { AR_SCAVENGER_SCORING_POLICY as policyId, arScavengerMixedScoringAttributes } from '../../services/arScavengerScoringPolicy.js';

const rootContentId = 'mixed-160000000000000000000001', origin = 'https://create.example.test', pathname = '/owned/ar/1';
const binding = { policyId, rootContentId, rootSubContentId: 'preview-container', rootIdentityProfile: 'wrapped-root',
  rootActivityId: origin + pathname + '?subContentId=preview-container' };
const nativeBundle = readFileSync(new URL('../../h5p-libs/H5P.ARScavenger-1.4/dist/h5p-ar-scavenger.js', import.meta.url), 'utf8');
const nativeQuitSource = /\.handleCompleted=(function\(\)\{setTimeout\([\s\S]+?\}),[a-z_$][\w$]*\.handleScreenOrientationChanged=/u.exec(nativeBundle)?.[1];
if (!nativeQuitSource?.includes('setTimeout') || !nativeQuitSource.includes('this.trigger(e)')) throw new Error('Review the pinned native deferred Quit method before adapting this fixture.');
function statement({ raw = 0, max = 2, verb = 'answered', changes = {} } = {}) {
  return { object: { id: binding.rootActivityId, definition: { extensions: {
    'http://h5p.org/x-api/h5p-local-content-id': rootContentId,
    'http://h5p.org/x-api/h5p-subContentId': 'preview-container'
  } } }, context: { contextActivities: { category: [{ id: 'http://h5p.org/libraries/H5P.ARScavenger-1.4' }] } },
  verb: { id: `http://adlnet.gov/expapi/verbs/${verb}` }, result: { score: { raw, max } }, ...changes };
}
async function source() {
  const f = arScavengerOwnedFixture();
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: name => f.files.get(name) });
  const document = { ...f.source, packaging: { arScavenger: { assets: admitted.typedAssets },
    arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: Buffer.from(f.files.get(asset.path)) })) } };
  await certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files });
  return document;
}
async function player({ manual = false, controls = true, throwsOnReset = false } = {}) {
  const document = await source(), callbacks = {}, postMessage = jest.fn(), parent = { postMessage }, status = {};
  let interval, emitCallback, score = manual ? null : 0, nextStatement, scheduleError = false, triggerError = false;
  const nativeTimers = [];
  const children = document.parameters.markers.map(marker => marker.actionType === 'model' ? null : ({
    subContentId: marker.interaction.interaction.subContentId,
    libraryInfo: { versionedName: marker.interaction.interaction.library },
    ...(marker.interaction.interaction.library.startsWith('H5P.SingleChoiceSet ') ? { getScore: () => score, getMaxScore: () => 1 } : {})
  }));
  const reset = jest.fn(function(value) { score = 0; if (throwsOnReset) throw new Error('native reset error'); return value; });
  const instance = { contentId: rootContentId, subContentId: 'preview-container', libraryInfo: { versionedName: document.library },
    content: { instances: children, reset, ...(controls ? { titlebar: {}, camera: {} } : {}) },
    getMaxScore: () => 2, on() {}, attach: jest.fn(),
    getXAPIData: () => ({ children: [], statement: nextStatement || statement({ raw: typeof score === 'number' ? score * 2 : 0 }) }) };
  const container = { ready: callback => callback(), toggleClass() {} };
  const H5PIntegration = { contents: { ['cid-' + rootContentId]: {} } };
  const H5P = { jQuery: () => container, init() {}, instances: [], trigger() {}, newRunnable: jest.fn(() => instance),
    externalDispatcher: { on: (_name, callback) => { emitCallback = callback; } }, XAPIEvent: function() { this.data = {}; } };
  const nativeTrigger = jest.fn(function(event) {
    if (triggerError) throw new Error('native trigger error');
    emitCallback?.(event); return 'native trigger result';
  });
  instance.trigger = nativeTrigger;
  const nativeQuit = jest.fn(vm.runInNewContext('(' + nativeQuitSource + ')', {
    H5P, setTimeout: callback => { if (scheduleError) throw new Error('native scheduling error'); nativeTimers.push(callback); }
  }));
  instance.handleCompleted = nativeQuit;
  H5P.XAPIEvent.prototype.getContentXAPIId = jest.fn(root => H5PIntegration.contents['cid-' + root.contentId].url + '?subContentId=' + root.subContentId);
  const window = { parent, location: { origin, pathname }, addEventListener: (name, callback) => { callbacks[name] = callback; },
    setInterval: callback => { interval = callback; return 1; }, clearInterval: jest.fn(), setTimeout() {} };
  Object.defineProperty(window, 'H5PIntegration', { get: () => H5PIntegration, set: value => Object.assign(H5PIntegration, value) });
  const html = await renderNativeH5PPreview(document, { contentId: rootContentId, xapiBridge: { questionId: 'owned' } });
  const context = vm.createContext({
    H5P, H5PIntegration, window, document: { createElement: () => ({}), getElementById: id => id === 'ar-scavenger-score-status' ? status : null }
  });
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  vm.runInContext(scripts.find(script => script.includes('window.H5PIntegration =')), context);
  vm.runInContext(scripts.at(-1), context);
  expect(H5P.XAPIEvent.prototype.getContentXAPIId).toHaveBeenCalledWith(instance);
  expect(H5P.XAPIEvent.prototype.getContentXAPIId.mock.results[0].value).toBe(binding.rootActivityId);
  return { instance, reset, nativeQuit, nativeTrigger, postMessage, status, window, callbacks, interval: () => interval(),
    setScore: value => { score = value; }, emit: value => emitCallback({ data: { statement: value } }),
    setScheduleError: value => { scheduleError = value; }, setTriggerError: value => { triggerError = value; },
    flush: () => nativeTimers.shift()?.(),
    quit: value => { nextStatement = value; const result = instance.handleCompleted(); nativeTimers.shift()?.(); nextStatement = undefined; return result; },
    request: (changes = {}, from = parent) => callbacks.message({ source: from, data: {
      type: 'tlef:h5p-score-eligibility-request', ...binding, scoringSession: 'load-1', ...changes
    } }) };
}
function shell() {
  const items = [{ title: 'AR', url: origin + pathname + '?token=private',
    ...arScavengerMixedScoringAttributes({ type: 'ar-scavenger' }, { contentId: rootContentId }) },
  { title: 'Other scored activity', url: '/other', scored: true }];
  const load = [], statuses = items.map(() => ({})), requests = [];
  const frames = items.map((item, index) => ({ dataset: { src: item.url, scored: index ? 'true' : 'pending',
    ...(index ? {} : { scorePolicy: policyId, rootContentId, rootSubContentId: 'preview-container' }) },
  contentWindow: { postMessage: message => requests.push(message) }, style: {},
  addEventListener: (_name, callback) => { load[index] = callback; },
  closest: () => ({ dataset: {}, querySelector: () => statuses[index] }) }));
  let handler;
  const fetch = jest.fn(), html = renderMixedActivityPreview({ items, scoreEndpoint: '/observe-only' });
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { URL, fetch,
    document: { baseURI: origin + '/mixed', querySelectorAll: () => frames, body: { scrollHeight: 1 }, documentElement: { scrollHeight: 1 } },
    window: { parent: { postMessage() {} }, addEventListener: (_name, callback) => { handler = callback; }, setInterval() {} }
  });
  frames.forEach((_frame, index) => load[index]());
  const send = (index, data, from = frames[index].contentWindow) => handler({ source: from, data });
  const message = data => ({ ...binding, scoringSession: frames[0].dataset.scoringSession, attempt: Number(frames[0].dataset.scoreAttempt), ...data });
  return { frames, requests, load, fetch, statuses, send,
    eligible: (status = 'graded', maxScore = 2, changes = {}, from) => send(0, message({ type: 'tlef:h5p-score-eligibility', status, maxScore, ...changes }), from),
    score: (value = statement(), changes = {}) => send(0, message({ type: 'tlef:h5p-xapi', statement: value, ...changes })),
    reset: (attempt = 1, changes = {}, from) => send(0, message({ type: 'tlef:h5p-score-reset', attempt, ...changes }), from),
    other: () => send(1, { type: 'tlef:h5p-xapi', statement: statement({ raw: 1, max: 1 }) }) };
}

describe('AR sealed native bridge and Mixed transport grading', () => {
  test('unsealed and copied roots fail before rendering or granting a camera profile', async () => {
    await expect(renderNativeH5PPreview(arScavengerOwnedFixture().source)).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
    await expect(renderNativeH5PPreview({ ...await source() })).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
  });
  test('only exact native root answered is forwarded after a matching parent handshake', async () => {
    const p = await player(); p.emit(statement()); expect(p.postMessage).not.toHaveBeenCalled();
    p.request({}, {}); p.request({ rootActivityId: 'foreign' }); expect(p.postMessage).not.toHaveBeenCalled();
    p.request(); expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ status: 'graded', maxScore: 2, attempt: 0, ...binding });
    for (const value of [statement({ verb: 'completed' }), statement({ max: 1 }), statement({ raw: 3 }),
      statement({ changes: { object: { id: 'foreign' } } }), statement({ changes: { context: { contextActivities: { parent: [] } } } })]) p.emit(value);
    expect(p.postMessage.mock.calls.filter(([value]) => value.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.emit(statement({ raw: 1 })); expect(p.postMessage.mock.calls.filter(([value]) => value.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.quit(statement({ raw: 1 })); expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'tlef:h5p-xapi', attempt: 0, ...binding });
  });
  test('camera readiness and manual grading stay pending until actual read-only APIs are ready', async () => {
    const p = await player({ manual: true, controls: false }); p.request();
    expect(p.postMessage.mock.calls.at(-1)[0].status).toBe('pending');
    p.instance.content.titlebar = {}; p.instance.content.camera = {}; p.interval();
    expect(p.postMessage.mock.calls.at(-1)[0].status).toBe('manual-pending'); expect(p.status.hidden).toBe(false);
    p.setScore(0); p.interval(); expect(p.postMessage.mock.calls.at(-1)[0].status).toBe('graded');
    p.callbacks.pagehide(); expect(p.window.clearInterval).toHaveBeenCalledWith(1);
  });
  test.each([false, true])('native reset receiver/arguments/result/error remain intact; attempts advance (throws=%s)', async throwsOnReset => {
    const p = await player({ throwsOnReset }); p.request();
    if (throwsOnReset) expect(() => p.instance.content.reset('native-result')).toThrow('native reset error');
    else expect(p.instance.content.reset('native-result')).toBe('native-result');
    expect(p.reset.mock.contexts[0]).toBe(p.instance.content); expect(p.reset).toHaveBeenCalledWith('native-result');
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-score-reset').at(-1)[0]).toMatchObject({ ...binding, attempt: 1 });
    p.quit(statement()); expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'tlef:h5p-xapi', attempt: 1 });
  });
  test('actual pinned native deferred Quit queued before Retry cannot acquire the new attempt', async () => {
    const p = await player(); p.request(); p.setScore(1);
    expect(p.instance.handleCompleted('native-argument')).toBeUndefined();
    expect(p.nativeQuit.mock.contexts[0]).toBe(p.instance); expect(p.nativeQuit).toHaveBeenCalledWith('native-argument');
    p.instance.content.reset();
    p.flush();
    // The native event is still delivered unchanged, including its native
    // score computed after reset. Only CREATE's grade bridge declines it.
    expect(p.nativeTrigger).toHaveBeenCalledTimes(1);
    expect(p.nativeTrigger.mock.calls[0][0].data.statement.result.score).toEqual({ raw: 0, max: 2 });
    expect(p.postMessage.mock.calls.filter(([message]) => message.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.setScore(1); p.quit();
    const forwarded = p.postMessage.mock.calls.filter(([message]) => message.type === 'tlef:h5p-xapi');
    expect(forwarded).toHaveLength(1); expect(forwarded[0][0]).toMatchObject({ ...binding, attempt: 1 });
    expect(forwarded[0][0].statement).toBe(p.nativeTrigger.mock.calls[1][0].data.statement);
  });
  test('multiple queued Quits retain FIFO epochs across reset, and replay cannot consume a future reservation', async () => {
    const p = await player(); p.request();
    p.instance.handleCompleted(); p.instance.content.reset(); p.instance.handleCompleted();
    p.flush(); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.flush(); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(1);
    const previous = p.nativeTrigger.mock.calls[1][0];
    p.instance.handleCompleted();
    expect(p.instance.trigger(previous)).toBe('native trigger result');
    p.flush(); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(2);
  });
  test('child and foreign statements cannot steal a queued actual root Quit origin', async () => {
    const p = await player(); p.request(); p.instance.handleCompleted();
    const foreign = { data: { statement: statement({ changes: { object: { id: 'foreign' } } }) } };
    const child = { data: { statement: statement({ changes: { context: { contextActivities: { parent: [{ id: 'parent' }] } } } }) } };
    p.instance.trigger(foreign); p.instance.trigger(child);
    expect(p.nativeTrigger).toHaveBeenCalledTimes(2);
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.flush(); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(1);
  });
  test('synchronous native scheduling errors clean only their own Quit reservation and remain observable', async () => {
    const p = await player(); p.request(); p.instance.handleCompleted('already-pending'); p.setScheduleError(true);
    expect(() => p.instance.handleCompleted('native-error')).toThrow('native scheduling error');
    expect(p.nativeQuit.mock.contexts[0]).toBe(p.instance);
    p.setScheduleError(false); p.instance.content.reset(); p.instance.handleCompleted('new-attempt');
    p.flush(); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.flush();
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(1);
    expect(p.postMessage.mock.calls.at(-1)[0].attempt).toBe(1);
  });
  test('a native deferred trigger exception consumes its origin once and cannot poison the next Quit', async () => {
    const p = await player(); p.request(); p.instance.handleCompleted(); p.setTriggerError(true);
    expect(() => p.flush()).toThrow('native trigger error');
    p.setTriggerError(false); p.instance.content.reset(); p.quit(statement({ raw: 1 }));
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(1);
    expect(p.postMessage.mock.calls.at(-1)[0].attempt).toBe(1);
  });
  test('native trigger receiver, arguments, result and exceptions remain unchanged', async () => {
    const p = await player(); p.request();
    const event = { data: { statement: statement({ verb: 'completed' }) } }, extra = { unchanged: true };
    expect(p.instance.trigger(event, extra)).toBe('native trigger result');
    expect(p.nativeTrigger.mock.contexts[0]).toBe(p.instance); expect(p.nativeTrigger).toHaveBeenCalledWith(event, extra);
    p.setTriggerError(true);
    expect(() => p.instance.trigger(event)).toThrow('native trigger error');
    p.setTriggerError(false); p.quit(statement({ raw: 1 }));
    expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'tlef:h5p-xapi', attempt: 0 });
  });
  test('Mixed waits for eligibility, rejects child/foreign/stale values, then includes the exact native denominator', () => {
    const s = shell(); s.other(); expect(s.fetch).not.toHaveBeenCalled();
    s.eligible('graded', 2, {}, {}); s.eligible('graded', 2, { rootActivityId: 'foreign' });
    expect(s.frames[0].dataset.scored).toBe('pending');
    s.eligible(); s.score(statement({ verb: 'completed' })); s.score(statement({ max: 1 })); s.score(statement(), { attempt: 99 });
    expect(s.fetch).not.toHaveBeenCalled(); s.score(statement({ raw: 1 }));
    expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 2, maxScore: 3 });
    expect(s.requests[0].rootActivityId).toBe(binding.rootActivityId); expect(s.requests[0].rootActivityId).not.toContain('private');
  });
  test('Retry clears the old score and rejects queued prior attempts and sessions', () => {
    const s = shell(); s.other(); s.eligible(); s.score(statement({ raw: 1 })); expect(s.fetch).toHaveBeenCalledTimes(1);
    s.reset(1, {}, {}); s.reset(1, { rootActivityId: 'foreign' }); expect(s.frames[0].dataset.scored).toBe('true');
    s.reset(); expect(s.frames[0].dataset.scored).toBe('pending'); s.score(statement({ raw: 2 }), { attempt: 0 });
    s.eligible('graded', 2, { attempt: 0 }); expect(s.frames[0].dataset.scored).toBe('pending');
    s.eligible(); s.score(statement({ raw: 2 }), { attempt: 0 }); expect(s.fetch).toHaveBeenCalledTimes(1);
    s.score(statement({ raw: 2 })); expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 3, maxScore: 3 });
    const old = s.frames[0].dataset.scoringSession; s.load[0]();
    s.eligible('graded', 2, { scoringSession: old }); s.score(statement(), { scoringSession: old });
    expect(s.frames[0].dataset.scored).toBe('pending'); expect(s.fetch).toHaveBeenCalledTimes(2);
  });
  test.each(['ungraded', 'manual-pending'])('%s removes AR from automatic denominator', status => {
    const s = shell(); s.other(); s.eligible(status, status === 'ungraded' ? 0 : 2);
    expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 1, maxScore: 1 });
    if (status === 'manual-pending') expect(s.statuses[0].textContent).toContain('AR activity');
  });
});
