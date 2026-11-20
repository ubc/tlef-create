// Exact disposable candidate with actual core/Question dependencies. JSDOM
// events are untrusted; this is lifecycle regression, not browser hit testing.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { imageMultipleHotspotNativeFixture } from '../../e2e/support/imageMultipleHotspotNativeFixtures.mjs';

assert.ok(process.argv[2], 'A disposable candidate library is required');
const candidate = path.resolve(process.argv[2]);
const base = path.resolve('routes/create/h5p-libs');
const read = name => fs.readFile(name, 'utf8');
const handles = [], observations = [];
let id = 17100, nativeClicks = 0;
async function player(options = {}) {
  const fixture = imageMultipleHotspotNativeFixture(options);
  const before = JSON.stringify(fixture.params);
  const dom = new JSDOM('<!doctype html><body><div id="audit"></div></body>', {
    url: 'https://offline.invalid/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  w.fetch = () => { throw Error('NETWORK_FORBIDDEN'); };
  w.XMLHttpRequest = class { constructor() { throw Error('NETWORK_FORBIDDEN'); } };
  const contentId = ++id;
  w.H5PIntegration = { url: '/offline', baseUrl: 'https://offline.invalid', postUserStatistics: false,
    l10n: { H5P: {} }, contents: { [`cid-${contentId}`]: { library: fixture.library,
      metadata: fixture.metadata, jsonContent: before } } };
  for (const file of ['jquery.js', 'h5p-jquery-bridge.js', 'h5p-event-dispatcher.js', 'h5p-content-type.js',
    'h5p.js', 'h5p-x-api-event.js', 'h5p-x-api.js']) w.eval(await read(path.resolve('routes/create/h5p-core/js', file)));
  const loaded = new Set();
  async function load(library) {
    const directory = library.replace(' ', '-');
    if (loaded.has(directory)) return;
    const folder = directory === 'H5P.ImageMultipleHotspotQuestion-1.0' ? candidate : path.join(base, directory);
    const descriptor = JSON.parse(await read(path.join(folder, 'library.json')));
    for (const dep of descriptor.preloadedDependencies || []) await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);
    for (const asset of descriptor.preloadedJs || []) w.eval(await read(path.join(folder, asset.path)));
    loaded.add(directory);
  }
  await load(fixture.library);
  const instance = w.H5P.newRunnable({ library: fixture.library, params: w.JSON.parse(before), metadata: fixture.metadata }, contentId);
  const events = [];
  instance.on('xAPI', event => events.push(JSON.parse(JSON.stringify(event.data.statement))));
  instance.attach(w.H5P.jQuery(w.document.querySelector('#audit')));
  const p = { dom, w, instance, fixture, events, before, loaded };
  handles.push(p);
  assert.equal(instance.getScore(), 0);
  assert.equal(instance.getAnswerGiven(), false);
  assert.equal(retry(p), null);
  return p;
}
const regions = p => [...p.w.document.querySelectorAll('.image-hotspot')];
const retry = p => p.w.document.querySelector('.h5p-question-retry-button');
function click(p, index) {
  const target = index === 'empty' ? p.instance.$imageWrapper[0] : regions(p)[index];
  assert.ok(target?.isConnected);
  const event = new p.w.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
  target.dispatchEvent(event);
  assert.equal(event.isTrusted, false);
  nativeClicks++;
}
async function settle() { await new Promise(resolve => setTimeout(resolve, 20)); }
async function nativeRetry(p) {
  const button = retry(p);
  assert.ok(button?.isConnected, 'Real native Retry button must be attached');
  button.click();
  nativeClicks++;
  await settle();
  assertReset(p);
}
function assertReset(p) {
  assert.equal(p.instance.getScore(), 0);
  assert.equal(p.instance.getAnswerGiven(), false);
  assert.equal(p.instance.showingSolutions, false);
  assert.equal(p.instance.correctHotspotFeedback.length, 0);
  assert.deepEqual(Object.keys(p.instance.hotspotFeedback), ['hotspotChosen']);
  assert.equal(p.w.document.querySelectorAll('.hotspot-feedback,.h5p-multi-hotspot-solution').length, 0);
  for (const hotspot of p.instance.hotspotSettings.hotspot) assert.equal(Object.hasOwn(hotspot.userSettings, 'selected'), false);
  assert.equal(retry(p), null);
}
function assertEvent(p, score) {
  const event = p.events.at(-1);
  assert.ok(event);
  assert.equal(event.verb.id, 'http://adlnet.gov/expapi/verbs/answered');
  assert.equal(event.result.score.raw, score);
  assert.equal(event.result.score.max, p.instance.getMaxScore());
  assert.equal(event.result.completion, score === p.instance.getMaxScore());
  assert.equal(Object.hasOwn(event.result, 'success'), false, 'Do not invent success field absent from upstream');
  assert.equal(p.instance.getAnswerGiven(), true);
}
async function assertSolution(p) {
  const score = p.instance.getScore(), attempted = p.instance.getAnswerGiven(), count = p.events.length;
  const params = JSON.stringify(p.instance.params), feedback = p.instance.hotspotFeedback;
  p.instance.showSolutions();
  await settle();
  assert.equal(p.instance.getScore(), score);
  assert.equal(p.instance.getAnswerGiven(), attempted);
  assert.equal(p.events.length, count);
  assert.equal(JSON.stringify(p.instance.params), params);
  assert.equal(p.instance.hotspotFeedback, feedback);
  assert.equal(p.instance.showingSolutions, true);
  const nativeRegions = regions(p);
  for (let index = 0; index < nativeRegions.length; index++) {
    assert.equal(nativeRegions[index].classList.contains('h5p-multi-hotspot-solution'), p.fixture.regions[index].correct);
    assert.equal(nativeRegions[index].getAttribute('style').includes('left:'), true);
  }
  const domAfter = p.instance.$imageWrapper.html();
  p.instance.showSolutions();
  assert.equal(p.instance.$imageWrapper.html(), domAfter, 'Repeated solution display is idempotent');
  for (let index = 0; index < nativeRegions.length; index++) click(p, index);
  click(p, 'empty');
  assert.equal(p.instance.getScore(), score);
  assert.equal(p.instance.getAnswerGiven(), attempted);
  assert.equal(p.events.length, count);
  assert.equal(JSON.stringify(p.instance.params), params);
  assert.equal(p.instance.hotspotFeedback, feedback);
}
try {
  const p = await player();
  click(p, 0); assertEvent(p, 0); await settle();
  assert.ok(retry(p));
  await nativeRetry(p);
  click(p, 1); assertEvent(p, 1);
  click(p, 1); assertEvent(p, 1);
  assert.equal(p.instance.correctHotspotFeedback.length, 1);
  await settle(); await nativeRetry(p);
  click(p, 1); assertEvent(p, 1); click(p, 2); assertEvent(p, 2);
  const finalFeedback = p.instance.hotspotFeedback, count = p.events.length, params = JSON.stringify(p.instance.params);
  click(p, 0); click(p, 'empty');
  assert.equal(p.instance.hotspotFeedback, finalFeedback, 'Max-score guard must precede feedback mutation');
  assert.equal(p.instance.getAnswerGiven(), true);
  assert.equal(p.events.length, count);
  assert.equal(JSON.stringify(p.instance.params), params);
  await settle(); await nativeRetry(p);
  click(p, 1); click(p, 2); assertEvent(p, 2);
  observations.push({ profile: 'native-wrong-partial-full-retry', rawScores: p.events.map(e => e.result.score.raw) });

  for (const order of ['incorrect-first', 'correct-first', 'two-incorrect-first']) {
    const fresh = await player({ order, threshold: order === 'two-incorrect-first' ? 1 : 2 });
    await assertSolution(fresh);
    assert.equal(fresh.events.length, 0, 'Host solution is not a learner attempt');
    assert.ok(retry(fresh));
    await nativeRetry(fresh);
    const correct = fresh.fixture.regions.findIndex(region => region.correct);
    click(fresh, correct); assertEvent(fresh, 1);
    await assertSolution(fresh);
    fresh.instance.resetTask(); await settle(); assertReset(fresh);
    for (let i = 0; i < fresh.fixture.regions.length; i++) if (fresh.fixture.regions[i].correct) click(fresh, i);
    assertEvent(fresh, fresh.instance.getMaxScore());
    observations.push({ profile: `solutions-${order}`, correctRegions: fresh.instance.$hotspots.length, rawScores: fresh.events.map(e => e.result.score.raw) });
  }
  const falseFlag = await player({ retry: false });
  click(falseFlag, 0); await settle(); assertEvent(falseFlag, 0); assert.equal(retry(falseFlag), null);
  click(falseFlag, 1); await assertSolution(falseFlag); assert.equal(retry(falseFlag), null);
  falseFlag.instance.resetTask(); await settle(); assertReset(falseFlag);
  click(falseFlag, 1); click(falseFlag, 2); assertEvent(falseFlag, 2); assert.equal(retry(falseFlag), null);
  observations.push({ profile: 'runtime-retry-false-host-contract', rawScores: falseFlag.events.map(e => e.result.score.raw) });

  const one = await player({ threshold: 1 });
  click(one, 1); assertEvent(one, 1);
  const eventCount = one.events.length;
  click(one, 2);
  assert.equal(one.events.length, eventCount);
  assert.equal(one.instance.getScore(), 1);
  assert.equal(one.instance.getAnswerGiven(), true);
  observations.push({ profile: 'teacher-threshold-one', rawScores: one.events.map(e => e.result.score.raw) });

  for (const p of handles) {
    assert.equal(JSON.stringify(p.fixture.params), p.before, 'External teacher source is unchanged');
    assert.equal(p.events.some(event => event.verb.id.endsWith('/completed')), false);
  }
  const css = await read(path.join(candidate, 'image-multiple-hotspot-question.css'));
  assert.ok(css.includes("url('h5p.svg')"));
  assert.equal(css.includes('http://h5p.org'), false);
  assert.ok(css.includes('.h5p-image-hotspot-question .image-hotspot.h5p-multi-hotspot-solution'));
  assert.equal(Buffer.compare(await fs.readFile(path.join(candidate, 'h5p.svg')),
    await fs.readFile('routes/create/h5p-core/images/h5p.svg')), 0);
  process.stdout.write(JSON.stringify({ allLifecycleRepairsVerified: true, observations, nativeDOMClicks: nativeClicks,
    players: handles.length, rootAnswered: handles.reduce((n, p) => n + p.events.length, 0),
    qualification: 'Actual candidate constructor/core/Question with untrusted JSDOM DOM clicks and explicit public host solution/reset calls. No real image decoding, trusted input, network, or Chrome certification.',
    trustedBrowserInputCertified: false, imageDecodingCertified: false }));
} finally { for (const p of handles) p.dom.window.close(); }
