import { expect, test, type FrameLocator, type Locator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildTextLessonFixtureContent } from '../scripts/e2e-model-fixture.mjs';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, type GroundedCase } from './support/groundedGeneration';
import { inspectRecordedWav, prepareSyntheticRecorderInput } from './support/audioRecorderFixtures';

// Genuine browser getUserMedia + WebAudio + the installed PCM/WAV worker.
// The microphone device reads an immutable synthetic tone. No person, ASR,
// MediaRecorder, H5P method, constructor, result event or clock is mocked.
const inputFile = join(process.cwd(), 'output/h5p-ai-batch6/synthetic-microphone.wav');
test.use({ launchOptions: { args: ['--disable-audio-input', '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${inputFile}`] } });
const cases: GroundedCase[] = [
  { kind: 'text', type: 'audio-recorder', purpose: 'SUPPORT', root: 'H5P.AudioRecorder', library: 'H5P.AudioRecorder 1.0',
    code: 'RAGAR6TEXT', energy: 'AURALUX', sugar: 'AURASAP', organism: 'AURALEAF' },
  { kind: 'docx', type: 'audio-recorder', purpose: 'SUPPORT', root: 'H5P.AudioRecorder', library: 'H5P.AudioRecorder 1.0',
    code: 'RAGAR6DOCX', energy: 'SOUNDLUX', sugar: 'SOUNDSAP', organism: 'SOUNDLEAF' },
  { kind: 'pdf', type: 'audio-recorder', purpose: 'SUPPORT', root: 'H5P.AudioRecorder', library: 'H5P.AudioRecorder 1.0',
    code: 'RAGAR6PDF', energy: 'VOICELUX', sugar: 'VOICESAP', organism: 'VOICELEAF' }
];
const expectedContent = (item: GroundedCase) => buildTextLessonFixtureContent(item.type, item);
test.beforeAll(() => {
  expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true');
  cases.forEach(item => expect(sourceText(item).length).toBeLessThan(300));
  prepareSyntheticRecorderInput(inputFile);
});
test.beforeEach(({ page }) => page.setDefaultTimeout(25000));

function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase) {
  expect(question.content.recordingPrompt).toBe(expectedContent(item).recordingPrompt);
  expect(question.correctAnswer).toBeNull();
  for (const field of ['acceptedAnswers', 'inputLanguage', 'audio', 'recording', 'duration', 'timeLimit', 'score']) expect(question.content[field]).toBeUndefined();
}
function noAuthoredMedia(value: unknown) {
  if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|blob:|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
  else if (Array.isArray(value)) value.forEach(noAuthoredMedia);
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (key === 'path') expect(child).toBeFalsy(); noAuthoredMedia(child);
  }
}
function verifyParameters(params: any, item: GroundedCase) {
  expect(Object.keys(params).sort()).toEqual(['l10n', 'title']);
  expect(params.title).toBe(expectedContent(item).recordingPrompt);
  expect(params.l10n).toMatchObject({ recordAnswer: 'Record', pause: 'Pause', continue: 'Continue', done: 'Done', download: 'Download', retry: 'Retry' });
  noAuthoredMedia(params);
}
function verifyLibrary(zip: AdmZip) {
  const dependencies = JSON.parse(zip.readAsText('h5p.json')).preloadedDependencies.filter((entry: any) => entry.machineName === 'H5P.AudioRecorder');
  expect(dependencies.map((entry: any) => [entry.machineName, String(entry.majorVersion), String(entry.minorVersion)]))
    .toEqual([['H5P.AudioRecorder', '1', '0']]);
  expect(JSON.parse(zip.readAsText('H5P.AudioRecorder-1.0/library.json'))).toMatchObject({ machineName: 'H5P.AudioRecorder', majorVersion: 1, minorVersion: 0, patchVersion: 33 });
}
function verifyPackage(input: Buffer | string, item: GroundedCase) {
  const zip = new AdmZip(input); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe('H5P.AudioRecorder'); verifyLibrary(zip);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const content = zip.readAsText('content/content.json'); expect(content).not.toContain('DECOYQA');
  for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(content).toContain(term);
  verifyParameters(JSON.parse(content), item);
}
async function assertRecorderPolicy(element: Locator, frame: FrameLocator, studio = false) {
  await expect(element).toHaveAttribute('allow', /microphone\s+\*/);
  if (studio) expect(await element.getAttribute('sandbox')).toBeNull();
  else expect((await element.getAttribute('sandbox'))!.split(/\s+/).sort()).toEqual(['allow-downloads', 'allow-same-origin', 'allow-scripts']);
  expect(await frame.locator('body').evaluate(() => {
    const policy = (document as any).permissionsPolicy || (document as any).featurePolicy;
    return { origin: window.origin, secure: window.isSecureContext, microphone: policy?.allowsFeature('microphone'), gum: typeof navigator.mediaDevices?.getUserMedia };
  })).toMatchObject({ origin: 'http://localhost:8092', secure: true, microphone: true, gum: 'function' });
}
async function assertPreviewPolicy(page: Page, kind: 'normal' | 'native', frame: FrameLocator) {
  await assertRecorderPolicy(page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]'), frame, kind === 'native');
}

async function playRecording(page: Page, frame: FrameLocator, item: GroundedCase) {
  await expect.poll(() => frame.locator('body').evaluate(() => {
    const w = window as any; const queue = [...(w.H5P?.instances || [])]; const seen = new Set();
    while (queue.length) {
      const candidate = queue.shift(); if (!candidate || seen.has(candidate)) continue; seen.add(candidate);
      if (candidate.libraryInfo?.machineName === 'H5P.AudioRecorder') { w.__recorderPlayer = candidate; return true; }
      if (typeof candidate.getInstances === 'function') queue.push(...candidate.getInstances());
      if (candidate.chapters) queue.push(...candidate.chapters.map((chapter: any) => chapter.instance));
    }
    return false;
  }), { timeout: 30000 }).toBe(true);
  const root = frame.locator('.h5p-audio-recorder');
  // Upstream hides the label span below 576px, leaving an icon-only accessible
  // name. Click the genuine native button and verify its own localized text.
  const action = async (label: 'Record' | 'Pause' | 'Continue' | 'Done' | 'Retry') => {
    const selector = label === 'Continue' ? 'record' : label.toLowerCase();
    const button = root.locator(`button.${selector}`);
    await expect(button).toHaveText(label); await button.click();
  };
  await expect(root.locator('.title')).toHaveText(expectedContent(item).recordingPrompt);
  await expect(root.getByRole('status')).toContainText('Press a button below to record your answer.');
  await frame.locator('body').evaluate(() => {
    const w = window as any; w.__recordedBlobs = []; w.__recorderXapi = []; w.__recordingIntervals = []; w.__recordingStarted = null;
    w.__gumFunction = navigator.mediaDevices.getUserMedia; w.__workerFunction = Worker;
    w.__recorderPlayer.recorder.on('wav-delivered', (event: any) => w.__recordedBlobs.push(event.data));
    w.__recorderPlayer.recorder.on('recording', () => { w.__recordingStarted = performance.now(); });
    w.__recorderPlayer.recorder.on('inactive', () => {
      if (w.__recordingStarted !== null) w.__recordingIntervals.push((performance.now() - w.__recordingStarted) / 1000);
      w.__recordingStarted = null;
    });
    w.__recorderPlayer.on('xAPI', (event: any) => w.__recorderXapi.push(event.data.statement));
  });
  expect(await frame.locator('body').evaluate(() => (window as any).__recorderPlayer.libraryInfo.versionedName)).toBe('H5P.AudioRecorder 1.0');
  const recordings: any[] = [];
  const timerSeconds = async () => {
    const text = (await root.getByRole('timer').innerText()).trim(); const [minutes, seconds] = text.split(':').map(Number); return minutes * 60 + seconds;
  };
  const capture = async (withPause: boolean) => {
    const intervalOffset = await frame.locator('body').evaluate(() => (window as any).__recordingIntervals.length);
    await action('Record');
    await expect(root.getByRole('status')).toContainText('Recording...');
    const active = await frame.locator('body').evaluate(() => {
      const w = window as any, recorder = w.__recorderPlayer.recorder;
      return { state: recorder.state, context: recorder.audioContext.state, worker: recorder.worker instanceof Worker,
        streamId: recorder.stream.id, tracks: recorder.stream.getAudioTracks().map((track: MediaStreamTrack) => ({ kind: track.kind, state: track.readyState })),
        getUserMediaNative: navigator.mediaDevices.getUserMedia === w.__gumFunction && /\[native code\]/.test(String(w.__gumFunction)),
        workerNative: Worker === w.__workerFunction && /\[native code\]/.test(String(Worker)) };
    });
    expect(active).toMatchObject({ state: 'recording', context: 'running', worker: true, tracks: [{ kind: 'audio', state: 'live' }], getUserMediaNative: true, workerNative: true });
    await expect.poll(timerSeconds).toBeGreaterThanOrEqual(withPause ? 2 : 1);
    if (withPause) {
      await action('Pause');
      await expect(root.getByRole('status')).toContainText('Recording paused.');
      expect(await frame.locator('body').evaluate(() => (window as any).__recorderPlayer.recorder.state)).toBe('inactive');
      // The vendor timer refreshes its display every 200ms. Let its last
      // pre-pause sample settle before checking that paused time is frozen.
      await page.waitForTimeout(300);
      const paused = await timerSeconds(); await page.waitForTimeout(1200); expect(await timerSeconds()).toBe(paused);
      await action('Continue');
      await expect(root.getByRole('status')).toContainText('Recording...'); await expect.poll(timerSeconds).toBeGreaterThanOrEqual(paused + 1);
    }
    await action('Done');
    await expect(root.getByRole('status')).toContainText('You have successfully recorded your answer!');
    const audio = root.locator('audio'); await expect(audio).toBeVisible();
    await expect.poll(() => audio.evaluate(element => Number.isFinite(element.duration) && element.duration > 0)).toBe(true);
    const released = await frame.locator('body').evaluate(async (_body, intervalOffset) => {
      const w = window as any, recorder = w.__recorderPlayer.recorder, blob = w.__recordedBlobs.at(-1);
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      return { type: blob.type, bytes: blob.size, sha256: Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, '0')).join(''),
        activeIntervals: w.__recordingIntervals.slice(intervalOffset),
        context: recorder.audioContext.state, tracks: recorder.stream.getAudioTracks().map((track: MediaStreamTrack) => track.readyState) };
    }, intervalOffset);
    expect(released).toMatchObject({ type: 'audio/wav', context: 'closed', tracks: ['ended'] });
    expect(released.bytes).toBeGreaterThan(16000);
    const href = await root.getByRole('link', { name: /\bDownload$/ }).getAttribute('href'); expect(href).toMatch(/^blob:/);
    // The browser's own audio controls play the actual worker-produced WAV.
    await audio.press('Space'); await expect.poll(() => audio.evaluate(element => !element.paused && element.currentTime > 0.1)).toBe(true);
    await audio.press('Space'); await expect.poll(() => audio.evaluate(element => element.paused)).toBe(true);
    const download = page.waitForEvent('download'); await root.getByRole('link', { name: /\bDownload$/ }).click();
    const result = await download; expect(result.suggestedFilename()).toMatch(/\.wav$/);
    const wav = await readFile((await result.path())!); expect(wav.length).toBe(released.bytes); expect(createHash('sha256').update(wav).digest('hex')).toBe(released.sha256);
    const decoded = inspectRecordedWav(wav); expect(decoded.duration).toBeGreaterThan(withPause ? 2.5 : 0.8); expect(decoded.duration).toBeLessThan(10);
    expect(released.activeIntervals).toHaveLength(withPause ? 2 : 1);
    expect(Math.abs(decoded.duration - released.activeIntervals.reduce((total: number, seconds: number) => total + seconds, 0))).toBeLessThan(0.5);
    expect(decoded.rms).toBeGreaterThan(0.001); expect(decoded.maximum).toBeGreaterThan(0.01);
    expect(decoded.estimatedFrequency).toBeGreaterThan(420); expect(decoded.estimatedFrequency).toBeLessThan(460);
    recordings.push({ withPause, active, released, decoded, downloadedName: result.suggestedFilename(), browserDuration: await audio.evaluate(element => element.duration) });
  };
  await capture(true);
  await action('Retry');
  const dialog = frame.locator('.h5p-confirmation-dialog-popup'); await expect(dialog).toBeVisible(); await expect(dialog).toContainText('you will lose your current recording');
  await dialog.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(root.locator('audio')).toHaveCount(0); await expect(root.getByRole('link', { name: /\bDownload$/ })).toHaveCount(0);
  await expect(root.getByRole('button', { name: /\bRecord$/ })).toBeVisible(); expect(await timerSeconds()).toBe(0);
  await capture(false); expect(recordings[1].active.streamId).not.toBe(recordings[0].active.streamId);
  expect(await frame.locator('body').evaluate(() => (window as any).__recorderXapi.some((statement: any) => statement.result?.score?.max > 0))).toBe(false);
  await expect(root.locator('.h5p-joubelui-score-bar')).toHaveCount(0); await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
  await test.info().attach(`${item.code}-real-web-audio-recordings`, { body: Buffer.from(JSON.stringify({ nativeLibrary: 'H5P.AudioRecorder 1.0.33', syntheticMicrophoneOnly: true,
    realGetUserMedia: true, realWebAudioAndWorker: true, noMediaRecorder: true, noPhysicalAudio: true, noGrading: true, recordings }, null, 2)), contentType: 'application/json' });
}

