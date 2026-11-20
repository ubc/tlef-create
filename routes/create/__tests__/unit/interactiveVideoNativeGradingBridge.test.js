import vm from 'node:vm';
import { describe, expect, jest, test } from '@jest/globals';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../services/h5pNativePreviewService.js';
import { INTERACTIVE_VIDEO_SCORING_POLICY as policyId, interactiveVideoMixedScoringAttributes } from '../../services/interactiveVideoScoringPolicy.js';

const rootContentId = 'mixed-190000000000000000000001', childId = '19000000-0000-4000-8000-000000000001';
const binding = { policyId, rootContentId, rootSubContentId: 'preview-container' };
function statement({ root = rootContentId, child = 'preview-container', verb = 'completed', raw = 0, max = 1 } = {}) {
  return { object: { definition: { extensions: {
    'http://h5p.org/x-api/h5p-local-content-id': root,
    'http://h5p.org/x-api/h5p-subContentId': child
  } } }, verb: { id: `http://adlnet.gov/expapi/verbs/${verb}` }, result: { score: { raw, max } } };
}
async function player({ manual = false, autoControls = true } = {}) {
  const callbacks = {}, rootHandlers = {}, postMessage = jest.fn(), parent = { postMessage }, status = {};
  let eventHandler, interval, score = manual ? null : 0, controls = false;
  const child = { subContentId: childId, libraryInfo: { versionedName: 'H5P.SingleChoiceSet 1.11' }, getScore: () => score, getMaxScore: () => 1 };
  const instance = { hasStar: true, isSubmitButtonEnabled: true, interactions: [{ getInstance: () => child }],
    getMaxScore: () => controls ? 1 : 0, on: (name, cb) => { rootHandlers[name] = cb; },
    attach: jest.fn(() => { if (autoControls) { controls = true; rootHandlers.controls(); } }) };
  const container = { ready: callback => callback(), toggleClass: jest.fn() };
  const H5P = { jQuery: () => container, init() {}, instances: [], trigger: jest.fn(),
    newRunnable: jest.fn((runnable, id, attached) => { expect(attached).toBeUndefined(); return instance; }),
    externalDispatcher: { on: (name, callback) => { if (name === 'xAPI') eventHandler = callback; } } };
  const document = { createElement: () => ({}), getElementById: id => id === 'interactive-video-score-status' ? status : null };
  const window = { parent, addEventListener: (name, callback) => { callbacks[name] = callback; },
    setInterval: callback => { interval = callback; return 1; }, clearInterval: jest.fn(), setTimeout() {} };
  const source = { library: 'H5P.InteractiveVideo 1.28', metadata: { title: 'Teacher source', preloadedDependencies: [{ machineName: 'H5P.InteractiveVideo', majorVersion: 1, minorVersion: 28 }] },
    parameters: { interactiveVideo: { assets: { endscreens: [{ time: 1 }], interactions: [{ action: { library: 'H5P.SingleChoiceSet 1.11', subContentId: childId, params: {} } }] } } } };
  const before = structuredClone(source);
  const html = await renderNativeH5PPreview(source, { contentId: rootContentId, xapiBridge: { questionId: 'owned' } });
  vm.runInNewContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1], { H5P, document, window });
  expect(source).toEqual(before);
  const request = (session = 'load-1', change = {}, from = parent) => callbacks.message({ source: from, data: {
    type: 'tlef:h5p-score-eligibility-request', ...binding, scoringSession: session, ...change
  } });
  const emit = s => eventHandler({ data: { statement: s } });
  return { instance, postMessage, request, emit, status, interval: () => interval(), setScore: value => { score = value; },
    controls: () => { controls = true; rootHandlers.controls(); }, window, callbacks };
}
function shell(count = 1) {
  const items = Array.from({ length: count }, (_, index) => ({ title: `Video ${index}`, url: `/owned/${index}`,
    ...interactiveVideoMixedScoringAttributes({ type: 'interactive-video' }, { contentId: index ? rootContentId + '-' + index : rootContentId }) }));
  items.push({ title: 'Memory', url: '/memory', scored: true });
  const statuses = items.map(() => ({})), load = [], requests = [];
  const frames = items.map((item, index) => ({ dataset: { src: item.url, scored: item.scorePolicy ? 'pending' : 'true',
    ...(item.scorePolicy ? { scorePolicy: item.scorePolicy, rootContentId: item.rootContentId, rootSubContentId: item.rootSubContentId } : {}) },
  contentWindow: { postMessage: message => requests.push({ index, message }) }, addEventListener: (name, cb) => { if (name === 'load') load[index] = cb; },
  closest: () => ({ dataset: {}, querySelector: () => statuses[index] }) }));
  const html = renderMixedActivityPreview({ items, scoreEndpoint: '/observe-only' }), fetch = jest.fn(); let handler;
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document: { querySelectorAll: () => frames, body: { scrollHeight: 1 }, documentElement: { scrollHeight: 1 } },
    window: { parent: { postMessage() {} }, addEventListener: (name, cb) => { if (name === 'message') handler = cb; }, setInterval() {} }, fetch
  });
  const send = (index, data, from = frames[index].contentWindow) => handler({ source: from, data });
  frames.forEach((frame, index) => load[index]());
  const eligible = (index, status = 'graded', maxScore = 1, changes = {}) => send(index, {
    type: 'tlef:h5p-score-eligibility', policyId, rootContentId: frames[index].dataset.rootContentId,
    rootSubContentId: 'preview-container', scoringSession: frames[index].dataset.scoringSession, status, maxScore, ...changes
  });
  const score = (index, s = statement(), changes = {}) => send(index, {
    type: 'tlef:h5p-xapi', policyId, scoringSession: frames[index].dataset.scoringSession, statement: s, ...changes
  });
  return { frames, fetch, send, eligible, score, requests, load, statuses };
}

