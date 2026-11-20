import { test, expect, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { decodeHTML } from 'entities';
import { api, skipTutorials } from './support/groundedGeneration';
import { multimediaChoiceOwnedFixture, multimediaChoicePlainBody } from './support/multimediaChoiceFixtures.mjs';
import { memoryFileSha } from './support/memoryGameFixtures.mjs';
import { playOwnedMultimediaChoice } from './support/multimediaChoicePlayback.mjs';
import { MultimediaChoiceOwnedTemplatePolicy } from '../routes/create/services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';

// Separate maintenance supplement. This creates a genuinely blank official
// form; it never imports/prefills a template or asks a model for parameters.
test('Multimedia Choice blank official form: keyboard authoring, three real image uploads, Save and reopen', async ({ page, request }) => {
  test.setTimeout(180000); page.setDefaultTimeout(20000);
  const pngs = multimediaChoiceOwnedFixture(), title = 'Synthetic blank Multimedia Choice keyboard QA';
  const question = 'Choose both teacher-defined image answers. Read 2 < 3 & literal "&amp;".';
  const feedback = 'Teacher blank-form feedback "preserved" & literal "&amp;".';
  const alternatives = pngs.options.map((_, index) => `Teacher uploaded image ${index + 1} "alternative" & literal "&amp;"`);
  const hovers = pngs.options.map((_, index) => `Teacher uploaded image ${index + 1} "hover" & literal "&amp;"`);
  const errors: string[] = [], errorDetails: any[] = [], componentSnapshots: any[] = [], uploads: any[] = [], sourceMutations: string[] = []; let contentId = '';
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const nodes: HTMLElement[] = [], events: any[] = [];
    const summarize = (node: any) => {
      const instance = node.editorInstance, selector = instance?.selector, frame = instance?.iframeWindow;
      return { index: nodes.indexOf(node), isConnected: node.isConnected, contentId: node.getAttribute('content-id'),
        editorInstanceExists: !!instance, selectorExists: !!selector, formExists: !!selector?.form,
        currentLibrary: selector?.currentLibrary, formLibrary: selector?.form?.library,
        iframeCount: node.querySelectorAll('.h5p-editor-iframe').length, iframeReadyState: frame?.document?.readyState,
        pendingRootAjax: (window as any).H5P?.jQuery?.active, pendingFrameAjax: frame?.H5P?.jQuery?.active };
    };
    const observe = (node: Node, phase: string) => {
      if (!(node instanceof Element)) return;
      const found = [...(node.matches('h5p-editor') ? [node] : []), ...node.querySelectorAll('h5p-editor')];
      for (const component of found) {
        if (!nodes.includes(component as HTMLElement)) nodes.push(component as HTMLElement);
        events.push({ phase, at: performance.now(), node: summarize(component) });
      }
    };
    (window as any).__mmcBlankComponentSnapshot = () => ({ observedAt: performance.now(), nodes: nodes.map(summarize), events: events.slice() });
    document.querySelectorAll('h5p-editor').forEach(node => observe(node, 'initial'));
    new MutationObserver(records => records.forEach(record => {
      record.addedNodes.forEach(node => observe(node, 'added'));
      record.removedNodes.forEach(node => observe(node, 'removed'));
    })).observe(document, { childList: true, subtree: true });
  });
  const captureComponents = async (phase: string) => {
    const observed = await page.evaluate(() => (window as any).__mmcBlankComponentSnapshot?.()).catch(() => null);
    const result = { phase, observed }; componentSnapshots.push(result); return result;
  };
  page.on('pageerror', error => {
    errors.push(error.message); errorDetails.push({ name: error.name, message: error.message, stack: error.stack });
    void captureComponents('pageerror');
  });
  page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('request', outgoing => { if (/\/h5p-editor\/contents\/import$|\/media-templates\/pin$|\/authoring\/sessions$/.test(new URL(outgoing.url()).pathname)) sourceMutations.push(new URL(outgoing.url()).pathname); });
  page.on('response', incoming => { const url = new URL(incoming.url());
    if (incoming.request().method() === 'POST' && /\/h5p-editor\/runtime\/ajax$/.test(url.pathname) && url.searchParams.get('action') === 'files')
      uploads.push({ pathname: url.pathname, action: 'files', status: incoming.status() });
  });
  const keyboard = async (input: Locator, text: string) => {
    await input.click(); await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await input.pressSequentially(text); await input.press('Tab');
  };
  try {
    await page.goto('/h5p-studio'); await skipTutorials(page);
    await page.getByRole('button', { name: 'More Studio actions', exact: true }).click();
    await page.getByRole('button', { name: 'New blank activity', exact: true }).click();
    const editor = page.frameLocator('.h5p-editor-iframe');
    const search = editor.getByRole('textbox', { name: 'Search for content type to create', exact: true });
    await search.click(); await search.pressSequentially('Multimedia Choice');
    const card = editor.locator('#h5p-multimediachoice'); await card.waitFor({ state: 'visible' }); await card.click();
    const field = editor.locator('.field-name-question');
    const use = editor.getByRole('button', { name: 'Use', exact: true });
    await expect.poll(async () => await field.isVisible() || await use.isVisible()).toBe(true);
    if (await use.isVisible()) await use.click();
    await expect(field).toBeVisible({ timeout: 30000 });
    const initialBody = field.locator('[contenteditable="true"]').first();
    expect(multimediaChoicePlainBody(await initialBody.innerHTML())).toBe('');
    // The installed SemanticStructure list wrapper has .field.list and its
    // real label, unlike Text fields; it has no field-name-options class.
    const options = editor.locator('.field.list').filter({ hasText: 'Available options' });
    await expect(options).toHaveCount(1); await expect(options).toBeVisible();
    const rows = options.locator('ul.h5p-ul').first().locator(':scope > li.h5p-li');
    await expect(rows).toHaveCount(2); expect(await rows.locator('.field-name-file img').count()).toBe(0);
    expect(sourceMutations).toEqual([]);
    await editor.locator('body').evaluate(() => {
      (window as any).__mmcBlankTrustedKeys = [];
      document.addEventListener('keydown', event => (window as any).__mmcBlankTrustedKeys.push({
        key: event.key, trusted: event.isTrusted, field: (event.target as HTMLElement).closest('.field')?.className }), true);
    });
    await test.info().attach('multimedia-choice-genuine-blank-initial-state', { body: Buffer.from(JSON.stringify({
      originalQuestionEmpty: true, originalOptions: 2, uploadedImagesInitially: 0,
      importedOrPrefilledOrModelGenerated: false, sourceMutations })), contentType: 'application/json' });
    await keyboard(editor.locator('input[id^="field-extratitle"]').first(), title);
    await initialBody.click(); const editable = field.locator('.ck-editor__editable[contenteditable="true"]');
    await expect(editable).toBeVisible(); await editable.pressSequentially(question); await editable.press('Tab');
    await options.getByRole('button', { name: /^Add option$/i }).click(); await expect(rows).toHaveCount(3);
    for (let index = 0; index < 3; index++) {
      const row = rows.nth(index), choose = row.getByRole('combobox', { name: /^Media\*?$/ });
      await expect(choose).toHaveCount(1);
      await choose.selectOption('H5P.Image 1.1');
      const addImage = row.locator('.field-name-file .file a.add'); await addImage.waitFor({ state: 'visible' });
      const selected = page.waitForEvent('filechooser'); await addImage.click();
      const imageBytes = pngs.images.get(pngs.options[index].path); expect(Buffer.isBuffer(imageBytes)).toBe(true);
      await (await selected).setFiles({ name: `synthetic-blank-image-${index + 1}.png`, mimeType: 'image/png', buffer: imageBytes });
      const image = row.locator('.field-name-file img').first(); await expect(image).toBeVisible();
      await image.evaluate(image => (image as HTMLImageElement).decode());
      await keyboard(row.getByRole('textbox', { name: /^Alternative text\*?$/ }), alternatives[index]);
      await keyboard(row.getByRole('textbox', { name: 'Hover text', exact: true }), hovers[index]);
      await row.getByRole('checkbox', { name: 'Correct', exact: true }).setChecked(index !== 1);
    }
    await keyboard(editor.getByPlaceholder('Fill in the feedback', { exact: true }), feedback);
    const trustedKeys = await editor.locator('body').evaluate(() => (window as any).__mmcBlankTrustedKeys || []);
    expect(trustedKeys.filter((event: any) => event.trusted && event.key.length === 1).length).toBeGreaterThan(30);
    expect(trustedKeys.some((event: any) => event.trusted && /field-name-question/.test(event.field || ''))).toBe(true);
    expect(trustedKeys.some((event: any) => event.trusted && /field-name-alt/.test(event.field || ''))).toBe(true);
    await test.info().attach('multimedia-choice-blank-before-save-components', { body: Buffer.from(JSON.stringify(await captureComponents('beforeSave'), null, 2)), contentType: 'application/json' });
    const saved = page.waitForResponse(response => response.url().endsWith('/h5p-editor/contents') && response.request().method() === 'POST');
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
    const response = await saved; expect(response.ok(), await response.text()).toBeTruthy();
    const submitted = response.request().postDataJSON(); expect(submitted.library).toBe('H5P.MultiMediaChoice 0.3');
    contentId = String((await response.json()).data.contentId); expect(contentId).not.toBe('undefined');
    expect(multimediaChoicePlainBody(submitted.params.params.question)).toBe(question);
    expect(submitted.params.params.options.map((option: any) => option.correct)).toEqual([true, false, true]);
    expect(sourceMutations).toEqual([]); expect(uploads).toHaveLength(3); uploads.forEach(upload => expect(upload.status).toBe(200));
    const archive = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(archive.ok()).toBeTruthy(); const bytes = await archive.body();
    await test.info().attach('multimedia-choice-blank-native.h5p', { body: bytes, contentType: 'application/zip' });
    const zip = new AdmZip(bytes), h5p = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
    expect(h5p.mainLibrary).toBe('H5P.MultiMediaChoice'); expect(h5p.title).toBe(title);
    expect(JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json'))).toMatchObject({ majorVersion: 0, minorVersion: 3, patchVersion: 44 });
    expect(memoryFileSha(zip.readFile('H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js'))).toBe('c51b3ab53820a35b470131935caeaac6feade3a15a87639534cd346e3f6cceaf');
    expect(multimediaChoicePlainBody(params.question)).toBe(question); expect(params.media?.type).toBeUndefined();
    expect(params.options.map((option: any) => option.correct)).toEqual([true, false, true]);
    // Inspect the exact native Save result without normalizing, deleting or
    // pinning any field; blank official authoring must produce an eligible source.
    MultimediaChoiceOwnedTemplatePolicy.validateSource({ library: 'H5P.MultiMediaChoice 0.3', parameters: params, metadata: h5p }, getStudioCatalog().libraries);
    expect(new Set(params.options.map((option: any) => option.media.subContentId)).size).toBe(3);
    const images = new Map<string, Buffer>(), uploadedProof: any[] = [];
    params.options.forEach((option: any, index: number) => {
      expect(option.media.library).toBe('H5P.Image 1.1');
      expect(option.media.subContentId).toMatch(/^[a-f\d-]{36}$/i);
      expect(decodeHTML(option.media.params.alt)).toBe(alternatives[index]); expect(decodeHTML(option.media.params.title)).toBe(hovers[index]);
      const path = option.media.params.file.path, file = zip.readFile(`content/${path}`);
      expect(memoryFileSha(file)).toBe(pngs.media[index].sha256); images.set(path, file);
      uploadedProof.push({ index, childId: option.media.subContentId, sha256: memoryFileSha(file), metadata: option.media.metadata, fileCopyright: option.media.params.file.copyright });
    });
    expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort())
      .toEqual(['content/content.json', ...[...images.keys()].map(path => `content/${path}`)].sort());
    await page.reload(); await expect(editor.locator('.field-name-question [contenteditable="true"]').first()).toBeVisible({ timeout: 30000 });
    expect(multimediaChoicePlainBody(await editor.locator('.field-name-question [contenteditable="true"]').first().innerHTML())).toBe(question);
    await expect(editor.locator('input[id^="field-extratitle"]').first()).toHaveValue(title);
    for (let index = 0; index < 3; index++) {
      await expect(rows.nth(index).getByRole('textbox', { name: /^Alternative text\*?$/ })).toHaveValue(alternatives[index]);
      await expect(rows.nth(index).getByRole('textbox', { name: 'Hover text', exact: true })).toHaveValue(hovers[index]);
      const correct = rows.nth(index).getByRole('checkbox', { name: 'Correct', exact: true });
      if (index === 1) await expect(correct).not.toBeChecked(); else await expect(correct).toBeChecked();
    }
    const playbackFixture = { ...pngs, params, images, metadata: h5p, title, header: false, mode: params.behaviour.questionType,
      retry: params.behaviour.enableRetry, singlePoint: params.behaviour.singlePoint, maxScore: 2, readingText: question,
      options: params.options.map((option: any, index: number) => ({ index, correct: option.correct, childId: option.media.subContentId,
        path: option.media.params.file.path, sha256: uploadedProof[index].sha256, alt: alternatives[index], title: hovers[index] })) };
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
    const frameLocator = page.frameLocator('iframe[title^="Preview "]'); await frameLocator.locator('.h5p-multi-media-choice').waitFor({ state: 'visible' });
    const handle = await frameLocator.locator('body').elementHandle(), frame = await handle!.ownerFrame();
    const played = await playOwnedMultimediaChoice(page, frame!, playbackFixture, { requireRootIdentity: false });
    const reopened = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(reopened.ok()).toBeTruthy();
    const reopenedZip = new AdmZip(await reopened.body()); expect(JSON.parse(reopenedZip.readAsText('content/content.json'))).toEqual(params);
    expect(JSON.parse(reopenedZip.readAsText('h5p.json'))).toEqual(h5p);
    expect(errors).toEqual([]);
    await test.info().attach('multimedia-choice-blank-keyboard-save-reopen', { body: Buffer.from(JSON.stringify({ contentId, title, question,
      initialBlank: true, prefilledOrImported: false, actualNativeFileUploads: uploads, trustedKeys, actualNativeCorrectFlags: [true, false, true],
      originalSubmittedParams: submitted, fullSavedParams: params, savedMetadata: h5p, uploadedProof, played,
      mediaMetadataQualification: 'Retains actual editor-authored/default metadata and licensing; no fixture metadata was injected.',
      actualProviderCalls: 0, fullAuthenticatedCreateFlow: true, exactNativeSavePassedOwnedSourcePolicy: true }, null, 2)), contentType: 'application/json' });
  } finally {
    await test.info().attach('multimedia-choice-blank-editor-diagnostics', { body: Buffer.from(JSON.stringify({ errors, errorDetails, componentSnapshots, uploads, sourceMutations, contentId }, null, 2)), contentType: 'application/json' });
    if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
  }
});