for (const item of cases) test(`real recorder RAG ${item.kind}: normal workflow and native Studio with synthetic microphone`, async ({ page, request }) => {
  test.setTimeout(180000);
  await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, assertPreviewPolicy, reloadNativePreview: true,
    editStructuredFields: async (card, _item, question) => { await card.getByRole('textbox', { name: 'Recording prompt', exact: true }).fill(question.content.recordingPrompt); },
    playSourceAnswers: async frame => playRecording(page, frame, item) });
});

for (const mode of ['column', 'interactive-book', 'mixed-activity']) test(`${mode}: genuine local recorder and scoped device permissions`, async ({ page, request }) => {
  test.setTimeout(120000); const item = cases[0];
  const created = await request.post(`${api}/folders`, { data: { name: `Recorder ${mode} ${Date.now()}`, quizCount: 1 } }); expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id; const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder|Can't create the audio file/.test(message.text())) errors.push(message.text()); });
  try {
    const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: mode === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: mode } } }); expect(layout.ok(), await layout.text()).toBeTruthy();
    const recorder = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate', questionText: 'Record a source-grounded explanation.', content: expectedContent(item), explanation: 'This reflection is not scored.' } }); expect(recorder.ok(), await recorder.text()).toBeTruthy();
    if (mode === 'mixed-activity') {
      const companion = await request.post(`${api}/questions`, { data: { quizId, type: 'course-presentation', difficulty: 'moderate', questionText: 'Read the source glossary.', content: buildTextLessonFixtureContent('course-presentation', item), explanation: 'Pure-text reading.' } }); expect(companion.ok(), await companion.text()).toBeTruthy();
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded(); const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await assertRecorderPolicy(page.locator('iframe[title="H5P Quiz Preview"]'), shell);
    if (mode === 'mixed-activity') {
      await expect(shell.locator('.mixed-item-frame')).toHaveCount(2); const audioFrame = shell.frameLocator('.mixed-item-frame').nth(0);
      await expect(shell.locator('.mixed-item-frame').nth(0)).toHaveAttribute('data-scored', 'false');
      await assertRecorderPolicy(shell.locator('.mixed-item-frame').nth(0), audioFrame); await playRecording(page, audioFrame, item);
      const readingFrame = shell.frameLocator('.mixed-item-frame').nth(1); await expect(shell.locator('.mixed-item-frame').nth(1)).toHaveAttribute('sandbox', 'allow-scripts');
      expect(await shell.locator('.mixed-item-frame').nth(1).getAttribute('allow') || '').not.toMatch(/microphone/);
      expect(await readingFrame.locator('body').evaluate(() => ({ origin: window.origin, microphone: ((document as any).permissionsPolicy || (document as any).featurePolicy).allowsFeature('microphone') }))).toEqual({ origin: 'null', microphone: false });
      await expect(readingFrame.locator('.h5p-course-presentation [role="tabpanel"].h5p-current')).toContainText(item.energy);
    } else {
      await expect(shell.locator('#h5p-native-preview')).toBeVisible(); await playRecording(page, shell, item);
      const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
      const download = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(download.ok()).toBeTruthy();
      const zip = new AdmZip(await download.body()); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(mode === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook'); verifyLibrary(zip);
      const params = JSON.parse(zip.readAsText('content/content.json')); const entries = mode === 'column' ? params.content : params.chapters.flatMap((chapter: any) => chapter.params.content);
      const children = entries.map((entry: any) => entry.content).filter((child: any) => child.library === 'H5P.AudioRecorder 1.0'); expect(children).toHaveLength(1); verifyParameters(children[0].params, item);
      expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
    }
    expect((await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`)).status()).toBe(400); expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});

test('interactive-book composite: recorder, documentation input and a Question Set assessment chapter', async ({ page, request }) => {
  test.setTimeout(120000); const item = cases[0];
  const created = await request.post(`${api}/folders`, { data: { name: `Recorder composite ${Date.now()}`, quizCount: 1 } }); expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id, errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder|Can't create the audio file/.test(message.text())) errors.push(message.text()); });
  const add = async (type: string, content: any, questionText: string) => {
    const response = await request.post(`${api}/questions`, { data: { quizId, type, difficulty: 'moderate', content, questionText, explanation: 'Synthetic composite regression.' } });
    expect(response.ok(), await response.text()).toBeTruthy(); return (await response.json()).data.question._id;
  };
  try {
    const recordingId = await add(item.type, expectedContent(item), 'Record a source explanation.');
    const documentId = await add('documentation-tool', { title: 'Reflection', pages: [
      { type: 'intro', title: 'Reading', introText: 'Synthetic source explanation.', fields: [{ label: 'Evidence reflection' }] },
      { type: 'export', title: 'Export' }
    ] }, 'Write a reflection about the synthetic source.');
    const mcqId = await add('multiple-choice', { options: [{ text: 'Source fact', isCorrect: true }, { text: 'Other claim', isCorrect: false }] }, 'Select the stated source fact.');
    const saved = await request.put(`${api}/quizzes/${quizId}`, { data: { containerMode: 'interactive-book', settings: { deliveryTarget: 'h5p-package', targetFormat: 'interactive-book' },
      chapters: [{ title: 'Recording reflection', containerType: 'column', questionIds: [recordingId, documentId] },
        { title: 'Assessment check', containerType: 'question-set', questionIds: [mcqId], passPercentage: 50, disableBackwardsNavigation: false, randomizeQuestions: false }] } });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const element = page.locator('iframe[title="H5P Quiz Preview"]'); await element.scrollIntoViewIfNeeded(); const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await assertRecorderPolicy(element, frame); await playRecording(page, frame, item);
    await expect(frame.getByText('Synthetic source explanation.', { exact: true })).toBeVisible();
    const response = frame.getByRole('textbox', { name: 'Evidence reflection', exact: true }); await response.fill('This local recording explains the selected synthetic source.'); await response.press('Tab');
    await expect(response).toHaveValue('This local recording explains the selected synthetic source.');
    await expect(response).toHaveAttribute('rows', '3');
    await frame.locator('body').evaluate(() => { const w = window as any, root = w.H5P.instances.find((instance: any) => instance.libraryInfo.machineName === 'H5P.InteractiveBook');
      w.__compositeBook = root; w.__compositeNavigation = [];
      w.__compositeNavigationBefore = { contentId: root.contentId, activeChapter: root.activeChapter, newHandler: structuredClone(root.newHandler),
        hashWindowIsFrame: root.hashWindow === window, hashWindowIsTop: root.hashWindow === window.top,
        frameHash: location.hash, parentHash: window.top!.location.hash };
      root.on('newChapter', (event: any) => w.__compositeNavigation.push({ event: 'newChapter', data: event.data }));
      window.addEventListener('hashchange', () => w.__compositeNavigation.push({ event: 'frame hashchange', hash: location.hash }));
      window.top!.addEventListener('hashchange', () => w.__compositeNavigation.push({ event: 'parent hashchange', hash: window.top!.location.hash }));
    });
    // Chapter title toggles its section menu. The native Next page control
    // actually enters the following chapter.
    await frame.getByRole('button', { name: 'Next page', exact: true }).first().click();
    await page.waitForTimeout(500);
    const navigation = await frame.locator('body').evaluate(() => { const w = window as any, root = w.__compositeBook;
      return { before: w.__compositeNavigationBefore, after: { contentId: root.contentId, activeChapter: root.activeChapter, newHandler: structuredClone(root.newHandler),
        hashWindowIsFrame: root.hashWindow === window, hashWindowIsTop: root.hashWindow === window.top,
        frameHash: location.hash, parentHash: window.top!.location.hash }, chapterIds: root.chapters.map((chapter: any) => chapter.instance.subContentId), events: w.__compositeNavigation };
    });
    await test.info().attach('Audio-Book-native-navigation', { body: Buffer.from(JSON.stringify(navigation, null, 2)), contentType: 'application/json' });
    expect(navigation.before).toMatchObject({ hashWindowIsFrame: true, hashWindowIsTop: false });
    expect(navigation.after).toMatchObject({ hashWindowIsFrame: true, hashWindowIsTop: false });
    expect(navigation.after.parentHash).toBe(navigation.before.parentHash);
    expect(navigation.after.frameHash).toContain(`chapter=h5p-interactive-book-chapter-${navigation.chapterIds[1]}`);
    expect(navigation.events.some(event => event.event === 'parent hashchange')).toBe(false);
    await expect.poll(() => frame.locator('body').evaluate(() => (window as any).__compositeBook.activeChapter)).toBe(1);
    await expect(frame.locator('.questionset')).toBeVisible();
    await frame.locator('.h5p-alternative-container').filter({ hasText: 'Source fact' }).click(); await frame.getByRole('button', { name: /^Check the answers/ }).click();
    await expect(frame.locator('.questionset .h5p-joubelui-score-bar')).toContainText('1/1');
    await frame.getByRole('button', { name: /Finish$/ }).click(); await expect(frame.locator('.questionset-results')).toBeVisible();
    await frame.locator('.questionset-results').getByRole('button', { name: /Retry/ }).click();
    await expect(frame.locator('.questionset .h5p-alternative-container')).toHaveCount(2); await expect(frame.locator('.questionset .h5p-joubelui-score-bar')).toHaveCount(0);
    await frame.locator('.h5p-alternative-container').filter({ hasText: 'Source fact' }).click(); await frame.getByRole('button', { name: /^Check the answers/ }).click();
    await expect(frame.locator('.questionset .h5p-joubelui-score-bar')).toContainText('1/1');
    const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
    const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok()).toBeTruthy();
    const zip = new AdmZip(await downloaded.body()); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe('H5P.InteractiveBook'); verifyLibrary(zip);
    const params = JSON.parse(zip.readAsText('content/content.json')); expect(params.chapters.map((chapter: any) => chapter.params.content.map((entry: any) => entry.content.library)))
      .toEqual([['H5P.AudioRecorder 1.0', 'H5P.DocumentationTool 1.8'], ['H5P.QuestionSet 1.20']]);
    verifyParameters(params.chapters[0].params.content[0].content.params, item);
    const fields: any[] = [];
    const collectFields = (value: any) => { if (!value || typeof value !== 'object') return;
      if (value.library === 'H5P.TextInputField 1.2') fields.push(value);
      for (const child of Object.values(value)) collectFields(child);
    };
    collectFields(params); expect(fields).toHaveLength(1); expect(fields[0].params.inputFieldSize).toBe('3'); noAuthoredMedia(params);
    expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
    await expect(frame.locator('.h5p-placeholder')).toHaveCount(0); expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});
