import assert from 'node:assert/strict';

// QA-only helpers: inspect genuine native controls and send trusted browser input.
// No media method, native state, DOM attribute, event or score is replaced.
const cases = ['ordinary', 'opaque'];
const library = 'H5P.Audio 1.5';

export function selectAudioAXControl(nodes, audioBackendId, kind) {
  const byId = new Map(nodes.map(node => [node.nodeId, node]));
  const audio = nodes.filter(node => node.backendDOMNodeId === audioBackendId); assert.equal(audio.length, 1, 'Find the actual native audio AX node.');
  const descendants = [], queue = [...(audio[0].childIds || [])], visited = new Set();
  while (queue.length) {
    const id = queue.shift(); if (visited.has(id)) continue; visited.add(id); assert.ok(visited.size <= 200);
    const node = byId.get(id); if (!node) continue; descendants.push(node); queue.push(...(node.childIds || []));
  }
  const names = kind === 'pause' ? /^(?:pause|暂停)$/iu : kind === 'play' ? /^(?:play|replay|播放)$/iu : /(?:time.*scrub|seek|timeline|progress)|^音频时间进度条$/iu;
  const found = descendants.filter(node => !node.ignored && node.backendDOMNodeId && node.role?.value === (kind === 'seek' ? 'slider' : 'button') && names.test(node.name?.value || ''));
  assert.equal(found.length, 1, 'Require one observed native ' + kind + ' control inside the exact audio element.');
  return found[0];
}

export function installNativeAudioControlObserver(kind, backendDOMNodeId) {
  const control = this, probe = control.ownerDocument.defaultView.__CREATE_AUDIO_PLAYBACK_QA;
  const observe = event => {
    if (event.currentTarget !== control) throw Error('FOREIGN_NATIVE_AUDIO_CONTROL_EVENT');
    probe.trustedInputs.push({ type: event.type, key: event.key, isTrusted: event.isTrusted,
      target: event.target?.tagName, time: control.ownerDocument.defaultView.performance.now(),
      observer: 'exact-native-control', kind, backendDOMNodeId });
  };
  control.addEventListener('click', observe, { capture: true, once: true });
  if (kind === 'seek') control.addEventListener('keydown', observe, { capture: true, once: true });
  return { installed: true, kind, backendDOMNodeId };
}
export function audioPlaybackContextOptions(mode) {
  assert.ok(cases.includes(mode));
  // Playwright's serviceWorkers:block injects an unguarded navigator.serviceWorker
  // getter. Opaque sandbox already prohibits SW; do not inject that fixture there.
  return { viewport: { width: 1200, height: 720 }, locale: 'en-US',
    ...(mode === 'ordinary' ? { serviceWorkers: 'block' } : {}), storageState: { cookies: [], origins: [] } };
}

