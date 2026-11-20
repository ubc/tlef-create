import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readingEditorIdentity, iframeTrustedPoint, sameIframeBox, revealIFrameTextPreview, focusIFrameText,
  readStableIFrameMeasurement, iframeWheelPoint, prepareIFrameTextWheelPoint, nativeReadingEnd } from './iframeTextInteraction.mjs';

test('actual React IFrame editor and installed Playwright label engine reproduce exact-label failure without a browser', async () => {
  const require = createRequire(import.meta.url), ts = require('typescript'), { JSDOM } = require('jsdom');
  const { renderToStaticMarkup } = require('react-dom/server'), React = require('react'), Module = require('node:module');
  const filename = path.resolve('src/components/review/IFrameReadingFields.tsx');
  const js = ts.transpileModule(await fs.readFile(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022
  } }).outputText;
  const compiled = new Module(filename); compiled.filename = filename; compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  compiled._compile(js, filename);
  const readingText = 'Read the complete source. 中文 café 🧠; 2 < 3; <script>literal</script>.', dom = new JSDOM(
    renderToStaticMarkup(React.createElement(compiled.exports.IFrameReadingFields, { content: { readingText }, onChange() {} })),
    { runScripts: 'outside-only' });
  try {
    const bundle = await fs.readFile('node_modules/playwright-core/lib/coreBundle.js', 'utf8');
    const literal = bundle.match(/source4 = ('(?:\\.|[^'\\])*');/s);
    assert.ok(literal, 'The installed injected-source binding must be identifiable.');
    // Evaluate only the installed bundled string literal, then its real label
    // implementation in an offline DOM. This creates no Playwright/browser.
    const injected = vm.runInNewContext(literal[1]); dom.window.module = { exports: {} };
    dom.window.eval(injected + '\nwindow.__qaElementLabels = getElementLabels;');
    const editors = dom.window.document.querySelectorAll('.text-activity-fields textarea'); assert.equal(editors.length, 1);
    const editor = editors[0], labels = dom.window.__qaElementLabels(new Map(), editor);
    assert.equal(editor.value, readingText);
    assert.equal(labels.some(label => label.normalized === 'Reading text'), false);
    assert.ok(labels[0].normalized.startsWith('Reading textRead the complete source.'));
    assert.deepEqual(readingEditorIdentity(editor), { tag: 'TEXTAREA', maximum: 6000, readOnly: false, disabled: false, labels: ['Reading text'] });
    editor.value = 'An edited complete reading 中文 🧠.';
    assert.equal(editor.value, 'An edited complete reading 中文 🧠.');
    assert.deepEqual(readingEditorIdentity(editor).labels, ['Reading text']);
  } finally { dom.window.close(); }
});

const box = { x: 100, y: 120, width: 500, height: 500 }, viewport = { width: 1280, height: 720 };
const geometry = { connected: true, visible: true, width: 500, height: 500, borderLeft: 2, borderTop: 3, borderRight: 2, borderBottom: 3, transforms: [] };
test('trusted points use the visible parent-frame rectangle and measured padding offsets', () => {
  assert.deepEqual(iframeTrustedPoint(box, viewport, geometry), { x: 351, y: 371.5, position: { x: 249, y: 248.5 } });
  const clipped = iframeTrustedPoint({ ...box, x: -300, y: -250 }, viewport, geometry);
  assert.equal(clipped.x, 100); assert.equal(clipped.y, 125);
  assert.equal(clipped.position.x, 398); assert.equal(clipped.position.y, 372);
  assert.equal(sameIframeBox(box, { ...box, y: box.y + 0.4 }), true);
  assert.equal(sameIframeBox(box, { ...box, y: box.y + 1 }), false);
  for (const [changedBox, changedViewport, changedGeometry] of [
    [null, viewport, geometry], [box, null, geometry], [box, viewport, { ...geometry, connected: false }],
    [box, viewport, { ...geometry, visible: false }], [{ ...box, width: Infinity }, viewport, geometry],
    [box, viewport, { ...geometry, transforms: [{ transform: 'matrix(2, 0, 0, 2, 0, 0)', scale: 'none', rotate: 'none', zoom: '1', perspective: 'none' }] }], [{ ...box, x: -600 }, viewport, geometry],
    [{ ...box, y: 721 }, viewport, geometry]
  ]) assert.throws(() => iframeTrustedPoint(changedBox, changedViewport, changedGeometry), /IFRAME_UI_FRAME_/);
});

