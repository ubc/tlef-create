import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAudioAXControl, assertAudioSavedMetadata, assertAudioWavMime, installNativeAudioControlObserver, audioPlaybackContextOptions, audioPlaybackBudget, inspectExistingWavHeader } from './audioPlayback.mjs';
const nodes = [
  { nodeId: 'audio', backendDOMNodeId: 9, childIds: ['play', 'timeline', 'volume'] },
  { nodeId: 'play', backendDOMNodeId: 10, role: { value: 'button' }, name: { value: 'play' } },
  { nodeId: 'timeline', backendDOMNodeId: 11, role: { value: 'slider' }, name: { value: 'audio time scrubber' } },
  { nodeId: 'volume', backendDOMNodeId: 12, role: { value: 'slider' }, name: { value: 'volume' } },
  { nodeId: 'foreign', backendDOMNodeId: 99, role: { value: 'button' }, name: { value: 'play' } }
];
test('native controls bind exact Audio AX descendants and never the foreign Play/volume', () => {
  assert.equal(selectAudioAXControl(nodes, 9, 'play').backendDOMNodeId, 10);
  assert.equal(selectAudioAXControl(nodes, 9, 'seek').backendDOMNodeId, 11);
  assert.throws(() => selectAudioAXControl(nodes, 9, 'pause')); assert.throws(() => selectAudioAXControl(nodes, 77, 'play'));
});
test('ambiguous native controls refuse selection instead of choosing a fallback coordinate', () => {
  const altered = structuredClone(nodes); altered[0].childIds.push('duplicate'); altered.push({ ...altered[1], nodeId: 'duplicate', backendDOMNodeId: 88 });
  assert.throws(() => selectAudioAXControl(altered, 9, 'play'));
});
const audioDependency = { machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 };
const fontDependency = { machineName: 'FontAwesome', majorVersion: 4, minorVersion: 5 };
const metadata = { title: 'Exact native title', language: 'en', license: 'U', mainLibrary: 'H5P.Audio', embedTypes: ['iframe'], preloadedDependencies: [audioDependency] };
test('actual SDK runtime dependency closure is accepted in either order while original metadata stays exact', () => {
  for (const dependencies of [[audioDependency, fontDependency], [fontDependency, audioDependency]])
    assert.equal(assertAudioSavedMetadata(metadata, { ...metadata, preloadedDependencies: dependencies }).nativeMetadata.title, metadata.title);
});
for (const [label, dependencies] of [
  ['missing font', [audioDependency]], ['missing root', [fontDependency]],
  ['extra child', [audioDependency, fontDependency, { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }]],
  ['duplicate', [audioDependency, audioDependency]],
  ['wrong font minor', [audioDependency, { ...fontDependency, minorVersion: 6 }]],
  ['wrong root minor', [{ ...audioDependency, minorVersion: 6 }, fontDependency]],
  ['string versions', [audioDependency, { ...fontDependency, majorVersion: '4' }]],
  ['editor dependency', [audioDependency, { machineName: 'H5PEditor.ShowWhen', majorVersion: 1, minorVersion: 0 }]],
  ['extra dependency key', [audioDependency, { ...fontDependency, invented: true }]]
]) test('SDK metadata refuses ' + label, () => assert.throws(() => assertAudioSavedMetadata(metadata, { ...metadata, preloadedDependencies: dependencies })));
for (const [key, value] of [['title', 'Changed title'], ['license', 'CC0 1.0'], ['embedTypes', ['div']], ['mainLibrary', 'H5P.Image'], ['invented', 'extra']])
  test('SDK metadata preserves exact protected ' + key, () => assert.throws(() => assertAudioSavedMetadata(metadata, { ...metadata, [key]: value, preloadedDependencies: [fontDependency, audioDependency] })));
for (const value of ['audio/wav', 'audio/wave']) test('native WAV transport MIME admits only fixed ' + value, () => assert.doesNotThrow(() => assertAudioWavMime(value)));
for (const value of ['audio/x-wav', 'audio/mpeg', 'audio/ogg', 'AUDIO/WAV', 'audio/wav; charset=utf-8', undefined])
  test('native WAV transport MIME refuses ' + value, () => assert.throws(() => assertAudioWavMime(value)));
test('observed exact Chinese Play and timeline match only the actual native audio subtree', () => {
  const translated = structuredClone(nodes); translated[1].name.value = '播放'; translated[2].name.value = '音频时间进度条'; translated[4].name.value = '播放';
  assert.equal(selectAudioAXControl(translated, 9, 'play').backendDOMNodeId, 10);
  assert.equal(selectAudioAXControl(translated, 9, 'seek').backendDOMNodeId, 11);
  assert.throws(() => selectAudioAXControl(translated, 9, 'pause'));
});
test('exact Chinese Pause requires an actually present native AX node after playback', () => {
  const translated = structuredClone(nodes); translated[1].name.value = '暂停';
  assert.equal(selectAudioAXControl(translated, 9, 'pause').backendDOMNodeId, 10);
  assert.throws(() => selectAudioAXControl(translated, 9, 'play'));
});
for (const [kind, index, name] of [['play', 1, '播放其他'], ['play', 1, '重新播放'], ['pause', 1, '暂停音频'], ['seek', 2, '音频时间进度条 extra'], ['seek', 2, '音量']])
  test('localized lookalike native label is refused: ' + name, () => {
    const translated = structuredClone(nodes); translated[index].name.value = name; assert.throws(() => selectAudioAXControl(translated, 9, kind));
  });
