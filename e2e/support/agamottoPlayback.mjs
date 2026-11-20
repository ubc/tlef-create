import assert from 'node:assert/strict';

// Only DOM input and read-only native observations. Never set slider positions,
// image state, score, xAPI events or library methods from the QA harness.
export async function playOwnedAgamotto(page, frame, fixture, instanceIndex = 0) {
  await frame.waitForFunction(index => {
    const queue = [...(window.H5P?.instances || [])], seen = new Set(), players = [];
    while (queue.length) {
      const value = queue.shift(); if (!value || seen.has(value)) continue; seen.add(value);
      if (value.libraryInfo?.machineName === 'H5P.Agamotto') players.push(value);
      if (value.getInstances) queue.push(...value.getInstances());
      if (value.getQuestions) queue.push(...value.getQuestions());
      if (value.chapters) queue.push(...value.chapters.map(chapter => chapter.instance));
    }
    window.__agamottoQAPlayer = players[index]; return !!players[index]?.slider;
  }, instanceIndex, { timeout: 30000 });
  // H5P core also puts the library class on its outer container. Select the
  // vendor's own DOM root, not both wrappers of the first Column/Book item.
  const root = frame.locator('.h5p-agamotto:has(> .h5p-agamotto-wrapper)').nth(instanceIndex), slider = root.getByRole('slider', { name: fixture.params.a11y.imageSlider, exact: true });
  await slider.waitFor({ state: 'visible' });
  const initial = await frame.evaluate(() => {
    const player = window.__agamottoQAPlayer;
    const events = []; window.__agamottoQAEvents = events; window.__agamottoQATrusted = [];
    player.on('xAPI', event => events.push(JSON.parse(JSON.stringify(event.data.statement))));
    if (!window.__agamottoQAListening) {
      window.__agamottoQAListening = true;
      for (const eventName of ['mousedown', 'keydown']) document.addEventListener(eventName, event => window.__agamottoQATrusted.push({ type: event.type, key: event.key, trusted: event.isTrusted,
        targetClass: event.target.className, clientX: event.clientX, clientY: event.clientY }), true);
    }
    return { library: player.libraryInfo.versionedName, title: player.params.title, hasScoreApi: typeof player.getScore === 'function', hasMaxScoreApi: typeof player.getMaxScore === 'function', position: player.position,
      a11y: player.params.a11y, behaviour: player.params.behaviour };
  });
  assert.equal(initial.library, 'H5P.Agamotto 1.6'); assert.equal(initial.hasScoreApi, false); assert.equal(initial.hasMaxScoreApi, false);
  assert.equal(initial.title, fixture.params.title);
  assert.deepEqual(initial.a11y, fixture.params.a11y); assert.deepEqual(initial.behaviour, fixture.params.behaviour);
  assert.equal(await root.locator('.h5p-agamotto-title h2').textContent(), fixture.params.title);
  const pixels = [];
  const assertSlot = async index => {
    await frame.waitForFunction(expected => window.__agamottoQAPlayer.position === expected, index);
    assert.equal(await slider.getAttribute('aria-valuetext'), fixture.slots[index].labelText);
    assert.equal(await root.locator('.h5p-agamotto-image-top').getAttribute('alt'), fixture.slots[index].alt);
    const description = root.locator('.h5p-agamotto-description-bottom').nth(index);
    await description.waitFor({ state: 'visible' }); assert.equal(await description.textContent(), fixture.slots[index].description);
    await frame.waitForFunction(index => {
      const image = document.querySelectorAll('.h5p-agamotto:has(> .h5p-agamotto-wrapper)')[index]?.querySelector('.h5p-agamotto-image-top');
      return image?.complete && image.naturalWidth === 128;
    }, instanceIndex);
    const image = await root.locator('.h5p-agamotto-image-top').evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
      const ctx = canvas.getContext('2d'); ctx.drawImage(node, 0, 0); return { width: node.naturalWidth, height: node.naturalHeight, complete: node.complete,
        pixel: [...ctx.getImageData(64, 64, 1, 1).data] };
    });
    assert.equal(image.width, 128); assert.equal(image.height, 128); assert.equal(image.complete, true); assert.equal(image.pixel[3], 255);
    fixture.slots[index].centerPixel.forEach((channel, offset) => assert.ok(Math.abs(image.pixel[offset] - channel) <= 5));
    pixels.push({ index, observedPixel: image.pixel, expectedPixel: fixture.slots[index].centerPixel });
  };
  await assertSlot(0);
  const observations = [{ input: 'initial', position: 0 }];
  const track = root.locator('.h5p-agamotto-slider-track');
  for (let index = 1; index < fixture.slots.length; index++) {
    await slider.scrollIntoViewIfNeeded();
    const box = await track.boundingBox(); assert.ok(box?.width > 0 && box.height > 0);
    const thumb = await slider.boundingBox(); assert.ok(thumb?.width > 0 && thumb.height > 0);
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + Math.min(box.width - 1, box.width * index / (fixture.slots.length - 1)), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await assertSlot(index); observations.push({ input: 'pointer', position: index });
  }
  await slider.scrollIntoViewIfNeeded(); await slider.focus(); await page.keyboard.press('Home'); await assertSlot(0); observations.push({ input: 'Home', position: 0 });
  for (let index = 1; index < fixture.slots.length; index++) {
    await page.keyboard.press('ArrowRight'); await assertSlot(index); observations.push({ input: 'ArrowRight', position: index });
  }
  await page.keyboard.press('Home'); await assertSlot(0); await page.keyboard.press('End'); await assertSlot(fixture.slots.length - 1);
  await page.keyboard.press('ArrowLeft'); await assertSlot(fixture.slots.length - 2); observations.push({ input: 'ArrowLeft', position: fixture.slots.length - 2 });
  const final = await frame.evaluate(() => ({ hasScoreApi: typeof window.__agamottoQAPlayer.getScore === 'function', hasMaxScoreApi: typeof window.__agamottoQAPlayer.getMaxScore === 'function',
    events: window.__agamottoQAEvents, trusted: window.__agamottoQATrusted, imagesViewed: window.__agamottoQAPlayer.imagesViewed,
    position: window.__agamottoQAPlayer.position, completed: window.__agamottoQAPlayer.completed }));
  assert.equal(final.hasScoreApi, false); assert.equal(final.hasMaxScoreApi, false);
  assert.ok(final.events.some(event => event.verb.id.endsWith('/interacted')));
  assert.ok(final.events.some(event => event.verb.id.endsWith('/completed')));
  assert.ok(final.events.every(event => event.result === undefined));
  assert.equal(final.completed, true); assert.deepEqual([...final.imagesViewed].sort((a, b) => a - b), fixture.slots.map((_, index) => index));
  assert.ok(final.trusted.filter(event => event.trusted && event.type === 'mousedown').length >= fixture.slots.length - 1);
  assert.ok(final.trusted.some(event => event.trusted && event.key === 'Home')); assert.ok(final.trusted.some(event => event.trusted && event.key === 'End'));
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  return { initial, observations, pixels, final, noGradedScore: true };
}
