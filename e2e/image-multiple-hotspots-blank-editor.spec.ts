import { test, expect, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { decodeHTML } from 'entities';
import { readFile } from 'node:fs/promises';
import { api, skipTutorials } from './support/groundedGeneration';
import { imageMultipleHotspotNativeFixture } from './support/imageMultipleHotspotNativeFixtures.mjs';
import { imageMultipleHotspotQuestionSha } from './support/imageMultipleHotspotQuestionFixtures.mjs';
import { playOwnedImageMultipleHotspotQuestion } from './support/imageMultipleHotspotAcceptance.mjs';
import { verifyImageMultipleHotspotQuestionArchive } from './support/imageMultipleHotspotQuestionAssertions';
import { ImageMultipleHotspotQuestionOwnedTemplatePolicy } from '../routes/create/services/ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';

// Start from the actual Hub empty form. The PNG is teacher-authored synthetic
// media only: no content import, seeded params, region setter or synthetic Save.
test('Find Multiple Hotspots blank official editor: native image upload, drawn circle/rectangles, feedback, Save and reopen', async ({ page, request }) => {
  test.setTimeout(240000); page.setDefaultTimeout(20000);
  const teacherImage = imageMultipleHotspotNativeFixture();
  const imageBytes = teacherImage.files.get(teacherImage.params.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path)!;
  const title = 'Synthetic blank multiple hotspot teacher activity';
  const questionTitle = 'Teacher region exercise "statistics" & literal "&amp;" 中文';
  const tail = ' Keep the same teacher regions & compare 2 < 3 with "quotes" and literal "&amp;".';
  const task = 'Select the two teacher-defined correct regions in this diagram. '.padEnd(2000 - tail.length, 'x') + tail;
  const name = 'teacher targets "objects" & literal "&amp;" 中文';
  const none = 'Teacher empty area "feedback" & literal "&amp;" 中文';
  const already = 'Teacher already found "feedback" & literal "&amp;" 中文';
  const definitions = [
    { figure: 'rectangle', correct: false, x: 70, y: 70, feedback: 'Teacher incorrect region "feedback" & literal "&amp;" 中文' },
    { figure: 'circle', correct: true, x: 20, y: 35, feedback: 'Teacher first correct region "feedback" & literal "&amp;" 中文' },
    { figure: 'rectangle', correct: true, x: 50, y: 35, feedback: 'Teacher second correct region "feedback" & literal "&amp;" 中文' }
  ];
  const errors: any[] = [], uploads: any[] = [], forbiddenMutations: string[] = [], drawing: any[] = [];
  let contentId = '';
  page.on('pageerror', error => errors.push({ message: error.message, stack: error.stack }));
  page.on('console', message => {
    if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push({ console: message.text() });
  });
  page.on('request', outgoing => {
    if (/\/h5p-editor\/contents\/import$|\/media-templates\/pin$|\/authoring\/sessions$/.test(new URL(outgoing.url()).pathname))
      forbiddenMutations.push(new URL(outgoing.url()).pathname);
  });
  page.on('response', incoming => {
    const url = new URL(incoming.url());
    if (incoming.request().method() === 'POST' && /\/h5p-editor\/runtime\/ajax$/.test(url.pathname) && url.searchParams.get('action') === 'files')
      uploads.push({ pathname: url.pathname, status: incoming.status() });
  });
  const keyboard = async (input: Locator, value: string) => {
    await input.click(); await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await input.pressSequentially(value); await input.press('Tab');
  };
  try {
    const isolation = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
    expect(isolation.runId).toMatch(/^[a-f\d]{8}$/);
    expect(isolation.collectionName).toBe(`create-e2e-materials-${isolation.runId}`);
    await test.info().attach('multiple-hotspots-blank-allocation', { body: Buffer.from(JSON.stringify(isolation, null, 2)), contentType: 'application/json' });
    await page.goto('/h5p-studio'); await skipTutorials(page);
    await page.getByRole('button', { name: 'More Studio actions', exact: true }).click();
    await page.getByRole('button', { name: 'New blank activity', exact: true }).click();
    const editor = page.frameLocator('.h5p-editor-iframe');
    const search = editor.getByRole('textbox', { name: 'Search for content type to create', exact: true });
    await search.click(); await search.pressSequentially('Find Multiple Hotspots');
    await editor.locator('#h5p-imagemultiplehotspotquestion').click();
    const questionTitleInput = editor.locator('.field-name-questionTitle input.h5peditor-text');
    const use = editor.getByRole('button', { name: 'Use', exact: true });
    await expect.poll(async () => await questionTitleInput.isVisible() || await use.isVisible()).toBe(true);
    if (await use.isVisible()) await use.click();
    await expect(questionTitleInput).toBeVisible({ timeout: 30000 });
    const nativeTitle = editor.locator('input[id^="field-extratitle"]').first();
    const backgroundField = editor.locator('.field-name-backgroundImage');
    await expect(backgroundField.locator('img')).toHaveCount(0);
    await expect(editor.locator('.h5p-hotspot-wrapper')).toHaveCount(0);
    expect(forbiddenMutations).toEqual([]);
    await editor.locator('body').evaluate(() => {
      (window as any).__multipleBlankInput = [];
      for (const type of ['keydown', 'mousedown', 'mouseup']) document.addEventListener(type, event => {
        (window as any).__multipleBlankInput.push({ type, key: (event as KeyboardEvent).key, trusted: event.isTrusted,
          tag: (event.target as HTMLElement).tagName, field: (event.target as HTMLElement).closest('.field')?.className,
          className: typeof (event.target as HTMLElement).className === 'string' ? (event.target as HTMLElement).className : '' });
      }, true);
    });
    await keyboard(nativeTitle, title); await keyboard(questionTitleInput, questionTitle);
    const chooser = page.waitForEvent('filechooser'); await backgroundField.locator('.file a.add').click();
    await (await chooser).setFiles({ name: 'blank-teacher-diagram.png', mimeType: 'image/png', buffer: imageBytes });
    const uploaded = backgroundField.locator('img').first(); await expect(uploaded).toBeVisible();
    await uploaded.evaluate(image => (image as HTMLImageElement).decode());
    await editor.locator('a.h5peditor-tab-hotspotsettings').click();
    const taskInput = editor.locator('.task-description .field-name-taskDescription input.h5peditor-text');
    await expect(taskInput).toBeVisible(); await expect(taskInput).toHaveAttribute('maxlength', '2000');
    await expect(editor.locator('.h5p-hotspot-wrapper')).toHaveCount(0);
    await keyboard(taskInput, task); await keyboard(editor.locator('.hotspot-name input.h5peditor-text'), name);
    await keyboard(editor.locator('.number-hotspots input.h5peditor-text'), '2');
    await keyboard(editor.locator('.none-selected-feedback input.h5peditor-text'), none);
    await keyboard(editor.locator('.already-selected-feedback input.h5peditor-text'), already);
    const canvas = editor.locator('.image-hotspot-gui');
    await expect(canvas).toBeVisible();
    // Genuine toolbar mousedown -> native DragNBar move -> native release. The
    // editor itself creates and persists all shapes and numeric coordinates.
    for (const [index, definition] of definitions.entries()) {
      const button = editor.locator(`a.h5p-dragnbar-${definition.figure}-button`);
      await button.scrollIntoViewIfNeeded(); const start = await button.boundingBox(), area = await canvas.boundingBox();
      expect(start?.width).toBeGreaterThan(0); expect(area?.width).toBeGreaterThan(200); expect(area?.height).toBeGreaterThan(150);
      const point = { x: area!.x + area!.width * definition.x / 100, y: area!.y + area!.height * definition.y / 100 };
      await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
      await page.mouse.down(); await page.mouse.move(point.x, point.y, { steps: 12 }); await page.mouse.up();
      const dialog = editor.locator('.h5peditor-fluid-dialog').filter({ has: editor.locator('.field-name-feedbackText') });
      await expect(dialog).toBeVisible();
      const correct = dialog.locator('.field-name-correct input[type="checkbox"]');
      await expect(correct).not.toBeChecked();
      if (definition.correct) { await correct.focus(); await correct.press('Space'); }
      await expect(correct).toBeChecked({ checked: definition.correct });
      await keyboard(dialog.locator('.field-name-feedbackText input.h5peditor-text'), definition.feedback);
      await dialog.locator('.h5peditor-done').click(); await expect(dialog).toBeHidden();
      await expect(editor.locator('.h5p-hotspot-wrapper')).toHaveCount(index + 1);
      const actualBox = await editor.locator('.h5p-hotspot-wrapper').nth(index).boundingBox();
      expect(actualBox?.width).toBeGreaterThan(10); expect(actualBox?.height).toBeGreaterThan(10);
      drawing.push({ index, figure: definition.figure, correct: definition.correct, toolbar: start, canvas: area, physicalDrop: point, observedNativeBox: actualBox });
    }
    await expect(taskInput).toHaveValue(task); expect(task).toHaveLength(2000);
    const authoredTrace = await editor.locator('body').evaluate(() => (window as any).__multipleBlankInput);
    expect(authoredTrace.filter((event: any) => event.trusted && event.type === 'keydown' && event.key?.length === 1).length).toBeGreaterThan(1900);
    expect(authoredTrace.filter((event: any) => event.trusted && event.type === 'mousedown').length).toBeGreaterThanOrEqual(6);
    expect(authoredTrace.some((event: any) => event.trusted && event.type === 'keydown' && event.key === ' ' && /field-name-correct/.test(event.field || ''))).toBe(true);
    const save = page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeEnabled();
    const saving = page.waitForResponse(response => response.url().endsWith('/h5p-editor/contents') && response.request().method() === 'POST');
    await save.click(); const response = await saving, submitted = response.request().postDataJSON();
    await test.info().attach('multiple-hotspots-blank-actual-Save', { body: Buffer.from(JSON.stringify({ status: response.status(), submitted, drawing, authoredTrace }, null, 2)), contentType: 'application/json' });
    expect(response.ok(), await response.text()).toBeTruthy(); contentId = String((await response.json()).data.contentId);
    expect(submitted.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0');
    expect(forbiddenMutations).toEqual([]); expect(uploads).toHaveLength(1); expect(uploads[0].status).toBe(200);
    const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy();
    const bytes = await downloaded.body(); await test.info().attach('multiple-hotspots-blank-native.h5p', { body: bytes, contentType: 'application/zip' });
    const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
    const background = params.imageMultipleHotspotQuestion.backgroundImageSettings, settings = params.imageMultipleHotspotQuestion.hotspotSettings;
    expect(metadata.title).toBe(title); expect(metadata.extraTitle).toBe(title);
    expect(decodeHTML(background.questionTitle)).toBe(questionTitle); expect(decodeHTML(settings.taskDescription)).toBe(task);
    expect(decodeHTML(settings.hotspotName)).toBe(name); expect(decodeHTML(settings.noneSelectedFeedback)).toBe(none);
    expect(decodeHTML(settings.alreadySelectedFeedback)).toBe(already); expect(settings.numberHotspots).toBe(2);
    expect(settings.hotspot).toHaveLength(3);
    settings.hotspot.forEach((region: any, index: number) => {
      expect(region.userSettings.correct).toBe(definitions[index].correct);
      expect(decodeHTML(region.userSettings.feedbackText)).toBe(definitions[index].feedback);
      expect(region.computedSettings.figure).toBe(definitions[index].figure);
      for (const key of ['x', 'y', 'width', 'height']) expect(Number.isFinite(region.computedSettings[key])).toBe(true);
      expect(region.computedSettings.width).toBeGreaterThan(0); expect(region.computedSettings.height).toBeGreaterThan(0);
    });
    const backgroundBytes = zip.readFile(`content/${background.backgroundImage.path}`); expect(backgroundBytes).toEqual(imageBytes);
    const files = new Map([[background.backgroundImage.path, backgroundBytes]]), media = [{ filename: background.backgroundImage.path, sha256: imageMultipleHotspotQuestionSha(backgroundBytes) }];
    ImageMultipleHotspotQuestionOwnedTemplatePolicy.validateSource({ library: 'H5P.ImageMultipleHotspotQuestion 1.0', parameters: params, metadata }, getStudioCatalog().libraries);
    // The first real saved document is the oracle for editor-authored/default
    // licenses/metadata. Imported teacher metadata is never injected into blank.
    const fixture = { library: 'H5P.ImageMultipleHotspotQuestion 1.0', params, metadata, files, media };
    await verifyImageMultipleHotspotQuestionArchive(bytes, [fixture]);
    await page.reload(); await expect(nativeTitle).toHaveValue(title, { timeout: 30000 });
    await expect(questionTitleInput).toHaveValue(questionTitle); await editor.locator('a.h5peditor-tab-hotspotsettings').click();
    await expect(taskInput).toHaveValue(task); await expect(editor.locator('.h5p-hotspot-wrapper')).toHaveCount(3);
    for (const [index, definition] of definitions.entries()) {
      await editor.locator('.h5p-hotspot-wrapper').nth(index).dblclick();
      const dialog = editor.locator('.h5peditor-fluid-dialog').filter({ has: editor.locator('.field-name-feedbackText') });
      await expect(dialog).toBeVisible(); await expect(dialog.locator('.field-name-correct input')).toBeChecked({ checked: definition.correct });
      await expect(dialog.locator('.field-name-feedbackText input')).toHaveValue(definition.feedback);
      await dialog.locator('.h5peditor-done').click();
    }
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
    const preview = page.frameLocator('iframe[title^="Preview "]'); await preview.locator('.image-hotspot-question:has(> .image-wrapper)').waitFor({ state: 'visible' });
    const handle = await preview.locator('body').elementHandle(), frame = await handle!.ownerFrame();
    const proof = await playOwnedImageMultipleHotspotQuestion(page, frame!, fixture, { requireRootIdentity: false });
    const again = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(again.ok()).toBeTruthy();
    await verifyImageMultipleHotspotQuestionArchive(await again.body(), [fixture]);
    expect(errors).toEqual([]);
    await test.info().attach('multiple-hotspots-blank-keyboard-drawing-Save-reopen-proof', { body: Buffer.from(JSON.stringify({
      contentId, initiallyEmptyNativeForm: true, importedOrSeededRegions: false, forbiddenMutations, taskVisibleLength: task.length,
      uploads, drawing, authoredTrace, submitted, params, metadata, media, proof, actualSavedSourcePolicyAccepted: true,
      licensing: 'Actual editor-authored/default metadata retained exactly; no fixture metadata was injected.',
      visualKeyCertifiedByAI: false, keyboardHotspotAnsweringClaimed: false, modelCalls: 0 }, null, 2)), contentType: 'application/json' });
  } finally {
    await test.info().attach('multiple-hotspots-blank-diagnostic', { body: Buffer.from(JSON.stringify({ contentId, errors, uploads, drawing, forbiddenMutations }, null, 2)), contentType: 'application/json' });
    if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
  }
});
