import { expect, test, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

// A fixture oracle knows the teacher's exact media bytes/relationships. It does
// not infer image contents and never calls flip/reset/state/score setters.
export async function playOwnedMemoryGame(page: Page, frame: FrameLocator, request: APIRequestContext, fixture: any, requirePreviewRoot = true, instanceIndex = 0) {
  await expect.poll(() => frame.locator('body').evaluate((_node, index) => {
    const w = window as any, queue = [...(w.H5P?.instances || [])], seen = new Set(), players: any[] = [];
    while (queue.length) { const candidate = queue.shift(); if (!candidate || seen.has(candidate)) continue; seen.add(candidate);
      if (candidate.libraryInfo?.machineName === 'H5P.MemoryGame') players.push(candidate);
      if (typeof candidate.getInstances === 'function') queue.push(...candidate.getInstances());
      if (typeof candidate.getQuestions === 'function') queue.push(...candidate.getQuestions());
      if (candidate.chapters) queue.push(...candidate.chapters.map((chapter: any) => chapter.instance));
    } w.__memoryPlayer = players[index]; return !!w.__memoryPlayer;
  }, instanceIndex), { timeout: 30000 }).toBe(true);
  const root = frame.locator('.h5p-memory-game').nth(instanceIndex);
  await expect(root.locator('.h5p-memory-wrap')).toHaveCount(4);
  const runtime = await frame.locator('body').evaluate(() => { const w = window as any;
    w.__memoryEvents = []; w.__memoryTrusted = [];
    w.__memoryPlayer.on('xAPI', (event: any) => w.__memoryEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    w.__memoryObject = w.__memoryPlayer.createXAPIEventTemplate('completed').data.statement.object;
    if (!w.__memoryListening) {
      w.__memoryListening = true;
      for (const name of ['mousedown', 'keydown']) document.addEventListener(name, event => w.__memoryTrusted.push({ type: event.type, trusted: event.isTrusted, key: (event as KeyboardEvent).key }), true);
    }
    return { library: w.__memoryPlayer.libraryInfo.versionedName, score: w.__memoryPlayer.getScore(), max: w.__memoryPlayer.getMaxScore() };
  });
  expect(runtime).toEqual({ library: 'H5P.MemoryGame 1.3', score: 0, max: 1 });
  const media: any[] = [];
  for (const wrapper of await root.locator('.h5p-memory-wrap').all()) {
    const image = wrapper.locator('img'); await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth === 128 && node.naturalHeight === 128)).toBe(true);
    const src = await image.getAttribute('src'); const url = new URL(src!, page.url());
    const response = await request.get(url.href); expect(response.ok()).toBeTruthy(); expect(response.headers()['content-type']).toMatch(/^image\/png/);
    const sha = createHash('sha256').update(await response.body()).digest('hex');
    expect(fixture.cards.flatMap((card: any) => [card.imageSha, card.matchSha])).toContain(sha);
    await wrapper.evaluate((node, value) => node.setAttribute('data-qa-memory-sha', value), sha);
    media.push({ sha, naturalWidth: 128, naturalHeight: 128, pathname: url.pathname });
  }
  expect(new Set(media.map(item => item.sha)).size).toBe(4);
  const card = (sha: string) => root.locator(`[data-qa-memory-sha="${sha}"]`);
  const score = () => frame.locator('body').evaluate(() => (window as any).__memoryPlayer.getScore());
  const counter = () => frame.locator('body').evaluate(() => (window as any).__memoryPlayer.getCurrentState()?.counter || 0);
  const click = async (sha: string, alt: string) => { await card(sha).locator('.h5p-front').click(); await expect(card(sha).locator('.h5p-memory-card')).toHaveClass(/h5p-flipped/);
    await expect(card(sha).locator('img')).toHaveAttribute('alt', alt); await expect(card(sha)).toHaveAttribute('aria-label', new RegExp(alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); };
  const closeDescription = async (description: string) => { const dialog = root.locator('.h5p-memory-pop'); await expect(dialog).toBeVisible(); await expect(dialog).toContainText(description);
    await expect(dialog.locator('img')).toHaveCount(2); await dialog.getByRole('button', { name: 'Close', exact: true }).click(); await expect(dialog).not.toBeVisible(); };
  // Wrong pair, then a third card begins a new attempt and flips the mismatch
  // back. The upstream library has no immediate mismatch timer/grade penalty.
  await click(fixture.cards[0].imageSha, fixture.cards[0].imageAlt); await click(fixture.cards[1].imageSha, fixture.cards[1].imageAlt);
  expect(await counter()).toBe(2); expect(await score()).toBe(0); await expect(root.locator('.h5p-matched')).toHaveCount(0);
  await click(fixture.cards[0].matchSha, fixture.cards[0].matchAlt);
  await expect(card(fixture.cards[0].imageSha).locator('.h5p-memory-card')).not.toHaveClass(/h5p-flipped/);
  await expect(card(fixture.cards[1].imageSha).locator('.h5p-memory-card')).not.toHaveClass(/h5p-flipped/);
  await click(fixture.cards[0].imageSha, fixture.cards[0].imageAlt); await closeDescription(fixture.cards[0].description);
  await expect(root.locator('.h5p-matched')).toHaveCount(2); expect(await score()).toBe(0);
  await click(fixture.cards[1].imageSha, fixture.cards[1].imageAlt); await click(fixture.cards[1].matchSha, fixture.cards[1].matchAlt);
  await closeDescription(fixture.cards[1].description); await expect.poll(score).toBe(1); expect(await counter()).toBe(6);
  const completion = async () => frame.locator('body').evaluate(() => { const w = window as any; return w.__memoryEvents.filter((event: any) => event.object.id === w.__memoryObject.id && event.verb.id.endsWith('/completed')).at(-1); });
  const first = await completion(); expect(first).toMatchObject({ result: { score: { raw: 1, max: 1 }, completion: true, success: true } });
  if (requirePreviewRoot) expect(first.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
  await root.getByRole('button', { name: /\bReset$/ }).click();
  await expect.poll(() => root.locator('.h5p-flipped, .h5p-matched').count()).toBe(0); expect(await score()).toBe(0); expect(await counter()).toBe(0);
  // Clear only the QA observation buffer. A missing second completion cannot
  // reuse the first game's result after Retry; no native state is changed.
  await frame.locator('body').evaluate(() => { (window as any).__memoryEvents = []; });
  // Genuine native Home + arrows, followed by Space/Enter flips. All routing is
  // performed by installed keyboard controls, including after native shuffling.
  const keyboardFlip = async (sha: string, alt: string, key: 'Space' | 'Enter') => {
    await root.locator('.h5p-memory-wrap[tabindex="0"]').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Home');
    for (let attempt = 0; attempt < 8; attempt++) { if (await card(sha).evaluate(node => node === document.activeElement)) break; await page.keyboard.press('ArrowRight'); }
    await expect(card(sha)).toBeFocused(); await page.keyboard.press(key); await expect(card(sha).locator('img')).toHaveAttribute('alt', alt);
  };
  for (const relation of fixture.cards) { await keyboardFlip(relation.imageSha, relation.imageAlt, 'Space'); await keyboardFlip(relation.matchSha, relation.matchAlt, 'Enter'); await closeDescription(relation.description); }
  await expect.poll(score).toBe(1); expect(await counter()).toBe(4);
  const second = await completion(); expect(second).toMatchObject({ result: { score: { raw: 1, max: 1 }, completion: true, success: true } });
  const trusted = await frame.locator('body').evaluate(() => (window as any).__memoryTrusted);
  expect(trusted.filter((event: any) => event.type === 'mousedown' && event.trusted).length).toBeGreaterThanOrEqual(6);
  expect(trusted.filter((event: any) => event.key === 'ArrowRight' && event.trusted).length).toBeGreaterThanOrEqual(4);
  expect(trusted.filter((event: any) => event.key === ' ' && event.trusted).length).toBe(2); expect(trusted.filter((event: any) => event.key === 'Enter' && event.trusted).length).toBe(2);
  await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
  const evidence = { runtime, source: 'teacher-authored geometric PNG fixture; no image interpretation', media, mismatchScore: 0, firstPairScore: 0,
    pointerCompletion: first, pointerTurns: 6, afterResetScore: 0, keyboardCompletion: second, keyboardTurns: 4, trusted };
  await test.info().attach('actual-owned-memory-runtime', { body: Buffer.from(JSON.stringify(evidence, null, 2)), contentType: 'application/json' });
  return evidence;
}