describe('Interactive Video native bridge and source-dependent Mixed grading', () => {
  test('subscribes before attach, reports pending until native controls and never forwards initial snapshot/child events', async () => {
    const p = await player({ autoControls: false });
    expect(p.instance.attach).toHaveBeenCalledTimes(1);
    p.request();
    expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'tlef:h5p-score-eligibility', status: 'pending' });
    p.emit(statement()); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.controls(); expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ status: 'graded', maxScore: 1 });
    for (const args of [{ verb: 'answered' }, { child: childId }, { root: 'foreign' }, { max: 0 }, { raw: NaN }, { raw: '1' }, { raw: 2 }]) p.emit(statement(args));
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.emit(statement()); p.emit(statement({ raw: 1 }));
    expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(2);
  });
  test('requires current parent/root handshake, includes session and clears polling on teardown', async () => {
    const p = await player(); p.emit(statement()); expect(p.postMessage).not.toHaveBeenCalled();
    p.request('foreign', {}, {}); p.request('foreign', { rootContentId: 'other' }); expect(p.postMessage).not.toHaveBeenCalled();
    p.request('load-2'); p.emit(statement());
    expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'tlef:h5p-xapi', ...binding, scoringSession: 'load-2' });
    p.callbacks.pagehide(); expect(p.window.clearInterval).toHaveBeenCalledWith(1);
  });
  test('shows pending manual grading instead of wrong zero and updates through read-only native polling', async () => {
    const p = await player({ manual: true }); p.request();
    expect(p.status.hidden).toBe(false); expect(p.status.textContent).toContain('Manual grading pending');
    p.emit(statement()); expect(p.postMessage.mock.calls.filter(([m]) => m.type === 'tlef:h5p-xapi')).toHaveLength(0);
    p.setScore(0); p.interval(); expect(p.status.hidden).toBe(true);
    expect(p.postMessage.mock.calls.at(-1)[0]).toMatchObject({ status: 'graded' });
    p.emit(statement()); expect(p.postMessage.mock.calls.at(-1)[0].type).toBe('tlef:h5p-xapi');
  });
  test('waits for eligibility, then excludes zero/manual sources while retaining a real Memory score', () => {
    const s = shell(2); s.score(2, statement({ raw: 1 })); expect(s.fetch).not.toHaveBeenCalled();
    s.eligible(0, 'ungraded', 0); expect(s.fetch).not.toHaveBeenCalled();
    s.eligible(1, 'manual-pending', 1);
    expect(s.frames.map(f => f.dataset.scored)).toEqual(['false', 'false', 'true']);
    expect(s.statuses[1].textContent).toContain('Manual grading pending');
    expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 1, maxScore: 1 });
  });
  test('a graded IV waits for exact positive-max root completed and includes its denominator', () => {
    const s = shell(); s.score(1, statement({ raw: 1 })); s.eligible(0, 'graded', 2);
    for (const args of [{ verb: 'answered', max: 2 }, { child: childId, max: 2 }, { root: 'foreign', max: 2 }, { max: 1 }, { raw: Infinity, max: 2 }, { max: 0 }]) s.score(0, statement(args));
    expect(s.fetch).not.toHaveBeenCalled();
    s.score(0, statement({ raw: 0, max: 2 }));
    expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 1, maxScore: 3 });
    s.score(0, statement({ raw: 2, max: 2 }));
    expect(JSON.parse(s.fetch.mock.calls.at(-1)[1].body)).toEqual({ score: 3, maxScore: 3 });
  });
  test('rejects foreign frames/policies/root pairs and old per-load sessions, including same WindowProxy reload', () => {
    const s = shell(); s.score(1, statement({ raw: 1 }));
    const first = s.requests[0].message;
    s.send(0, { ...first, type: 'tlef:h5p-score-eligibility', status: 'graded', maxScore: 1 }, {});
    for (const change of [{ rootContentId: 'foreign' }, { rootSubContentId: childId }, { policyId: 'model' }, { scoringSession: 'old' }, { maxScore: Infinity }]) s.eligible(0, 'graded', 1, change);
    expect(s.frames[0].dataset.scored).toBe('pending'); expect(s.fetch).not.toHaveBeenCalled();
    s.eligible(0); const old = s.frames[0].dataset.scoringSession; s.load[0]();
    expect(s.frames[0].dataset.scored).toBe('pending');
    s.eligible(0, 'graded', 1, { scoringSession: old }); s.score(0, statement(), { scoringSession: old });
    expect(s.fetch).not.toHaveBeenCalled();
    s.eligible(0); s.score(0, statement()); expect(s.fetch).toHaveBeenCalledTimes(1);
  });
});