function focusFixture({ trialFailure = false, hit = true, moved = false } = {}) {
  const calls = [], mouse = [], target = {
    async scrollIntoViewIfNeeded(options) { calls.push(['scroll', options]); },
    async boundingBox() { calls.push(['box']); return { ...box, x: moved ? calls.length * 10 : box.x }; },
    async evaluate(fn) { calls.push(['evaluate', fn.name]); return fn.name === 'iframeInputGeometry' ? geometry : hit; },
    async click(options) { calls.push(['trial', options]); assert.equal(options.trial, true); assert.equal(options.timeout, 5000);
      if (trialFailure) throw Error('ACTUAL_HIT_CHECK_FAILED'); }
  };
  const page = { viewportSize: () => viewport, mouse: {
    async move(x, y) { mouse.push(['move', x, y]); }, async click(x, y) { mouse.push(['click', x, y]); }
  } };
  return { target, page, calls, mouse };
}
test('trusted focus uses parent-only trial/hit checks before exactly one top-level pointer activation', async () => {
  const fixture = focusFixture(), proof = await focusIFrameText(fixture);
  assert.equal(proof.input, 'page.mouse.click'); assert.equal(proof.parentHitVerified, true); assert.equal(proof.attempt, 1);
  assert.deepEqual(fixture.mouse, [['move', proof.point.x, proof.point.y], ['click', proof.point.x, proof.point.y]]);
  assert.deepEqual(fixture.calls.filter(call => call[0] === 'evaluate').map(call => call[1]), ['iframeInputGeometry', 'iframeInputGeometry', 'iframePointHit']);
  assert.deepEqual(fixture.calls[0], ['scroll', { timeout: 5000 }]);
});
test('failed hit checks or moving frames cannot fall through to trusted pointer input', async () => {
  for (const configuration of [{ trialFailure: true }, { hit: false }, { moved: true }]) {
    const fixture = focusFixture(configuration); await assert.rejects(focusIFrameText(fixture)); assert.deepEqual(fixture.mouse, []);
    assert.ok(fixture.calls.filter(call => call[0] === 'trial').length <= 3);
  }
});
test('top-document reveal establishes viewport and hit identity before an initially offscreen nested focus', async () => {
  let revealed = false;
  const parent = focusFixture(), child = focusFixture(), originalScroll = child.target.scrollIntoViewIfNeeded;
  parent.target.scrollIntoViewIfNeeded = async options => { assert.equal(options.timeout, 5000); revealed = true; };
  child.target.scrollIntoViewIfNeeded = async options => {
    assert.equal(revealed, true, 'Nested stability waits cannot start before its top-level frame is revealed.');
    return originalScroll(options);
  };
  await assert.rejects(focusIFrameText(child)); assert.deepEqual(child.mouse, []);
  const visibility = await revealIFrameTextPreview(parent);
  assert.equal(visibility.topDocument, true); assert.equal(visibility.parentHitVerified, true);
  assert.equal(visibility.pointerActivation, false); assert.deepEqual(parent.mouse, []);
  assert.deepEqual(parent.calls.filter(call => call[0] === 'evaluate').map(call => call[1]), ['iframeInputGeometry', 'iframeInputGeometry', 'iframePointHit']);
  const focused = await focusIFrameText(child); assert.equal(focused.parentHitVerified, true); assert.equal(child.mouse.length, 2);
});
test('missing, occluded or still offscreen top frames fail before nested input', async () => {
  await assert.rejects(revealIFrameTextPreview({ page: focusFixture().page, target: null }), /PREVIEW_FRAME_MISSING/);
  for (const mode of ['occluded', 'offscreen']) {
    const parent = focusFixture({ hit: mode !== 'occluded' });
    if (mode === 'offscreen') parent.target.boundingBox = async () => ({ ...box, y: 800 });
    await assert.rejects(revealIFrameTextPreview(parent), /IFRAME_UI_/); assert.deepEqual(parent.mouse, []);
  }
});
test('the measured846x800 to846x845 native resize is retried as a read-only measurement race', async () => {
  const fixture = focusFixture(), boxes = [800, 845, 845, 845], geometries = [845, 845, 845, 845]; let boxesRead = 0, geometriesRead = 0;
  fixture.target.boundingBox = async () => ({ x: 337, y: -40.09375, width: 846, height: boxes[Math.min(boxesRead++, boxes.length - 1)] });
  fixture.target.evaluate = async fn => {
    assert.equal(fn.name, 'iframeInputGeometry');
    return { ...geometry, width: 846, height: geometries[Math.min(geometriesRead++, geometries.length - 1)], borderLeft: 0, borderTop: 0, borderRight: 0, borderBottom: 0 };
  };
  fixture.target.scrollIntoViewIfNeeded = async () => { throw Error('MEASUREMENT_MUST_NOT_SCROLL'); };
  fixture.target.click = async () => { throw Error('MEASUREMENT_MUST_NOT_CLICK'); };
  const result = await readStableIFrameMeasurement(fixture.target);
  assert.equal(result.attempt, 2); assert.equal(result.rejectedPairs.length, 1); assert.equal(result.box.height, 845);
  assert.equal(result.rejectedPairs[0].beforeBox.height, 800); assert.equal(result.rejectedPairs[0].beforeGeometry.height, 845);
  assert.doesNotThrow(() => iframeTrustedPoint(result.box, viewport, result.geometry)); assert.deepEqual(fixture.mouse, []);
});
test('explicit computed transform evidence rejects scale, rotate, perspective and zoom instead of guessing from dimensions', () => {
  const plain = { transform: 'none', scale: 'none', rotate: 'none', zoom: '1', perspective: 'none' };
  for (const changed of [{ transform: 'matrix(2, 0, 0, 2, 0, 0)' }, { scale: '2' }, { rotate: '5deg' }, { zoom: '2' }, { perspective: '500px' }])
    assert.throws(() => iframeTrustedPoint(box, viewport, { ...geometry, transforms: [{ ...plain, ...changed }] }), /FRAME_TRANSFORM/);
  assert.doesNotThrow(() => iframeTrustedPoint(box, viewport, { ...geometry, transforms: [{ ...plain, transform: 'matrix(1, 0, 0, 1, 25, 40)' }] }));
  assert.doesNotThrow(() => iframeTrustedPoint(box, viewport, { ...geometry, height: 845 }));
});
test('wheel point uses the actual intersection of the child and ancestor interiors', () => {
  const ancestorBox = { x: 100, y: 240, width: 600, height: 300 }, ancestorGeometry = { ...geometry, width: 600, height: 300 };
  const point = iframeWheelPoint(box, viewport, geometry, ancestorBox, ancestorGeometry);
  assert.equal(point.x, 350); assert.equal(point.y, 390);
  assert.equal(point.position.y, 267); assert.equal(point.ancestorPosition.y, 147);
  assert.throws(() => iframeWheelPoint(box, viewport, geometry, { ...ancestorBox, x: 800 }, ancestorGeometry), /WHEEL_CLIPPED/);
});
test('wheel point waits through the observed moving geometry without scrolling, trial clicks, or pointer input', async () => {
  const child = focusFixture(), parent = focusFixture();
  const positions = [170.5, 154.5, 141.5, 136.5, 136.5, 136.5, 136.5]; let index = 0;
  child.target.boundingBox = async () => ({ ...box, y: positions[Math.min(index++, positions.length - 1)] });
  const noAction = async () => { throw Error('WHEEL_PREPARATION_MUST_BE_READ_ONLY'); };
  for (const target of [child.target, parent.target]) { target.scrollIntoViewIfNeeded = noAction; target.click = noAction; }
  const proof = await prepareIFrameTextWheelPoint({ page: child.page, target: child.target, ancestor: parent.target });
  assert.equal(proof.attempt, 3); assert.equal(proof.box.y, 136.5); assert.equal(proof.readOnly, true);
  assert.equal(proof.ancestorHitVerified, true); assert.equal(proof.childHitVerified, true);
  assert.deepEqual(child.mouse, []); assert.deepEqual(parent.mouse, []);
  for (const fixture of [child, parent]) assert.deepEqual(fixture.calls.filter(call => call[0] === 'evaluate').map(call => call[1]), ['iframeInputGeometry', 'iframePointHit']);
});
test('wheel hit failures and missing frames cannot produce a wheel point', async () => {
  const child = focusFixture();
  await assert.rejects(prepareIFrameTextWheelPoint({ page: child.page, target: child.target, ancestor: null }), /WHEEL_FRAME_MISSING/);
  for (const side of ['ancestor', 'child']) {
    const current = focusFixture({ hit: side !== 'child' }), ancestor = focusFixture({ hit: side !== 'ancestor' });
    await assert.rejects(prepareIFrameTextWheelPoint({ page: current.page, target: current.target, ancestor: ancestor.target }), /WHEEL_HIT_TARGET/);
    assert.deepEqual(current.mouse, []); assert.deepEqual(ancestor.mouse, []);
  }
});
test('native end checks use the actual scrolling element metrics and never infer an end from invalid data', () => {
  assert.equal(nativeReadingEnd({ top: 269, client: 1098, height: 1367, htmlHeight: 9999 }), true);
  assert.equal(nativeReadingEnd({ top: 100, client: 500, height: 1367 }), false);
  for (const metrics of [null, {}, { top: 0, client: 0, height: 1 }, { top: NaN, client: 500, height: 500 },
    { top: -1, client: 500, height: 500 }, { top: 0, client: 500, height: Infinity }]) assert.equal(nativeReadingEnd(metrics), false);
});
