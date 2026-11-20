import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { parse } from 'acorn';
import { arCameraNavigationDecision, arVisibleText, assertARReadingGeometry, sameARReadingGeometry } from './arScavengerInteraction.mjs';

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const sample = () => ({ owned: true, connected: true, visible: true, markerId: 0, library: 'H5P.AdvancedText 1.1', cameraMode: false,
  narrow: true, text: 'Cedar safety.\n\nNative reading recap.', panel: rect(10, 20, 480, 300), action: rect(10, 20, 480, 300),
  camera: rect(10, 20, 0, 300), body: rect(26, 36, 448, 240), clip: rect(26, 36, 448, 240), classes: ['action mode', 'camera narrow'],
  clientWidth: 448, scrollWidth: 448, lines: [rect(26, 36, 220, 20), rect(26, 236, 180, 20)], tail: [rect(26, 236, 180, 20)], capturedAt: 10 });
const expected = 'Cedar safety.\n\nNative reading recap.';
test('actual native body and tail must fit every measured clipping ancestor', () => {
  assert.equal(assertARReadingGeometry(sample(), expected), true);
  for (const field of ['lines', 'tail']) for (const edge of ['left', 'right']) {
    const value = sample(); value[field][0][edge] = edge === 'left' ? 20 : 480;
    if (field === 'lines') assert.throws(() => assertARReadingGeometry(value, expected), /HORIZONTAL_CLIP/);
    else assert.equal(assertARReadingGeometry(value, expected), false);
  }
  const ancestorClip = sample(); ancestorClip.clip.right = 200;
  assert.throws(() => assertARReadingGeometry(ancestorClip, expected), /HORIZONTAL_CLIP/);
  const overflow = sample(); overflow.scrollWidth += 10;
  assert.throws(() => assertARReadingGeometry(overflow, expected), /HORIZONTAL_OVERFLOW/);
});
test('full text, exact child identity, action mode and nonzero geometry cannot be substituted', () => {
  for (const patch of [{ owned: false }, { connected: false }, { markerId: 1 }, { library: 'H5P.AdvancedText 9.9' }, { visible: false }]) {
    assert.throws(() => assertARReadingGeometry({ ...sample(), ...patch }, expected), /IDENTITY/);
  }
  assert.throws(() => assertARReadingGeometry({ ...sample(), cameraMode: true }, expected), /READING_MODE/);
  assert.throws(() => assertARReadingGeometry({ ...sample(), text: 'Cedar safety.' }, expected), /READING_TEXT/);
  assert.throws(() => assertARReadingGeometry({ ...sample(), body: rect(0, 0, 0, 0) }, expected), /GEOMETRY/);
  assert.throws(() => assertARReadingGeometry({ ...sample(), tail: [] }, expected), /TAIL_MISSING/);
  const compressed = sample(); compressed.action.width = 60;
  assert.throws(() => assertARReadingGeometry(compressed, expected), /NARROW_LAYOUT/);
  assert.equal(arVisibleText(' 中文\n\n café '), '中文 café');
});
test('a vertically clipped tail requires real scroll evidence while an already visible tail needs none', () => {
  const value = sample(); value.tail = [rect(26, 400, 180, 20)];
  assert.equal(assertARReadingGeometry(value, expected), false);
  value.tail = [rect(26, 36, 180, 20)]; assert.equal(assertARReadingGeometry(value, expected), true);
});
test('geometry sampling rejects transitions, changed modes, clipping and nonfinite rectangles', () => {
  const value = sample(); assert.equal(sameARReadingGeometry(value, { ...value, capturedAt: 310 }), true);
  for (const mutate of [next => { next.action.width -= 2; }, next => { next.clip.left += 2; }, next => { next.cameraMode = true; },
    next => { next.classes[0] = 'not-action'; }, next => { next.body.top = NaN; }]) {
    const next = structuredClone(value); mutate(next); assert.equal(sameARReadingGeometry(value, next), false);
  }
});
test('Link navigation follows actual modes, stops on target and caps genuine return-to-camera clicks', () => {
  assert.equal(arCameraNavigationDecision({ cameraMode: true, markerId: undefined }, 3, 0), 'wait');
  for (const markerId of [0, 1, 2]) assert.equal(arCameraNavigationDecision({ cameraMode: false, markerId }, 3, markerId), 'switch');
  assert.equal(arCameraNavigationDecision({ cameraMode: false, markerId: 3 }, 3, 4), 'target');
  assert.throws(() => arCameraNavigationDecision({ cameraMode: false, markerId: 0 }, 3, 4), /SWITCH_LIMIT/);
  assert.throws(() => arCameraNavigationDecision({ cameraMode: 'false' }, 3, 0), /CAMERA_STATE/);
});
test('native source confirms automatic reading mode, narrow scan guard and 250ms width transitions', async () => {
  const source = await fs.readFile(new URL('../../routes/create/h5p-libs/H5P.ARScavenger-1.4/dist/h5p-ar-scavenger.js', import.meta.url), 'utf8');
  const css = await fs.readFile(new URL('../../routes/create/h5p-libs/H5P.ARScavenger-1.4/dist/h5p-ar-scavenger.css', import.meta.url), 'utf8');
  assert(source.includes('if(!this.isCameraMode&&this.isNarrowScreen)return;'));
  assert(source.includes('this.titlebar.toggleButtonActive("switchView",!1),this.toggleView()'));
  assert(source.includes('this.isCameraMode=!this.isCameraMode'));
  assert(css.includes('transition:width .25s ease-in-out'));
});
test('actual installed AFrame marker tick emits found/lost on visibility edges, not every visible frame or CSS toggle', async () => {
  const source = await fs.readFile(new URL('../../routes/create/h5p-libs/H5P.AFrameAR-3.1/aframe-ar.js', import.meta.url), 'utf8');
  let tick;
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'CallExpression' && node.callee?.object?.name === 'AFRAME' && node.callee.property?.name === 'registerComponent'
      && node.arguments[0]?.value === 'arjs-anchor') {
      const method = node.arguments[1].properties.find(property => property.key.name === 'tick');
      assert(!tick); tick = source.slice(method.value.start, method.value.end);
    }
    for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(visit); else if (value?.type) visit(value);
  };
  visit(parse(source, { ecmaVersion: 'latest' })); assert(tick);
  const actualTick = vm.runInNewContext('(' + tick + ')', {}, { timeout: 1000 }), events = [];
  const object3d = { visible: false, updateMatrixWorld() {}, matrixWorld: { decompose() {} } };
  const actor = { isReady: true, el: { object3D: { visible: false }, sceneEl: { systems: { arjs: {} } }, emit: type => events.push(type) },
    _arAnchor: { update() {}, object3d, parameters: { changeMatrixMode: 'modelViewMatrix' } } };
  actualTick.call(actor); assert.deepEqual(events, []);
  object3d.visible = true; actualTick.call(actor); assert.deepEqual(events, ['markerFound']);
  for (let frame = 0; frame < 20; frame++) actualTick.call(actor);
  // Hiding/showing native camera CSS has no marker-object mutation or new tick
  // component. Running more actual ticks retains its visibility edge memory.
  actualTick.call(actor); assert.deepEqual(events, ['markerFound']);
  object3d.visible = false; actualTick.call(actor); assert.deepEqual(events, ['markerFound', 'markerLost']);
  object3d.visible = true; actualTick.call(actor); assert.deepEqual(events, ['markerFound', 'markerLost', 'markerFound']);
});
