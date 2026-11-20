import assert from 'node:assert/strict';

// Observe native state; drive only genuine pointer and keyboard input.
export async function playOwnedImageHotspots(page, frame, fixture, { instanceIndex = 0, requireScroll = false } = {}) {
  const sourceSnapshot = JSON.stringify(fixture.params);
  await frame.waitForFunction(index => {
    const queue = [...(window.H5P?.instances || [])], seen = new Set(), found = [];
    while (queue.length) {
      const item = queue.shift(); if (!item || seen.has(item)) continue; seen.add(item);
      if (item.libraryInfo?.machineName === 'H5P.ImageHotspots') found.push(item);
      if (item.getInstances) queue.push(...item.getInstances());
      if (item.getQuestions) queue.push(...item.getQuestions());
      if (item.chapters) queue.push(...item.chapters.map(chapter => chapter.instance));
    }
    window.__hotspotsQAPlayer = found[index]; return !!found[index]?.hotspots?.length;
  }, instanceIndex, { timeout: 30000 });
  const root = frame.locator('.h5p-image-hotspots:has(> .h5p-image-hotspots-container)').nth(instanceIndex);
  const background = root.locator('.h5p-image-hotspots-background');
  await background.waitFor({ state: 'visible' });
  assert.equal(await background.getAttribute('alt'), fixture.displayedBackgroundAltText ?? fixture.params.backgroundImageAltText);
  await frame.waitForFunction(image => image.complete, await background.elementHandle(), { timeout: 20000 });
  assert.equal(await background.evaluate(node => node.complete && node.naturalWidth === 128 && node.naturalHeight === 128), true);
  const initial = await frame.evaluate(() => {
    const player = window.__hotspotsQAPlayer; window.__hotspotsQAEvents = []; window.__hotspotsQATrusted = [];
    player.on('xAPI', event => window.__hotspotsQAEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    if (!window.__hotspotsQAListening) {
      window.__hotspotsQAListening = true;
      for (const name of ['mousedown', 'keydown', 'wheel']) document.addEventListener(name, event => window.__hotspotsQATrusted.push({ type: event.type, key: event.key, trusted: event.isTrusted }), true);
    }
    return { library: player.libraryInfo.versionedName, hasScoreApi: typeof player.getScore === 'function', hasMaxScoreApi: typeof player.getMaxScore === 'function',
      hotspotPositions: player.hotspots.map(item => ({ header: item.config.header, position: item.config.position })),
      closeButtonLabel: player.options.closeButtonLabel, hotspotNumberLabel: player.options.hotspotNumberLabel, icon: player.options.icon, iconType: player.options.iconType };
  });
  assert.equal(initial.library, fixture.library); assert.equal(initial.hasScoreApi, false); assert.equal(initial.hasMaxScoreApi, false);
  assert.equal(initial.closeButtonLabel, fixture.params.closeButtonLabel); assert.equal(initial.hotspotNumberLabel, fixture.params.hotspotNumberLabel);
  assert.equal(initial.icon, fixture.params.icon); assert.equal(initial.iconType, 'icon');
  assert.equal(await root.locator('.h5p-image-hotspot').count(), fixture.hotspots.length);
  const opened = [];
  for (const hotspot of fixture.hotspots) {
    // The official runtime sorts its copied options by geometry (including its
    // special handling of zero coordinates). Use the protected header and real
    // coordinates as the fixture association; never rewrite the native order.
    const button = root.getByRole('button', { name: hotspot.header, exact: true });
    await button.scrollIntoViewIfNeeded();
    assert.equal(await button.evaluate(node => node.style.left), `${hotspot.position.x}%`);
    assert.equal(await button.evaluate(node => node.style.top), `${hotspot.position.y}%`);
    for (const input of ['pointer', 'Enter', 'Space']) {
      if (input === 'pointer') {
        // A zero coordinate puts the icon's center on the clipped background
        // edge. Click its visible lower/right quadrant, which also avoids the
        // Book sidebar covering the off-image half; never force an obscured hit.
        const bounds = await button.boundingBox(); assert.ok(bounds?.width && bounds?.height);
        await button.click(hotspot.position.x === 0 || hotspot.position.y === 0 ? { position: {
          x: bounds.width * (hotspot.position.x === 0 ? .75 : .5), y: bounds.height * (hotspot.position.y === 0 ? .75 : .5) } } : undefined);
      }
      else { await button.focus(); await page.keyboard.press(input); }
      const dialog = root.getByRole('dialog', { name: hotspot.header, exact: true });
      await dialog.waitFor({ state: 'visible' });
      await frame.waitForFunction(() => document.activeElement?.getAttribute('role') === 'dialog');
      assert.equal(await dialog.locator('.h5p-text').count(), hotspot.bodies.length);
      for (const [index, body] of hotspot.bodies.entries()) assert.equal((await dialog.locator('.h5p-text').nth(index).innerText()).trim(), body.text);
      assert.equal(await dialog.locator('.h5p-image img').count(), hotspot.images.length);
      for (const [index, image] of hotspot.images.entries()) {
        const element = dialog.locator('.h5p-image img').nth(index);
        assert.equal(await element.getAttribute('alt'), image.alt); assert.equal(await element.getAttribute('title'), image.title);
        await frame.waitForFunction(image => image.complete, await element.elementHandle(), { timeout: 20000 });
        assert.equal(await element.evaluate(node => node.complete && node.naturalWidth === 128 && node.naturalHeight === 128), true);
      }
      if (hotspot.alwaysFullscreen) assert.ok((await dialog.getAttribute('class')).includes('fullscreen-popup'));
      let scroll;
      if (requireScroll && hotspot.index === 0 && input === 'pointer') {
        const content = dialog.locator('.h5p-image-hotspot-popup-content');
        const before = await content.evaluate(node => ({ top: node.scrollTop, height: node.clientHeight, scrollHeight: node.scrollHeight }));
        assert.ok(before.scrollHeight > before.height, 'Long teacher text must really overflow the visible native popup.');
        const box = await content.boundingBox(); assert.ok(box?.width && box?.height);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, 600);
        await frame.waitForFunction(() => document.querySelector('.h5p-image-hotspot-popup-content')?.scrollTop > 0);
        scroll = { ...before, afterTop: await content.evaluate(node => node.scrollTop) };
      }
      const close = dialog.getByRole('button', { name: fixture.params.closeButtonLabel, exact: true });
      if (input === 'pointer') await close.click();
      else { await close.focus(); await page.keyboard.press(input === 'Enter' ? 'Space' : 'Enter'); }
      await dialog.waitFor({ state: 'detached' });
      if (input !== 'pointer') assert.equal(await button.evaluate(node => node === document.activeElement), true);
      assert.equal(await button.getAttribute('tabindex'), '0');
      opened.push({ header: hotspot.header, position: hotspot.position, input, textBodies: hotspot.bodies.length, popupImages: hotspot.images.length,
        fullscreen: hotspot.alwaysFullscreen, keyboardCloseReturnedFocus: input !== 'pointer', ...(scroll && { scroll }) });
    }
  }
  const final = await frame.evaluate(() => ({ events: window.__hotspotsQAEvents, trusted: window.__hotspotsQATrusted }));
  assert.ok(final.events.every(event => event.result === undefined), 'Hotspot viewing must not invent a graded result.');
  assert.ok(final.events.every(event => !/\/(?:completed|answered|scored)$/.test(event.verb?.id || '')),
    'The native hotspot root must not report all-viewed completion or scoring.');
  assert.ok(final.trusted.some(event => event.trusted && event.type === 'mousedown'));
  assert.ok(final.trusted.some(event => event.trusted && event.key === 'Enter'));
  assert.ok(final.trusted.some(event => event.trusted && event.key === ' '));
  assert.equal(await frame.locator('.h5p-placeholder').count(), 0);
  assert.equal(JSON.stringify(fixture.params), sourceSnapshot);
  return { initial, opened, final, sourceParamsUnchanged: true, noNativeStateOrEventOverrides: true };
}
