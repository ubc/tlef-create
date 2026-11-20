import assert from 'node:assert/strict';
import { decodeHTML } from 'entities';
import { audioDictationSha } from './audioDictationFixtures.mjs';

// Observe actual installed media elements and xAPI, and operate only native
// controls. Never call a player answer/score/reset or audio play/pause method.
export async function playOwnedAudioDictation(page, frame, fixture, { requireRootIdentity = true, playAudio = true,
  exerciseSwitchAndCheck = false, restoreFailedMedia, afterPartial } = {}) {
  await frame.waitForFunction(() => {
    const player = (window.H5P?.instances || []).find(item => item.libraryInfo?.machineName === 'H5P.Dictation');
    window.__audioDictationQAPlayer = player; return player?.sentences?.length === 2;
  });
  const root = frame.locator('.h5p-dictation'), rows = root.locator('.h5p-sentence');
  await root.waitFor({ state: 'visible' }); assert.equal(await rows.count(), 2);
  const initial = await frame.evaluate(() => {
    const player = window.__audioDictationQAPlayer;
    window.__audioDictationQAEvents = []; window.__audioDictationQATrusted = []; window.__audioDictationQAMediaEvents = [];
    player.on('xAPI', event => window.__audioDictationQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const type of ['mousedown', 'keydown']) player.content.addEventListener(type,
      event => window.__audioDictationQATrusted.push({ type, key: event.key, trusted: event.isTrusted }), true);
    window.__audioDictationQAMedia = player.sentences.flatMap((sentence, sentenceIndex) =>
      [['normal', sentence.buttonPlayNormal], ['slow', sentence.buttonPlaySlow]].flatMap(([kind, button]) => {
        const audio = button?.audioInstance?.audio; if (!audio) return [];
        for (const event of ['loadedmetadata', 'play', 'playing', 'pause', 'ended', 'error']) audio.addEventListener(event, received =>
          window.__audioDictationQAMediaEvents.push({ sentenceIndex, kind, event, trusted: received.isTrusted,
            currentTime: audio.currentTime, duration: audio.duration, paused: audio.paused, ended: audio.ended,
            error: audio.error?.code, src: audio.currentSrc || audio.querySelector('source')?.src }));
        // A failed <source> request emits its native error on that child,
        // without necessarily setting HTMLMediaElement.error in Chromium.
        for (const source of audio.querySelectorAll('source')) source.addEventListener('error', received =>
          window.__audioDictationQAMediaEvents.push({ sentenceIndex, kind, event: 'source-error', trusted: received.isTrusted,
            src: source.src, currentTime: audio.currentTime, networkState: audio.networkState, readyState: audio.readyState }));
        return [{ sentenceIndex, kind, audio }];
      }));
    return { library: player.libraryInfo.versionedName, contentId: player.contentId, params: JSON.parse(JSON.stringify(player.params)), teacherSentences: player.sentences.map(sentence => JSON.parse(JSON.stringify(sentence.params.sentence))),
      APIs: Object.fromEntries(['getScore', 'getMaxScore', 'getXAPIData', 'resetTask'].map(key => [key, typeof player[key]])),
      nativeHTMLMediaPlay: /\[native code\]/.test(HTMLMediaElement.prototype.play.toString()),
      nativeHTMLMediaPause: /\[native code\]/.test(HTMLMediaElement.prototype.pause.toString()),
      canPlayWav: document.createElement('audio').canPlayType('audio/wav'), canPlayXWav: document.createElement('audio').canPlayType('audio/x-wav') };
  });
  assert.equal(initial.library, fixture.library); assert.equal(initial.nativeHTMLMediaPlay, true); assert.equal(initial.nativeHTMLMediaPause, true);
  assert.ok(initial.canPlayWav); assert.ok(initial.canPlayXWav);
  assert.equal(initial.params.taskDescription, fixture.params.taskDescription);
  if (fixture.readingText) assert.ok((await root.innerText()).replace(/\s+/g, ' ').includes(fixture.readingText.replace(/\s+/g, ' ')),
    'The complete actual teacher/source instruction text must be learner-visible.');
  assert.deepEqual(initial.teacherSentences.map(item => item.text), fixture.params.sentences.map(item => item.text));
  const runtimeTeacherBefore = await frame.evaluate(() => JSON.stringify([window.__audioDictationQAPlayer.params, window.__audioDictationQAPlayer.sentences.map(sentence => sentence.params.sentence)]));
  const media = [], decoded = [], playback = [], lifecycle = [];
  const readControl = async (sentenceIndex, kind = 'normal') => frame.evaluate(({ sentenceIndex, kind }) => {
    const sentence = window.__audioDictationQAPlayer.sentences[sentenceIndex];
    const button = kind === 'normal' ? sentence.buttonPlayNormal : sentence.buttonPlaySlow;
    const audio = button.audioInstance.audio;
    return { currentTime: audio.currentTime, duration: audio.duration, paused: audio.paused, ended: audio.ended,
      toggleEnabled: button.audioInstance.toggleButtonEnabled, triesLeft: button.triesLeft, error: audio.error?.code || null,
      networkState: audio.networkState, readyState: audio.readyState };
  }, { sentenceIndex, kind });
  const control = (sentenceIndex, kind = 'normal') => rows.nth(sentenceIndex).locator('.h5p-audio-minimal-button').nth(kind === 'normal' ? 0 : 1);
  const waitPlaying = async (sentenceIndex, kind = 'normal') => frame.waitForFunction(({ sentenceIndex, kind }) => {
    const audio = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind).audio;
    return !audio.paused && audio.currentTime > 0.12;
  }, { sentenceIndex, kind });
  const waitEnded = async (sentenceIndex, kind = 'normal') => frame.waitForFunction(({ sentenceIndex, kind }) => {
    const audio = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind).audio;
    return audio.ended;
  }, { sentenceIndex, kind }, { timeout: 12000 });
  const resetThroughUI = async () => {
    const before = await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    await root.locator('.h5p-question-check-answer').click();
    await frame.waitForFunction(before => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length === before + 1, before);
    const event = await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).at(-1));
    assert.equal(event.result.score.raw, 0); assert.equal(event.result.score.max, 6);
    if (requireRootIdentity) assert.equal(event.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    const stopped = await frame.evaluate(() => window.__audioDictationQAMedia.map(record => ({
      paused: record.audio.paused, enabled: (record.kind === 'normal' ? window.__audioDictationQAPlayer.sentences[record.sentenceIndex].buttonPlayNormal
        : window.__audioDictationQAPlayer.sentences[record.sentenceIndex].buttonPlaySlow).audioInstance.toggleButtonEnabled })));
    assert.ok(stopped.every(item => item.paused && item.enabled === false));
    await root.locator('.h5p-question-try-again').waitFor({ state: 'visible' });
    await root.locator('.h5p-question-try-again').click();
    await root.locator('.h5p-question-check-answer').waitFor({ state: 'visible' });
    await frame.waitForFunction(() => window.__audioDictationQAMedia.every(record => {
      const sentence = window.__audioDictationQAPlayer.sentences[record.sentenceIndex];
      return (record.kind === 'normal' ? sentence.buttonPlayNormal : sentence.buttonPlaySlow).audioInstance.toggleButtonEnabled;
    }));
    return { event, stopped, restored: await readControl(0) };
  };
  if (restoreFailedMedia) {
    // Dictation keeps its audio element detached; Chrome does not start this
    // resource request until the learner activates the real Play control.
    await control(0).click();
    await frame.waitForFunction(() => window.__audioDictationQAMediaEvents.some(event => event.sentenceIndex === 0
      && event.kind === 'normal' && ['error', 'source-error'].includes(event.event) && event.trusted));
    const actualFailure = { control: await readControl(0), events: await frame.evaluate(() => window.__audioDictationQAMediaEvents
      .filter(event => ['error', 'source-error'].includes(event.event))) };
    assert.ok(actualFailure.events.some(event => event.trusted));
    await restoreFailedMedia();
    const reset = await resetThroughUI();
    const before = await frame.evaluate(() => window.__audioDictationQAMediaEvents.length);
    await control(0).click(); await waitPlaying(0); await waitEnded(0);
    const events = await frame.evaluate(before => window.__audioDictationQAMediaEvents.slice(before), before);
    assert.ok(events.some(event => event.event === 'ended' && event.trusted));
    assert.ok(events.every(event => !['error', 'source-error'].includes(event.event)));
    lifecycle.push({ name: 'actual HTTP404 media error recovered through native Check/Retry', actualFailure, reset, events,
      nativeMediaErrorOrPlaybackEventsInjected: false });
  }
  if (exerciseSwitchAndCheck) {
    await control(0).click(); await waitPlaying(0);
    const playingNormal = await readControl(0); assert.equal(playingNormal.toggleEnabled, false);
    await control(0, 'slow').click(); await waitPlaying(0, 'slow');
    const switchedNormal = await readControl(0), playingSlow = await readControl(0, 'slow');
    assert.equal(switchedNormal.paused, true); assert.equal(switchedNormal.currentTime, 0);
    assert.equal(switchedNormal.triesLeft, fixture.params.behaviour.tries - 1); assert.equal(switchedNormal.toggleEnabled, true);
    assert.equal(playingSlow.toggleEnabled, false);
    await control(1).click(); await waitPlaying(1);
    const switchedSlow = await readControl(0, 'slow'), otherPlaying = await readControl(1);
    assert.equal(switchedSlow.paused, true); assert.equal(switchedSlow.currentTime, 0);
    assert.equal(switchedSlow.triesLeft, fixture.params.behaviour.triesAlternative - 1); assert.equal(switchedSlow.toggleEnabled, true);
    assert.equal(otherPlaying.paused, false); assert.equal(otherPlaying.toggleEnabled, false);
    const checkAndRetry = await resetThroughUI();
    assert.equal(checkAndRetry.restored.triesLeft, fixture.params.behaviour.tries);
    await control(0).click(); await waitPlaying(0); await waitEnded(0);
    lifecycle.push({ name: 'native normal→slow→other recording stop, Check during playback and Retry',
      playingNormal, switchedNormal, playingSlow, switchedSlow, otherPlaying, checkAndRetry,
      postRetryEnded: await readControl(0), controlStateOrMediaEventsInjected: false });
    // Restore the finite quota through genuine Check/Retry before the common
    // per-file playback checks, rather than editing any native state.
    await resetThroughUI();
  }
  if (playAudio) {
    for (const clip of fixture.media) {
      const source = await frame.evaluate(({ sentenceIndex, kind }) => {
        const record = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind);
        return record?.audio.querySelector('source')?.src;
      }, clip);
      assert.ok(source); const response = await page.request.get(source); assert.equal(response.ok(), true);
      assert.equal(audioDictationSha(await response.body()), clip.sha256);
      const actualDecode = await frame.evaluate(async url => {
        const response = await fetch(url), bytes = await response.arrayBuffer(), context = new AudioContext();
        try {
          const buffer = await context.decodeAudioData(bytes.slice(0)), samples = buffer.getChannelData(0);
          let sum = 0, peak = 0; for (const value of samples) { sum += value * value; peak = Math.max(peak, Math.abs(value)); }
          return { status: response.status, contentType: response.headers.get('Content-Type'), duration: buffer.duration,
            channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate, frames: buffer.length,
            rms: Math.sqrt(sum / samples.length), peak, nativeDecode: /\[native code\]/.test(AudioContext.prototype.decodeAudioData.toString()) };
        } finally { await context.close(); }
      }, source);
      assert.equal(actualDecode.status, 200); assert.equal(actualDecode.channels, 1); assert.ok(actualDecode.nativeDecode);
      assert.ok(Math.abs(actualDecode.duration - clip.durationSeconds) < 0.002); assert.ok(actualDecode.rms > 0.002);
      decoded.push({ ...clip, actualDecode }); media.push({ path: clip.nativePath, sha256: clip.sha256, source });
      const button = rows.nth(clip.sentenceIndex).locator('.h5p-audio-minimal-button').nth(clip.kind === 'normal' ? 0 : 1);
      await button.scrollIntoViewIfNeeded(); await button.waitFor({ state: 'visible' });
      const eventCountBefore = await frame.evaluate(() => window.__audioDictationQAMediaEvents.length);
      await button.click();
      await frame.waitForFunction(({ sentenceIndex, kind }) => {
        const audio = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind)?.audio;
        return audio && audio.currentTime >= 0.12 && !audio.paused;
      }, clip);
      const advancing = await frame.evaluate(({ sentenceIndex, kind }) => {
        const audio = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind).audio;
        return { currentTime: audio.currentTime, duration: audio.duration, paused: audio.paused };
      }, clip);
      let pauseProof;
      if (clip.sentenceIndex === 0 && (clip.kind === 'normal' || fixture.params.behaviour.disablePause)) {
        if (!fixture.params.behaviour.disablePause) {
          await button.press('Space');
          await frame.waitForFunction(() => window.__audioDictationQAMedia[0].audio.paused);
          const pausedTime = await frame.evaluate(() => window.__audioDictationQAMedia[0].audio.currentTime);
          await page.waitForTimeout(300);
          const settledTime = await frame.evaluate(() => window.__audioDictationQAMedia[0].audio.currentTime);
          assert.ok(Math.abs(pausedTime - settledTime) < 0.02);
          await button.press('Space');
          await frame.waitForFunction(time => !window.__audioDictationQAMedia[0].audio.paused
            && window.__audioDictationQAMedia[0].audio.currentTime > time + 0.1, settledTime);
          pauseProof = { genuineNativeSpacePauseResume: true, pausedTime, settledTime };
        } else {
          assert.equal(await button.evaluate(node => node.classList.contains('h5p-audio-disabled')), true);
          const interactions = [];
          for (const action of ['pointer', 'Space', 'Enter']) {
            const prior = await readControl(clip.sentenceIndex, clip.kind); assert.equal(prior.toggleEnabled, false);
            if (action === 'pointer') {
              const box = await button.boundingBox(); assert.ok(box);
              await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            } else await button.press(action);
            await frame.waitForFunction(({ sentenceIndex, kind, time }) => {
              const audio = window.__audioDictationQAMedia.find(item => item.sentenceIndex === sentenceIndex && item.kind === kind).audio;
              return !audio.paused && audio.currentTime > time + 0.04;
            }, { sentenceIndex: clip.sentenceIndex, kind: clip.kind, time: prior.currentTime });
            interactions.push({ action, before: prior, after: await readControl(clip.sentenceIndex, clip.kind) });
          }
          pauseProof = { preservedDisablePauseHonored: true, actualPointerSpaceEnterDidNotPause: true, interactions };
        }
      }
      await frame.waitForFunction(({ before, sentenceIndex, kind }) => window.__audioDictationQAMediaEvents.slice(before)
        .some(event => event.sentenceIndex === sentenceIndex && event.kind === kind && event.event === 'ended' && event.trusted),
      { before: eventCountBefore, sentenceIndex: clip.sentenceIndex, kind: clip.kind }, { timeout: 12000 });
      const events = await frame.evaluate(before => window.__audioDictationQAMediaEvents.slice(before), eventCountBefore);
      assert.ok(events.some(event => event.event === 'playing' && event.trusted)); assert.ok(events.every(event => !['error', 'source-error'].includes(event.event)));
      const afterEnd = await readControl(clip.sentenceIndex, clip.kind);
      let exhaustedQuota;
      if (fixture.params.behaviour.tries === 1) {
        assert.equal(afterEnd.triesLeft, 0); assert.equal(afterEnd.toggleEnabled, false);
        const before = await frame.evaluate(() => window.__audioDictationQAMediaEvents.filter(item => item.event === 'play').length);
        const box = await button.boundingBox(); assert.ok(box); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await button.press('Space'); await button.press('Enter'); await page.waitForTimeout(100);
        assert.equal(await frame.evaluate(() => window.__audioDictationQAMediaEvents.filter(item => item.event === 'play').length), before);
        exhaustedQuota = { nativeQuotaExhausted: true, actualPointerSpaceEnterCannotReplay: true };
      } else if (fixture.params.behaviour.disablePause) assert.equal(afterEnd.toggleEnabled, true);
      playback.push({ sentenceIndex: clip.sentenceIndex, kind: clip.kind, advancing, pauseProof, afterEnd, exhaustedQuota, events });
    }
  }
  const check = root.locator('.h5p-question-check-answer'), retry = root.locator('.h5p-question-try-again');
  const rounds = [];
  const write = async values => { for (const [index, value] of values.entries()) await rows.nth(index).locator('textarea').fill(value); };
  const submit = async raw => {
    const before = await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    await check.click();
    await frame.waitForFunction(before => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length === before + 1, before);
    const event = await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).at(-1));
    assert.equal(event.result.score.raw, raw); assert.equal(event.result.score.max, fixture.maxScore);
    assert.equal(event.result.completion, true); assert.equal(event.result.success, raw === fixture.maxScore);
    const extension = event.object.definition.extensions;
    assert.equal(String(extension['http://h5p.org/x-api/h5p-local-content-id']), String(initial.contentId));
    if (requireRootIdentity) assert.equal(extension['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    await frame.waitForFunction(value => document.querySelector('.h5p-dictation .h5p-joubelui-score-numeric')?.textContent.replace(/\s/g, '') === value,
      `${raw}/${fixture.maxScore}`);
    const feedback = await root.locator('.h5p-question-feedback-content-text').innerText();
    assert.ok(feedback.includes(decodeHTML(fixture.params.overallFeedback[0].feedback)));
    rounds.push({ raw, max: fixture.maxScore, event, feedback });
  };
  const reset = async () => {
    await retry.waitFor({ state: 'visible' }); await retry.click();
    await frame.waitForFunction(() => [...document.querySelectorAll('.h5p-dictation textarea')].every(node => !node.disabled && node.value === ''));
    await check.waitFor({ state: 'visible' });
    if (fixture.params.behaviour.tries === 1) {
      const restored = await readControl(0); assert.equal(restored.triesLeft, 1); assert.equal(restored.toggleEnabled, true);
      await control(0).click(); await waitPlaying(0); await waitEnded(0);
      lifecycle.push({ name: 'finite quota restored by native Retry and genuine replay ends', restored, afterReplay: await readControl(0) });
    }
  };
  await write(fixture.inputs.wrong); await submit(0);
  if (fixture.params.behaviour.enableRetry) {
    await reset(); await write(fixture.inputs.partial); await submit(3);
    if (afterPartial) await afterPartial();
    await reset(); await write(fixture.inputs.full); await submit(6);
  } else {
    assert.equal(await retry.isVisible(), false);
    const before = await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    await root.locator('.h5p-question-show-solution').click();
    assert.equal(await root.locator('.h5p-solution-container:not(.hide)').count(), 2);
    assert.equal(await frame.evaluate(() => window.__audioDictationQAEvents.filter(event => event.verb.id.endsWith('/answered')).length), before);
    rounds.push({ showSolutionsOnly: true, submittedScoreUnchanged: true, visibleSolutionText: await root.locator('.h5p-solution-container:not(.hide)').allInnerTexts() });
  }
  const final = await frame.evaluate(() => ({ events: window.__audioDictationQAEvents, trusted: window.__audioDictationQATrusted,
    mediaEvents: window.__audioDictationQAMediaEvents, params: JSON.stringify([window.__audioDictationQAPlayer.params, window.__audioDictationQAPlayer.sentences.map(sentence => sentence.params.sentence)]) }));
  assert.equal(final.params, runtimeTeacherBefore, 'Learner playback/check/Retry must not rewrite teacher parameters.');
  assert.equal(final.events.filter(event => event.verb.id.endsWith('/completed')).length, 0);
  assert.ok(final.events.filter(event => event.result?.score).every(event => event.verb.id.endsWith('/answered')));
  assert.ok(final.trusted.some(event => event.type === 'mousedown' && event.trusted));
  if (playAudio) assert.ok(final.trusted.some(event => event.type === 'keydown' && event.key === ' ' && event.trusted));
  if (playAudio && fixture.params.behaviour.disablePause) assert.ok(final.trusted.some(event => event.type === 'keydown' && event.key === 'Enter' && event.trusted));
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  return { initial, decoded, media, playback, lifecycle, rounds, final, requireRootIdentity, genuineNativeAudioAndCheckControls: true,
    mediaMethodsOrScoreStateOrEventsReplaced: false, getXAPIDataUsedAsGradingEvidence: false,
    physicalSpeakerAudibilityOrHumanListeningCertified: false };
}