export async function nativeAudioSnapshot(frame) {
  return frame.evaluate(() => {
    const root = window.H5P?.instances?.find(instance => instance.libraryInfo?.versionedName === 'H5P.Audio 1.5');
    const audio = document.querySelector('audio.h5p-audio');
    return { library: root?.libraryInfo?.versionedName, rootId: root?.contentId, sameNativeAudio: root?.audio === audio,
      duration: Number.isFinite(audio?.duration) ? audio.duration : null, currentTime: audio?.currentTime,
      paused: audio?.paused, ended: audio?.ended, readyState: audio?.readyState, networkState: audio?.networkState,
      controls: audio?.controls, playbackRate: audio?.playbackRate, defaultPlaybackRate: audio?.defaultPlaybackRate,
      currentSrc: audio?.currentSrc, error: audio?.error ? { code: audio.error.code, message: audio.error.message } : null,
      muted: audio?.muted, volume: audio?.volume, currentState: root?.getCurrentState?.(),
      probe: window.__CREATE_AUDIO_PLAYBACK_QA, now: performance.now() };
  });
}
export async function findNativeAudioFrame(page, active) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    active();
    const found = [];
    for (const frame of page.frames()) if (await frame.evaluate(() => {
      const audio = document.querySelector('audio.h5p-audio');
      return !!audio && window.H5P?.instances?.some(x => x.libraryInfo?.versionedName === 'H5P.Audio 1.5' && x.audio === audio);
    }).catch(() => false)) found.push(frame);
    if (found.length) { assert.equal(found.length, 1); return found[0]; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('ACTUAL_NATIVE_AUDIO_FRAME_NOT_READY');
}
async function nativeCDP(context, frame) {
  let anchor = frame, cdp;
  while (anchor && !cdp) {
    try { cdp = await context.newCDPSession(anchor); }
    catch (error) { if (!error.message.includes('does not have a separate CDP session')) throw error; anchor = anchor.parentFrame(); }
  }
  assert.ok(cdp); const contexts = [];
  cdp.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await cdp.send('Runtime.enable'); await cdp.send('Accessibility.enable');
  let selected;
  for (const execution of contexts.filter(x => x.auxData?.isDefault)) {
    const result = await cdp.send('Runtime.evaluate', { contextId: execution.id,
      expression: "!!document.querySelector('audio.h5p-audio') && !!window.H5P?.instances?.some(x=>x.audio===document.querySelector('audio.h5p-audio') && x.libraryInfo?.versionedName==='H5P.Audio 1.5')", returnByValue: true });
    if (result.result.value === true) { assert.equal(selected, undefined); selected = execution; }
  }
  assert.ok(selected, 'Bind CDP observations to the actual native Audio execution context.');
  return { cdp, execution: selected };
}
async function activateNativeControl(io, kind, fraction) {
  io.active();
  const { cdp, execution } = io.inspector;
  const object = await cdp.send('Runtime.evaluate', { contextId: execution.id, expression: "document.querySelector('audio.h5p-audio')", objectGroup: 'audio-native-foundation' });
  const node = await cdp.send('DOM.describeNode', { objectId: object.result.objectId });
  const tree = await cdp.send('Accessibility.getFullAXTree', { frameId: execution.auxData.frameId });
  await io.write(io.mode + '-ax-' + (++io.controlSequence) + '.json', tree);
  const control = selectAudioAXControl(tree.nodes, node.node.backendNodeId, kind);
  const resolved = await cdp.send('DOM.resolveNode', { backendNodeId: control.backendDOMNodeId, executionContextId: execution.id });
  const observation = await cdp.send('Runtime.callFunctionOn', { objectId: resolved.object.objectId, returnByValue: true,
    functionDeclaration: "function(){const r=this.getBoundingClientRect();return{tag:this.tagName,rect:{x:r.x,y:r.y,width:r.width,height:r.height},outerHTML:this.outerHTML};}" });
  const actual = observation.result.value, box = await io.frame.frameElement().then(element => element.boundingBox());
  assert.ok(box && actual?.rect?.width > 1 && actual.rect.height > 1);
  const nativeBox = await io.frame.locator('audio.h5p-audio').boundingBox(); assert.ok(nativeBox);
  const point = { x: box.x + actual.rect.x + actual.rect.width * (fraction ?? 0.5), y: box.y + actual.rect.y + actual.rect.height / 2 };
  assert.ok(point.x >= nativeBox.x && point.x <= nativeBox.x + nativeBox.width && point.y >= nativeBox.y && point.y <= nativeBox.y + nativeBox.height);
  await io.write(io.mode + '-control-' + io.controlSequence + '.json', { kind, control, actual, point, qualification: 'Observed native UA control; real trusted mouse input follows. No native method is invoked.' });
  const installed = await cdp.send('Runtime.callFunctionOn', { objectId: resolved.object.objectId, returnByValue: true,
    functionDeclaration: installNativeAudioControlObserver.toString(), arguments: [{ value: kind }, { value: control.backendDOMNodeId }] });
  assert.deepEqual(installed.result.value, { installed: true, kind, backendDOMNodeId: control.backendDOMNodeId });
  io.active(); await io.page.mouse.click(point.x, point.y);
}


export function audioPlaybackBudget(durations) {
  assert.ok(Array.isArray(durations) && durations.length === 2);
  for (const duration of durations) assert.ok(Number.isFinite(duration) && duration >= 0.1 && duration <= 180);
  const seconds = durations.reduce((sum, value) => sum + value, 0);
  return { deadlineMs: Math.ceil(120000 + 2000 * seconds), maximumRequests: 200 + Math.ceil(2 * seconds), maximumWAVRequests: 32 };
}
export function nativeAudioObservationScript() {
  window.__CREATE_AUDIO_PLAYBACK_QA = { media: [], trustedInputs: [] };
  for (const type of ['loadedmetadata', 'durationchange', 'canplay', 'play', 'playing', 'pause', 'seeking', 'seeked', 'timeupdate', 'ended', 'error']) document.addEventListener(type, event => {
    const audio = event.target; if (!(audio instanceof HTMLAudioElement)) return;
    const list = window.__CREATE_AUDIO_PLAYBACK_QA.media;
    list.push({ type, isTrusted: event.isTrusted, time: performance.now(), currentTime: audio.currentTime,
      duration: Number.isFinite(audio.duration) ? audio.duration : null, paused: audio.paused, ended: audio.ended, playbackRate: audio.playbackRate, errorCode: audio.error?.code });
    if (list.length > 1200) list.shift();
  }, true);
}
/** Caller owns browser, context, fatal-error/request gates and lifecycle cleanup.
 * Every time value is derived from the frozen real PCM header, never its script. */
