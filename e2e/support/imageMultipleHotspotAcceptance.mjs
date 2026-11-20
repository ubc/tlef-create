import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Positive post-repair helper. Input is only trusted physical pointer/keyboard
// or explicitly labelled QA-host public contracts. All native state is read.
export async function playOwnedImageMultipleHotspotQuestion(page, frame, source, {
  mode = 'pointer', screenshot, requireRootIdentity = true, afterWrong, afterPartial
} = {}) {
  const parameters = source.params || source.source?.parameters;
  const fixture = { ...source, params: parameters };
  assert.ok(parameters);
  const teacherSource = JSON.stringify(parameters);
  const hotspots = parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot;
  const settings = parameters.imageMultipleHotspotQuestion.hotspotSettings;
  const background = parameters.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage;
  const regionData = source.regions || hotspots.map((region, sourceIndex) => ({ sourceIndex,
    correct: region.userSettings.correct, shape: region.computedSettings }));
  const correct = regionData.filter(region => region.correct).map(region => region.sourceIndex);
  const wrong = regionData.find(region => !region.correct)?.sourceIndex;
  const retryEnabled = parameters.behaviour?.enableRetry !== false;
  const expectedMax = settings.numberHotspots && settings.numberHotspots <= correct.length ? settings.numberHotspots : correct.length;
  const imageSHA = source.image?.sha256 || createHash('sha256').update(source.files.get(background.path)).digest('hex');
  const actions = [];
  await frame.waitForFunction(() => {
    window.__multipleHotspotAcceptancePlayer = window.H5P?.instances?.find(p => p.libraryInfo?.machineName === 'H5P.ImageMultipleHotspotQuestion');
    return !!window.__multipleHotspotAcceptancePlayer?.$img?.[0]?.isConnected;
  });
  const image = frame.locator('.hotspot-image');
  await image.evaluate(node => node.decode());
  assert.deepEqual(await image.evaluate(node => [node.naturalWidth, node.naturalHeight]), [background.width, background.height]);
  const response = await page.request.get(new URL(await image.getAttribute('src'), frame.url()).href);
  assert.equal(response.status(), 200);
  assert.equal(createHash('sha256').update(await response.body()).digest('hex'), imageSHA);
  await frame.evaluate(() => {
    const p = window.__multipleHotspotAcceptancePlayer;
    window.__multipleHotspotAcceptanceEvents = [];
    window.__multipleHotspotAcceptanceTrusted = [];
    p.on('xAPI', event => window.__multipleHotspotAcceptanceEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const type of ['mousedown', 'mouseup', 'click', 'keydown']) document.addEventListener(type, event => {
      window.__multipleHotspotAcceptanceTrusted.push({ type, key: event.key, trusted: event.isTrusted,
        tag: event.target.tagName, className: typeof event.target.className === 'string' ? event.target.className : '',
        hostAction: event.target.getAttribute?.('data-qa-host'), activeTag: document.activeElement.tagName });
    }, true);
  });
  const trace = () => frame.evaluate(() => ({ events: window.__multipleHotspotAcceptanceEvents,
    trusted: window.__multipleHotspotAcceptanceTrusted, hostActions: window.__multiHotspotHostActions || [] }));
  const state = () => frame.evaluate(() => {
    const p = window.__multipleHotspotAcceptancePlayer, bar = document.querySelector('.h5p-joubelui-score-bar-progress');
    return { score: p.getScore(), max: p.getMaxScore(), answerGiven: p.getAnswerGiven(), showingSolutions: p.showingSolutions,
      eventCount: window.__multipleHotspotAcceptanceEvents.length,
      selected: p.hotspotSettings.hotspot.map(h => Object.hasOwn(h.userSettings, 'selected') ? h.userSettings.selected : null),
      trackedCorrect: p.correctHotspotFeedback.length, markers: document.querySelectorAll('.hotspot-feedback').length,
      solutionIndices: [...document.querySelectorAll('.image-hotspot')].flatMap((node, index) => node.classList.contains('h5p-multi-hotspot-solution') ? [index] : []),
      hotspotDOM: [...document.querySelectorAll('.image-hotspot')].map(node => ({ className: node.className,
        role: node.getAttribute('role'), tabindex: node.getAttribute('tabindex'), style: node.getAttribute('style') })),
      retryVisible: !!document.querySelector('.h5p-question-retry-button')?.getClientRects().length,
      feedback: document.querySelector('.h5p-question-feedback-content-text')?.textContent?.trim() || '',
      progress: bar ? { style: bar.style.width, width: bar.getBoundingClientRect().width,
        wrapperWidth: bar.parentElement.getBoundingClientRect().width,
        raw: document.querySelector('.h5p-joubelui-score-number-counter')?.textContent,
        max: document.querySelector('.h5p-joubelui-score-max')?.textContent } : null,
      imageAlt: p.$img.attr('alt') ?? null, params: JSON.parse(JSON.stringify(p.params)),
      publicMethodsUnmodified: p.resetTask === H5P.ImageMultipleHotspotQuestion.prototype.resetTask &&
        p.showSolutions === H5P.ImageMultipleHotspotQuestion.prototype.showSolutions };
  });
  const initial = await state();
  assert.equal(initial.score, 0); assert.equal(initial.max, expectedMax);
  assert.equal(initial.answerGiven, false); assert.equal(initial.retryVisible, false);
  async function assertStatement(expected) {
    const event = (await trace()).events.at(-1);
    assert.ok(event);
    assert.equal(event.verb.id, 'http://adlnet.gov/expapi/verbs/answered');
    assert.equal(event.result.score.raw, expected); assert.equal(event.result.score.max, expectedMax);
    assert.equal(event.result.completion, expected === expectedMax);
    assert.equal(Object.hasOwn(event.result, 'success'), false);
    if (requireRootIdentity) assert.equal(event.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    return event;
  }
  async function point(x, y, label, expectedScore, expectNewEvent = true) {
    await image.scrollIntoViewIfNeeded();
    const box = await image.boundingBox(); assert.ok(box?.width && box?.height);
    const before = await state();
    await page.mouse.click(box.x + box.width * x / 100, box.y + box.height * y / 100);
    await page.waitForTimeout(180);
    const after = await state();
    assert.equal(after.score, expectedScore);
    assert.equal(after.eventCount, before.eventCount + Number(expectNewEvent));
    assert.equal(after.answerGiven, expectNewEvent || before.answerGiven);
    assert.equal(after.retryVisible, retryEnabled && (expectNewEvent || before.retryVisible));
    if (expectNewEvent) await assertStatement(expectedScore);
    actions.push({ kind: 'trusted physical image point', label, percent: { x, y }, box, before, after });
    return after;
  }
  const region = (index, score, event = true) => {
    const r = regionData[index].shape;
    return point(r.x + r.width / 2, r.y + r.height / 2, `teacher region ${index}`, score, event);
  };
  async function assertReset(before) {
    const after = await state();
    assert.equal(after.score, 0); assert.equal(after.answerGiven, false);
    assert.equal(after.showingSolutions, false); assert.equal(after.eventCount, before.eventCount);
    assert.equal(after.trackedCorrect, 0); assert.equal(after.markers, 0);
    assert.deepEqual(after.selected, hotspots.map(() => null));
    assert.deepEqual(after.solutionIndices, []); assert.equal(after.retryVisible, false);
    return after;
  }
  async function retry() {
    const before = await state(); assert.ok(before.retryVisible);
    const button = frame.locator('.h5p-question-retry-button');
    await button.scrollIntoViewIfNeeded(); await button.click(); await page.waitForTimeout(200);
    const after = await assertReset(before);
    actions.push({ kind: 'trusted native learner Retry', before, after });
  }
  async function host(name) {
    const before = await state();
    await frame.locator(`[data-qa-host="${name}"]`).click(); await page.waitForTimeout(200);
    const after = await state();
    assert.equal(after.eventCount, before.eventCount);
    if (name === 'resetTask') await assertReset(before);
    else {
      assert.equal(after.score, before.score); assert.equal(after.answerGiven, before.answerGiven);
      assert.deepEqual(after.params, before.params); assert.deepEqual(after.selected, before.selected);
      assert.equal(after.markers, before.markers); assert.equal(after.trackedCorrect, before.trackedCorrect);
      assert.equal(after.showingSolutions, true); assert.deepEqual(after.solutionIndices, correct);
      assert.equal(after.retryVisible, retryEnabled);
      for (let i = 0; i < before.hotspotDOM.length; i++) assert.equal(after.hotspotDOM[i].style, before.hotspotDOM[i].style);
    }
    actions.push({ kind: 'explicit QA-host public contract', name, before, after, nativeLearnerControlClaimed: false });
    return after;
  }
  async function full() {
    let score = 0;
    for (const index of correct) {
      if (score >= expectedMax) break;
      await region(index, ++score);
    }
    assert.equal((await state()).score, expectedMax);
  }
  if (['pointer', 'narrow', 'threshold-one'].includes(mode)) {
    if (wrong !== undefined) {
      const wrongState = await region(wrong, 0); if (afterWrong) await afterWrong(wrongState);
      if (retryEnabled) await retry();
    }
    await point(92, 15, 'teacher empty region', 0);
    if (retryEnabled) await retry();
    const partial = await region(correct[0], 1); if (afterPartial) await afterPartial(partial);
    if (expectedMax > 1) {
      await region(correct[0], 1);
      if (retryEnabled) await retry();
      if (retryEnabled) await full(); else for (const index of correct.slice(1)) await region(index, Math.min(expectedMax, (await state()).score + 1));
    }
    const final = await state();
    if (wrong !== undefined) await region(wrong, expectedMax, false);
    assert.equal((await state()).answerGiven, true);
    if (retryEnabled) { await retry(); await full(); }
    assert.equal(final.score, expectedMax);
  } else if (mode === 'reset-partial' || mode === 'reset-full') {
    if (mode === 'reset-full') await full(); else await region(correct[0], 1);
    await host('resetTask'); await full();
    if (retryEnabled) await retry();
    await full();
  } else if (mode === 'solution' || mode === 'solution-index-overflow') {
    await host('showSolutions'); await host('showSolutions');
    for (const index of regionData.map(r => r.sourceIndex)) await region(index, 0, false);
    assert.equal((await state()).answerGiven, false);
    await retry();
    await region(correct[0], 1);
    await host('showSolutions'); await host('showSolutions');
    if (wrong !== undefined) await region(wrong, 1, false);
    await retry(); await full();
  } else if (mode === 'retry-flag-false') {
    assert.equal(retryEnabled, false);
    if (wrong !== undefined) await region(wrong, 0);
    await region(correct[0], 1); await host('showSolutions');
    await host('resetTask'); await full();
    assert.equal((await state()).retryVisible, false);
  } else if (mode === 'keyboard') {
    await frame.locator('.h5p-question-introduction').click();
    for (const key of ['Space', 'Enter', 'ArrowRight', 'ArrowLeft', 'Home', 'End']) await page.keyboard.press(key);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    const after = await state();
    assert.equal(after.score, 0); assert.equal(after.answerGiven, false); assert.equal(after.eventCount, 0);
    assert.ok(after.hotspotDOM.every(node => node.role === null && node.tabindex === null));
    actions.push({ kind: 'trusted native keyboard observation; no answer handler invented', after });
  } else throw Error(`Unknown multiple-hotspot acceptance mode ${mode}`);

  if ((await state()).progress) await frame.waitForFunction(() => {
    const p = window.__multipleHotspotAcceptancePlayer, bar = document.querySelector('.h5p-joubelui-score-bar-progress');
    if (!bar?.parentElement) return false;
    const ratio = bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width;
    return Number(document.querySelector('.h5p-joubelui-score-number-counter')?.textContent) === p.getScore() &&
      Math.abs(ratio - p.getScore() / p.getMaxScore()) < 0.015;
  });
  const final = await state(), observed = await trace();
  assert.ok(observed.trusted.every(event => event.trusted)); assert.ok(final.publicMethodsUnmodified);
  assert.ok(observed.hostActions.every(event => event.trusted && event.publicMethodUnmodified));
  assert.equal(JSON.stringify(fixture.params), teacherSource);
  for (const event of observed.events) {
    assert.equal(event.verb.id, 'http://adlnet.gov/expapi/verbs/answered');
    assert.equal(event.result.completion, event.result.score.raw === expectedMax);
    assert.equal(event.result.score.max, expectedMax);
    assert.equal(Object.hasOwn(event.result, 'success'), false);
    if (requireRootIdentity) assert.equal(event.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
  }
  if (actions.some(action => action.kind === 'trusted native learner Retry'))
    assert.ok(observed.trusted.some(event => event.type === 'click' && event.className.includes('h5p-question-retry-button')));
  if (screenshot) { await image.scrollIntoViewIfNeeded(); await page.screenshot({ path: screenshot }); }
  return { mode, initial, actions, final, ...observed, realImageSHA256: imageSHA, externalTeacherSourceUnchanged: true,
    nativeRetryCount: actions.filter(action => action.kind === 'trusted native learner Retry').length,
    hostContractActions: actions.filter(action => action.kind === 'explicit QA-host public contract').length,
    noScoringEventGeometryKeyOrNativeMethodOverrides: true,
    qualification: 'Actual native physical pointer input and native Retry; explicit QA-host public reset/solution calls are separate. Keyboard answering is unsupported. No visual-key interpretation or getXAPIData grading claim.' };
}
