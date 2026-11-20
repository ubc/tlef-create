import { test, expect, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { decodeHTML } from 'entities';
import { readFileSync } from 'node:fs';
import { api, skipTutorials } from './support/groundedGeneration';
import { audioDictationOwnedFixture, audioDictationPlainBody, audioDictationSha } from './support/audioDictationFixtures.mjs';
import { playOwnedAudioDictation } from './support/audioDictationPlayback.mjs';
import { AudioDictationOwnedTemplatePolicy } from '../routes/create/services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';

// Independent maintenance supplement: genuine empty form, native uploads and
// keyboard input. No import, model, DB seed, parameter setter or synthetic save.
test('Dictation blank official form: four speech uploads, 1000-visible transcript, copyright, Save and reopen', async ({ page, request }) => {
  test.setTimeout(210000); page.setDefaultTimeout(20000);
  const teacher = await audioDictationOwnedFixture(), title = 'Synthetic blank Dictation keyboard QA';
  const task = 'Listen to the synthetic teacher recordings and type the teacher-defined words. Read 2 < 3 & literal "&amp;".';
  const transcriptTail = ' inspire artists.';
  // The huge alternative is a deliberate editor-boundary stress string, not a
  // claimed transcription of the audio. The actual spoken Colors alternative
  // remains accepted and is used by the real player below.
  const transcript = 'Colors|' + '&'.repeat(1000 - 'Colors|'.length - transcriptTail.length) + transcriptTail;
  expect(transcript).toHaveLength(1000);
  const descriptions = ['Teacher first sentence "description" & literal "&amp;".', 'Teacher second sentence "description" & literal "&amp;".'];
  const feedback = 'Teacher blank Dictation "feedback" & literal "&amp;".';
  const errors: any[] = [], uploads: any[] = [], sourceMutations: string[] = [], copyrightClosures: any[] = []; let contentId = '';
  page.on('pageerror', error => errors.push({ message: error.message, stack: error.stack }));
  page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push({ console: message.text() }); });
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
    await search.click(); await search.pressSequentially('Dictation');
    const card = editor.locator('#h5p-dictation'); await card.waitFor({ state: 'visible' }); await card.click();
    const taskField = editor.locator('.field-name-taskDescription');
    const use = editor.getByRole('button', { name: 'Use', exact: true });
    await expect.poll(async () => await taskField.isVisible() || await use.isVisible()).toBe(true);
    if (await use.isVisible()) await use.click(); await expect(taskField).toBeVisible({ timeout: 30000 });
    const surface = taskField.locator('[contenteditable="true"]').first();
    const taskSemantics = JSON.parse(readFileSync('routes/create/h5p-libs/H5P.Dictation-1.3/semantics.json', 'utf8'))
      .find((field: any) => field.name === 'taskDescription');
    expect(Object.hasOwn(taskSemantics, 'default')).toBe(false);
    const taskPlaceholder = surface.locator('.h5peditor-ckeditor-placeholder');
    await expect(taskPlaceholder).toHaveText(taskSemantics.placeholder);
    const forms = editor.locator('.h5p-vtab-forms > .h5p-vtab-form'), tabs = editor.locator('.h5p-vtabs .h5p-vtab-li');
    await expect(forms).toHaveCount(1); await expect(forms.first().getByRole('textbox', { name: 'Text*', exact: true })).toHaveValue('');
    expect(await forms.locator('.file li').count()).toBe(0); expect(sourceMutations).toEqual([]);
    await editor.locator('body').evaluate(() => {
      (window as any).__dictationBlankTrusted = [];
      (window as any).__dictationBlankCopyrightClicks = [];
      document.addEventListener('keydown', event => (window as any).__dictationBlankTrusted.push({ key: event.key,
        trusted: event.isTrusted, field: (event.target as HTMLElement).closest('.field')?.className,
        copyright: (event.target as HTMLElement).classList.contains('h5p-copyright-button'),
        focused: event.target === document.activeElement, tag: (event.target as HTMLElement).tagName }), true);
      document.addEventListener('click', event => {
        const target = (event.target as HTMLElement).closest('.h5p-copyright-button');
        if (target) (window as any).__dictationBlankCopyrightClicks.push({ trusted: event.isTrusted, detail: event.detail,
          field: target.closest('.field')?.className, focused: target === document.activeElement, tag: target.tagName });
      }, true);
    });
    await keyboard(editor.locator('input[id^="field-extratitle"]').first(), title);
    await surface.click(); const editable = taskField.locator('.ck-editor__editable[contenteditable="true"]');
    await expect(editable).toBeVisible(); expect(audioDictationPlainBody(await editable.innerHTML())).toBe('');
    await test.info().attach('dictation-genuine-blank-initial-state', { body: Buffer.from(JSON.stringify({ initialSentences: 1,
      taskPlaceholder: taskSemantics.placeholder, actualTaskEmptyWhenFocused: true, transcriptsEmpty: true,
      initialUploadedFiles: 0, prefilledOrImported: false, sourceMutations,
      placeholderSource: 'routes/create/h5p-editor-core/scripts/h5peditor-html.js:551',
      selectorEvidence: 'output/h5p-ai-batch15/blank-editor-dom-second/initial.html +after-add.html' })), contentType: 'application/json' });
    await editable.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await editable.pressSequentially(task); await editable.press('Tab');
    await editor.locator('.h5p-vtabs .add-entity').click(); await expect(forms).toHaveCount(2);
    for (let index = 0; index < 2; index++) {
      await tabs.nth(index).locator('.h5p-vtab-a').click(); const row = forms.nth(index); await expect(row).toBeVisible();
      await keyboard(row.getByRole('textbox', { name: 'Description', exact: true }), descriptions[index]);
      const text = row.getByRole('textbox', { name: 'Text*', exact: true }); await expect(text).toHaveAttribute('maxlength', '1000');
      await keyboard(text, index === 0 ? transcript : 'Rain fills rivers.');
      for (const kind of ['normal', 'slow']) {
        const field = row.locator(kind === 'normal' ? '.field-name-sample' : '.field-name-sampleAlternative');
        await field.locator(':scope > .h5p-add-file').click();
        const dialog = field.locator('.h5p-add-dialog.h5p-open'); await expect(dialog).toBeVisible();
        const chooser = page.waitForEvent('filechooser'); await dialog.locator('.h5p-file-drop-upload').click();
        const nativePath = `audios/teacher-${index + 1}${kind === 'slow' ? '-slow' : ''}.wav`;
        await (await chooser).setFiles({ name: `synthetic-teacher-${index + 1}${kind === 'slow' ? '-slow' : ''}.wav`, mimeType: 'audio/wav', buffer: teacher.files.get(nativePath) });
        await expect(field.locator(':scope > ul.file > li')).toHaveCount(1);
        const copyright = field.locator('.h5p-copyright-button'); await expect(copyright).toBeVisible(); await copyright.click();
        const details = field.locator('.h5p-editor-dialog'); await expect(details).toBeVisible();
        const author = details.locator('.field-name-author input');
        if (!await author.isVisible()) await details.locator('.field-name-copyright > .title').click();
        await keyboard(author, `Synthetic teacher ${index + 1} ${kind}`);
        await keyboard(details.locator('.field-name-title input'), `Synthetic speech recording ${index + 1} ${kind}`);
        await details.locator('.field-name-license select').selectOption('CC BY');
        await details.locator('.field-name-version select').selectOption('4.0');
        const beforeClose = await copyright.evaluate(() => ({ keys: (window as any).__dictationBlankTrusted.length,
          clicks: (window as any).__dictationBlankCopyrightClicks.length }));
        await copyright.press('Enter'); await expect(details).toBeHidden();
        const closeProof = await copyright.evaluate((_node, before) => ({
          keys: (window as any).__dictationBlankTrusted.slice(before.keys),
          clicks: (window as any).__dictationBlankCopyrightClicks.slice(before.clicks) }), beforeClose);
        expect(closeProof.keys.some((event: any) => event.key === 'Enter' && event.trusted && event.copyright && event.focused && event.tag === 'A')).toBe(true);
        expect(closeProof.clicks.some((event: any) => event.trusted && event.detail === 0 && event.focused && event.tag === 'A')).toBe(true);
        copyrightClosures.push({ sentence: index + 1, kind, actualDialogHidden: true, keyboardOnly: true, ...closeProof });
      }
    }
    await keyboard(editor.getByPlaceholder('Fill in the feedback', { exact: true }), feedback);
    const trusted = await editor.locator('body').evaluate(() => (window as any).__dictationBlankTrusted);
    expect(trusted.filter((event: any) => event.trusted && event.key.length === 1).length).toBeGreaterThan(1000);
    expect(trusted.some((event: any) => event.trusted && /field-name-text/.test(event.field || ''))).toBe(true);
    const typedTranscripts = await forms.locator('.field-name-text input').evaluateAll(inputs => inputs.map(input => ({
      value: (input as HTMLInputElement).value, visibleLength: (input as HTMLInputElement).value.length,
      maximum: (input as HTMLInputElement).maxLength })));
    expect(typedTranscripts).toHaveLength(2); expect(typedTranscripts[0]).toEqual({ value: transcript, visibleLength: 1000, maximum: 1000 });
    expect(typedTranscripts[1].value).toBe('Rain fills rivers.');
    await test.info().attach('dictation-blank-pre-Save-actual-input-values', { body: Buffer.from(JSON.stringify({ typedTranscripts,
      readonlyObservation: true, exactKeyboardInputAsserted: true }, null, 2)), contentType: 'application/json' });
    const saving = page.waitForResponse(response => response.url().endsWith('/h5p-editor/contents') && response.request().method() === 'POST');
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
    const response = await saving, submitted = response.request().postDataJSON();
    await test.info().attach('dictation-blank-actual-Save-request', { body: Buffer.from(JSON.stringify({
      status: response.status(), method: response.request().method(), pathname: new URL(response.url()).pathname,
      submitted }, null, 2)), contentType: 'application/json' });
    expect(response.ok(), await response.text()).toBeTruthy();
    expect(submitted.library).toBe('H5P.Dictation 1.3'); contentId = String((await response.json()).data.contentId);
    expect(audioDictationPlainBody(submitted.params.params.taskDescription)).toBe(task);
    expect(decodeHTML(submitted.params.params.sentences[0].text)).toBe(transcript); expect(sourceMutations).toEqual([]);
    expect(uploads).toHaveLength(4); uploads.forEach(upload => expect(upload.status).toBe(200));
    const exported = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(exported.ok()).toBeTruthy(); const bytes = await exported.body();
    await test.info().attach('dictation-blank-native.h5p', { body: bytes, contentType: 'application/zip' });
    const zip = new AdmZip(bytes), h5p = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
    expect(h5p.mainLibrary).toBe('H5P.Dictation'); expect(h5p.title).toBe(title);
    expect(JSON.parse(zip.readAsText('H5P.Dictation-1.3/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 3, patchVersion: 9 });
    expect(audioDictationSha(zip.readFile('H5P.Dictation-1.3/dist/h5p-dictation.js'))).toBe('c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f');
    expect(zip.getEntry('H5P.Dictation-1.3/LICENSE')).toBeNull();
    expect(zip.readFile('H5P.Dictation-1.3/LICENSE.txt')).toEqual(readFileSync('routes/create/h5p-libs/H5P.Dictation-1.3/LICENSE'));
    expect(decodeHTML(params.sentences[0].text)).toBe(transcript); expect(audioDictationPlainBody(params.taskDescription)).toBe(task);
    AudioDictationOwnedTemplatePolicy.validateSource({ library: 'H5P.Dictation 1.3', parameters: params, metadata: h5p }, getStudioCatalog().libraries);
    const files = new Map<string, Buffer>(), media: any[] = [], audioCopyrights: any[] = [];
    params.sentences.forEach((sentence: any, index: number) => {
      expect(decodeHTML(sentence.description)).toBe(descriptions[index]);
      for (const [kind, list] of [['normal', sentence.sample], ['slow', sentence.sampleAlternative]] as const) {
        expect(list).toHaveLength(1); const file = list[0], source = teacher.media.find((clip: any) => clip.sentenceIndex === index && clip.kind === kind);
        expect(file.copyright).toMatchObject({ license: 'CC BY', version: '4.0', author: `Synthetic teacher ${index + 1} ${kind}` });
        const data = zip.readFile(`content/${file.path}`); expect(audioDictationSha(data)).toBe(source.sha256); files.set(file.path, data);
        media.push({ ...source, nativePath: file.path }); audioCopyrights.push({ index, kind, copyright: file.copyright, sha256: source.sha256 });
      }
    });
    expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort())
      .toEqual(['content/content.json', ...[...files.keys()].map(path => `content/${path}`)].sort());
    await page.reload(); await expect(editor.locator('.field-name-taskDescription [contenteditable="true"]').first()).toBeVisible({ timeout: 30000 });
    await expect(editor.locator('input[id^="field-extratitle"]').first()).toHaveValue(title);
    await expect(forms).toHaveCount(2); await tabs.first().locator('.h5p-vtab-a').click();
    await expect(forms.first().getByRole('textbox', { name: 'Text*', exact: true })).toHaveValue(transcript);
    const playbackFixture = { ...teacher, params, metadata: h5p, title, readingText: task, files, media,
      inputs: { wrong: teacher.inputs.wrong, partial: ['Colors inspire artists.', teacher.inputs.wrong[1]], full: ['Colors inspire artists.', 'Rain fills rivers.'] } };
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
    const locator = page.frameLocator('iframe[title^="Preview "]'); await locator.locator('.h5p-dictation').waitFor({ state: 'visible' });
    const body = await locator.locator('body').elementHandle(), frame = await body!.ownerFrame();
    const proof = await playOwnedAudioDictation(page, frame!, playbackFixture, { requireRootIdentity: false });
    const reopened = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(reopened.ok()).toBeTruthy(); const reopenedZip = new AdmZip(await reopened.body());
    expect(JSON.parse(reopenedZip.readAsText('content/content.json'))).toEqual(params); expect(JSON.parse(reopenedZip.readAsText('h5p.json'))).toEqual(h5p); expect(errors).toEqual([]);
    await test.info().attach('dictation-blank-keyboard-save-reopen', { body: Buffer.from(JSON.stringify({ contentId, actualBlankNotPrefilled: true,
      initialSentenceCount: 1, addedSentenceCount: 2, transcriptVisibleLength: transcript.length, transcript,
      boundaryAlternativeAudioAlignmentHumanCertified: false, originalSpokenColorsAlternativeRetained: true,
      uploads, trusted, submitted, params, h5p, audioCopyrights, copyrightClosures, sourceMutations, proof,
      copyrightCloseEvidence: 'Native trusted Enter and browser anchor click only; prior pointer-close failures remain preserved.',
      exactNativeSavePassedOwnedSourcePolicy: true, providerCalls: 0 }, null, 2)), contentType: 'application/json' });
  } finally {
    await test.info().attach('dictation-blank-diagnostics', { body: Buffer.from(JSON.stringify({ errors, uploads, copyrightClosures, sourceMutations, contentId }, null, 2)), contentType: 'application/json' });
    if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
  }
});
