import { expect, test, type FrameLocator, type Locator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { buildTextLessonFixtureContent, textDragDropFixtureTask } from '../scripts/e2e-model-fixture.mjs';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, type GroundedCase } from './support/groundedGeneration';

// Real parser/index/jobs/UI/backend and vendor engines; deterministic model and
// embeddings. Placements use physical mouse or the vendor's keyboard controls.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'drag-and-drop', purpose: 'GAMIFY',
  root: 'H5P.DragQuestion', library: 'H5P.DragQuestion 1.15', code: `RAGDRAG7${kind.toUpperCase()}`,
  energy: ['DRAGLUX', 'MATCHLUX', 'PAIRLUX'][index], sugar: ['DRAGSAP', 'MATCHSAP', 'PAIRSAP'][index], organism: ['DRAGLEAF', 'MATCHLEAF', 'PAIRLEAF'][index] }));
const expectedContent = (item: GroundedCase) => buildTextLessonFixtureContent(item.type, item);
const plain = (value: string) => value.replace(/<[^>]*>/g, '').trim();
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => expect(sourceText(item).length).toBeLessThan(300)); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase) {
  const expected = expectedContent(item); expect(question.content.dropPairs).toEqual(expected.dropPairs);
  expect(question.correctAnswer).toEqual(expected.dropPairs.map((pair: any) => [pair.draggableText, pair.dropZoneLabel]));
}
function noAuthoredMedia(value: unknown) {
  if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|blob:|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
  else if (Array.isArray(value)) value.forEach(noAuthoredMedia);
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) { if (key === 'path') expect(child).toBeFalsy(); noAuthoredMedia(child); }
}
function verifyParameters(params: any, pairs: any[], task: string) {
  noAuthoredMedia(params); const question = params.question;
  expect(question.settings.size.width).toBe(840); expect(question.settings.size.height).toBeGreaterThan(300);
  expect(question.task.elements).toHaveLength(pairs.length + 1); expect(question.task.dropZones).toHaveLength(pairs.length);
  const caption = question.task.elements[0]; expect(caption.dropZones).toEqual([]); expect(caption.type.library).toBe('H5P.AdvancedText 1.1'); expect(plain(caption.type.params.text)).toBe(task);
  const drags = question.task.elements.slice(1); expect(drags.map((drag: any) => plain(drag.type.params.text))).toEqual(pairs.map((_: any, index: number) => pairs[(index + 1) % pairs.length].draggableText));
  for (const [index, zone] of question.task.dropZones.entries()) {
    expect(plain(zone.label)).toBe(pairs[index].dropZoneLabel); expect(zone.showLabel).toBe(true); expect(zone.single).toBe(true);
    const expectedIndex = question.task.elements.findIndex((element: any) => plain(element.type.params.text) === pairs[index].draggableText);
    expect(zone.correctElements).toEqual([String(expectedIndex)]); expect(zone.tipsAndFeedback.feedbackOnCorrect).toContain(pairs[index].explanation);
    expect(zone.tipsAndFeedback.feedbackOnIncorrect).toContain(pairs[index].explanation);
    expect(zone.y).toBeGreaterThanOrEqual(0); expect(zone.y).toBeLessThan(100); expect(zone.width).toBeGreaterThanOrEqual(22); expect(zone.height).toBeGreaterThanOrEqual(8);
    expect(zone.x / 100 * question.settings.size.width + zone.width * 16).toBeLessThanOrEqual(question.settings.size.width);
    expect(zone.y / 100 * question.settings.size.height + zone.height * 16).toBeLessThanOrEqual(question.settings.size.height);
  }
  for (const drag of drags) { expect(drag.type.library).toBe('H5P.AdvancedText 1.1'); expect(drag.multiple).toBe(false); expect(drag.dropZones).toEqual(pairs.map((_: any, index: number) => String(index))); }
  expect(params.behaviour).toMatchObject({ enableRetry: true, enableCheckButton: true, applyPenalties: true, singlePoint: false });
}
function verifyLibrary(zip: AdmZip, kind: 'normal' | 'native') {
  const minor = kind === 'native' ? 15 : 14;
  expect(JSON.parse(zip.readAsText('h5p.json')).preloadedDependencies.filter((dependency: any) => dependency.machineName === 'H5P.DragQuestion')
    .map((dependency: any) => [String(dependency.majorVersion), String(dependency.minorVersion)])).toEqual([['1', String(minor)]]);
  expect(JSON.parse(zip.readAsText(`H5P.DragQuestion-1.${minor}/library.json`))).toMatchObject({ machineName: 'H5P.DragQuestion', majorVersion: 1, minorVersion: minor, patchVersion: kind === 'native' ? 16 : 22 });
}
function verifyPackage(input: Buffer | string, item: GroundedCase, kind: 'normal' | 'native' = 'normal') {
  const zip = new AdmZip(input); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(item.root); verifyLibrary(zip, kind);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const content = zip.readAsText('content/content.json'); expect(content).not.toContain('DECOYQA');
  for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(content).toContain(term);
  verifyParameters(JSON.parse(content), expectedContent(item).dropPairs, textDragDropFixtureTask(item) + (kind === 'normal' ? ' Review confirmed.' : ''));
}
async function assertGeneratedFrame(element: Locator, frame: FrameLocator) {
  await expect(element).toHaveAttribute('sandbox', 'allow-scripts'); expect(await element.getAttribute('allow') || '').not.toMatch(/microphone/);
  expect(await frame.locator('body').evaluate(() => ({ origin: window.origin, microphone: ((document as any).permissionsPolicy || (document as any).featurePolicy).allowsFeature('microphone') }))).toEqual({ origin: 'null', microphone: false });
}
async function assertPreviewPolicy(page: Page, kind: 'normal' | 'native', frame: FrameLocator) {
  const element = page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  if (kind === 'normal') await assertGeneratedFrame(element, frame);
  else { expect(await element.getAttribute('sandbox')).toBeNull(); expect(await frame.locator('body').evaluate(() => window.origin)).not.toBe('null'); expect(await element.getAttribute('allow') || '').not.toMatch(/microphone/); }
}
async function playDrag(page: Page, frame: FrameLocator, item: GroundedCase, requirePreviewRoot = true, pairs = expectedContent(item).dropPairs, stress = false, expectedLibrary = 'H5P.DragQuestion 1.14') {
  await expect.poll(() => frame.locator('body').evaluate(() => {
    const w = window as any, queue = [...(w.H5P?.instances || [])], seen = new Set();
    while (queue.length) { const candidate = queue.shift(); if (!candidate || seen.has(candidate)) continue; seen.add(candidate);
      if (candidate.libraryInfo?.machineName === 'H5P.DragQuestion') { w.__dragPlayer = candidate; return true; }
      if (typeof candidate.getInstances === 'function') queue.push(...candidate.getInstances());
      if (typeof candidate.getQuestions === 'function') queue.push(...candidate.getQuestions());
      if (candidate.chapters) queue.push(...candidate.chapters.map((chapter: any) => chapter.instance));
    } return false;
  }), { timeout: 30000 }).toBe(true);
  const runtime = await frame.locator('body').evaluate(() => { const w = window as any; w.__dragEvents = []; w.__dragTrustedInputs = [];
    w.__dragPlayer.on('xAPI', (event: any) => w.__dragEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    w.__dragObject = w.__dragPlayer.createXAPIEventTemplate('answered').data.statement.object;
    for (const name of ['mousedown', 'mouseup', 'keydown']) document.addEventListener(name, event => w.__dragTrustedInputs.push({ type: event.type, trusted: event.isTrusted, key: (event as KeyboardEvent).key }), true);
    return { origin: window.origin, library: w.__dragPlayer.libraryInfo.versionedName, max: w.__dragPlayer.getMaxScore() };
  });
  expect(runtime.library).toBe(expectedLibrary); expect(runtime.max).toBe(pairs.length);
  // Add selector attributes to existing native nodes only. No placement, state,
  // score, H5P interaction method or result event is supplied by this harness.
  const tagNodes = async () => frame.locator('body').evaluate(() => { const player = (window as any).__dragPlayer;
    player.draggables.forEach((drag: any, index: number) => drag?.elements?.forEach((element: any) => element.$?.[0]?.setAttribute('data-qa-drag-index', String(index))));
    player.dropZones.forEach((zone: any, index: number) => zone.$dropZone[0].setAttribute('data-qa-zone-index', String(index)));
    return player.options.question.task.elements.map((element: any) => element.type.params.text.replace(/<[^>]*>/g, '').trim());
  });
  const names: string[] = await tagNodes();
  const draggable = (pair: any) => frame.locator(`[data-qa-drag-index="${names.indexOf(pair.draggableText)}"]`);
  const zone = (index: number) => frame.locator(`[data-qa-zone-index="${index}"]`);
  const answers = () => frame.locator('body').evaluate(() => (window as any).__dragPlayer.getCurrentState().answers);
  const positionFor = (value: any[], pair: any) => value[names.indexOf(pair.draggableText)]?.[0]?.dz;
  for (const [index, pair] of pairs.entries()) { await expect(draggable(pair)).toContainText(pair.draggableText); await expect(zone(index)).toContainText(pair.dropZoneLabel); }
  const labelGeometry = await frame.locator('[data-qa-zone-index]').evaluateAll(nodes => nodes.map(node => {
    const label = node.querySelector('.h5p-label, .h5p-dropzone_label, .h5p-dropzone-label') as HTMLElement | null;
    const box = label?.getBoundingClientRect(), zone = node.getBoundingClientRect();
    return label ? { text: label.textContent, width: label.clientWidth, scrollWidth: label.scrollWidth, height: label.clientHeight, scrollHeight: label.scrollHeight,
      top: box!.top, bottom: box!.bottom, zoneTop: zone.top, zoneBottom: zone.bottom,
      visible: getComputedStyle(label).display !== 'none' && getComputedStyle(label).visibility === 'visible' && Number(getComputedStyle(label).opacity) > 0 } : null;
  }));
  if (stress) {
    const fullTextGeometry = async (element: Locator, text: string) => {
      await expect(element).toBeVisible(); await expect(element).toContainText(text);
      return element.evaluate(node => {
        // Measure authored paragraphs, excluding the engine's off-screen ARIA
        // prefix. Range bounds over the entire draggable would include that
        // intentionally clipped accessibility text.
        const paragraphs = Array.from(node.querySelectorAll('p')).filter(paragraph => !paragraph.closest('.h5p-hidden-read'));
        if (!paragraphs.length) throw new Error('Visible authored paragraph missing');
        const boxes = paragraphs.map(paragraph => { const range = document.createRange(); range.selectNodeContents(paragraph); return range.getBoundingClientRect(); });
        const box = node.getBoundingClientRect(); return { text: { x: Math.min(...boxes.map(text => text.x)), y: Math.min(...boxes.map(text => text.y)), right: Math.max(...boxes.map(text => text.right)), bottom: Math.max(...boxes.map(text => text.bottom)) },
          box: { x: box.x, y: box.y, right: box.right, bottom: box.bottom } };
      });
    };
    const draggableGeometry = [];
    for (const pair of pairs) draggableGeometry.push(await fullTextGeometry(draggable(pair), pair.draggableText));
    const captionText = names[0], captionGeometry = await fullTextGeometry(frame.locator('.h5p-static').filter({ hasText: captionText }), captionText);
    await test.info().attach('max-text-readable-geometry', { body: Buffer.from(JSON.stringify({ labelGeometry, draggableGeometry, captionGeometry }, null, 2)), contentType: 'application/json' });
    expect(labelGeometry).toHaveLength(pairs.length);
    for (const [index, geometry] of labelGeometry.entries()) { expect(geometry).not.toBeNull(); expect(geometry!.visible).toBe(true); expect(geometry!.width).toBeGreaterThan(0); expect(geometry!.height).toBeGreaterThan(0);
      expect(geometry!.scrollWidth).toBeLessThanOrEqual(geometry!.width + 1); expect(geometry!.scrollHeight).toBeLessThanOrEqual(geometry!.height + 1);
      expect(geometry!.bottom).toBeLessThanOrEqual(geometry!.zoneTop + 1);
      if (index) expect(labelGeometry[index - 1]!.zoneBottom).toBeLessThanOrEqual(geometry!.top + 1);
    }
    for (const geometry of [...draggableGeometry, captionGeometry]) {
      expect(geometry.text.x).toBeGreaterThanOrEqual(geometry.box.x - 1); expect(geometry.text.right).toBeLessThanOrEqual(geometry.box.right + 1);
      expect(geometry.text.y).toBeGreaterThanOrEqual(geometry.box.y - 1); expect(geometry.text.bottom).toBeLessThanOrEqual(geometry.box.bottom + 1);
    }
    const rows = draggableGeometry.map(geometry => geometry.box).sort((a, b) => a.y - b.y);
    expect(captionGeometry.box.bottom).toBeLessThanOrEqual(Math.min(rows[0].y, labelGeometry[0]!.top) + 1);
    for (let index = 1; index < rows.length; index++) expect(rows[index - 1].bottom).toBeLessThanOrEqual(rows[index].y + 1);
  }
  const physicalDrop = async (pair: any, target: number) => {
    const source = draggable(pair); await source.scrollIntoViewIfNeeded();
    const handle = source.locator('.h5p-draggable-handle, .h5p-draggable_handle, [class*="handle"]').first();
    const sourceBox = await (await handle.count() && await handle.isVisible() ? handle : source).boundingBox(); expect(sourceBox).toBeTruthy();
    await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2); await page.mouse.down();
    await page.mouse.move(sourceBox!.x + sourceBox!.width / 2 + 5, sourceBox!.y + sourceBox!.height / 2 + 5, { steps: 3 });
    await expect(source).toHaveAttribute('aria-grabbed', 'true');
    // Max-text pages span several viewports. Begin the real drag while its
    // source is visible, then scroll to its destination with the mouse held.
    await zone(target).scrollIntoViewIfNeeded(); const targetBox = await zone(target).boundingBox(); expect(targetBox).toBeTruthy();
    await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps: 24 }); await page.mouse.up();
    await expect.poll(async () => positionFor(await answers(), pair)).toBe(target);
  };
  const keyboardDrop = async (pair: any, target: number) => {
    await draggable(pair).focus(); await page.keyboard.press('Space');
    await expect(draggable(pair)).toHaveAttribute('aria-grabbed', 'true');
    // First leave the automatically focused zone. Merely accepting that
    // first-free zone would never exercise the vendor's arrow navigation.
    await page.keyboard.press('ArrowRight');
    for (let attempt = 0; attempt <= pairs.length; attempt++) {
      if (await zone(target).evaluate(node => node === document.activeElement)) break;
      await page.keyboard.press('ArrowRight');
    }
    await expect(zone(target)).toBeFocused(); await page.keyboard.press('Enter'); await expect.poll(async () => positionFor(await answers(), pair)).toBe(target);
  };
  const rounds: any[] = [];
  const check = async (score: number, method: string) => {
    await frame.getByRole('button', { name: /^Check the answers/ }).click();
    await expect(frame.locator('.h5p-dragquestion .h5p-joubelui-score-bar')).toContainText(`${score}/${pairs.length}`);
    const explanation = frame.locator('.h5p-dragquestion .h5p-question-explanation-container'); await expect(explanation).toBeVisible();
    const placedZones = new Set((await answers()).flatMap((entry: any) => (entry || []).map((answer: any) => answer.dz)));
    for (const [index, pair] of pairs.entries()) if (placedZones.has(index)) await expect(explanation).toContainText(pair.explanation);
    const final = await frame.locator('body').evaluate(() => { const w = window as any; return w.__dragEvents.filter((event: any) => event.object.id === w.__dragObject.id && event.verb.id.endsWith('/answered')).at(-1); });
    expect(final).toMatchObject({ result: { score: { raw: score, max: pairs.length } } });
    if (requirePreviewRoot) expect(final.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
    rounds.push({ method, score, answers: await answers(), statement: final });
  };
  const retry = async () => { await frame.getByRole('button', { name: /^Retry the task/ }).click(); await tagNodes();
    expect((await answers()).filter((entry: any) => entry?.length)).toHaveLength(0); await expect(frame.locator('.h5p-dragquestion .h5p-joubelui-score-bar')).toHaveCount(0); };
  await physicalDrop(pairs[0], 1); await physicalDrop(pairs[1], 0); await check(0, 'physical-pointer wrong swap'); await retry();
  await physicalDrop(pairs[0], 0); await check(1, 'physical-pointer one correct, remaining unplaced'); await retry();
  for (const [index, pair] of pairs.entries()) await keyboardDrop(pair, index);
  await check(pairs.length, 'native keyboard Space + arrows + Enter');
  const trustedInputs = await frame.locator('body').evaluate(() => (window as any).__dragTrustedInputs);
  await test.info().attach(`${item.code}-actual-drag-runtime`, { body: Buffer.from(JSON.stringify({ runtime, rounds, trustedInputs, labelGeometry, scaledViewport: stress ? page.viewportSize() : null }, null, 2)), contentType: 'application/json' });
  expect(trustedInputs.filter((event: any) => event.type === 'mousedown' && event.trusted).length).toBeGreaterThanOrEqual(3);
  expect(trustedInputs.filter((event: any) => event.type === 'keydown' && event.trusted && event.key === ' ').length).toBeGreaterThanOrEqual(pairs.length);
  expect(trustedInputs.filter((event: any) => event.type === 'keydown' && event.trusted && event.key === 'ArrowRight').length).toBeGreaterThanOrEqual(pairs.length);
  await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
}
for (const item of cases) test(`Text Drag RAG ${item.kind}: normal workflow and native Studio, physical pointer and keyboard`, async ({ page, request }) => {
  test.setTimeout(240000); await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, assertPreviewPolicy, reloadNativePreview: true,
    editStructuredFields: async (card, _item, question) => { await card.getByRole('textbox', { name: 'Pair 1 draggable text', exact: true }).fill(question.content.dropPairs[0].draggableText);
      await card.getByRole('textbox', { name: 'Pair 2 explanation', exact: true }).fill(question.content.dropPairs[1].explanation); },
    playSourceAnswers: async (frame, _item, _scope, _index, requirePreviewRoot) => playDrag(page, frame, item, requirePreviewRoot, expectedContent(item).dropPairs, false,
      requirePreviewRoot === false ? 'H5P.DragQuestion 1.15' : 'H5P.DragQuestion 1.14') });
});
const stressPairs = Array.from({ length: 6 }, (_, index) => ({ draggableText: `文字配对 ${index + 1} ${'甲'.repeat(120)}`.slice(0, 120), dropZoneLabel: `Source category ${index + 1}: ${'wide vocabulary '.repeat(12)}`.slice(0, 160),
  tip: '', explanation: `Synthetic instructor-authored association ${index + 1}.` }));
