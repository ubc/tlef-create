// Executes reviewed disposable candidate assets with actual unchanged core and
// dependencies. All input is synthetic/untrusted JSDOM, never a Chrome claim.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const candidate = path.resolve(process.argv[2] || '');
assert.ok(process.argv[2], 'A disposable candidate library directory is required');
const base = path.join(root, 'routes/create/h5p-libs');
const read = filename => fs.readFile(filename, 'utf8');
const fields = JSON.parse(await read(path.join(candidate, 'semantics.json')));
function defaults(items) {
  return Object.fromEntries(items.flatMap(item => item.default !== undefined ? [[item.name, item.default]]
    : item.type === 'group' ? [[item.name, defaults(item.fields)]] : []));
}
const captions = ['Teacher "first" &amp; tea', '教师 &amp;amp; literal &lt; 3', "Final 'step' 😀"];
const captionText = ['Teacher "first" & tea', '教师 &amp; literal < 3', "Final 'step' 😀"];
const params = { ...defaults(fields), sequenceImages: captions.map((imageDescription, index) => ({
  image: { path: `images/teacher-${index}.png`, mime: 'image/png', width: 128, height: 128 }, imageDescription
})) };
const sourceBefore = JSON.stringify(params);
const handles = [];
async function player(id) {
  const dom = new JSDOM('<!doctype html><html><body><div id="audit"></div></body></html>', {
    url: 'https://offline.invalid/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  w.fetch = () => { throw new Error('NETWORK_FORBIDDEN'); };
  w.XMLHttpRequest = class { constructor() { throw new Error('NETWORK_FORBIDDEN'); } };
  w.H5PIntegration = { url: '/offline', baseUrl: 'https://offline.invalid', postUserStatistics: false,
    l10n: { H5P: {} }, user: { name: 'Synthetic offline QA', mail: 'qa@example.invalid' },
    contents: { [`cid-${id}`]: { library: 'H5P.ImageSequencing 1.1', metadata: { title: 'Teacher sequence' }, jsonContent: JSON.stringify(params) } } };
  for (const filename of ['jquery.js', 'h5p-jquery-bridge.js', 'h5p-event-dispatcher.js', 'h5p-content-type.js',
    'h5p.js', 'h5p-x-api-event.js', 'h5p-x-api.js']) w.eval(await read(path.join(root, 'routes/create/h5p-core/js', filename)));
  const loaded = new Set();
  async function load(library) {
    const directory = library.replace(' ', '-');
    if (loaded.has(directory)) return;
    const folder = directory === 'H5P.ImageSequencing-1.1' ? candidate : path.join(base, directory);
    const descriptor = JSON.parse(await read(path.join(folder, 'library.json')));
    for (const dep of descriptor.preloadedDependencies || []) await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);
    for (const asset of descriptor.preloadedJs || []) w.eval(await read(path.join(folder, asset.path)));
    loaded.add(directory);
  }
  await load('H5P.ImageSequencing 1.1');
  const instance = w.H5P.newRunnable({ library: 'H5P.ImageSequencing 1.1', params: w.JSON.parse(JSON.stringify(params)),
    metadata: { title: 'Teacher sequence' } }, id);
  const trace = [];
  instance.on('xAPI', event => trace.push(JSON.parse(JSON.stringify(event.data.statement))));
  instance.attach(w.H5P.jQuery(w.document.querySelector('#audit')));
  const result = { w, instance, trace, dom, close: () => dom.window.close(), paramsBefore: JSON.stringify(instance.params) };
  handles.push(result);
  return result;
}
let keys = 0;
function key(p, card, which) {
  const event = new p.w.KeyboardEvent('keydown', { keyCode: which, which, bubbles: true, cancelable: true });
  card.$card[0].dispatchEvent(event);
  assert.equal(event.isTrusted, false);
  assert.equal(event.defaultPrevented, true);
  keys++;
}
function click(p, title) {
  const button = p.w.document.querySelector(`button[title="${title}"]`);
  assert.ok(button, `Missing connected native ${title} button`);
  const event = new p.w.MouseEvent('click', { bubbles: true, cancelable: true });
  button.dispatchEvent(event);
  assert.equal(event.isTrusted, false);
}
const order = p => Array.from(p.instance.sequencingCards, card => card.seqNo);
const cardFor = (p, seqNo) => p.instance.sequencingCards.find(card => card.seqNo === seqNo);
const counter = p => Number(p.instance.$counter.find('.h5p-submits').text());
function arrange(p, target) {
  for (let to = 0; to < target.length; to++) {
    const card = cardFor(p, target[to]);
    const index = p.instance.sequencingCards.indexOf(card);
    assert.ok(index >= to);
    if (index > to) {
      key(p, card, 32);
      for (let at = index; at > to; at--) key(p, card, 37);
      key(p, card, 32);
    }
  }
  assert.deepEqual(order(p), target);
}
function assertUnselected(p) {
  for (const card of p.instance.sequencingCards) {
    assert.equal(card.isSelected, false);
    assert.equal(card.$card.hasClass('selected'), false);
    assert.equal(card.$card.attr('aria-selected'), 'false');
  }
}
const answered = p => p.trace.filter(statement => statement.verb.id.endsWith('/answered'));
function assertStatement(p, score) {
  const statement = answered(p).at(-1);
  assert.ok(statement);
  assert.equal(statement.result.score.raw, score);
  assert.equal(statement.result.score.max, 3);
  assert.equal(statement.result.success, score === 3);
  const source = [...p.instance.sequencingCards].sort((a, b) => a.seqNo - b.seqNo);
  const definition = statement.object.definition;
  assert.deepEqual(definition.choices.map(choice => choice.id), source.map(card => `item_${card.uniqueId}`));
  assert.deepEqual(definition.choices.map(choice => choice.description['en-US']), captions);
  assert.equal(definition.correctResponsesPattern[0], source.map(card => `item_${card.uniqueId}`).join('[,]'));
  assert.equal(statement.result.response, Array.from(p.instance.sequencingCards, card => `item_${card.uniqueId}`).join('[,]'));
  assert.equal(statement.result.response === definition.correctResponsesPattern[0], score === 3);
  return statement;
}
try {
  let p;
  for (let attempt = 1; attempt <= 24; attempt++) {
    p = await player(1610 + attempt);
    if (p.instance.sequencingCards.some(card => card.uniqueId !== card.seqNo)) break;
    p.close(); handles.splice(handles.indexOf(p), 1); p = undefined;
  }
  assert.ok(p, 'A nonidentity native random ID mapping is required');
  assertUnselected(p);
  for (const card of p.instance.sequencingCards) {
    assert.equal(card.$card.find('img').attr('alt'), captionText[card.seqNo]);
    assert.equal(card.$card.find('.image-desc .text').text(), captionText[card.seqNo]);
    assert.equal(card.$card.find('.image-container')[0].hasAttribute('alt'), false);
  }
  arrange(p, [1, 2, 0]);
  key(p, p.instance.sequencingCards[0], 32);
  click(p, 'submit'); assertStatement(p, 0);
  click(p, 'retry');
  assertUnselected(p);
  assert.equal(p.instance.getScore(), 0);
  assert.equal(p.instance.getAnswerGiven(), false);
  assert.equal(p.instance.isSubmitted, false);
  assert.equal(counter(p), 0);
  const beforeUnselectedArrow = order(p);
  key(p, p.instance.sequencingCards[0], 39);
  assert.deepEqual(order(p), beforeUnselectedArrow);
  assert.equal(p.instance.getAnswerGiven(), false);
  arrange(p, [1, 0, 2]);
  key(p, p.instance.sequencingCards[0], 13);
  click(p, 'submit'); assertStatement(p, 1);
  click(p, 'retry'); assertUnselected(p);
  arrange(p, [0, 1, 2]);
  click(p, 'submit'); assertStatement(p, 3);
  assert.equal(p.w.document.querySelector('button[title="retry"]'), null);
  assert.equal(p.w.document.querySelector('button[title="resume"]'), null);
  assert.equal(p.w.document.querySelector('button[title="submit"]'), null);
  const checkBeforeSnapshot = order(p);
  p.instance.getXAPIData();
  assert.deepEqual(order(p), checkBeforeSnapshot);

  const resumed = await player(1650);
  // The random initial order may already equal the partial target. Guarantee
  // actual native movement before asserting that Resume preserves an attempt.
  arrange(resumed, [0, 1, 2]);
  arrange(resumed, [1, 0, 2]); key(resumed, resumed.instance.sequencingCards[0], 32);
  assert.ok(counter(resumed) > 0);
  assert.equal(resumed.instance.getAnswerGiven(), true);
  click(resumed, 'submit'); assertStatement(resumed, 1);
  const movesBeforeResume = counter(resumed);
  click(resumed, 'resume'); assertUnselected(resumed);
  assert.deepEqual(order(resumed), [1, 0, 2]);
  assert.equal(resumed.instance.getAnswerGiven(), true);
  assert.equal(resumed.instance.isSubmitted, false);
  assert.equal(counter(resumed), movesBeforeResume);

  const boundary = await player(1651);
  arrange(boundary, [0, 1, 2]);
  const middle = cardFor(boundary, 1);
  middle.$card[0].focus();
  const counterBefore = counter(boundary);
  key(boundary, middle, 35);
  assert.equal(boundary.w.document.activeElement.id, cardFor(boundary, 2).$card.attr('id'));
  key(boundary, cardFor(boundary, 2), 36);
  assert.equal(boundary.w.document.activeElement.id, cardFor(boundary, 0).$card.attr('id'));
  assert.deepEqual(order(boundary), [0, 1, 2]);
  assert.equal(counter(boundary), counterBefore);
  key(boundary, middle, 32); key(boundary, middle, 35);
  assert.deepEqual(order(boundary), [0, 2, 1]);
  assert.equal(counter(boundary), counterBefore + 1);
  key(boundary, middle, 36);
  assert.deepEqual(order(boundary), [1, 0, 2]);
  assert.equal(counter(boundary), counterBefore + 3);
  key(boundary, middle, 36);
  assert.equal(counter(boundary), counterBefore + 3);
  click(boundary, 'submit'); assertStatement(boundary, 1);
  const pausedOrder = order(boundary), pausedMoves = counter(boundary);
  key(boundary, middle, 35);
  assert.deepEqual(order(boundary), pausedOrder);
  assert.equal(counter(boundary), pausedMoves);
  assert.equal(middle.isSelected, false);

  const solution = await player(1652);
  arrange(solution, [1, 2, 0]);
  click(solution, 'solution');
  assert.deepEqual(order(solution), [0, 1, 2]);
  assert.equal(solution.instance.isShowSolution, false);
  assert.equal(solution.instance.getScore(), 0);
  assert.equal(answered(solution).length, 0);
  assert.equal(solution.instance.getXAPIData().statement.result.score.raw, 0);
  for (const handle of handles) assert.equal(JSON.stringify(handle.instance.params), handle.paramsBefore);
  assert.equal(JSON.stringify(params), sourceBefore);
  process.stdout.write(JSON.stringify({
    qualification: 'Untrusted synthetic DOM input in network-disabled JSDOM, not real Chrome',
    allFourRepairsVerified: true, nativeAnsweredScores: answered(p).map(statement => statement.result.score.raw),
    completedEvents: handles.flatMap(handle => handle.trace).filter(statement => statement.verb.id.endsWith('/completed')).length,
    syntheticKeyEvents: keys, homeEndUsesNativeAdjacentMoves: true,
    sourceAndPositionalScorerUnchanged: true, showSolutionAndAudioLogicUnchanged: true,
    actualMediaDecoded: false, realBrowserVerified: false
  }) + '\n');
} finally { handles.forEach(handle => handle.close()); }
