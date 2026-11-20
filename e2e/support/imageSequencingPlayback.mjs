import assert from 'node:assert/strict';
import { imageSequencingSha, imageSequencingCaptionText } from './imageSequencingNativeFixtures.mjs';

// Observes native state and uses only genuine browser pointer/keyboard/buttons.
// No RNG, native key handler, array, timer, score, media or xAPI replacement.
export async function playOwnedImageSequencing(page, frame, fixture, {
  mode = 'keyboard', requireRootIdentity = true, bridgeQuestionId, screenshot
} = {}) {
  // Accept the application wrapper and the backend teacher fixture without
  // mutating either. Native source positions remain the independent key.
  const params = fixture.params || fixture.source?.parameters;
  assert.ok(params?.sequenceImages && fixture.files instanceof Map);
  fixture = { ...fixture, library: fixture.library || fixture.source.library, params,
    media: (fixture.media || [...fixture.files].map(([filename, bytes]) => ({ filename, sha256: imageSequencingSha(bytes) })))
      .map(item => ({ ...item, kind: item.kind || (params.sequenceImages.some(card => (card.audio || []).some(audio => audio.path === item.filename)) ? 'audio' : 'image') })),
    cards: fixture.cards || params.sequenceImages.map((card, index) => ({ sourceIndex: index,
      nativeDescription: card.imageDescription || '', captionText: imageSequencingCaptionText(card.imageDescription || ''),
      imagePath: card.image.path, imageSHA: imageSequencingSha(fixture.files.get(card.image.path)), width: card.image.width, height: card.image.height })) };
  await frame.waitForFunction(() => {
    window.__imageSequencingQAPlayer = window.H5P?.instances?.find(value => value.libraryInfo?.machineName === 'H5P.ImageSequencing');
    return window.__imageSequencingQAPlayer && document.querySelectorAll('.sortable > li').length >= 3;
  });
  const root = frame.locator('.h5p-image-sequencing'); await root.waitFor({ state: 'visible' });
  const initial = await frame.evaluate(() => {
    const p = window.__imageSequencingQAPlayer;
    window.__imageSequencingQAEvents = []; window.__imageSequencingQATrusted = []; window.__imageSequencingQAMediaEvents = [];
    window.__imageSequencingQACheckActivations = [];
    window.__imageSequencingQAAudio = [];
    p.on('xAPI', event => window.__imageSequencingQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const type of ['mousedown', 'mouseup', 'keydown', 'click', 'dblclick']) document.addEventListener(type, event => {
      window.__imageSequencingQATrusted.push({ type, key: event.key, trusted: event.isTrusted,
        target: event.target.closest?.('button,li')?.getAttribute('title') || event.target.closest?.('li')?.id || event.target.tagName,
        targetClass: typeof event.target.className === 'string' ? event.target.className : '',
        targetDisabled: event.target.disabled ?? null, activeElementTag: document.activeElement.tagName,
        activeElementId: document.activeElement.id });
    }, true);
    return { library: p.libraryInfo.versionedName, contentId: p.contentId, params: JSON.parse(JSON.stringify(p.params)),
      identityMap: p.sequencingCards.map(card => ({ sourceIndex: card.seqNo, uniqueId: card.uniqueId, id: card.$card.attr('id'), description: card.imageDesc })) };
  });
  assert.equal(initial.library, fixture.library);
  assert.deepEqual(initial.params.behaviour, fixture.params.behaviour);
  assert.deepEqual(initial.params.l10n, fixture.params.l10n);
  const n = fixture.cards.length, sourceIds = [...initial.identityMap].sort((a, b) => a.sourceIndex - b.sourceIndex).map(card => `item_${card.uniqueId}`);
  const state = () => frame.evaluate(() => {
    const p = window.__imageSequencingQAPlayer;
    return { order: p.sequencingCards.map(card => card.seqNo), score: p.getScore(), max: p.getMaxScore(), attempted: p.getAnswerGiven(), submitted: p.isSubmitted,
      paused: p.isGamePaused, showSolution: p.isShowSolution, counter: Number(p.$counter.find('.h5p-submits').text()), time: p.timer.getTime(),
      selected: p.sequencingCards.map(card => ({ sourceIndex: card.seqNo, selected: card.isSelected,
        classSelected: card.$card.hasClass('selected'), aria: card.$card.attr('aria-selected') ?? null })),
      domOrder: [...document.querySelectorAll('.sortable > li')].map(node => node.id),
      feedback: p.$feedback.text(), focused: document.activeElement.id };
  });
  const card = index => root.locator(`#${initial.identityMap.find(value => value.sourceIndex === index).id}`);
  const button = kind => root.locator(`button[title="${kind}"]`);
  const order = async () => (await state()).order;
  const statements = [], actions = [], boundaries = [], images = [], audio = [];
  const assertSourceUnchanged = async () => assert.deepEqual(await frame.evaluate(() => JSON.parse(JSON.stringify(window.__imageSequencingQAPlayer.params))), initial.params);
  const focusCard = async sourceIndex => {
    // Unvisited native cards have no tabindex. Enter via the actual native
    // roving tab stop, then navigate with keys; never assign a tabindex.
    if (!await frame.evaluate(() => document.activeElement.matches('.sortable > li'))) {
      const entry = root.locator('.sortable > li[tabindex="0"]').first();
      await entry.focus();
    }
    for (let step = 0; step <= n; step++) {
      const current = await state(), focused = initial.identityMap.find(item => item.id === current.focused);
      assert.ok(focused, 'Native card focus is required before sending navigation keys.');
      if (current.selected.find(item => item.sourceIndex === focused.sourceIndex)?.selected) await page.keyboard.press('Space');
      if (focused.sourceIndex === sourceIndex) return;
      await page.keyboard.press(current.order.indexOf(focused.sourceIndex) < current.order.indexOf(sourceIndex) ? 'ArrowRight' : 'ArrowLeft');
    }
    assert.fail('Native arrow focus navigation did not reach the exact teacher card.');
  };

  for (const expected of fixture.cards) {
    const image = card(expected.sourceIndex).locator('.image-container img');
    await image.evaluate(node => node.decode());
    assert.deepEqual(await image.evaluate(node => [node.naturalWidth, node.naturalHeight]), [expected.width, expected.height]);
    assert.equal(await image.getAttribute('alt'), expected.captionText);
    assert.equal((await card(expected.sourceIndex).locator('.image-desc .text').textContent()), expected.captionText);
    const url = new URL(await image.getAttribute('src'), frame.url());
    const response = await page.request.get(url.href); assert.equal(response.status(), 200);
    assert.equal(imageSequencingSha(await response.body()), expected.imageSHA);
    images.push({ sourceIndex: expected.sourceIndex, sha256: expected.imageSHA, alt: await image.getAttribute('alt'),
      optionAria: await card(expected.sourceIndex).getAttribute('aria-label'), path: url.pathname });
  }
  const visibleCaptionIndex = (await state()).order[0];
  const firstCaption = card(visibleCaptionIndex).locator('.image-desc');
  if (await firstCaption.evaluate(node => node.scrollWidth > node.clientWidth)) {
    await firstCaption.click(); const tooltip = frame.getByRole('tooltip').last();
    await tooltip.waitFor({ state: 'visible' }); assert.equal((await tooltip.innerText()).trim(), fixture.cards[visibleCaptionIndex].captionText);
    actions.push({ kind: 'native clipped caption tooltip', text: await tooltip.innerText() });
  }

  const keyboardArrange = async target => {
    for (let to = 0; to < target.length; to++) {
      const before = await order(), from = before.indexOf(target[to]); assert.ok(from >= to);
      if (from > to) {
        const item = card(target[to]); await item.scrollIntoViewIfNeeded(); await focusCard(target[to]);
        await page.keyboard.press('Space');
        for (let at = from; at > to; at--) await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Space');
        actions.push({ kind: 'trusted keyboard adjacent move', sourceIndex: target[to], from, to });
      }
    }
    assert.deepEqual(await order(), target);
  };
  const pointerMoveBefore = async (sourceIndex, beforeIndex) => {
    const item = card(sourceIndex), target = card(beforeIndex); await item.scrollIntoViewIfNeeded(); await target.scrollIntoViewIfNeeded();
    const from = await item.boundingBox(), to = await target.boundingBox(); assert.ok(from?.width && to?.width);
    const old = await order();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 - 8, from.y + from.height / 2, { steps: 3 });
    await page.mouse.move(to.x + to.width * 0.2, to.y + to.height / 2, { steps: 18 }); await page.mouse.up();
    await frame.waitForFunction(previous => window.__imageSequencingQAPlayer.sequencingCards.map(card => card.seqNo).join() !== previous.join(), old);
    actions.push({ kind: 'trusted physical pointer drag', sourceIndex, beforeIndex, before: old, after: await order() });
  };
  const pointerArrange = async target => {
    for (let to = 0; to < target.length; to++) {
      const current = await order(), from = current.indexOf(target[to]);
      if (from > to) await pointerMoveBefore(target[to], current[to]);
    }
    assert.deepEqual(await order(), target);
  };
  const arrange = mode === 'pointer' ? pointerArrange : keyboardArrange;
  const submit = async expected => {
    const before = await state(), previous = await frame.evaluate(() => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    const nativeCheck = button('submit'); await nativeCheck.scrollIntoViewIfNeeded();
    if (mode === 'keyboard') {
      await nativeCheck.focus();
      assert.equal(await nativeCheck.evaluate(node => document.activeElement === node), true);
    }
    const bounds = await nativeCheck.boundingBox(); assert.ok(bounds?.width && bounds?.height);
    const hitTest = await nativeCheck.evaluate(node => {
      const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { bounds: { x: r.x, y: r.y, width: r.width, height: r.height },
        focused: document.activeElement === node, centerHitsCheck: hit === node || node.contains(hit),
        hitTag: hit?.tagName, hitTitle: hit?.getAttribute('title') ?? null };
    });
    const mainHitTest = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      return { viewport: { width: innerWidth, height: innerHeight },
        centerInsideViewport: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
        hitTag: hit?.tagName ?? null, hitTitle: hit?.getAttribute('title') ?? null };
    }, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
    actions.push({ kind: 'native Check activation', input: mode === 'keyboard' ? 'trusted Enter on focused native button' : 'physical pointer',
      expected, mainBounds: bounds, childHitTest: hitTest, mainHitTest });
    await frame.evaluate(record => window.__imageSequencingQACheckActivations.push(record), actions.at(-1));
    if (mode === 'keyboard') await page.keyboard.press('Enter');
    else await nativeCheck.click();
    await frame.waitForFunction(count => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')).length === count + 1, previous);
    const statement = await frame.evaluate(() => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')).at(-1));
    assert.equal(statement.result.score.raw, expected); assert.equal(statement.result.score.max, n);
    assert.equal(statement.result.success, expected === n); assert.equal(statement.result.completion, true);
    const definition = statement.object.definition;
    assert.deepEqual(definition.choices.map(choice => choice.id), sourceIds);
    assert.deepEqual(definition.choices.map(choice => choice.description['en-US']), fixture.cards.map(value => value.nativeDescription));
    assert.equal(definition.correctResponsesPattern[0], sourceIds.join('[,]'));
    assert.equal(statement.result.response, before.order.map(index => sourceIds[index]).join('[,]'));
    assert.equal(statement.result.response === definition.correctResponsesPattern[0], expected === n);
    if (requireRootIdentity) assert.equal(definition.extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    assert.equal(String(definition.extensions['http://h5p.org/x-api/h5p-local-content-id']), String(initial.contentId));
    assert.equal((await state()).feedback, fixture.params.l10n.score.replace('@score', expected).replace('@total', n));
    if (bridgeQuestionId) {
      await page.waitForFunction(({ id, raw, max }) => window.__seqBridgeMessages?.some(item => item.sourceIsOwnFrame && item.data.questionId === id
        && item.data.statement?.result?.score?.raw === raw && item.data.statement?.result?.score?.max === max), { id: bridgeQuestionId, raw: expected, max: n });
    }
    statements.push(statement); return statement;
  };
  const retry = async () => {
    await button('retry').click(); await button('submit').waitFor({ state: 'visible' });
    const current = await state(); assert.equal(current.score, 0); assert.equal(current.attempted, false); assert.equal(current.submitted, false); assert.equal(current.counter, 0);
    assert.ok(current.selected.every(item => !item.selected && !item.classSelected && item.aria === 'false'));
    const before = current.order; await focusCard(before[0]); await page.keyboard.press('ArrowRight');
    assert.deepEqual(await order(), before); assert.equal((await state()).attempted, false);
    actions.push({ kind: 'actual Retry and Arrow without selection', observed: current });
  };
  const homeEnd = async () => {
    const before = await state(), middleIndex = before.order[Math.floor(n / 2)];
    await focusCard(middleIndex); await page.keyboard.press('End');
    assert.equal((await state()).focused, initial.identityMap.find(item => item.sourceIndex === before.order.at(-1)).id);
    await page.keyboard.press('Home'); assert.deepEqual(await order(), before.order); assert.equal((await state()).counter, before.counter);
    await focusCard(middleIndex); await page.keyboard.press('Space'); await page.keyboard.press('End');
    const last = before.order.filter(index => index !== middleIndex).concat(middleIndex); assert.deepEqual(await order(), last);
    await page.keyboard.press('Home'); assert.deepEqual(await order(), [middleIndex, ...before.order.filter(index => index !== middleIndex)]);
    const moves = (n - 1 - Math.floor(n / 2)) + n - 1;
    assert.equal((await state()).counter, before.counter + moves);
    const atEdge = await state(); await page.keyboard.press('Home'); assert.equal((await state()).counter, atEdge.counter);
    await page.keyboard.press('Enter');
    boundaries.push({ before, selectedEndOrder: last, after: await state(), nativeAdjacentMoves: moves });
  };

  if (mode === 'solution-audio') {
    const nativeButton = () => card(0).locator('.h5p-audio-minimal-button');
    const observeAudio = () => frame.evaluate(() => {
      const media = window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio;
      const id = window.__imageSequencingQAAudio.length;
      window.__imageSequencingQAAudio.push({ id, media });
      for (const type of ['play', 'pause', 'ended', 'error']) media.addEventListener(type, event =>
        window.__imageSequencingQAMediaEvents.push({ id, type, trusted: event.isTrusted,
          currentTime: media.currentTime, paused: media.paused, ended: media.ended }));
    });
    const audioState = () => frame.evaluate(() => {
      const card = window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0), media = card.audio.audio;
      return { paused: media.paused, ended: media.ended, currentTime: media.currentTime, duration: media.duration,
        cssDisabled: card.$audio.find('.h5p-audio-inner').hasClass('audio-disabled'),
        disabled: card.$audio.find('.h5p-audio-minimal-button').prop('disabled'),
        ariaDisabled: card.$audio.find('.h5p-audio-minimal-button').attr('aria-disabled') ?? null,
        allObservedMedia: window.__imageSequencingQAAudio.map(item => ({ id: item.id, paused: item.media.paused, currentTime: item.media.currentTime, ended: item.media.ended })) };
    });
    await observeAudio(); await nativeButton().click();
    await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.currentTime > 0.2);
    const beforeSolution = await audioState(); await button('solution').click(); await observeAudio();
    const afterSolution = await audioState(); assert.equal(afterSolution.allObservedMedia[0].paused, true);
    assert.equal(afterSolution.paused, true); assert.equal(afterSolution.disabled, false); assert.equal(afterSolution.cssDisabled, false);
    assert.equal(afterSolution.ariaDisabled, null);
    assert.deepEqual(await order(), fixture.cards.map(card => card.sourceIndex));
    await nativeButton().click();
    await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.currentTime > 0.2);
    const pointerPlaybackInSolution = await audioState(); await nativeButton().focus(); await page.keyboard.press('Space');
    assert.equal((await audioState()).paused, true); await page.keyboard.press('Enter');
    await frame.waitForFunction(() => !window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.paused);
    const keyboardPlaybackInSolution = await audioState();
    await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.ended);
    assert.equal(await frame.evaluate(() => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')).length), 0);
    assert.equal((await state()).score, 0);
    audio.push({ beforeSolution, afterSolution, pointerPlaybackInSolution, keyboardPlaybackInSolution, ended: await audioState(),
      actualObservedBehavior: 'Show Solution pauses the old audio, rebuilds enabled new controls, and allows pointer/keyboard listening without an earned score.',
      deliberateEnabledSolutionControlsAreNotTheCheckDisabledBypass: true });
  } else if (mode === 'audio-real') {
    const expectedAudio = fixture.params.sequenceImages[0].audio?.[0];
    assert.ok(expectedAudio?.path && fixture.files.has(expectedAudio.path), 'Teacher source0 audio0 bytes are required');
    const expectedAudioSHA = imageSequencingSha(fixture.files.get(expectedAudio.path));
    const source = card(0), nativeButton = () => source.locator('.h5p-audio-minimal-button');
    const observe = () => frame.evaluate(() => {
      const p = window.__imageSequencingQAPlayer;
      for (const card of p.sequencingCards) {
        const media = card.audio?.audio;
        if (!media || window.__imageSequencingQAAudio.some(item => item.media === media)) continue;
        const id = window.__imageSequencingQAAudio.length;
        window.__imageSequencingQAAudio.push({ id, sourceIndex: card.seqNo, media });
        for (const type of ['loadedmetadata', 'play', 'pause', 'ended', 'error', 'timeupdate']) media.addEventListener(type, event => {
          window.__imageSequencingQAMediaEvents.push({ id, sourceIndex: card.seqNo, type, trusted: event.isTrusted,
            currentTime: media.currentTime, duration: media.duration, paused: media.paused, error: media.error?.code || null });
        });
      }
      return window.__imageSequencingQAAudio.length;
    });
    const currentAudio = () => frame.evaluate(() => {
      const card = window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0), media = card.audio?.audio;
      return { paused: media?.paused, ended: media?.ended, currentTime: media?.currentTime, duration: media?.duration, readyState: media?.readyState,
        error: media?.error?.code ?? null, src: media?.currentSrc,
        disabled: card.$audio.find('.h5p-audio-minimal-button').prop('disabled') ?? null,
        ariaDisabled: card.$audio.find('.h5p-audio-minimal-button').attr('aria-disabled') ?? null,
        cssDisabled: card.$audio.find('.h5p-audio-inner').hasClass('audio-disabled') };
    });
    await observe(); await nativeButton().click();
    await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.currentTime > 0.2);
    const playing = await currentAudio(); assert.equal(playing.paused, false);
    assert.ok(Number.isFinite(playing.duration) && playing.duration > 0.3, 'Real finite native audio duration is required');
    await nativeButton().click(); const paused = await currentAudio(); assert.equal(paused.paused, true); const pausedTime = paused.currentTime;
    await page.waitForTimeout(300); assert.ok(Math.abs((await currentAudio()).currentTime - pausedTime) < 0.03);
    await nativeButton().click(); await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.ended);
    const ended = await currentAudio(); assert.equal(ended.ended, true);
    const mediaResponse = await page.request.get(playing.src); assert.equal(mediaResponse.status(), 200);
    assert.equal(imageSequencingSha(await mediaResponse.body()), expectedAudioSHA);
    await keyboardArrange([1, 2, 0]); await nativeButton().click();
    await frame.waitForFunction(() => !window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.paused);
    await submit(0); const stopped = await currentAudio(); assert.equal(stopped.paused, true); assert.equal(stopped.cssDisabled, true);
    assert.equal(stopped.disabled, true); assert.equal(stopped.ariaDisabled, 'true');
    await nativeButton().scrollIntoViewIfNeeded(); const disabledBounds = await nativeButton().boundingBox(); assert.ok(disabledBounds?.width);
    await page.mouse.click(disabledBounds.x + disabledBounds.width / 2, disabledBounds.y + disabledBounds.height / 2);
    await page.waitForTimeout(150); const afterPointer = await currentAudio(); assert.equal(afterPointer.paused, true);
    await focusCard((await order())[0]); await nativeButton().focus();
    const focusAfterDisabledAttempt = await frame.evaluate(() => ({ activeTag: document.activeElement.tagName,
      activeId: document.activeElement.id, disabledAudioFocused: document.activeElement.matches('.h5p-audio-minimal-button') }));
    assert.equal(focusAfterDisabledAttempt.disabledAudioFocused, false);
    await page.keyboard.press('Space'); await page.waitForTimeout(150); const afterSpace = await currentAudio();
    await page.keyboard.press('Enter'); await page.waitForTimeout(150); const afterEnter = await currentAudio();
    for (const observed of [afterPointer, afterSpace, afterEnter]) {
      assert.equal(observed.paused, true); assert.equal(observed.disabled, true); assert.equal(observed.ariaDisabled, 'true');
      assert.ok(Math.abs(observed.currentTime - stopped.currentTime) < 0.03);
    }
    audio.push({ playing, paused, ended, stopped, afterPointer, focusAfterDisabledAttempt, afterSpace, afterEnter,
      nativeDisabledButtonCannotReceiveFocus: true,
      trustedKeyboardTargetsRetainedNativeCardNotDisabledButton: true,
      keyboardBypass: !afterSpace.paused || !afterEnter.paused, actualWAVSHA: expectedAudioSHA,
      teacherAudioPath: expectedAudio.path, actualAudioBytesSHAFromCurrentSrc: imageSequencingSha(await mediaResponse.body()) });
    await button('resume').click(); await observe();
    const resumed = await currentAudio(); assert.equal(resumed.cssDisabled, false); assert.equal(resumed.disabled, false); assert.equal(resumed.ariaDisabled, null);
    await nativeButton().click(); await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.currentTime > 0.15);
    await submit(0); await retry(); await observe();
    const retried = await currentAudio(); assert.equal(retried.cssDisabled, false); assert.equal(retried.disabled, false); assert.equal(retried.ariaDisabled, null);
    await nativeButton().click();
    await frame.waitForFunction(() => window.__imageSequencingQAPlayer.sequencingCards.find(card => card.seqNo === 0).audio.audio.ended);
    const endedAfterRetry = await currentAudio(); assert.equal(endedAfterRetry.ended, true);
    await keyboardArrange(fixture.cards.map(card => card.sourceIndex)); await submit(n);
    const finalStopped = await currentAudio(); assert.equal(finalStopped.disabled, true); assert.equal(finalStopped.ariaDisabled, 'true');
    audio[0].afterResume = resumed; audio[0].afterRetry = retried;
    audio[0].endedAfterRetry = endedAfterRetry; audio[0].finalStopped = finalStopped;
    audio[0].mediaEvents = await frame.evaluate(() => window.__imageSequencingQAMediaEvents);
  } else if (mode === 'audio-empty') {
    const current = await frame.evaluate(() => window.__imageSequencingQAPlayer.sequencingCards.map(card => ({ sourceIndex: card.seqNo,
      hasAudio: !!card.audio, unsupported: card.$audio.hasClass('h5p-audio-not-supported'), text: card.$audio.text() })));
    assert.ok(current.find(card => card.sourceIndex === 0)?.unsupported);
    audio.push({ emptyArrayPreserved: true, nativeUnsupportedMessage: current, actualFilePlaybackClaimed: false });
    await keyboardArrange([0, 1, 2]); await submit(n);
  } else if (mode === 'solution') {
    await keyboardArrange([1, 2, 0]); await button('solution').click();
    assert.deepEqual(await order(), fixture.cards.map(card => card.sourceIndex));
    const snapshot = await frame.evaluate(() => window.__imageSequencingQAPlayer.getXAPIData().statement);
    assert.equal(snapshot.result.score.raw, 0); assert.equal(await frame.evaluate(() => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')).length), 0);
    actions.push({ kind: 'Show Solution is display only, snapshot not earned score', observed: await state(), onDemandSnapshot: snapshot });
    await retry(); await keyboardArrange(fixture.cards.map(card => card.sourceIndex)); await submit(n);
  } else if (mode === 'rapid') {
    await keyboardArrange([1, 0, 2]); const before = await button('submit').boundingBox(); assert.ok(before);
    await page.mouse.dblclick(before.x + before.width / 2, before.y + before.height / 2, { delay: 40 });
    await page.waitForTimeout(300);
    const events = await frame.evaluate(() => window.__imageSequencingQAEvents.filter(event => event.verb.id.endsWith('/answered')));
    assert.ok(events.length >= 1); assert.ok(events.every(event => event.result.score.raw <= event.result.score.max));
    statements.push(...events); actions.push({ kind: 'trusted physical rapid double Check coordinates', observed: await state(), events });
  } else if (mode === 'resume') {
    // Guarantee an actual native move even if the untouched initial shuffle
    // already equals the wrong target. No attempt/state setter is used.
    await keyboardArrange([0, 1, 2]); await keyboardArrange([1, 2, 0]);
    assert.ok((await state()).counter > 0); assert.equal((await state()).attempted, true);
    await page.waitForTimeout(250); await submit(0);
    const before = await state(); await button('resume').click(); await button('submit').waitFor({ state: 'visible' }); const resumed = await state();
    assert.deepEqual(resumed.order, before.order); assert.equal(resumed.counter, before.counter); assert.equal(resumed.attempted, true); assert.equal(resumed.submitted, false);
    assert.ok(resumed.time >= before.time); assert.ok(resumed.selected.every(item => !item.selected && !item.classSelected && item.aria === 'false'));
    actions.push({ kind: 'native Resume preserves order/time/moves', before, after: resumed });
    await keyboardArrange([0, 1, 2]); await submit(n);
  } else if (mode === 'flags-off') {
    await keyboardArrange([1, 0, 2]); await submit(1);
    for (const kind of ['retry', 'resume', 'solution']) assert.equal(await button(kind).count(), 0);
  } else {
    if (mode === 'pointer') { const current = await order(); await pointerMoveBefore(current.at(-1), current[0]); }
    else await homeEnd();
    const wrong = fixture.cards.map((_, index) => (index + 1) % n);
    await arrange(wrong);
    // Leave a genuine selected card at Check to exercise the former ghost state.
    await focusCard(wrong[0]); await page.keyboard.press('Space'); await submit(0);
    if (mode !== 'pointer') {
      const paused = await state();
      // Feedback owns focus after Check. The selected card already acquired
      // its native tabindex during the genuine selection above.
      await card(paused.order[0]).focus(); await page.keyboard.press('End');
      assert.deepEqual(await order(), paused.order); assert.equal((await state()).counter, paused.counter);
      boundaries.push({ kind: 'paused End does not sort', before: paused, after: await state() });
    }
    await retry(); const partial = fixture.cards.map(card => card.sourceIndex); [partial[0], partial[1]] = [partial[1], partial[0]];
    await arrange(partial); await submit(n - 2); await retry(); await arrange(fixture.cards.map(card => card.sourceIndex)); await submit(n);
  }
  await assertSourceUnchanged(); assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  const final = await frame.evaluate(() => ({ events: window.__imageSequencingQAEvents, trusted: window.__imageSequencingQATrusted,
    mediaEvents: window.__imageSequencingQAMediaEvents }));
  assert.equal(final.events.filter(event => event.verb.id.endsWith('/completed')).length, 0);
  assert.ok(final.trusted.filter(event => event.type === 'mousedown' || event.type === 'keydown').every(event => event.trusted));
  if (mode === 'pointer') assert.ok(actions.some(action => action.kind === 'trusted physical pointer drag'));
  if (mode === 'keyboard') for (const key of ['Home', 'End', 'ArrowLeft', 'ArrowRight', ' ', 'Enter'])
    assert.ok(final.trusted.some(event => event.trusted && event.key === key), `Trusted ${key} must be observed`);
  if (mode === 'audio-real' || mode === 'solution-audio') for (const key of [' ', 'Enter'])
    assert.ok(final.trusted.some(event => event.type === 'keydown' && event.trusted && event.key === key), `Trusted audio ${key} must be observed`);
  let settledScoreBar;
  if (screenshot) {
    // Observe the native delayed score-bar transition before taking evidence;
    // never set score-bar styles/state or accelerate the native animation.
    const expectedScore = (await state()).score;
    const scoreBar = root.locator('.h5p-joubelui-score-bar');
    if (await scoreBar.isVisible()) {
      await frame.waitForFunction(({ raw, max }) => {
      const root = window.__imageSequencingQAPlayer.$wrapper[0];
      const progress = root.querySelector('.h5p-joubelui-score-bar-progress');
      const wrapper = root.querySelector('.h5p-joubelui-score-bar-progress-wrapper');
      const counter = root.querySelector('.h5p-joubelui-score-number-counter');
      const maximum = root.querySelector('.h5p-joubelui-score-max');
      if (!progress || !wrapper || !counter || !maximum || wrapper.getBoundingClientRect().width <= 0) return false;
      const expectedWidth = wrapper.getBoundingClientRect().width * raw / max;
      return Number(counter.textContent) === raw && Number(maximum.textContent) === max
        && Math.abs(progress.getBoundingClientRect().width - expectedWidth) < 0.6;
      }, { raw: expectedScore, max: n });
      settledScoreBar = await frame.evaluate(() => {
      const root = window.__imageSequencingQAPlayer.$wrapper[0];
      const progress = root.querySelector('.h5p-joubelui-score-bar-progress');
      const wrapper = root.querySelector('.h5p-joubelui-score-bar-progress-wrapper');
      return { nativeRaw: window.__imageSequencingQAPlayer.getScore(), nativeMax: window.__imageSequencingQAPlayer.getMaxScore(),
        visibleCounter: root.querySelector('.h5p-joubelui-score-number-counter').textContent,
        progressWidth: progress.getBoundingClientRect().width, wrapperWidth: wrapper.getBoundingClientRect().width,
        styleWidth: progress.style.width, nativeStateAndStyleUnchanged: true };
      });
      await scoreBar.scrollIntoViewIfNeeded();
    } else {
      settledScoreBar = { nativeRaw: expectedScore, nativeMax: n, visible: false, noScoreBarStyleOrStateChanges: true };
    }
    await page.screenshot({ path: screenshot });
    if (page.viewportSize()?.width <= 400) {
      await root.locator('.h5p-task-description').scrollIntoViewIfNeeded();
      await page.screenshot({ path: screenshot.replace(/\.png$/, '-top.png') });
    }
  }
  return { mode, initial, images, actions, boundaries, audio, submittedRootStatements: statements, final, settledScoreBar,
    nonidentityRandomIDs: initial.identityMap.some(card => card.sourceIndex !== card.uniqueId),
    sourceParametersUnchanged: true, noNativeStateOrScoreOrEventsOverrides: true,
    mediaKeyboardBypassObserved: audio.some(item => item.keyboardBypass), realBrowserInput: true };
}
