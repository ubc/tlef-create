import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { isPausedForwardKeyboardSeek } from './audioLocalPlaybackState.mjs';
const before = { currentTime: 0.547999, duration: 25, paused: true };
const after = { currentTime: 0.797999, duration: 25, paused: true };
test('observed quarter-second native advance qualifies without an invented universal minimum step', () => {
  assert.equal(after.currentTime - before.currentTime, 0.25);
  assert.equal(isPausedForwardKeyboardSeek(before, after), true);
  assert.equal(isPausedForwardKeyboardSeek(before, { ...after, currentTime: 1.547999 }), true);
  assert.equal(isPausedForwardKeyboardSeek(before, { ...after, currentTime: 25 }), true);
});
test('no movement, backwards/out-of-duration progress, playing state, changing duration and nonfinite values fail', () => {
  for (const changed of [{ currentTime: before.currentTime }, { currentTime: 0.4 }, { currentTime: 25.01 },
    { currentTime: NaN }, { currentTime: Infinity }, { paused: false }, { paused: undefined },
    { duration: 0 }, { duration: 26 }, { duration: Infinity }])
    assert.equal(isPausedForwardKeyboardSeek(before, { ...after, ...changed }), false);
  for (const changed of [{ paused: false }, { currentTime: -0.01 }, { currentTime: 25 }, { currentTime: NaN }, { duration: Infinity }])
    assert.equal(isPausedForwardKeyboardSeek({ ...before, ...changed }, after), false);
  assert.equal(isPausedForwardKeyboardSeek(null, after), false);
  assert.equal(isPausedForwardKeyboardSeek(before, null), false);
});
test('actual UI reads before/after trusted ArrowRight and never assigns time, playback state or synthetic events', async () => {
  const source = await fs.readFile(new URL('./audioLocalUi.ts', import.meta.url), 'utf8');
  const beforeRead = source.indexOf('const pausedBeforeSeek ='), key = source.indexOf("await audio.press('ArrowRight')"),
    gate = source.indexOf('isPausedForwardKeyboardSeek(pausedBeforeSeek, after)', key), snapshot = source.indexOf('const pausedAfterSeek =', gate);
  assert(beforeRead > 0 && beforeRead < key && key < gate && gate < snapshot);
  assert.match(source, /pausedKeyboardSeek: \{ before: pausedBeforeSeek, after: pausedAfterSeek/u);
  assert.doesNotMatch(source, /currentTime\s*=|\.paused\s*=|dispatchEvent|toBeGreaterThan\(pausedAt \+ 1\)/u);
});
