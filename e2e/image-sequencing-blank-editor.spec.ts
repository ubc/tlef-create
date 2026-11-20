import { test, expect, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { decodeHTML } from 'entities';
import { readFile } from 'node:fs/promises';
import { api, skipTutorials } from './support/groundedGeneration';
import { imageSequencingOwnedFixture, imageSequencingSha } from './support/imageSequencingFixtures.mjs';
import { playOwnedImageSequencing } from './support/imageSequencingPlayback.mjs';
import { verifyImageSequencingArchive } from './support/imageSequencingAssertions';
import { ImageSequencingOwnedTemplatePolicy } from '../routes/create/services/ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';

// Genuine empty official form, native uploads and trusted keyboard authoring.
// No import, model, seed, native parameter setter, or synthetic Save is used.
test('Image Sequencing blank official form: three PNGs, optional audio, keyboard task/captions, Save and reopen', async ({ page, request }) => {
  test.setTimeout(210000); page.setDefaultTimeout(20000);
  const teacher = imageSequencingOwnedFixture(), title = 'Synthetic blank Image Sequencing keyboard QA';
  const tail = ' Preserve source order & read 2 < 3 and 3 > 2 with "quotes" and literal "&amp;".';
  const task = 'Arrange the teacher images using the original ordering target. '.padEnd(2000 - tail.length, 'x') + tail;
  const captions = [0, 1, 2].map(index => `Teacher step ${index + 1} "caption" & literal "&amp;" 中文`);
  const alternate = 'Use Space to select a teacher image and arrows to follow the original source order.';
  const errors: any[] = [], uploads: any[] = [], forbiddenMutations: string[] = []; let contentId = '';
  page.on('pageerror', error => errors.push({ message: error.message, stack: error.stack }));
  page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push({ console: message.text() }); });
  page.on('request', outgoing => { if (/\/h5p-editor\/contents\/import$|\/media-templates\/pin$|\/authoring\/sessions$/.test(new URL(outgoing.url()).pathname)) forbiddenMutations.push(new URL(outgoing.url()).pathname); });
  page.on('response', incoming => { const url = new URL(incoming.url());
    if (incoming.request().method() === 'POST' && /\/h5p-editor\/runtime\/ajax$/.test(url.pathname) && url.searchParams.get('action') === 'files')
      uploads.push({ pathname: url.pathname, status: incoming.status() });
  });
  const keyboard = async (input: Locator, text: string) => {
    await input.click(); await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await input.pressSequentially(text); await input.press('Tab');
  };
  try {
    const isolation = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
    expect(isolation.runId).toMatch(/^[a-f\d]{8}$/); expect(isolation.collectionName).toBe(`create-e2e-materials-${isolation.runId}`);
    await test.info().attach('image-sequencing-blank-allocation-receipt', { body: Buffer.from(JSON.stringify(isolation, null, 2)), contentType: 'application/json' });
    await page.goto('/h5p-studio'); await skipTutorials(page);
    await page.getByRole('button', { name: 'More Studio actions', exact: true }).click();
    await page.getByRole('button', { name: 'New blank activity', exact: true }).click();
    const editor = page.frameLocator('.h5p-editor-iframe');
    const search = editor.getByRole('textbox', { name: 'Search for content type to create', exact: true });
    await search.click(); await search.pressSequentially('Image Sequencing');
    const nativeCard = editor.locator('#h5p-imagesequencing'); await nativeCard.waitFor({ state: 'visible' }); await nativeCard.click();
    const taskInput = editor.locator('.field-name-taskDescription input.h5peditor-text');
    const use = editor.getByRole('button', { name: 'Use', exact: true });
    await expect.poll(async () => await taskInput.isVisible() || await use.isVisible()).toBe(true);
    if (await use.isVisible()) await use.click(); await expect(taskInput).toBeVisible({ timeout: 30000 });
    await expect(taskInput).toHaveValue('Drag to arrange the images in the correct sequence');
    await expect(taskInput).toHaveAttribute('maxlength', '2000');
    const forms = editor.locator('.h5p-vtab-forms > .h5p-vtab-form'), tabs = editor.locator('.h5p-vtabs .h5p-vtab-li');
    await expect(forms).toHaveCount(3); expect(await forms.locator('.field-name-image img').count()).toBe(0);
    expect(await forms.locator('.field-name-audio ul.file > li').count()).toBe(0); expect(forbiddenMutations).toEqual([]);
    await editor.locator('body').evaluate(() => {
      (window as any).__sequenceBlankKeys = [];
      document.addEventListener('keydown', event => (window as any).__sequenceBlankKeys.push({ key: event.key,
        trusted: event.isTrusted, field: (event.target as HTMLElement).closest('.field')?.className }), true);
    });
    await test.info().attach('image-sequencing-genuine-blank-initial', { body: Buffer.from(JSON.stringify({
      initialImages: 3, initialUploadedFiles: 0, originalNativeTaskDefault: await taskInput.inputValue(),
      blankNotImportedOrModelPrefilled: true, forbiddenMutations })), contentType: 'application/json' });
    await keyboard(editor.locator('input[id^="field-extratitle"]').first(), title);
    await keyboard(taskInput, task); await keyboard(editor.locator('.field-name-altTaskDescription input.h5peditor-text'), alternate);
    for (let index = 0; index < 3; index++) {
      await tabs.nth(index).locator('.h5p-vtab-a').click(); const row = forms.nth(index); await expect(row).toBeVisible();
      const imageField = row.locator('.field-name-image');
      const choose = page.waitForEvent('filechooser'); await imageField.locator('.file a.add').click();
      const expected = teacher.params.sequenceImages[index].image, bytes = teacher.files.get(expected.path); expect(Buffer.isBuffer(bytes)).toBe(true);
      await (await choose).setFiles({ name: `blank-teacher-step-${index + 1}.png`, mimeType: 'image/png', buffer: bytes });
      const image = imageField.locator('img').first(); await expect(image).toBeVisible(); await image.evaluate(node => (node as HTMLImageElement).decode());
      await keyboard(row.locator('.field-name-imageDescription input.h5peditor-text'), captions[index]);
      if (index === 0) {
        const audio = row.locator('.field-name-audio'); await audio.locator(':scope > .h5p-add-file').click();
        const dialog = audio.locator('.h5p-add-dialog.h5p-open'); await expect(dialog).toBeVisible();
        const chooseAudio = page.waitForEvent('filechooser'); await dialog.locator('.h5p-file-drop-upload').click();
        const original = teacher.params.sequenceImages[0].audio[0];
        await (await chooseAudio).setFiles({ name: 'blank-teacher-optional-audio.wav', mimeType: 'audio/wav', buffer: teacher.files.get(original.path) });
        await expect(audio.locator(':scope > ul.file > li')).toHaveCount(1);
      }
    }
    const trusted = await editor.locator('body').evaluate(() => (window as any).__sequenceBlankKeys);
    expect(trusted.filter((event: any) => event.trusted && event.key.length === 1).length).toBeGreaterThan(1800);
    expect(trusted.some((event: any) => event.trusted && /field-name-imageDescription/.test(event.field || ''))).toBe(true);
    await expect(taskInput).toHaveValue(task); expect(task).toHaveLength(2000);
    const saving = page.waitForResponse(response => response.url().endsWith('/h5p-editor/contents') && response.request().method() === 'POST');
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
    const response = await saving, submitted = response.request().postDataJSON();
    await test.info().attach('image-sequencing-blank-actual-Save-request', { body: Buffer.from(JSON.stringify({ status: response.status(), submitted }, null, 2)), contentType: 'application/json' });
    expect(response.ok(), await response.text()).toBeTruthy(); contentId = String((await response.json()).data.contentId);
    expect(submitted.library).toBe('H5P.ImageSequencing 1.1'); expect(decodeHTML(submitted.params.params.taskDescription)).toBe(task);
    expect(forbiddenMutations).toEqual([]); expect(uploads).toHaveLength(4); uploads.forEach(upload => expect(upload.status).toBe(200));
    const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy(); const bytes = await downloaded.body();
    await test.info().attach('image-sequencing-blank-actual-native.h5p', { body: bytes, contentType: 'application/zip' });
    const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
    expect(metadata.title).toBe(title); expect(metadata.extraTitle).toBe(title); expect(decodeHTML(params.taskDescription)).toBe(task);
    expect(decodeHTML(params.altTaskDescription)).toBe(alternate); expect(params.sequenceImages).toHaveLength(3);
    const files = new Map<string, Buffer>(), media: any[] = [];
    for (const [index, item] of params.sequenceImages.entries()) {
      expect(decodeHTML(item.imageDescription)).toBe(captions[index]);
      const original = teacher.params.sequenceImages[index].image;
      const image = zip.readFile(`content/${item.image.path}`); expect(image).toEqual(teacher.files.get(original.path));
      files.set(item.image.path, image); media.push({ filename: item.image.path, sha256: imageSequencingSha(image) });
      if (index === 0) {
        expect(item.audio).toHaveLength(1); const audio = zip.readFile(`content/${item.audio[0].path}`);
        expect(audio).toEqual(teacher.files.get(teacher.params.sequenceImages[0].audio[0].path));
        files.set(item.audio[0].path, audio); media.push({ filename: item.audio[0].path, sha256: imageSequencingSha(audio) });
      } else expect(item.audio === undefined || Array.isArray(item.audio) && item.audio.length === 0).toBe(true);
    }
    ImageSequencingOwnedTemplatePolicy.validateSource({ library: 'H5P.ImageSequencing 1.1', parameters: params, metadata }, getStudioCatalog().libraries);
    const fixture = { ...teacher, params, metadata, files, images: files, media, readingText: task,
      cards: params.sequenceImages.map((item: any, index: number) => ({ sourceIndex: index, imagePath: item.image.path,
        width: item.image.width, height: item.image.height, imageSHA: imageSequencingSha(files.get(item.image.path)),
        nativeDescription: item.imageDescription, captionText: decodeHTML(item.imageDescription) })) };
    await verifyImageSequencingArchive(bytes, [fixture]);
    await page.reload(); await expect(taskInput).toHaveValue(task, { timeout: 30000 });
    await expect(editor.locator('input[id^="field-extratitle"]').first()).toHaveValue(title);
    for (let index = 0; index < 3; index++) { await tabs.nth(index).locator('.h5p-vtab-a').click(); await expect(forms.nth(index).locator('.field-name-imageDescription input.h5peditor-text')).toHaveValue(captions[index]); }
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
    const locator = page.frameLocator('iframe[title^="Preview "]'); await locator.locator('.h5p-image-sequencing').waitFor({ state: 'visible' });
    const body = await locator.locator('body').elementHandle(), frame = await body!.ownerFrame();
    const proof = await playOwnedImageSequencing(page, frame!, fixture, { requireRootIdentity: false });
    const again = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(again.ok()).toBeTruthy(); await verifyImageSequencingArchive(await again.body(), [fixture]);
    expect(errors).toEqual([]);
    await test.info().attach('image-sequencing-blank-keyboard-Save-reopen-proof', { body: Buffer.from(JSON.stringify({
      contentId, initialBlank: true, importedOrPrefilled: false, taskVisibleLength: task.length, uploads, trusted, submitted,
      params, metadata, media, proof, actualSourcePolicyAccepted: true, audioBytesPreserved: true,
      audioListeningAlignmentCertified: false, modelCalls: 0 }, null, 2)), contentType: 'application/json' });
  } finally {
    await test.info().attach('image-sequencing-blank-diagnostic', { body: Buffer.from(JSON.stringify({ contentId, errors, uploads, forbiddenMutations }, null, 2)), contentType: 'application/json' });
    if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
  }
});
