import assert from 'node:assert/strict';
import { decodeHTML } from 'entities';
import { memoryFileSha } from './memoryGameFixtures.mjs';

// Observe native answered statements. Answer only by physical pointer input;
// the immutable teacher regions are an oracle, never a placement/score setter.
export async function playOwnedImageHotspotQuestion(page, frame, fixture,
  { requireRootIdentity = true, instanceIndex = 0, afterWrong } = {}) {
  await frame.waitForFunction(index => {
    const queue = [...(window.H5P?.instances || [])], seen = new Set(), found = [];
    while (queue.length) {
      const item = queue.shift(); if (!item || seen.has(item)) continue; seen.add(item);
      if (item.libraryInfo?.machineName === 'H5P.ImageHotspotQuestion') found.push(item);
      if (item.getInstances) queue.push(...item.getInstances());
      if (item.getQuestions) queue.push(...item.getQuestions());
      if (item.chapters) queue.push(...item.chapters.map(chapter => chapter.instance));
    }
    window.__findHotspotQAPlayer = found[index]; return !!found[index]?.dom;
  }, instanceIndex, { timeout: 30000 });
  const root = frame.locator('.h5p-image-hotspot-question:has(> .image-wrapper)').nth(instanceIndex), question = root.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," h5p-question ")][1]');
  await root.waitFor({ state: 'visible' });
  const initial = await frame.evaluate(() => {
    const player = window.__findHotspotQAPlayer; window.__findHotspotQAEvents = []; window.__findHotspotQATrusted = [];
    player.on('xAPI', event => window.__findHotspotQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const type of ['mousedown', 'click']) player.dom.parentNode.addEventListener(type,
      event => window.__findHotspotQATrusted.push({ type, trusted: event.isTrusted }), true);
    return { library: player.libraryInfo.versionedName, contentId: player.contentId,
      params: player.params, APIs: Object.fromEntries(['getScore', 'getMaxScore', 'resetTask', 'getXAPIData'].map(key => [key, typeof player[key]])),
      keyboardTargets: [...player.dom.querySelectorAll('.image-hotspot')].map(node => ({ tag: node.tagName, tabIndex: node.tabIndex, role: node.getAttribute('role') })) };
  });
  assert.equal(initial.library, fixture.library);
  const settings = fixture.params.imageHotspotQuestion.hotspotSettings;
  assert.equal(initial.params.imageHotspotQuestion.hotspotSettings.taskDescription, settings.taskDescription);
  assert.equal((await question.locator('.h5p-question-introduction').innerText()).trim(), fixture.readingText);
  assert.equal(await root.locator('.image-hotspot').count(), fixture.hotspots.length);
  const geometry = await root.locator('.image-hotspot').evaluateAll(nodes => nodes.map(node => ({
    figure: node.classList.contains('circle') ? 'circle' : 'rectangle', x: parseFloat(node.style.left), y: parseFloat(node.style.top),
    width: parseFloat(node.style.width), height: parseFloat(node.style.height) })));
  assert.deepEqual(geometry, fixture.hotspots.map(({ figure, x, y, width, height }) => ({ figure, x, y, width, height })));
  const image = root.locator('img.hotspot-image'); await image.evaluate(node => node.decode());
  assert.equal(await image.evaluate(node => node.naturalWidth === 128 && node.naturalHeight === 128), true);
  const src = await image.getAttribute('src'), downloaded = await page.request.get(new URL(src, frame.url()).href);
  assert.equal(downloaded.ok(), true);
  const sha256 = memoryFileSha(await downloaded.body());
  assert.equal(sha256, memoryFileSha(fixture.images.get(fixture.params.imageHotspotQuestion.backgroundImageSettings.path)));
  const statements = [], clicks = [];
  const answer = async (correct, raw) => {
    const region = fixture.hotspots.find(item => item.correct === correct); assert.ok(region);
    const before = await frame.evaluate(() => window.__findHotspotQAEvents.filter(event => event.verb.id.endsWith('/answered')).length);
    await image.scrollIntoViewIfNeeded(); const box = await image.boundingBox(); assert.ok(box?.width && box?.height);
    const position = { x: box.x + box.width * (region.x + region.width / 2) / 100,
      y: box.y + box.height * (region.y + region.height / 2) / 100 };
    await frame.evaluate(({ raw, position }) => { const root = window.__findHotspotQAPlayer.dom;
      window.__findHotspotQALastClick = { raw, position, image: root.querySelector('img').getBoundingClientRect().toJSON(),
        wrapper: root.querySelector('.image-wrapper').getBoundingClientRect().toJSON(), regions: [...root.querySelectorAll('.image-hotspot')].map(node => node.getBoundingClientRect().toJSON()) };
    }, { raw, position });
    await page.mouse.click(position.x, position.y);
    await frame.waitForFunction(before => window.__findHotspotQAEvents.filter(event => event.verb.id.endsWith('/answered')).length === before + 1, before);
    const event = await frame.evaluate(() => window.__findHotspotQAEvents.filter(event => event.verb.id.endsWith('/answered')).at(-1));
    assert.equal(event.result.score.raw, raw); assert.equal(event.result.score.max, 1);
    assert.equal(event.result.completion, true); assert.equal(event.result.success, raw === 1);
    const extensions = event.object.definition.extensions;
    assert.equal(String(extensions['http://h5p.org/x-api/h5p-local-content-id']), String(initial.contentId));
    if (requireRootIdentity) assert.equal(extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    const feedback = question.locator('.h5p-question-feedback-content'); await feedback.waitFor({ state: 'visible' });
    assert.equal((await feedback.innerText()).trim(), region.feedback);
    if (fixture.popup) {
      const popup = question.locator('.h5p-question-feedback.h5p-question-popup'); await popup.waitFor({ state: 'visible' });
      if (correct) await popup.locator('.h5p-question-feedback-close').click();
      else assert.equal(await popup.locator('.h5p-question-feedback-close').isVisible(), false);
    }
    statements.push(event); clicks.push({ input: 'physical pointer', regionIndex: region.index, correct, raw, imagePercentCenter: { x: region.x + region.width / 2, y: region.y + region.height / 2 } });
  };
  await answer(false, 0);
  if (afterWrong) await afterWrong(statements.at(-1));
  const retry = question.locator('.h5p-question-retry-button'); await retry.waitFor({ state: 'visible' });
  assert.equal(decodeHTML(await retry.getAttribute('aria-label')), decodeHTML(fixture.params.a11yRetry));
  await retry.click(); await root.locator('.hotspot-feedback').waitFor({ state: 'detached' });
  await question.locator('.h5p-question-feedback.h5p-question-visible').waitFor({ state: 'hidden' });
  await answer(true, 1);
  const final = await frame.evaluate(() => ({ events: window.__findHotspotQAEvents, trusted: window.__findHotspotQATrusted }));
  assert.ok(final.trusted.filter(event => event.type === 'mousedown' && event.trusted).length >= 2);
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  // Native has no focusable hotspot answer controls. Do not invent keyboard
  // input or certify getXAPIData's known hardcoded success snapshot.
  assert.ok(initial.keyboardTargets.every(target => target.tabIndex === -1 && target.role === null));
  return { initial, media: [{ sha256, path: new URL(src, frame.url()).pathname }], geometry, clicks,
    submittedRootStatements: statements, final, popup: fixture.popup, requireRootIdentity,
    nativeKeyboardAnsweringUnsupported: true, snapshotGetXAPIDataNotUsedForGrading: true, nativeAnswerOrScoreMethodsCalled: false };
}
