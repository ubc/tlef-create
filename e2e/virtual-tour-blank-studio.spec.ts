import { test, expect, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile as read } from 'node:fs/promises';
import path from 'node:path';
import { api, skipTutorials } from './support/groundedGeneration';
import { virtualTourPlainText } from '../routes/create/services/virtualTourActivityContracts.js';
import { VirtualTourOwnedTemplatePolicy } from '../routes/create/services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { readStudioLibraries } from '../routes/create/services/h5pStudioCatalog.js';
import { assertVirtualTourCSSAssetClosure } from '../scripts/h5p-virtual-tour-css-assets.mjs';

// Genuine CREATE Hub authoring. Only PNG bytes are reused from the synthetic
// native fixture; there is no imported package, seeded native state or AI call.
test('Virtual Tour blank CREATE Studio: upload two scenes, author scene and popup reading, Save, reopen and play', async ({ page, request }) => {
  test.setTimeout(240000); page.setDefaultTimeout(20000);
  const sourcePaths = [
    'output/h5p-ai-batch18/native-chrome-stock-first/fixture-media/images/static.png',
    'output/h5p-ai-batch18/native-chrome-stock-first/fixture-media/images/panorama.png'
  ];
  const images = await Promise.all(sourcePaths.map(filename => read(filename)));
  const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const title = 'Owned blank tour 中文 & course';
  const sceneNames = ['Static teacher scene', 'Panorama teacher scene'];
  const descriptions = [
    'Course & connections: "quoted" 中文.\nSecond line keeps literal &amp;.',
    'Panorama reading: use written course notes.\nKeep the existing teacher target.'
  ];
  const popupTexts = [
    'Reading popup: "quoted" facts & 中文.\nKeep literal &amp; as written; compare the course concepts.',
    'Static popup: preserve written teacher intent.\nLiteral <math> & entities are text.'
  ];
  const errors: any[] = [], uploads: any[] = [], forbiddenMutations: string[] = [];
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
  // Observe the same real CK5 data pipeline used by native Html.validate.
  // Editing DOM can contain the engine's seven-word-joiner inline filler.
  const readEditingData = async (input: Locator, stage: string) => {
    const observation = await input.evaluate(element => {
      const current = (window as any).H5PEditor?.Html?.current, editor = current?.ckeditor;
      if (!editor || editor.ui.getEditableElement() !== element) throw new Error('The actual native Html/CK5 instance must own this editable.');
      return { innerText: (element as HTMLElement).innerText, innerHTML: element.innerHTML, data: editor.getData(), actualNativeEditableIdentity: true };
    });
    await test.info().attach(`virtual-tour-blank-editing-data-${stage}`, { body: Buffer.from(JSON.stringify(observation, null, 2)), contentType: 'application/json' });
    return virtualTourPlainText(observation.data);
  };
  const rich = async (field: Locator, value: string) => {
    await field.locator('[contenteditable="true"]').first().click();
    const input = field.locator('.ck-editor__editable[contenteditable="true"]'); await expect(input).toBeVisible();
    await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    for (const [index, line] of value.split('\n').entries()) {
      if (index) await input.press('Shift+Enter');
      await input.pressSequentially(line);
    }
    expect(await readEditingData(input, 'trusted-typing')).toBe(value); await input.press('Tab');
  };
  const archive = async (expected?: { params: any; metadata: any }) => {
    const response = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(response.ok(), await response.text()).toBeTruthy();
    const bytes = await response.body(); await test.info().attach('virtual-tour-blank-actual-native.h5p', { body: bytes, contentType: 'application/zip' });
    const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
    expect(metadata.mainLibrary).toBe('H5P.ThreeImage'); expect(metadata.title).toBe(title); expect(metadata.extraTitle).toBe(title);
    expect(params.threeImage.scenes).toHaveLength(2);
    const paths: string[] = [];
    for (const [index, scene] of params.threeImage.scenes.entries()) {
      expect(scene.scenename).toBe(sceneNames[index]); expect(scene.sceneType).toBe(index ? '360' : 'static');
      expect(virtualTourPlainText(scene.scenedescription)).toBe(descriptions[index]);
      const reading = scene.interactions.filter((item: any) => item.action.library === 'H5P.AdvancedText 1.1'); expect(reading).toHaveLength(1);
      expect(virtualTourPlainText(reading[0].action.params.text)).toBe(popupTexts[index ? 0 : 1]);
      expect(reading[0].action.subContentId).toBeTruthy();
      const navigation = scene.interactions.filter((item: any) => item.action.library === 'H5P.GoToScene 0.1'); expect(navigation).toHaveLength(1);
      expect(navigation[0].action.params.nextSceneId).toBe(params.threeImage.scenes[index ? 0 : 1].sceneId);
      const filename = scene.scenesrc.path; expect(filename).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
      expect(zip.readFile(`content/${filename}`)).toEqual(images[index]); paths.push(`content/${filename}`);
    }
    expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort()).toEqual(['content/content.json', ...paths].sort());
    const cssAssets: Record<string, string> = {};
    for (const entry of zip.getEntries().filter(entry => /^[^/]+\/library\.json$/.test(entry.entryName))) {
      const descriptor = JSON.parse(entry.getData().toString()), folder = path.posix.dirname(entry.entryName);
      expect(descriptor).toEqual(JSON.parse(readFileSync(`routes/create/h5p-libs/${folder}/library.json`, 'utf8')));
      for (const file of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []])
        expect(zip.readFile(`${folder}/${file.path}`)).toEqual(readFileSync(`routes/create/h5p-libs/${folder}/${file.path}`));
      for (const css of descriptor.preloadedCss || []) Object.assign(cssAssets, assertVirtualTourCSSAssetClosure({ folder, cssPath: css.path,
        cssBuffer: zip.readFile(`${folder}/${css.path}`), readArchiveFile: filename => zip.readFile(filename), readCurrentFile: filename => readFileSync(path.join('routes/create/h5p-libs', filename)) }).cssAssetSHA256);
      for (const dependency of descriptor.preloadedDependencies || []) expect(zip.getEntry(`${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}/library.json`)).toBeTruthy();
    }
    VirtualTourOwnedTemplatePolicy.validateSource({ library: 'H5P.ThreeImage 0.5', parameters: params, metadata }, readStudioLibraries());
    if (expected) { expect(params).toEqual(expected.params); expect(metadata).toEqual(expected.metadata); }
    await test.info().attach('virtual-tour-blank-archive-proof', { body: Buffer.from(JSON.stringify({ metadata, params, zipSHA256: sha(bytes),
      sourceImages: sourcePaths.map((filename, index) => ({ path: filename, sha256: sha(images[index]) })), cssAssets,
      savedSourcePolicyAccepted: true, licensing: 'First actual blank Save supplies the native authored/default metadata. Existing values and own-presence remain strict on the next Save.' }, null, 2)), contentType: 'application/json' });
    return { params, metadata };
  };
  try {
    const isolation = JSON.parse(await read('test-results/e2e-isolation.json', 'utf8')); expect(isolation.runId).toMatch(/^[a-f\d]{8}$/);
    expect(isolation.collectionName).toBe(`create-e2e-materials-${isolation.runId}`);
    await test.info().attach('virtual-tour-blank-allocation', { body: Buffer.from(JSON.stringify(isolation, null, 2)), contentType: 'application/json' });
    await page.goto('/h5p-studio'); await skipTutorials(page);
    await page.getByRole('button', { name: 'More Studio actions', exact: true }).click();
    await page.getByRole('button', { name: 'New blank activity', exact: true }).click();
    const editor = page.frameLocator('.h5p-editor-iframe');
    await editor.getByRole('textbox', { name: 'Search for content type to create', exact: true }).pressSequentially('Virtual Tour');
    await editor.locator('#h5p-threeimage').click();
    const addScene = editor.locator('.h5p-new-scene-button'), use = editor.getByRole('button', { name: 'Use', exact: true });
    await expect.poll(async () => await addScene.isVisible() || await use.isVisible()).toBe(true); if (await use.isVisible()) await use.click();
    await expect(addScene).toBeVisible({ timeout: 30000 }); await expect(editor.locator('#scene-selector .h5p-scene-row')).toHaveCount(0);
    expect(forbiddenMutations).toEqual([]);
    // Read-only observers attach after the real iframe document has loaded.
    await editor.locator('body').evaluate(() => {
      (window as any).__blankTourInput = [];
      for (const type of ['keydown', 'input', 'click', 'mousedown']) document.addEventListener(type, event => {
        (window as any).__blankTourInput.push({ type, key: (event as KeyboardEvent).key, trusted: event.isTrusted, tag: (event.target as HTMLElement).tagName });
      }, true);
    });
    const nativeTitle = editor.locator('input[id^="field-extratitle"]').first(); await keyboard(nativeTitle, title);
    for (let index = 0; index < 2; index++) {
      await addScene.click(); const dialog = editor.locator('.h5p-editing-dialog');
      await dialog.locator(`input[type="radio"][value="${index ? '360' : 'static'}"]`).check();
      await keyboard(dialog.locator('input[id^="field-scenename"]'), sceneNames[index]);
      const chooser = page.waitForEvent('filechooser'); await dialog.locator('.field-name-scenesrc .file a.add').click();
      await (await chooser).setFiles({ name: index ? 'blank-panorama.png' : 'blank-static.png', mimeType: 'image/png', buffer: images[index] });
      const image = dialog.locator('.field-name-scenesrc img').first(); await expect(image).toBeVisible(); await image.evaluate(image => (image as HTMLImageElement).decode());
      await rich(dialog.locator('.field-name-scenedescription'), descriptions[index]);
      await dialog.locator('.done-button').click(); await expect(dialog).toBeHidden();
    }
    // The real custom editor initially selects the second scene. Add its native
    // popup/route, then switch to the first scene and author its counterpart.
    for (let index = 0; index < 2; index++) {
      await editor.locator('button.h5p-advancedtext').click(); let dialog = editor.locator('.h5p-editing-dialog');
      await keyboard(dialog.locator('input[id^="field-labeltext"]'), `Read course notes ${index}`);
      await rich(dialog.locator('.field-name-text'), popupTexts[index]); await dialog.locator('.done-button').click(); await expect(dialog).toBeHidden();
      await editor.locator('button.h5p-gotoscene').click(); dialog = editor.locator('.h5p-editing-dialog');
      await dialog.locator('.h5p-scene-row').filter({ hasText: sceneNames[index ? 1 : 0] }).click();
      await keyboard(dialog.locator('input[id^="field-labeltext"]'), `Go to ${sceneNames[index ? 1 : 0]}`);
      await dialog.locator('.done-button').click(); await expect(dialog).toBeHidden();
      if (index === 0) { await editor.locator('#scene-selector').click(); await editor.locator('.expanded-scene-selector .h5p-scene-row').filter({ hasText: sceneNames[0] }).click(); }
    }
    const trace = await editor.locator('body').evaluate(() => (window as any).__blankTourInput);
    expect(trace.filter((event: any) => event.trusted && event.type === 'keydown').length).toBeGreaterThan(250);
    const save = page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }); await expect(save).toBeEnabled();
    const saving = page.waitForResponse(response => response.url().endsWith('/h5p-editor/contents') && response.request().method() === 'POST');
    await save.click(); const response = await saving, submitted = response.request().postDataJSON(); expect(response.ok(), await response.text()).toBeTruthy();
    contentId = String((await response.json()).data.contentId); expect(submitted.library).toBe('H5P.ThreeImage 0.5');
    expect(forbiddenMutations).toEqual([]); expect(uploads).toHaveLength(2); expect(uploads.every(upload => upload.status === 200)).toBe(true);
    await test.info().attach('virtual-tour-blank-actual-Save', { body: Buffer.from(JSON.stringify({ contentId, submitted, trace, uploads }, null, 2)), contentType: 'application/json' });
    const first = await archive();
    await page.reload(); await expect(addScene).toBeVisible({ timeout: 30000 }); await expect(nativeTitle).toHaveValue(title);
    for (const [index, name] of sceneNames.entries()) {
      await editor.locator('#scene-selector').click(); const row = editor.locator('.expanded-scene-selector .h5p-scene-row').filter({ hasText: name });
      await row.hover(); await row.locator('button.edit').click(); const dialog = editor.locator('.h5p-editing-dialog');
      await expect(dialog.locator('input[id^="field-scenename"]')).toHaveValue(name);
      await dialog.locator('.field-name-scenedescription [contenteditable="true"]').first().click();
      expect(await readEditingData(dialog.locator('.field-name-scenedescription .ck-editor__editable'), `reopened-scene-${index}`)).toBe(descriptions[index]);
      await dialog.locator('.done-button').click(); await expect(dialog).toBeHidden();
    }
    const savingAgain = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
    await save.click(); const secondResponse = await savingAgain; expect(secondResponse.ok(), await secondResponse.text()).toBeTruthy(); await archive(first);
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
    const preview = page.frameLocator('iframe[title^="Preview "]'); await preview.locator('.h5p-three-sixty-wrapper').waitFor({ state: 'visible' });
    const previewReadings: any[] = [];
    for (let index = 0; index < 2; index++) {
      await preview.locator('.h5p-info-button .nav-button').press('Enter'); const popup = preview.locator('.h5p-text-content');
      await expect(popup).toBeVisible(); expect(await popup.innerText()).toBe(popupTexts[index ? 0 : 1]);
      previewReadings.push({ scene: index, kind: 'AdvancedText', actual: await popup.innerText() }); await preview.locator('.h5p-text-dialog .close-button-wrapper').click();
      await preview.locator('.hud-btn.scene-description').click(); await expect(popup).toBeVisible(); expect(await popup.innerText()).toBe(descriptions[index]);
      previewReadings.push({ scene: index, kind: 'scene-description', actual: await popup.innerText() }); await preview.locator('.h5p-text-dialog .close-button-wrapper').click();
      if (index === 0) { await preview.locator('.h5p-go-to-scene-button .nav-button').press('Enter'); await expect(preview.locator('canvas')).toBeVisible(); }
    }
    const runtime = await preview.locator('body').evaluate(() => {
      const root = (window as any).H5P.instances.find((instance: any) => instance.libraryInfo?.machineName === 'H5P.ThreeImage');
      return { library: root.libraryInfo.versionedName, apis: Object.fromEntries(['getScore', 'getMaxScore', 'getAnswerGiven', 'resetTask', 'showSolutions', 'getXAPIData'].map(key => [key, typeof root[key]])) };
    });
    expect(Object.values(runtime.apis)).toEqual(Array(6).fill('undefined')); await archive(first); expect(errors).toEqual([]);
    await test.info().attach('virtual-tour-blank-CREATE-keyboard-Save-reopen-proof', { body: Buffer.from(JSON.stringify({ contentId,
      actualCREATEHubBlank: true, initiallyEmptyNativeScenes: true, authoredThroughNativeControls: true, semanticParamsInjected: false,
      importedPackageOrPinnedVersion: false, forbiddenMutations, sourcePolicyAccepted: true, actualNativeSaveAndReopen: true,
      secondSaveNativeParamsMetadataExact: true, imageSHA256: images.map(sha), trace, previewReadings, runtime,
      panoramaAuthoringDragCertified: false, panoramaAuthoringPointerLockLimitation: 'Existing isolated optional360 authoring drag failure is retained; this test does not drag authoring interactions.',
      licensing: 'Actual editor-authored/default licenses and full metadata are retained; no fixture license is injected.',
      modelCalls: 0, mediaInterpretationOrVisualKeyCertified: false, externalCanvasLaunch: false }, null, 2)), contentType: 'application/json' });
  } finally {
    await test.info().attach('virtual-tour-blank-diagnostic', { body: Buffer.from(JSON.stringify({ contentId, errors, uploads, forbiddenMutations }, null, 2)), contentType: 'application/json' });
    if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
  }
});