export async function playNativeAudio({ context, page, frame, mode, expectedContentPath, durationSeconds, write, shot, active }) {
  assert.ok(Number.isFinite(durationSeconds) && durationSeconds >= 0.1 && durationSeconds <= 180);
  const inspector = await nativeCDP(context, frame), states = {};
  const io = { context, frame, page, mode, inspector, write, active, controlSequence: 0 };
  const snapshot = async label => {
    active(); const value = await nativeAudioSnapshot(frame);
    assert.equal(value.sameNativeAudio, true); assert.equal(value.library, library); assert.equal(value.error, null);
    assert.equal(value.playbackRate, 1); assert.equal(value.defaultPlaybackRate, 1); assert.equal(value.muted, false); assert.equal(value.volume, 1);
    assert.ok(Math.abs(value.duration - durationSeconds) < 0.02); assert.equal(new URL(value.currentSrc).pathname, expectedContentPath);
    states[label] = value; await write(mode + '-' + label + '.json', value); return value;
  };
  const initial = await snapshot('loaded'); assert.equal(initial.paused, true); assert.equal(initial.currentTime, 0); assert.equal(initial.controls, true);
  assert.ok(initial.probe.media.some(event => event.type === 'loadedmetadata' && event.isTrusted)); await shot(mode + '-loaded');
  const playMinimum = Math.min(0.5, durationSeconds * 0.1), resumeMinimum = Math.min(0.35, durationSeconds * 0.07);
  await activateNativeControl(io, 'play'); await frame.waitForFunction(minimum => { const a = document.querySelector('audio'); return !a.paused && a.currentTime >= minimum; }, playMinimum); await snapshot('playing');
  await activateNativeControl(io, 'pause'); await frame.waitForFunction(() => document.querySelector('audio').paused); const paused = await snapshot('paused');
  await new Promise(resolve => setTimeout(resolve, 350)); active(); assert.ok(Math.abs((await nativeAudioSnapshot(frame)).currentTime - paused.currentTime) < 0.04); await shot(mode + '-paused');
  await activateNativeControl(io, 'play'); await frame.waitForFunction(({ previous, advance }) => { const a = document.querySelector('audio'); return !a.paused && a.currentTime >= previous + advance; }, { previous: paused.currentTime, advance: resumeMinimum }); await snapshot('resumed');
  await activateNativeControl(io, 'pause'); await frame.waitForFunction(() => document.querySelector('audio').paused);
  await activateNativeControl(io, 'seek', 0.65); await frame.waitForFunction(() => { const a = document.querySelector('audio'); return a.paused && a.currentTime > a.duration * 0.4 && a.currentTime < a.duration * 0.9; }); await snapshot('seek-forward');
  active(); await page.keyboard.press('Home'); await frame.waitForFunction(maximum => { const a = document.querySelector('audio'); return a.paused && a.currentTime < maximum; }, Math.min(0.08, durationSeconds * 0.02));
  const zero = await snapshot('seek-home'); assert.ok(zero.probe.trustedInputs.some(event => event.type === 'keydown' && event.key === 'Home' && event.isTrusted && event.observer === 'exact-native-control' && event.kind === 'seek'));
  const start = zero.now; await activateNativeControl(io, 'play');
  await frame.waitForFunction(() => document.querySelector('audio').ended, null, { timeout: Math.ceil(durationSeconds * 1000 + 15000) }); const ended = await snapshot('ended');
  assert.equal(ended.paused, true); assert.ok(Math.abs(ended.currentTime - durationSeconds) < 0.02);
  assert.ok(ended.probe.media.some(event => event.type === 'ended' && event.isTrusted && event.time - start >= durationSeconds * 1000 - Math.min(200, durationSeconds * 40))); await shot(mode + '-ended');
  await activateNativeControl(io, 'play'); await frame.waitForFunction(({ minimum, maximum }) => { const a = document.querySelector('audio'); return !a.paused && !a.ended && a.currentTime >= minimum && a.currentTime < maximum; }, { minimum: Math.min(0.25, durationSeconds * 0.05), maximum: Math.min(1.5, durationSeconds * 0.75) });
  const replay = await snapshot('replay-after-ended'); assert.ok(replay.currentTime < ended.currentTime); await shot(mode + '-replay-after-ended');
  await activateNativeControl(io, 'pause'); await frame.waitForFunction(() => document.querySelector('audio').paused); const final = await snapshot('final-paused');
  for (const type of ['play', 'playing', 'pause', 'seeking', 'seeked', 'ended']) assert.ok(final.probe.media.some(event => event.type === type && event.isTrusted));
  assert.equal(final.probe.trustedInputs.filter(event => event.type === 'click' && event.isTrusted && event.observer === 'exact-native-control').length, 8);
  active(); await inspector.cdp.detach();
  return { mode, states, genuineNativeUI: true, outputMutedByChrome: true, speakerListeningPerformed: false };
}