test('an exact Chinese Play in a foreign Audio root cannot substitute for a missing current-root control', () => {
  const translated = structuredClone(nodes); translated[1].name.value = 'unknown'; translated[4].name.value = '播放';
  translated.push({ nodeId: 'foreign-audio', backendDOMNodeId: 100, childIds: ['foreign'] });
  assert.throws(() => selectAudioAXControl(translated, 9, 'play'));
  assert.equal(selectAudioAXControl(translated, 100, 'play').backendDOMNodeId, 99);
});

test('native observer is attached only to the selected UA control; records real event trust and identity without changing playback', () => {
  for (const kind of ['play', 'pause', 'seek']) {
    const listeners = [], probe = { trustedInputs: [] }, control = { ownerDocument: { defaultView: { __CREATE_AUDIO_PLAYBACK_QA: probe, performance: { now: () => 42 } } },
      addEventListener: (type, fn, options) => listeners.push({ type, fn, options }) };
    assert.deepEqual(installNativeAudioControlObserver.call(control, kind, 17), { installed: true, kind, backendDOMNodeId: 17 });
    assert.deepEqual(listeners.map(x => x.type), kind === 'seek' ? ['click', 'keydown'] : ['click']);
    for (const listener of listeners) {
      assert.deepEqual(listener.options, { capture: true, once: true });
      listener.fn({ type: listener.type, key: listener.type === 'keydown' ? 'Home' : undefined, isTrusted: true, currentTarget: control, target: { tagName: 'INPUT' } });
      const record = probe.trustedInputs.at(-1); assert.equal(record.isTrusted, true); assert.equal(record.backendDOMNodeId, 17); assert.equal(record.kind, kind); assert.equal(record.observer, 'exact-native-control');
      listener.fn({ type: listener.type, isTrusted: false, currentTarget: control }); assert.equal(probe.trustedInputs.at(-1).isTrusted, false);
      assert.throws(() => listener.fn({ type: listener.type, isTrusted: true, currentTarget: {} }), /FOREIGN_NATIVE_AUDIO_CONTROL_EVENT/);
    }
    assert.deepEqual(Object.keys(control).sort(), ['addEventListener', 'ownerDocument'].sort());
  }
});

test('opaque uses native sandbox SW prohibition without injecting the unsafe Playwright navigator getter; ordinary keeps blocking', () => {
  const ordinary = audioPlaybackContextOptions('ordinary'), opaque = audioPlaybackContextOptions('opaque');
  assert.equal(ordinary.serviceWorkers, 'block'); assert.equal(Object.hasOwn(opaque, 'serviceWorkers'), false);
  assert.deepEqual(ordinary.storageState, { cookies: [], origins: [] }); assert.deepEqual(opaque.storageState, ordinary.storageState);
  assert.deepEqual(opaque.viewport, ordinary.viewport); assert.equal(opaque.locale, ordinary.locale); assert.throws(() => audioPlaybackContextOptions('foreign'));
});

test('two real durations determine bounded four-profile clock/request budget, with invalid or >180s media refused', () => {
  assert.deepEqual(audioPlaybackBudget([20, 30]), { deadlineMs: 220000, maximumRequests: 300, maximumWAVRequests: 32 });
  assert.equal(audioPlaybackBudget([180, 180]).deadlineMs, 840000);
  for (const value of [[], [20], [20, 30, 40], [0, 20], [181, 20], [Infinity, 20], ['20', 30]]) assert.throws(() => audioPlaybackBudget(value));
});
const pcm = seconds => { const frames = seconds * 16000, b = Buffer.alloc(44 + frames * 2); b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(frames * 2, 40); b.writeInt16LE(1, 44); return b; };
test('actual PCM header drives duration, rejecting truncation, sentinel and oversized duration', () => {
  for (const duration of [0.1, 10, 60, 180]) assert.equal(inspectExistingWavHeader(pcm(duration)).durationSeconds, duration);
  const sentinel = pcm(1); sentinel.writeUInt32LE(0xffffffff, 4); assert.throws(() => inspectExistingWavHeader(sentinel));
  assert.throws(() => inspectExistingWavHeader(pcm(1).subarray(0, -1))); assert.throws(() => inspectExistingWavHeader(pcm(181)));
});