const stressTask = `配对每个文字和类别。${'请阅读所有文字后再进行配对。'.repeat(160)}`.slice(0, 2000);
for (const mode of ['column', 'interactive-book', 'question-set', 'mixed-activity', 'standalone-scaled']) test(`Text Drag ${mode}: native supported container and real placements`, async ({ page, request }) => {
  test.setTimeout(120000); const item = cases[0], stress = mode === 'standalone-scaled', format = stress ? 'standalone' : mode;
  if (stress) await page.setViewportSize({ width: 620, height: 900 });
  const pairs = stress ? stressPairs : expectedContent(item).dropPairs;
  const task = stress ? stressTask : textDragDropFixtureTask(item);
  const created = await request.post(`${api}/folders`, { data: { name: `Text Drag ${mode} ${Date.now()}`, quizCount: 1 } }); expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id, errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  try {
    const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: format === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: format } } }); expect(layout.ok(), await layout.text()).toBeTruthy();
    const question = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate', questionText: task, content: { dropPairs: pairs }, explanation: 'Text associations.' } }); expect(question.ok(), await question.text()).toBeTruthy();
    expect((await question.json()).data.question.correctAnswer).toEqual(pairs.map((pair: any) => [pair.draggableText, pair.dropZoneLabel]));
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page); await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertGeneratedFrame(page.locator('iframe[title="H5P Quiz Preview"]'), shell);
    let frame = shell;
    if (format === 'mixed-activity') { await expect(shell.locator('.mixed-item-frame')).toHaveCount(1); await expect(shell.locator('.mixed-item-frame')).toHaveAttribute('data-scored', 'true'); frame = shell.frameLocator('.mixed-item-frame'); await assertGeneratedFrame(shell.locator('.mixed-item-frame'), frame); }
    await playDrag(page, frame, item, ['standalone', 'mixed-activity'].includes(format), pairs, stress);
    if (format === 'interactive-book') {
      const aggregate = await shell.locator('body').evaluate(() => { const root = (window as any).H5P.instances.find((instance: any) => instance.libraryInfo.machineName === 'H5P.InteractiveBook');
        return { score: root.getScore(), max: root.getMaxScore() }; });
      expect(aggregate).toEqual({ score: 2, max: 2 });
      await shell.getByRole('button', { name: 'Summary & submit', exact: true }).click();
      await expect(shell.locator('.h5p-interactive-book-summary-score-bar .h5p-joubelui-score-bar')).toContainText('2/2');
    }
    if (format === 'question-set') {
      await shell.locator('body').evaluate(() => { const w = window as any, root = w.H5P.instances.find((instance: any) => instance.libraryInfo.machineName === 'H5P.QuestionSet');
        if (!root) throw new Error('Actual QuestionSet root missing'); w.__questionSetRoot = root; w.__questionSetEvents = [];
        w.__questionSetObject = root.createXAPIEventTemplate('completed').data.statement.object;
        root.on('xAPI', (event: any) => w.__questionSetEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
      });
      await shell.getByRole('button', { name: /Finish$/ }).click(); await expect(shell.locator('.questionset-results .h5p-joubelui-score-bar')).toContainText('2/2');
      const rootCompletion = await shell.locator('body').evaluate(() => { const w = window as any; return w.__questionSetEvents.filter((event: any) => event.object.id === w.__questionSetObject.id && event.verb.id.endsWith('/completed')).at(-1); });
      expect(rootCompletion).toMatchObject({ result: { score: { raw: 2, max: 2 } } });
      await test.info().attach('actual-QuestionSet-root-completion', { body: Buffer.from(JSON.stringify(rootCompletion, null, 2)), contentType: 'application/json' });
    }
    if (format !== 'mixed-activity') {
      const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy(); const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok()).toBeTruthy();
      const zip = new AdmZip(await downloaded.body()); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(({ standalone: 'H5P.DragQuestion', column: 'H5P.Column', 'interactive-book': 'H5P.InteractiveBook', 'question-set': 'H5P.QuestionSet' } as any)[format]); verifyLibrary(zip, 'normal');
      expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
      const params = JSON.parse(zip.readAsText('content/content.json')), children: any[] = []; noAuthoredMedia(params);
      const collect = (value: any) => { if (!value || typeof value !== 'object') return; if (value.library === 'H5P.DragQuestion 1.14') children.push(value.params); for (const child of Object.values(value)) collect(child); };
      if (format === 'standalone') children.push(params); else collect(params); expect(children).toHaveLength(1); verifyParameters(children[0], pairs, task);
    }
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});

