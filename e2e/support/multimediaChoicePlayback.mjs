import assert from 'node:assert/strict';
import { decodeHTML } from 'entities';
import { memoryFileSha } from './memoryGameFixtures.mjs';

// Real installed checkboxes/radios and buttons only. The immutable teacher
// key is an input oracle; no selection, answer, score or event method is called.
export async function playOwnedMultimediaChoice(page, frame, fixture,
  { instanceIndex = 0, requireRootIdentity = true, afterPartial } = {}) {
  await frame.waitForFunction(index => {
    const queue = [...(window.H5P?.instances || [])], seen = new Set(), found = [];
    while (queue.length) {
      const item = queue.shift(); if (!item || seen.has(item)) continue; seen.add(item);
      if (item.libraryInfo?.machineName === 'H5P.MultiMediaChoice') found.push(item);
      if (item.getInstances) queue.push(...item.getInstances());
      if (item.getQuestions) queue.push(...item.getQuestions());
      if (item.chapters) queue.push(...item.chapters.map(chapter => chapter.instance));
    }
    window.__multimediaChoiceQAPlayer = found[index]; return !!found[index]?.content;
  }, instanceIndex, { timeout: 30000 });
  const root = frame.locator('.h5p-multi-media-choice').nth(instanceIndex), rows = root.locator('.h5p-multi-media-choice-list-item');
  await root.waitFor({ state: 'visible' }); assert.equal(await rows.count(), fixture.options.length);
  const initial = await frame.evaluate(() => {
    const player = window.__multimediaChoiceQAPlayer;
    window.__multimediaChoiceQAEvents = []; window.__multimediaChoiceQATrusted = [];
    player.on('xAPI', event => window.__multimediaChoiceQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    const element = player.content.getDOM();
    for (const type of ['mousedown', 'keydown']) element.addEventListener(type,
      event => window.__multimediaChoiceQATrusted.push({ type, key: event.key, trusted: event.isTrusted }), true);
    return { library: player.libraryInfo.versionedName, contentId: player.contentId, params: player.params,
      publicApis: Object.fromEntries(['getScore', 'getMaxScore', 'resetTask', 'getXAPIData', 'getCurrentState'].map(key => [key, typeof player[key]])) };
  });
  assert.equal(initial.library, fixture.library); assert.equal(initial.params.question, fixture.params.question);
  for (const [key, value] of Object.entries(fixture.params.behaviour)) assert.deepEqual(initial.params.behaviour[key], value);
  for (const [key, value] of Object.entries(fixture.params.l10n)) assert.deepEqual(initial.params.l10n[key], value);
  assert.equal((await root.locator('.h5p-question-introduction').innerText()).trim(), fixture.readingText);
  const media = [];
  for (const option of fixture.options) {
    const row = rows.nth(option.index); assert.equal(await row.getAttribute('role'), fixture.mode === 'single' ? 'radio' : 'checkbox');
    const image = row.locator('img'); await image.evaluate(node => node.decode());
    assert.equal(await image.getAttribute('alt'), option.alt); assert.equal(await row.getAttribute('title'), option.title);
    assert.equal(await row.getAttribute('aria-label'), option.alt);
    assert.equal(await image.evaluate(node => node.naturalWidth === 128 && node.naturalHeight === 128), true);
    const src = new URL(await image.getAttribute('src'), frame.url()), response = await page.request.get(src.href);
    assert.equal(response.ok(), true); assert.equal(memoryFileSha(await response.body()), option.sha256);
    media.push({ optionIndex: option.index, childId: option.childId, alt: option.alt, title: option.title, sha256: option.sha256, path: src.pathname });
  }
  const header = root.locator('.h5p-question-image img'), headerZoom = [];
  assert.equal(await header.count(), fixture.header ? 1 : 0);
  if (fixture.header) {
    const expected = fixture.params.media.type.params;
    await header.evaluate(node => node.decode()); assert.equal(await header.getAttribute('alt'), decodeHTML(expected.alt));
    assert.equal(await header.getAttribute('title'), decodeHTML(expected.title));
    const src = new URL(await header.getAttribute('src'), frame.url()), response = await page.request.get(src.href);
    assert.equal(response.ok(), true); const sha256 = memoryFileSha(await response.body());
    assert.equal(sha256, memoryFileSha(fixture.images.get(expected.file.path)));
    media.push({ header: true, childId: fixture.params.media.type.subContentId, alt: await header.getAttribute('alt'), title: await header.getAttribute('title'), sha256, path: src.pathname });
    const wrap = root.locator('.h5p-question-image-wrap[role="button"]'); await wrap.waitFor({ state: 'visible' });
    const runtimeBeforeZoom = await frame.evaluate(() => JSON.stringify(window.__multimediaChoiceQAPlayer.params));
    const observeZoom = async (phase, expanded) => {
      await frame.waitForFunction(({ index, value }) => [...document.querySelectorAll('.h5p-multi-media-choice')][index]
        .querySelector('.h5p-question-image-wrap')?.getAttribute('aria-expanded') === value,
      { index: instanceIndex, value: String(expanded) });
      const actual = await wrap.getAttribute('aria-label');
      const expectedAria = `${decodeHTML(expanded ? expected.minimizeImage : expected.expandImage)} ${decodeHTML(expected.alt)}`;
      assert.equal(actual, expectedAria);
      headerZoom.push({ phase, expanded, ariaLabel: actual, expectedAria, nativeZoomButtonVisible: await wrap.isVisible() });
    };
    await observeZoom('initial-collapsed', false);
    await wrap.focus(); await page.keyboard.press('Space'); await observeZoom('trusted-Space-expanded', true);
    // The installed Question 1.5 zoom handler supports Space, not Enter.
    await page.keyboard.press('Enter'); await observeZoom('trusted-Enter-unchanged', true);
    await page.keyboard.press('Space'); await observeZoom('trusted-Space-collapsed', false);
    assert.equal(await frame.evaluate(() => JSON.stringify(window.__multimediaChoiceQAPlayer.params)), runtimeBeforeZoom);
    assert.equal(await frame.evaluate(() => window.__multimediaChoiceQAEvents.length), 0);
  }
  const settleNativeLayout = async () => {
    await frame.waitForFunction(index => {
      const root = [...document.querySelectorAll('.h5p-multi-media-choice')][index]; if (!root) return false;
      const rows = [...root.querySelectorAll('.h5p-multi-media-choice-list-item')], rectangles = rows.map(node => node.getBoundingClientRect());
      if (rectangles.some(rect => !rect.width || !rect.height)) return false;
      if (rectangles.some((rect, i) => rectangles.some((other, j) => j > i
        && Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1
        && Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1))) return false;
      if (root.getAnimations({ subtree: true }).some(animation => animation.playState === 'running')) return false;
      const signature = rectangles.map(rect => [rect.x, rect.y, rect.width, rect.height].map(value => Math.round(value * 10)).join(',')).join('|');
      const key = `__mmcQALayout${index}`, previous = window[key];
      window[key] = { signature, stableFrames: previous?.signature === signature ? previous.stableFrames + 1 : 0 };
      return window[key].stableFrames >= 5;
    }, instanceIndex);
  };
  await settleNativeLayout();
  const check = root.locator('.h5p-question-check-answer'), retry = root.locator('.h5p-question-try-again');
  const solutions = root.locator('.h5p-question-show-solution');
  const correct = fixture.options.filter(option => option.correct), wrong = fixture.options.find(option => !option.correct);
  assert.ok(wrong && correct.length);
  const rounds = [], selected = [];
  const select = async (option, input) => {
    const row = rows.nth(option.index); await row.scrollIntoViewIfNeeded(); await settleNativeLayout();
    if (input === 'pointer') {
      const box = await row.boundingBox(); assert.ok(box?.width && box?.height);
      assert.equal(await row.evaluate(node => { const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)); }), true);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    } else { await row.focus(); await page.keyboard.press(input); }
    assert.equal(await row.getAttribute('aria-checked'), 'true'); selected.push({ index: option.index, input });
  };
  const submit = async raw => {
    const before = await frame.evaluate(() => window.__multimediaChoiceQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    await check.click(); await frame.waitForFunction(before => window.__multimediaChoiceQAEvents.filter(event => event.verb.id.endsWith('/answered')).length === before + 1, before);
    const event = await frame.evaluate(() => window.__multimediaChoiceQAEvents.filter(event => event.verb.id.endsWith('/answered')).at(-1));
    assert.equal(event.result.score.raw, raw); assert.equal(event.result.score.max, fixture.maxScore);
    assert.equal(event.result.completion, true); assert.equal(event.result.success, raw === fixture.maxScore);
    const extensions = event.object.definition.extensions;
    assert.equal(String(extensions['http://h5p.org/x-api/h5p-local-content-id']), String(initial.contentId));
    if (requireRootIdentity) assert.equal(extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    const feedback = root.locator('.h5p-question-feedback-content-text'); await feedback.waitFor({ state: 'visible' });
    assert.equal((await feedback.innerText()).trim(), decodeHTML(fixture.params.overallFeedback[0].feedback));
    await frame.waitForFunction(({ index, value }) => [...document.querySelectorAll('.h5p-multi-media-choice')][index]
      .querySelector('.h5p-joubelui-score-numeric')?.textContent.replace(/\s+/g, '') === value,
    { index: instanceIndex, value: `${raw}/${fixture.maxScore}` });
    const numeric = root.locator('.h5p-joubelui-score-numeric'); assert.equal(await numeric.isVisible(), true);
    const resultLabel = await root.locator('.h5p-joubelui-score-bar-progress').innerText();
    assert.equal(resultLabel, decodeHTML(fixture.params.l10n.result).replace(':num', raw).replace(':total', fixture.maxScore));
    rounds.push({ raw, max: fixture.maxScore, event, feedback: await feedback.innerText(), visibleNumericScore: await numeric.innerText(), resultLabel });
  };
  const reset = async () => {
    assert.equal(fixture.retry, true); await retry.waitFor({ state: 'visible' }); await retry.click();
    await frame.waitForFunction(index => [...document.querySelectorAll('.h5p-multi-media-choice')][index]
      .querySelectorAll('[aria-checked="true"]').length === 0, instanceIndex);
    await root.locator('.h5p-question-feedback.h5p-question-visible').waitFor({ state: 'hidden' });
    assert.equal(await check.isVisible(), true);
  };
  await select(wrong, 'pointer'); await submit(0);
  if (!fixture.retry) {
    assert.equal(await retry.isVisible(), false);
    const before = await frame.evaluate(() => window.__multimediaChoiceQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    const selectedBeforeSolutions = await frame.evaluate(() => window.__multimediaChoiceQAPlayer.getCurrentState());
    await solutions.click();
    const visibleTeacherSolutions = await root.locator('.h5p-multi-media-choice-list-item').evaluateAll(nodes => nodes.flatMap((node, index) =>
      node.querySelector('.h5p-multi-media-choice-show-correct') ? [index] : []));
    assert.deepEqual(visibleTeacherSolutions.sort((a, b) => a - b), correct.map(option => option.index).sort((a, b) => a - b));
    assert.equal(await frame.evaluate(() => window.__multimediaChoiceQAEvents.filter(event => event.verb.id.endsWith('/answered')).length), before);
    const observation = await frame.evaluate(() => ({ snapshot: window.__multimediaChoiceQAPlayer.getXAPIData().statement,
      state: window.__multimediaChoiceQAPlayer.getCurrentState() }));
    assert.deepEqual(observation.state, selectedBeforeSolutions);
    assert.equal(observation.snapshot.result.score.raw, 0); assert.equal(observation.snapshot.result.score.max, fixture.maxScore);
    rounds.push({ showSolutionsOnly: true, submittedScoreUnchanged: true, selectedBeforeSolutions, visibleTeacherSolutions, observation });
  } else {
    await reset();
    if (fixture.mode !== 'single') {
      await select(correct[0], 'Enter'); await submit(fixture.singlePoint ? 0 : 1);
      if (afterPartial) await afterPartial(rounds.at(-1));
      await reset();
    }
    // Native radio groups move and select with arrows; native checkbox
    // options use ordinary Tab navigation plus Space/Enter selection.
    await rows.first().focus();
    if (fixture.mode === 'single') {
      await page.keyboard.press('ArrowRight');
      assert.equal(await rows.nth(1).evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await rows.first().evaluate(node => node === document.activeElement), true);
    } else {
      await page.keyboard.press('Tab');
      assert.equal(await rows.nth(1).evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('Shift+Tab');
      assert.equal(await rows.first().evaluate(node => node === document.activeElement), true);
    }
    for (const [index, option] of correct.entries()) await select(option, index % 2 ? 'Enter' : 'Space');
    await submit(fixture.maxScore);
  }
  const final = await frame.evaluate(() => ({ events: window.__multimediaChoiceQAEvents, trusted: window.__multimediaChoiceQATrusted }));
  assert.ok(final.trusted.some(event => event.type === 'mousedown' && event.trusted));
  if (fixture.retry) {
    if (fixture.mode === 'single') {
      assert.ok(final.trusted.some(event => event.key === 'ArrowRight' && event.trusted));
      assert.ok(final.trusted.some(event => event.key === 'ArrowLeft' && event.trusted));
    } else assert.ok(final.trusted.some(event => event.key === 'Tab' && event.trusted));
    assert.ok(final.trusted.some(event => event.key === ' ' && event.trusted));
  }
  assert.ok(final.events.filter(event => event.result?.score).every(event => event.verb.id.endsWith('/answered')));
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  return { initial, media, headerZoom, selected, rounds, final, maxScore: fixture.maxScore, retry: fixture.retry,
    singlePoint: fixture.singlePoint, mode: fixture.mode, requireRootIdentity,
    genuineNativePointerAndKeyboard: true, nativeMasonryAnimationAndNonoverlapWaited: true, answerScoreSelectionOrEventOverrides: false,
    visualMeaningOrOriginalTeacherKeyCertified: false };
}
