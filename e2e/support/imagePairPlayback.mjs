import assert from 'node:assert/strict';
import { memoryFileSha } from './memoryGameFixtures.mjs';

// Real native controls and emitted root statements. The declared teacher key
// is only an oracle for choosing actual visible cards, never a state setter.
export async function playOwnedImagePair(page, frame, fixture, { requireRootIdentity = true } = {}) {
  await frame.waitForFunction(() => { window.__imagePairQAPlayer = window.H5P?.instances?.find(instance => instance.libraryInfo?.machineName === 'H5P.ImagePair');
    return window.__imagePairQAPlayer && document.querySelectorAll('.card-container > li').length >= 2; });
  const root = frame.locator('.h5p-image-pair'); await root.waitFor({ state: 'visible' });
  const initial = await frame.evaluate(() => {
    const player = window.__imagePairQAPlayer;
    window.__imagePairQAEvents = []; window.__imagePairQATrusted = [];
    player.on('xAPI', event => window.__imagePairQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const type of ['mousedown', 'keydown']) document.addEventListener(type, event => window.__imagePairQATrusted.push({ type, key: event.key, trusted: event.isTrusted }), true);
    const parameters = JSON.parse(window.H5PIntegration.contents[`cid-${player.contentId}`].jsonContent);
    return { library: player.libraryInfo.versionedName, contentId: player.contentId, parameters,
      publicApis: Object.fromEntries(['getScore', 'getMaxScore', 'resetTask', 'retry', 'showSolution', 'displayResult'].map(name => [name, typeof player[name]])) };
  });
  assert.equal(initial.library, fixture.library); assert.equal(initial.parameters.behaviour, fixture.params.behaviour);
  assert.deepEqual(initial.parameters.l10n, fixture.params.l10n); assert.equal(initial.parameters.taskDescription, fixture.params.taskDescription);
  for (const name of ['getScore', 'getMaxScore', 'resetTask']) assert.equal(initial.publicApis[name], 'undefined');
  assert.equal((await root.locator('.h5p-image-pair-desc').innerText()).trim(), fixture.readingText);
  const originalImages = root.locator('.image-container img'); assert.equal(await originalImages.count(), fixture.pairs.length * 2);
  const media = [];
  for (const pair of fixture.pairs) for (const [alt, sha256] of [[pair.imageAlt, pair.imageSHA], [pair.matchAlt, pair.matchSHA]]) {
    const image = root.getByRole('img', { name: alt, exact: true }); await image.waitFor({ state: 'visible' });
    await image.evaluate(node => node.decode()); assert.equal(await image.evaluate(node => node.naturalWidth === 128 && node.naturalHeight === 128), true);
    const url = await image.getAttribute('src'), response = await page.request.get(new URL(url, frame.url()).href);
    assert.equal(response.ok(), true); assert.equal(memoryFileSha(await response.body()), sha256);
    media.push({ alt, sha256, path: new URL(url, frame.url()).pathname });
  }
  const check = () => root.getByRole('button', { name: fixture.params.l10n.checkAnswer, exact: true });
  const retry = () => root.getByRole('button', { name: fixture.params.l10n.tryAgain, exact: true });
  const cards = side => root.locator(`.${side}-container > li`);
  const cardFor = async (side, alt) => { const index = await cards(side).evaluateAll((nodes, expected) => nodes.findIndex(node => [...node.querySelectorAll('img')].some(image => image.alt === expected)), alt);
    assert.ok(index >= 0, 'The exact teacher card must be present in its declared native column.'); return cards(side).nth(index); };
  const placements = [], statements = [];
  const pointerPair = async (leftIndex, rightIndex) => {
    const left = await cardFor('card', fixture.pairs[leftIndex].imageAlt), right = await cardFor('mate', fixture.pairs[rightIndex].matchAlt);
    await left.scrollIntoViewIfNeeded(); await right.scrollIntoViewIfNeeded(); const from = await left.boundingBox(), to = await right.boundingBox(); assert.ok(from?.width && to?.width);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 }); await page.mouse.up();
    await frame.waitForFunction(alt => [...document.querySelectorAll('.mate-container > li.h5p-image-pair-images-paired')].some(node => [...node.querySelectorAll('img')].some(image => image.alt === alt)), fixture.pairs[leftIndex].imageAlt);
    assert.equal(await right.locator('img').count(), 2); placements.push({ input: 'physical drag', leftIndex, rightIndex });
  };
  const keyboardPair = async index => {
    await cardFor('card', fixture.pairs[index].imageAlt);
    // After a pair is attached, native focus remains on its mate while every
    // remaining left card may have tabindex -1. Space uses the actual native
    // shiftContainer handler to return to the first unpaired left card.
    if (await frame.evaluate(() => document.activeElement.matches('.mate-container > li'))) {
      await page.keyboard.press('Space');
    } else {
      // Do not assign tabindex or call a native focus/placement method. Use an
      // existing native focusable card only when entering this widget.
      const entry = root.locator('.card-container > li[tabindex="0"]');
      await (await entry.count() ? entry.first() : root.locator('.card-container > li[tabindex="-1"]').first()).focus();
    }
    await frame.waitForFunction(() => document.activeElement.matches('.card-container > li'));
    await page.keyboard.press('Home');
    if (await root.locator('.card-container > li:not(.h5p-image-pair-item-disabled)').count() > 1) {
      const before = await frame.evaluate(() => document.activeElement.querySelector('img').alt);
      await page.keyboard.press('ArrowRight');
      const away = await frame.evaluate(() => document.activeElement.querySelector('img').alt);
      assert.notEqual(away, before, 'Native ArrowRight must actually move to the other available teacher card.');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await frame.evaluate(() => document.activeElement.querySelector('img').alt), before);
    }
    await page.keyboard.press('End'); await page.keyboard.press('Home');
    // Navigate using the real DOM's current shuffled order and active focus.
    const navigate = async (side, alt) => {
      for (let step = 0; step < fixture.pairs.length; step++) {
        if (await frame.evaluate(({ side, expected }) => document.activeElement.matches(`.${side}-container > li`)
          && [...document.activeElement.querySelectorAll('img')].some(image => image.alt === expected), { side, expected: alt })) return;
        await page.keyboard.press('ArrowRight');
      }
      assert.fail(`Native ${side} arrow navigation did not reach the declared teacher image.`);
    };
    await navigate('card', fixture.pairs[index].imageAlt); await page.keyboard.press('Enter'); await page.keyboard.press('Space');
    await frame.waitForFunction(() => document.activeElement.closest('.mate-container'));
    await page.keyboard.press('Home'); await navigate('mate', fixture.pairs[index].matchAlt); await page.keyboard.press('Enter');
    const right = await cardFor('mate', fixture.pairs[index].matchAlt); assert.equal(await right.locator('img').count(), 2);
    placements.push({ input: 'native keyboard Enter/Space/Home/End/arrows', leftIndex: index, rightIndex: index });
  };
  const submit = async raw => {
    const before = await frame.evaluate(() => window.__imagePairQAEvents.filter(event => event.verb.id.endsWith('/completed')).length);
    await check().click(); await frame.waitForFunction(before => window.__imagePairQAEvents.filter(event => event.verb.id.endsWith('/completed')).length === before + 1, before);
    const event = await frame.evaluate(() => window.__imagePairQAEvents.filter(event => event.verb.id.endsWith('/completed')).at(-1));
    assert.equal(event.result.score.raw, raw); assert.equal(event.result.score.max, fixture.pairs.length); assert.equal(event.result.completion, true); assert.equal(event.result.success, raw === fixture.pairs.length);
    assert.equal(String(event.object.definition.extensions['http://h5p.org/x-api/h5p-local-content-id']), String(initial.contentId));
    if (requireRootIdentity) assert.equal(event.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'], 'preview-container');
    const scoreText = fixture.params.l10n.score.replace('@score', raw).replace('@total', fixture.pairs.length);
    assert.equal((await root.locator('.feedback-text').innerText()).trim(), scoreText); statements.push(event);
  };
  const reset = async () => { await retry().click(); await check().waitFor({ state: 'visible' }); assert.equal(await root.locator('.h5p-image-pair-images-paired').count(), 0); };
  if (fixture.params.behaviour) {
    await pointerPair(0, 1); await pointerPair(1, 0); await submit(0); assert.equal(await root.locator('.incorrect-mark').count(), 2); await reset();
    await keyboardPair(0); await submit(1); assert.equal(await root.locator('.correct-mark').count(), 1); await reset();
    for (let index = 0; index < fixture.pairs.length; index++) await keyboardPair(index);
    await submit(fixture.pairs.length); assert.equal(await root.locator('.correct-mark').count(), fixture.pairs.length);
  } else {
    await keyboardPair(0); await submit(1); assert.equal(await retry().count(), 0);
    const before = statements.length; await root.getByRole('button', { name: fixture.params.l10n.showSolution, exact: true }).click();
    assert.equal(await root.locator('.h5p-image-pair-images-paired').count(), fixture.pairs.length);
    assert.equal(await frame.evaluate(() => window.__imagePairQAEvents.filter(event => event.verb.id.endsWith('/completed')).length), before,
      'Show Solution must not rewrite the native submitted partial grade.');
  }
  const final = await frame.evaluate(() => ({ events: window.__imagePairQAEvents, trusted: window.__imagePairQATrusted }));
  assert.ok(final.trusted.some(event => event.trusted && event.key === 'Enter')); assert.ok(final.trusted.some(event => event.trusted && event.key === ' '));
  for (const key of ['Home', 'End', 'ArrowRight', 'ArrowLeft']) assert.ok(final.trusted.some(event => event.trusted && event.key === key), `Actual trusted ${key} must be observed.`);
  if (fixture.params.behaviour) assert.ok(final.trusted.some(event => event.trusted && event.type === 'mousedown'));
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  return { initial, media, placements, submittedRootStatements: statements, final, retryEnabled: fixture.params.behaviour,
    rootIdentityRequired: requireRootIdentity, noNativePlacementOrScoreOverrides: true };
}
