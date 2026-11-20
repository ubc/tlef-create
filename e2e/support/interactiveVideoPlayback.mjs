import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { decodeHTML } from 'entities';

const localKey = 'http://h5p.org/x-api/h5p-local-content-id';
const childKey = 'http://h5p.org/x-api/h5p-subContentId';
const sha = value => createHash('sha256').update(value).digest('hex');
const plain = html => decodeHTML(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
export function interactiveVideoExpectedRootContentId(frameURL, { expectedRootContentId } = {}) {
  const url = new URL(frameURL);
  assert.equal(url.protocol, 'http:');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  if (expectedRootContentId !== undefined) {
    assert.equal(expectedRootContentId, 'preview-container');
    assert.ok(Number(url.port) > 0 && !['8051', '8092'].includes(url.port));
    assert.match(url.pathname, /^\/player\/(?:graded|text-only|all-actions|normal|native)$/);
    return expectedRootContentId;
  }
  const match = /^\/api\/create\/h5p-preview\/quiz\/([a-f0-9]{24})\/(render|render-item\/([a-f0-9]{24}))$/.exec(url.pathname);
  assert.ok(match, 'The expected root comes from the actual controller endpoint.');
  return match[2] === 'render' ? `text-${match[1]}` : `mixed-${match[3]}`;
}
export function interactiveVideoRootStatement(statement, { contentId, subContentId }) {
  const ext = statement?.object?.definition?.extensions;
  return ext?.[localKey] === contentId && (subContentId === undefined
    ? !Object.hasOwn(ext, childKey) : ext?.[childKey] === subContentId);
}
export function interactiveVideoCompletedScore(statement, identity, raw, max) {
  return interactiveVideoRootStatement(statement, identity)
    && statement?.verb?.id === 'http://adlnet.gov/expapi/verbs/completed'
    && typeof raw === 'number' && Number.isFinite(raw) && typeof max === 'number' && Number.isFinite(max)
    && max > 0 && raw >= 0 && raw <= max
    && statement.result?.score?.raw === raw && statement.result?.score?.max === max;
}

/** Actual native UI and read-only observation; no score, media or handler overrides. */
export async function playOwnedInteractiveVideo(page, frame, fixture, {
  requireRootIdentity = true, expectedRootContentId, mode = fixture.profile || 'graded',
  bridge = 'observe', afterWrong, afterCorrect
} = {}) {
  assert.ok(['graded', 'text-only', 'all-actions'].includes(mode));
  assert.ok([true, false, 'observe'].includes(bridge));
  const source = fixture.source || fixture;
  const parameters = source.parameters || fixture.params;
  assert.ok(parameters?.interactiveVideo && fixture.files instanceof Map);
  const sourceBefore = JSON.stringify(parameters), teacher = parameters.interactiveVideo;
  const choice = teacher.assets.interactions.find(item => item.action.library === 'H5P.SingleChoiceSet 1.11');
  const parentElement = await frame.frameElement();
  const parentObserver = await parentElement.evaluate(element => {
    const host = element.ownerDocument.defaultView;
    host.__interactiveVideoObservers ||= {}; host.__interactiveVideoObserverCount ||= 0;
    const id = String(++host.__interactiveVideoObserverCount), record = { messages: [] };
    record.listener = event => { if (event.source === element.contentWindow && ['tlef:h5p-xapi', 'tlef:h5p-score-eligibility'].includes(event.data?.type)) record.messages.push(JSON.parse(JSON.stringify(event.data))); };
    host.addEventListener('message', record.listener); host.__interactiveVideoObservers[id] = record; return id;
  });
  await frame.waitForFunction(() => window.H5P?.instances?.some(p => p.libraryInfo?.machineName === 'H5P.InteractiveVideo'));
  await frame.evaluate(() => {
    if (window.__interactiveVideoProbe) throw Error('One observer per native instance.');
    const root = H5P.instances.find(p => p.libraryInfo?.machineName === 'H5P.InteractiveVideo');
    const proof = { events: [], trusted: [], mediaEvents: [], media: [], controlsObserved: false };
    const event = e => proof.events.push(JSON.parse(JSON.stringify(e.data.statement)));
    const controls = () => { proof.controlsObserved = true; };
    const input = e => { const target = e.target.closest?.('button,[role="button"],[role="radio"],.h5p-splash');
      proof.trusted.push({ at: performance.now(), type: e.type, key: e.key, trusted: e.isTrusted, role: target?.getAttribute('role'),
        aria: target?.getAttribute('aria-label'), text: target?.textContent?.replace(/\s+/g, ' ').trim(),
        radioLabel: target?.querySelector('.h5p-sc-label')?.textContent, tag: e.target.tagName }); };
    const observeMedia = () => { for (const m of document.querySelectorAll('video,audio')) if (!proof.media.includes(m)) {
      proof.media.push(m); for (const type of ['play', 'playing', 'pause', 'ended', 'seeking', 'seeked', 'loadedmetadata', 'error']) m.addEventListener(type, e => proof.mediaEvents.push({ at: performance.now(), type, trusted: e.isTrusted, time: m.currentTime, paused: m.paused, ended: m.ended, path: m.currentSrc ? new URL(m.currentSrc, location.href).pathname : null }));
    } };
    observeMedia(); H5P.externalDispatcher.on('xAPI', event); root.on('controls', controls);
    for (const type of ['mousedown', 'click', 'keydown']) document.addEventListener(type, input, true);
    window.__interactiveVideoProbe = { root, proof, event, input, controls, observeMedia };
  });
  const snapshot = () => frame.evaluate(() => {
    const p = window.__interactiveVideoProbe; p.observeMedia(); const root = p.root;
    const clean = m => ({ currentTime: m.currentTime, duration: Number.isFinite(m.duration) ? m.duration : null,
      paused: m.paused, ended: m.ended, readyState: m.readyState, width: m.videoWidth, height: m.videoHeight,
      path: m.currentSrc ? new URL(m.currentSrc, location.href).pathname : null, error: m.error?.code || null,
      tracks: [...(m.textTracks || [])].map(t => ({ label: t.label, kind: t.kind, mode: t.mode, cues: t.cues?.length ?? null })) });
    return { contentId: root.contentId, subContentId: root.subContentId, score: root.getScore(), max: root.getMaxScore(), answerGiven: root.getAnswerGiven(),
      controlsReady: !!root.controls && !!root.video?.isLoaded?.(), hasStar: !!root.hasStar, submitEnabled: root.isSubmitButtonEnabled,
      children: root.interactions.map(i => { const c = i.getInstance(); return { library: i.getLibraryName(), subContentId: c?.subContentId,
        label: i.isStandaloneLabel(), ready: !!c, score: c?.getScore?.(), max: c?.getMaxScore?.() }; }),
      dialogCloseLabel: H5P.t('close'), l10n: root.l10n, media: p.proof.media.map(clean), events: p.proof.events, trusted: p.proof.trusted, mediaEvents: p.proof.mediaEvents,
      controlsObservedAfterProbe: p.proof.controlsObserved, body: document.body.innerText };
  });
  const activate = async (locator, { key = 'Enter', pointer = false, label } = {}) => {
    await locator.waitFor({ state: 'visible' });
    await parentElement.scrollIntoViewIfNeeded();
    await locator.scrollIntoViewIfNeeded();
    const from = (await snapshot()).trusted.length;
    if (pointer) await locator.click();
    else { await locator.focus(); assert.equal(await locator.evaluate(n => document.activeElement === n), true); await locator.press(key); }
    const records = (await snapshot()).trusted.slice(from);
    assert.ok(records.some(e => e.trusted && (pointer ? e.type === 'mousedown' : e.type === 'keydown' && e.key === (key === 'Space' ? ' ' : key))));
    actionInputs.push({ label, method: pointer ? 'physical pointer' : 'native keyboard', key: pointer ? null : key, events: records });
  };
  const actionInputs = [], stages = [], mediaFetches = [], nativeControlLimits = [];
  try {
    await frame.waitForFunction(() => { const r = window.__interactiveVideoProbe.root; return !!r.controls && r.video.isLoaded(); });
    const initial = await snapshot(), identity = { contentId: initial.contentId, subContentId: initial.subContentId };
    if (requireRootIdentity) {
      assert.equal(initial.contentId, interactiveVideoExpectedRootContentId(frame.url(), { expectedRootContentId }));
      assert.equal(initial.subContentId, 'preview-container');
    }
    for (const item of teacher.assets.interactions) {
      const found = initial.children.find(c => c.subContentId === item.action.subContentId);
      if (item.action.library === 'H5P.Nil 1.0') continue;
      assert.ok(found?.ready && item.action.library.startsWith(found.library + ' '));
    }
    const runtimeFiles = await frame.evaluate(() => {
      const r = window.__interactiveVideoProbe.root, video = r.params.interactiveVideo.video;
      const resolve = file => new URL(H5P.getPath(file.path, r.contentId), location.href).href;
      return { videos: video.files.map(resolve), tracks: (video.textTracks?.videoTrack || []).map(t => resolve(t.track)) };
    });
    const fileBindings = [...teacher.video.files.map((file, i) => ({ path: file.path, kind: 'video', url: runtimeFiles.videos[i] })),
      ...(teacher.video.textTracks?.videoTrack || []).map((t, i) => ({ path: t.track.path, kind: 'text/vtt', url: runtimeFiles.tracks[i] }))];
    assert.equal(teacher.video.files.length, 2); assert.equal(runtimeFiles.videos.length, 2);
    for (const file of fileBindings) {
      assert.ok(fixture.files.has(file.path)); const response = await page.request.get(file.url);
      assert.equal(response.status(), 200); const bytes = await response.body(); assert.equal(sha(bytes), sha(fixture.files.get(file.path)));
      mediaFetches.push({ sourcePath: file.path, kind: file.kind, path: new URL(file.url).pathname, bytes: bytes.length, sha256: sha(bytes),
        contentType: response.headers()['content-type'], requestQualification: 'Owned authenticated request; browser playback/currentSrc observed separately. No Range206 or cookie-less claim.' });
    }
    const video = frame.locator('video').first();
    await frame.waitForFunction(() => { const m = document.querySelector('video'); return m?.readyState >= 2 && m.videoWidth > 0 && m.videoHeight > 0; });
    // The native splash uses a genuine clickable control even before Play is visible.
    const splash = frame.locator('.h5p-splash');
    if (await splash.isVisible()) await activate(splash, { pointer: true, label: 'Native video start splash' });
    else await activate(frame.getByRole('button', { name: initial.l10n.play, exact: true }), { pointer: true, label: initial.l10n.play });
    await frame.waitForFunction(() => window.__interactiveVideoProbe.proof.mediaEvents.some(e => e.type === 'playing') && document.querySelector('video').currentTime > 0);
    const playing = await snapshot(); assert.ok(playing.media.some(m => m.currentTime > 0 && m.path));
    const currentSrc = await video.evaluate(m => new URL(m.currentSrc, location.href).href);
    assert.ok(runtimeFiles.videos.includes(currentSrc));
    const currentIndex = runtimeFiles.videos.indexOf(currentSrc), activeVideoSHA = sha(fixture.files.get(teacher.video.files[currentIndex].path));
    stages.push({ stage: 'real-video-playing', snapshot: playing, activeVideoSourcePath: teacher.video.files[currentIndex].path, activeVideoSHA });
    if (mode === 'graded') {
      assert.ok(choice && choice.action.params.choices.length === 1); assert.equal(initial.max, 1);
      await frame.waitForFunction(() => document.querySelector('video').paused && document.querySelector('video').currentTime > 0);
      assert.ok((await snapshot()).mediaEvents.some(e => e.type === 'pause'));
      const openChoice = () => activate(frame.getByRole('button', { name: plain(choice.label || choice.action.metadata.title), exact: true }), { label: 'Existing timed teacher question' });
      await openChoice();
      const childL10n = await frame.evaluate(id => window.__interactiveVideoProbe.root.interactions.map(i => i.getInstance()).find(c => c?.subContentId === id).l10n, choice.action.subContentId);
      const answer = async correct => {
        const text = plain(choice.action.params.choices[0].answers[correct ? 0 : 1]), radio = frame.getByRole('radio', { name: text, exact: true });
        const boundRadio = await radio.elementHandle(); assert.ok(boundRadio);
        assert.equal(await boundRadio.evaluate(n => n.isConnected && n.getAttribute('role') === 'radio'), true);
        assert.equal(await boundRadio.evaluate(n => n.querySelector('.h5p-sc-label')?.textContent), text);
        await activate(radio, { key: 'Space', label: text });
        // Native feedback extends the accessible name. Inspect the same live
        // source-bound node rather than looking up its former accessible name.
        await frame.waitForFunction(({ node, label }) => node.isConnected && node.getAttribute('role') === 'radio'
          && node.getAttribute('aria-checked') === 'true' && node.classList.contains('h5p-sc-selected')
          && node.querySelector('.h5p-sc-label')?.textContent === label, { node: boundRadio, label: text });
        const selection = await boundRadio.evaluate(n => ({ connected: n.isConnected, role: n.getAttribute('role'), checked: n.getAttribute('aria-checked'),
          selected: n.classList.contains('h5p-sc-selected'), label: n.querySelector('.h5p-sc-label')?.textContent }));
        assert.equal(selection.connected, true); assert.equal(selection.role, 'radio'); assert.equal(selection.checked, 'true');
        assert.equal(selection.selected, true); assert.equal(selection.label, text);
        stages.push({ stage: 'source-bound-native-radio-selection', correct, selection });
        await frame.waitForFunction(expected => { const c = window.__interactiveVideoProbe.root.interactions.map(i => i.getInstance()).find(c => c?.subContentId === expected.id); return c.getScore() === expected.score && c.getAnswerGiven() === true; }, { id: choice.action.subContentId, score: correct ? 1 : 0 });
        // Let the real per-question completion finish before changing views.
        // Public wrong zero alone is also the initial score and is insufficient.
        await frame.waitForFunction(expected => window.__interactiveVideoProbe.proof.events.some(s => {
          const ext = s.object?.definition?.extensions || {};
          if (ext['http://h5p.org/x-api/h5p-local-content-id'] !== expected.root || s.result?.response !== expected.response
              || s.result?.score?.raw !== expected.raw || s.result.score.max !== 1) return false;
          const direct = ext['http://h5p.org/x-api/h5p-subContentId'];
          if (direct !== undefined) return direct === expected.child;
          const parents = s.context?.contextActivities?.parent;
          return Array.isArray(parents) && parents.length === 1 && typeof parents[0].id === 'string'
            && new URLSearchParams(parents[0].id.split('?')[1]).getAll('subContentId').length === 1
            && new URLSearchParams(parents[0].id.split('?')[1]).get('subContentId') === expected.child;
        }), { root: identity.contentId, child: choice.action.subContentId, response: correct ? '0' : '1', raw: correct ? 1 : 0 });
        // Native SCS requires Show results before the native Retry is displayed.
        await activate(frame.locator('.h5p-question.h5p-single-choice-set').getByRole('button', { name: childL10n.showResultsButtonLabel, exact: true }), { label: 'Native child Show results' });
      };
      const submit = async raw => {
        // Close the real interaction via its public native dialog close control.
        const close = frame.locator('.h5p-dialog').getByRole('button', { name: initial.dialogCloseLabel, exact: true });
        await activate(close, { label: 'Native interaction close' });
        await frame.locator('.h5p-dialog-wrapper').waitFor({ state: 'hidden' });
        if (await video.evaluate(m => !m.paused && !m.ended)) {
          await activate(frame.getByRole('button', { name: initial.l10n.pause, exact: true }), { pointer: true, label: 'Native Pause before submission' });
        }
        await frame.waitForFunction(() => {
          const p = window.__interactiveVideoProbe, r = p.root, m = document.querySelector('video');
          if (!m.paused || m.seeking || r.currentState === H5P.InteractiveVideo.SEEKING) { p.settle = null; return false; }
          const signature = JSON.stringify([m.currentTime, r.currentState, r.lastTenth, r.getVisibleInteractions().map(i => i.getInstance()?.subContentId)]);
          p.settle = p.settle?.signature === signature ? { signature, frames: p.settle.frames + 1 } : { signature, frames: 0 };
          return p.settle.frames >= 5;
        });
        const panel = frame.getByRole('button', { name: initial.l10n.summary, exact: true });
        const panelBefore = await frame.evaluate(() => { const r = window.__interactiveVideoProbe.root; return {
          ariaExpanded: r.controls.$endscreensButton.attr('aria-expanded'), active: r.bubbleEndscreen.isActive(),
          currentState: r.currentState, mediaTime: document.querySelector('video').currentTime,
          seeking: document.querySelector('video').seeking, at: performance.now() }; });
        // Native submission is a toggle. An already-open native panel must not
        // be closed again just because the preceding interaction was closed.
        if (panelBefore.ariaExpanded !== 'true') await activate(panel, { label: 'Native submit screen' });
        await frame.waitForFunction(() => { const r = window.__interactiveVideoProbe.root; return r.controls.$endscreensButton.attr('aria-expanded') === 'true' && r.bubbleEndscreen.isActive(); });
        stages.push({ stage: 'native-submit-panel-ready', raw, panelBefore, snapshot: await snapshot() });
        const from = (await snapshot()).events.length;
        await activate(frame.locator('.h5p-interactive-video-endscreen').getByRole('button', { name: initial.l10n.endcardSubmitButton, exact: true }), { label: 'Native root Submit Answers' });
        await frame.waitForFunction(expected => window.__interactiveVideoProbe.proof.events.slice(expected.from).some(s => {
          const e = s.object?.definition?.extensions || {}; return e['http://h5p.org/x-api/h5p-local-content-id'] === expected.contentId
            && e['http://h5p.org/x-api/h5p-subContentId'] === expected.subContentId && s.verb?.id === 'http://adlnet.gov/expapi/verbs/completed'
            && s.result?.score?.raw === expected.raw && s.result.score.max === 1;
        }), { ...identity, raw, from });
        const state = await snapshot(); assert.ok(state.events.slice(from).some(s => interactiveVideoCompletedScore(s, identity, raw, 1)));
        assert.equal(state.score, raw); assert.equal(state.max, 1); assert.equal(state.answerGiven, true);
        stages.push({ stage: raw ? 'root-native-submit-correct' : 'root-native-submit-wrong', snapshot: state });
        if (raw === 0 && afterWrong) await afterWrong(state); if (raw === 1 && afterCorrect) await afterCorrect(state);
      };
      await answer(false); await submit(0);
      // Native endscreen question-row jump returns to the same source interaction.
      await activate(frame.locator('.h5p-interactive-video-endscreen .h5p-theme-results-list-item[role="button"]').filter({ hasText: plain(choice.action.metadata.title) }), { label: 'Native endscreen question jump' });
      await openChoice();
      const retry = frame.locator('.h5p-question.h5p-single-choice-set').getByRole('button', { name: childL10n.a11yRetry, exact: true });
      await activate(retry, { key: 'Space', label: 'Native child Retry' });
      await frame.waitForFunction(id => { const c = window.__interactiveVideoProbe.root.interactions.map(i => i.getInstance()).find(c => c?.subContentId === id); return c.getScore() === 0 && c.getAnswerGiven() === false; }, choice.action.subContentId);
      await answer(true); await submit(1);
    } else {
      if (mode === 'text-only') assert.equal(initial.max, 0);
      else { assert.ok(initial.children.some(c => c.library === 'H5P.FreeTextQuestion' && c.max > 0 && c.score === null)); }
      stages.push({ stage: mode === 'text-only' ? 'native-zero-max-reading' : 'all18-instantiated-manual-pending', snapshot: await snapshot(), all18AnsweredClaimed: false });
    }
    const endscreen = frame.locator('.h5p-interactive-video-endscreen');
    const panelActive = await frame.evaluate(() => { const r = window.__interactiveVideoProbe.root; return r.controls?.$endscreensButton?.attr('aria-expanded') === 'true' && r.bubbleEndscreen?.isActive(); });
    if (panelActive) {
      const nativeClose = endscreen.locator('button.h5p-theme-close');
      assert.equal(await nativeClose.count(), 1); assert.equal(await nativeClose.isEnabled(), true);
      const closeObservation = await nativeClose.evaluate(n => ({ connected: n.isConnected, disabled: n.disabled,
        className: n.className, ariaLabel: n.getAttribute('aria-label'), text: n.textContent }));
      assert.equal(closeObservation.connected, true); assert.equal(closeObservation.disabled, false);
      assert.ok(closeObservation.className.split(' ').includes('h5p-theme-close'));
      assert.equal(closeObservation.ariaLabel, ''); assert.equal(closeObservation.text, '');
      nativeControlLimits.push({ control: 'Native endscreen Close icon', observed: closeObservation,
        limitation: 'Installed Interactive Video passes aria-label instead of Components ariaLabel; this native icon has no accessible name. Physical click only; complete accessibility is not certified.' });
      await activate(nativeClose, { pointer: true, label: 'Native unlabelled submit-screen Close icon' });
      await frame.waitForFunction(() => { const r = window.__interactiveVideoProbe.root; return r.controls.$endscreensButton.attr('aria-expanded') === 'false' && !r.bubbleEndscreen.isActive(); });
    }
    if (!(await video.evaluate(m => m.paused))) await activate(frame.getByRole('button', { name: initial.l10n.pause, exact: true }), { label: 'Native video Pause' });
    const readingProofs = [];
    for (const item of teacher.assets.interactions.filter(i => i.action.library === 'H5P.Text 1.1')) {
      if (await video.evaluate(m => !m.paused && !m.ended)) await activate(frame.getByRole('button', { name: initial.l10n.pause, exact: true }), { pointer: true, label: 'Native Pause before reading seek' });
      const native = await frame.evaluate(id => { const r = window.__interactiveVideoProbe.root, i = r.interactions.find(i => i.getInstance()?.subContentId === id); return { duration: i.getDuration(), title: i.getTitle(), total: r.getDuration() }; }, item.action.subContentId);
      const second = (native.duration.from + native.duration.to) / 2;
      const seekbar = frame.locator('.h5p-slider .ui-slider');
      await seekbar.scrollIntoViewIfNeeded(); const rect = await seekbar.boundingBox(); assert.ok(rect && rect.width > 0 && native.total > 0);
      const from = (await snapshot()).trusted.length;
      await seekbar.click({ position: { x: rect.width * second / native.total, y: rect.height / 2 } });
      assert.ok((await snapshot()).trusted.slice(from).some(e => e.trusted && e.type === 'mousedown'));
      await frame.waitForFunction(target => Math.abs(document.querySelector('video').currentTime - target) < 0.09, second);
      await activate(frame.getByRole('button', { name: native.title, exact: true }), { label: native.title });
      const actual = (await frame.locator('.h5p-dialog-interaction').innerText()).replace(/\s+/g, ' ').trim();
      assert.equal(actual, plain(item.action.params.text));
      readingProofs.push({ childId: item.action.subContentId, sourceDuration: item.duration, nativeDuration: native.duration, targetSeconds: second,
        text: actual, sourceText: plain(item.action.params.text), method: 'physical native seekbar then native dialog keyboard' });
      await activate(frame.locator('.h5p-dialog').getByRole('button', { name: initial.dialogCloseLabel, exact: true }), { label: 'Native reading close' });
    }
    const trackLabel = teacher.video.textTracks?.defaultTrackLabel;
    if (trackLabel) await frame.waitForFunction(label => [...document.querySelector('video').textTracks].some(t => t.label === label && t.mode === 'showing' && t.cues?.length === 2), trackLabel);
    if (mode !== 'all-actions') {
      if (!(await video.evaluate(m => m.ended))) await activate(frame.getByRole('button', { name: initial.l10n.play, exact: true }), { label: 'Native video resume to end' });
      await frame.waitForFunction(() => window.__interactiveVideoProbe.proof.mediaEvents.some(e => e.type === 'ended') && document.querySelector('video').ended);
    }
    const final = await snapshot();
    assert.ok(final.mediaEvents.some(e => e.type === 'pause'));
    assert.ok(final.media.every(m => m.error === null));
    const parentBridgeMessages = await parentElement.evaluate((element, id) => element.ownerDocument.defaultView.__interactiveVideoObservers[id].messages, parentObserver);
    const scores = parentBridgeMessages.filter(m => m.type === 'tlef:h5p-xapi');
    if (bridge === true && mode === 'graded') {
      assert.ok(scores.some(m => interactiveVideoCompletedScore(m.statement, identity, 0, 1)));
      assert.ok(scores.some(m => interactiveVideoCompletedScore(m.statement, identity, 1, 1)));
      assert.ok(scores.every(m => m.policyId === 'interactive-video-native-v1' && m.scoringSession));
    }
    if (bridge === false || mode !== 'graded') assert.deepEqual(scores, []);
    for (const m of scores) assert.ok(interactiveVideoRootStatement(m.statement, identity) && m.statement.verb.id.endsWith('/completed') && m.statement.result.score.max > 0);
    assert.equal(JSON.stringify(parameters), sourceBefore);
    return { mode, initial, stages, final, mediaFetches, parentBridgeMessages, actionInputs,
      activeVideoSHA, readingProofs, nativeControlLimits, completeAccessibilityClaimed: false, requireRootIdentity, sourceUnchanged: true, noNativeHandlersMediaScoresKeysOrEventsOverridden: true,
      qualification: 'Actual native UI, video decode/timed playback and native root Submit. No video interpretation, human listening, complete all18 answering certification, root Retry UI invention or external Canvas passback claim.' };
  } finally {
    // Retain diagnostics even when a strict player assertion throws.
    const retainedMessages = await parentElement.evaluate((element, id) => element.ownerDocument.defaultView.__interactiveVideoObservers?.[id]?.messages || [], parentObserver).catch(() => []);
    await frame.evaluate(messages => { if (window.__interactiveVideoProbe) window.__interactiveVideoProbe.proof.parentBridgeMessages = messages; }, retainedMessages).catch(() => {});
    await frame.evaluate(() => { const p = window.__interactiveVideoProbe; if (!p) return;
      H5P.externalDispatcher.off('xAPI', p.event); p.root.off('controls', p.controls);
      for (const type of ['mousedown', 'click', 'keydown']) document.removeEventListener(type, p.input, true);
    }).catch(() => {});
    await parentElement.evaluate((element, id) => { const host = element.ownerDocument.defaultView, record = host.__interactiveVideoObservers?.[id];
      if (record) { host.removeEventListener('message', record.listener); delete host.__interactiveVideoObservers[id]; }
    }, parentObserver).catch(() => {});
  }
}
