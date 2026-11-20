import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';

export async function playOwnedImageJuxtaposition(page, frame, fixture) {
  await frame.waitForFunction(() => { window.__juxtapositionQAPlayer = window.H5P?.instances?.find(item => item.libraryInfo?.machineName === 'H5P.ImageJuxtaposition');
    return window.__juxtapositionQAPlayer?.slider?.imagesLoaded === 2; }, undefined, { timeout: 30000 });
  const root = frame.locator('.h5p-image-juxtaposition'), slider = root.locator('.h5p-image-juxtaposition-slider'), controller = root.getByRole('separator');
  await slider.waitFor({ state: 'visible' }); await controller.scrollIntoViewIfNeeded();
  const initial = await frame.evaluate(() => {
    const player = window.__juxtapositionQAPlayer; window.__juxtapositionQAEvents = []; window.__juxtapositionQATrusted = [];
    player.on('xAPI', event => window.__juxtapositionQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    for (const name of ['mousedown', 'keydown']) document.addEventListener(name, event => window.__juxtapositionQATrusted.push({ type: event.type, key: event.key, shift: event.shiftKey, trusted: event.isTrusted }), true);
    return { library: player.libraryInfo.versionedName, hasScoreApi: typeof player.getScore === 'function', hasMaxScoreApi: typeof player.getMaxScore === 'function',
      behavior: player.params.behavior, a11y: player.params.a11y, taskDescription: player.params.taskDescription };
  });
  assert.equal(initial.library, fixture.library); assert.equal(initial.hasScoreApi, false); assert.equal(initial.hasMaxScoreApi, false);
  assert.deepEqual(initial.behavior, fixture.params.behavior); assert.deepEqual(initial.a11y, fixture.params.a11y);
  assert.equal(initial.taskDescription, fixture.params.taskDescription); assert.ok(!Object.hasOwn(initial.a11y, 'Dummy'));
  if (fixture.readingText) assert.equal((await root.locator('.h5p-image-juxtaposition-task-description').innerText()).trim(), fixture.readingText);
  else assert.equal(await root.locator('.h5p-image-juxtaposition-task-description').count(), 0);
  assert.equal(await controller.getAttribute('aria-orientation'), fixture.params.behavior.sliderOrientation);
  const images = root.locator('.h5p-image-juxtaposition-image img'); assert.equal(await images.count(), 2);
  for (const [index, expected] of fixture.sides.entries()) {
    assert.equal(await images.nth(index).getAttribute('alt'), expected.alt); assert.equal(await images.nth(index).getAttribute('title'), expected.title);
    assert.equal(await images.nth(index).evaluate(node => node.complete && node.naturalWidth === 128 && node.naturalHeight === 128), true);
    assert.equal(await root.locator('.h5p-image-juxtaposition-label').nth(index).textContent(), expected.label);
  }
  const observations = [], pixels = [];
  const value = async () => Number(await controller.getAttribute('aria-valuenow'));
  const assertPosition = async (expected, input) => {
    await frame.waitForFunction(expected => Number(document.querySelector('.h5p-image-juxtaposition-controller')?.getAttribute('aria-valuenow')) === expected, expected);
    const side = expected >= 50 ? fixture.sides[0] : fixture.sides[1], percentage = expected >= 50 ? expected : 100 - expected;
    await frame.waitForFunction(() => !!document.querySelector('.h5p-image-juxtaposition-controller')?.getAttribute('aria-label'));
    assert.equal(await controller.getAttribute('aria-label'), `${side.label}. ${side.alt}. ${fixture.params.a11y.imageVisibleMessage.replace('@percentage', percentage)}`);
    observations.push({ input, position: await value(), accessibleLabel: await controller.getAttribute('aria-label') });
    if (expected === 0 || expected === 100) {
      // Native Juxtaposition uses ordinary image elements. Decode a real
      // browser screenshot to verify the revealed image without altering
      // crossorigin settings or reading a tainted browser canvas.
      const shot = await slider.screenshot(), image = await loadImage(shot), canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0); const observed = [...ctx.getImageData(Math.floor(image.width * .43), Math.floor(image.height * .43), 1, 1).data];
      side.centerPixel.forEach((channel, offset) => assert.ok(Math.abs(observed[offset] - channel) <= 5, 'The native endpoint must reveal the correct teacher PNG.'));
      pixels.push({ position: expected, side: side.side, expected: side.centerPixel, observed });
    }
  };
  await assertPosition(fixture.params.behavior.startingPosition, 'initial');
  const vertical = fixture.params.behavior.sliderOrientation === 'vertical';
  const box = await slider.boundingBox(), thumb = await controller.boundingBox(); assert.ok(box?.width && box?.height && thumb?.width && thumb?.height);
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * (vertical ? .5 : .7), box.y + box.height * (vertical ? .7 : .5), { steps: 8 }); await page.mouse.up();
  assert.ok(await value() >= 68 && await value() <= 71, 'Physical native dragging must move the separator.'); observations.push({ input: 'pointer', position: await value() });
  await controller.focus(); await page.keyboard.press('Home'); await assertPosition(0, 'Home');
  await page.keyboard.press(`Shift+${vertical ? 'ArrowDown' : 'ArrowRight'}`); await assertPosition(1, 'Shift+positive Arrow');
  await page.keyboard.press(`Shift+${vertical ? 'ArrowUp' : 'ArrowLeft'}`); await assertPosition(0, 'Shift+negative Arrow');
  await page.keyboard.press(vertical ? 'ArrowDown' : 'ArrowRight'); await assertPosition(100, 'positive Arrow');
  await page.keyboard.press(vertical ? 'ArrowUp' : 'ArrowLeft'); await assertPosition(0, 'negative Arrow');
  await page.keyboard.press('End'); await assertPosition(100, 'End');
  const final = await frame.evaluate(() => ({ events: window.__juxtapositionQAEvents, trusted: window.__juxtapositionQATrusted }));
  assert.ok(final.events.every(event => event.result === undefined), 'Juxtaposition must not invent a graded result.');
  assert.ok(final.events.every(event => !/\/(?:completed|answered|scored)$/.test(event.verb?.id || '')),
    'Moving the comparison slider must not report completion or scoring.');
  assert.ok(final.trusted.some(event => event.trusted && event.type === 'mousedown'));
  assert.ok(final.trusted.some(event => event.trusted && event.key === 'Home')); assert.ok(final.trusted.some(event => event.trusted && event.key === 'End'));
  assert.ok(final.trusted.filter(event => event.trusted && event.shift && event.key?.startsWith('Arrow')).length >= 2);
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  return { initial, observations, pixels, final, noNativeStateOrEventOverrides: true, screenshotPixelsNotCanvasPermissionChanges: true };
}