test('Text Drag native-1.15-scaled: imported max-text package, physical pointer and keyboard', async ({ page, request }) => {
  test.setTimeout(180000); await page.setViewportSize({ width: 620, height: 900 });
  // Build a synthetic package offline, then use the authenticated import and
  // ordinary Studio player. No question/model output or browser method is faked.
  const { buildNativeH5PDocument, createH5PPackage } = await import('../routes/create/services/h5pExportService.js');
  const { buildTextDragDropNativeParameters } = await import('../routes/create/services/h5pTypeAdapters/textDragDropAdapter.js');
  const { withExactNativeLibrary } = await import('../scripts/h5p-native-qa-package.mjs');
  const quiz = { name: 'Synthetic max text drag 1.15', questions: [{ type: 'drag-and-drop', questionText: stressTask,
    content: { dropPairs: stressPairs }, correctAnswer: stressPairs.map(pair => [pair.draggableText, pair.dropZoneLabel]), explanation: 'Manual synthetic readability QA.' }], settings: { targetFormat: 'standalone' } };
  const library = 'H5P.DragQuestion 1.15', params = buildTextDragDropNativeParameters({ dropPairs: stressPairs }, { library, taskText: stressTask });
  const document = await withExactNativeLibrary(await buildNativeH5PDocument(quiz), library, params);
  const archivePath = test.info().outputPath('native-max-text-1.15.h5p'); await createH5PPackage(quiz, archivePath, { document });
  const zip = new AdmZip(archivePath); verifyLibrary(zip, 'native'); verifyParameters(JSON.parse(zip.readAsText('content/content.json')), stressPairs, stressTask);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  await test.info().attach('native-max-text-1.15.h5p', { path: archivePath, contentType: 'application/zip' });
  const imported = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: { name: 'synthetic-max-text-drag-1.15.h5p', mimeType: 'application/zip', buffer: await readFile(archivePath) } } });
  expect(imported.ok(), await imported.text()).toBeTruthy(); const content = (await imported.json()).data.content;
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  try {
    await page.goto(`/h5p-studio?contentId=${encodeURIComponent(content.contentId)}&view=preview`); await skipTutorials(page);
    const frame = page.frameLocator('iframe[title^="Preview "]'); await page.locator('iframe[title^="Preview "]').scrollIntoViewIfNeeded();
    await assertPreviewPolicy(page, 'native', frame); await playDrag(page, frame, cases[0], false, stressPairs, true, library);
    const exported = await request.get(`${api}/h5p-editor/contents/${content.contentId}/download`); expect(exported.ok()).toBeTruthy();
    const restoredZip = new AdmZip(await exported.body()); verifyLibrary(restoredZip, 'native'); verifyParameters(JSON.parse(restoredZip.readAsText('content/content.json')), stressPairs, stressTask); expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/h5p-editor/contents/${content.contentId}`).catch(() => {}); }
});