export function assertAudioSavedMetadata(original, saved) {
  // H5PEditor.generateContentMetadata expands preloaded dependencies on Save.
  // The installed Audio runtime requires FontAwesome; ShowWhen is editor-only.
  const expected = [{ machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 }, { machineName: 'FontAwesome', majorVersion: 4, minorVersion: 5 }];
  const dependencies = saved?.preloadedDependencies; assert.ok(Array.isArray(dependencies)); assert.equal(dependencies.length, expected.length);
  for (const dependency of dependencies) assert.deepEqual(Object.keys(dependency).sort(), ['machineName', 'majorVersion', 'minorVersion'].sort());
  const key = dependency => JSON.stringify([dependency.machineName, dependency.majorVersion, dependency.minorVersion]);
  assert.equal(new Set(dependencies.map(key)).size, dependencies.length, 'No duplicate native dependency.');
  assert.deepEqual(dependencies.map(key).sort(), expected.map(key).sort(), 'Exact Audio and FontAwesome runtime versions; no editor-only preload.');
  const strip = value => { const copy = JSON.parse(JSON.stringify(value)); delete copy.preloadedDependencies; return copy; };
  assert.deepEqual(strip(saved), strip(original), 'Every other native metadata field/title remains exact.');
  return { originalMetadata: JSON.parse(JSON.stringify(original)), nativeMetadata: JSON.parse(JSON.stringify(saved)), expectedRuntimeDependencies: expected };
}
export function assertAudioWavMime(value) {
  assert.ok(value === 'audio/wav' || value === 'audio/wave', 'Require one of the two fixed native WAV transport MIME values.');
}

export function inspectExistingWavHeader(bytes) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length >= 44 && bytes.length <= 10 * 1024 * 1024);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF'); assert.equal(bytes.toString('ascii', 8, 12), 'WAVE'); assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  let offset = 12, format, payload, count = 0;
  while (offset < bytes.length) {
    assert.ok(++count <= 32 && offset + 8 <= bytes.length);
    const name = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), start = offset + 8;
    assert.ok(start + size + size % 2 <= bytes.length);
    if (name === 'fmt ') {
      assert.equal(format, undefined); assert.equal(payload, undefined); assert.ok(size === 16 || size === 18); assert.equal(bytes.readUInt16LE(start), 1);
      if (size === 18) assert.equal(bytes.readUInt16LE(start + 16), 0);
      const channels = bytes.readUInt16LE(start + 2), sampleRate = bytes.readUInt32LE(start + 4), blockAlign = bytes.readUInt16LE(start + 12), bitsPerSample = bytes.readUInt16LE(start + 14);
      assert.ok([1, 2].includes(channels) && [16000, 22050, 24000, 44100, 48000].includes(sampleRate)); assert.equal(bitsPerSample, 16); assert.equal(blockAlign, channels * 2); assert.equal(bytes.readUInt32LE(start + 8), sampleRate * blockAlign);
      format = { channels, sampleRate, blockAlign, bitsPerSample };
    } else if (name === 'data') {
      assert.ok(format && !payload && size > 0 && size % format.blockAlign === 0); payload = { start, bytes: size };
    } else assert.ok(['fact', 'LIST', 'JUNK'].includes(name));
    offset = start + size + size % 2;
  }
  assert.ok(format && payload && offset === bytes.length);
  const frames = payload.bytes / format.blockAlign, durationSeconds = frames / format.sampleRate; assert.ok(durationSeconds >= 0.1 && durationSeconds <= 180);
  return { ...format, frames, durationSeconds, bytes: bytes.length };
}
