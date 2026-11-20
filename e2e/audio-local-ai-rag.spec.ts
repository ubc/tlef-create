// Audio-only QA copy; original IFrame/AR sources are unchanged.
import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { loadAudioLocalRun, source, normalInstruction, normalFocus, nativeInstruction, caps, orderAudioLocalUploadedMaterials } from './support/audioLocalFixture.mjs';
import { api, data, processed, uploads, references, nativeControls, packageBytes, fixtureProof } from './support/audioLocalUi';
import { safeBrowserRequestFailure } from './support/audioLocalDiagnostics.mjs';
import { skipTutorials } from './support/groundedGeneration';

// This is a real application UI + parser/Qdrant/job/Lumi run with explicit
// local model/speech fixture. Both lanes use the exact normal sample. No native
// provider report is invented. Evidence is separate from the SECOND live
// provider run and cannot certify pronunciation or new model quality.
test('Audio local UI fixture normal workflow and saved native AI conversation using one exact qualified normal voice sample', async ({ page, request, context, browser }) => {
  const replay = await loadAudioLocalRun();
  const forbidden: string[] = [], errors: string[] = [], submissions: string[] = [];
  const browserFailures: ReturnType<typeof safeBrowserRequestFailure>[] = [];
  page.on('requestfailed', req => { if (browserFailures.length < 30) browserFailures.push(safeBrowserRequestFailure({ url: req.url(),
    method: req.method(), errorText: req.failure()?.errorText })); });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['http://localhost:8151', 'http://localhost:8152'].includes(url.origin)) {
      forbidden.push('NON_LOOPBACK_BROWSER_REQUEST'); await route.abort(); return;
    }
    await route.continue();
  });
  page.on('pageerror', () => { errors.push('BROWSER_PAGE_ERROR'); });
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/streaming/generate-questions')) submissions.push(req.postDataJSON().requestId);
  });
  const folder = (await data(await request.post(`${api}/folders`, { data: { name: 'Audio UI fictional Lumen course', quizCount: 1 } }))).folder;
  const quizId = folder.quizzes[0]._id;
  const observations: Record<string, unknown> = { proofKind: 'real-react-and-app-with-loopback-model-and-matching-speech-replay',
    normalSourceReportSHA256: replay.reportSHA256, fixtureMode: replay.mode, nativeProviderAccepted: false,
    browserVersion: browser.version(), externalProviderRequests: 0 };

  // Material creation and assignment use the actual React course pages.
  const browserReady = { authenticated: false, courseVisible: false, sameOriginAuth: false, status: null as number | null };
  try {
    await test.step('Actual browser authentication and course readiness', async () => {
      const authResponse = page.waitForResponse(response => response.url() === 'http://localhost:8152/api/create/auth/me'
        && response.request().method() === 'GET', { timeout: 18000 }).then(async response => {
        browserReady.status = response.status(); browserReady.sameOriginAuth = true;
        expect(response.ok()).toBe(true);
        expect((await response.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'audio-local-ui-admin' } });
        browserReady.authenticated = true;
      });
      // Attach the rejection handler before navigation so an early network error
      // cannot become an unhandled promise while the actual document loads.
      const authenticated = authResponse.then(() => null, () => 'AUDIO_LOCAL_UI_BROWSER_AUTH_UNCONFIRMED');
      await page.goto(`/course/${folder._id}`, { timeout: 18000 });
      if (await authenticated) throw new Error('AUDIO_LOCAL_UI_BROWSER_AUTH_UNCONFIRMED');
      await skipTutorials(page);
      await expect(page.getByRole('heading', { name: folder.name, exact: true })).toBeVisible({ timeout: 18000 });
      await expect(page.getByRole('heading', { name: 'Course Materials', exact: true })).toBeVisible({ timeout: 18000 });
      await expect(page.getByRole('button', { name: 'Add Text', exact: true })).toBeVisible({ timeout: 18000 });
      browserReady.courseVisible = true;
    }, { timeout: 20000 });
  } finally {
    await fs.writeFile(test.info().outputPath('browser-readiness.json'), JSON.stringify({ ...browserReady,
      requestFailures: browserFailures.slice(0, 30), sensitiveValuesRetained: false }, null, 2));
  }
  await page.getByRole('button', { name: 'Add Text', exact: true }).click();
  await page.getByPlaceholder('Paste your text content here...').fill(source.text);
  const textResponse = page.waitForResponse(response => response.url().endsWith('/materials/text') && response.request().method() === 'POST');
  await page.locator('.text-form').getByRole('button', { name: 'Add Text', exact: true }).click();
  const textMaterial = (await data(await textResponse)).material; await processed(request, textMaterial._id);
  const sourceFiles = await uploads();
  for (const file of sourceFiles) await test.info().attach('source-' + file.name, { body: file.buffer, contentType: file.mimeType });
  // The actual upload component dispatches one request per selected file.
  // Both waits start before file selection and match server-returned filenames,
  // so a faster DOCX response cannot hide an unfinished PDF upload.
  const uploaded = Promise.all(sourceFiles.map(file => page.waitForResponse(async response => {
    if (!response.url().endsWith('/materials/upload') || response.request().method() !== 'POST') return false;
    const payload = await response.json();
    return Array.isArray(payload?.data?.materials)
      && payload.data.materials.some((material: any) => material.originalFileName === file.name);
  }, { timeout: 30000 })));
  await page.locator('.material-upload input[type="file"]').setInputFiles(sourceFiles);
  const uploadResponses = await uploaded;
  expect(new Set(uploadResponses.map(response => response.request())).size).toBe(sourceFiles.length);
  const fileMaterials = orderAudioLocalUploadedMaterials((await Promise.all(uploadResponses.map(response => data(response))))
    .flatMap(payload => payload.materials), sourceFiles);
  const materials = [textMaterial, ...fileMaterials], ids = materials.map(item => String(item._id));
  expect(materials).toHaveLength(3); expect(new Set(ids).size).toBe(3);
  for (const material of materials) await processed(request, material._id);
  const indexed = (await data(await request.get(`${api}/materials/folder/${folder._id}`))).materials;
  expect(indexed).toHaveLength(3); expect(new Set(indexed.map((item: any) => item.type))).toEqual(new Set(['text', 'pdf', 'docx']));
  for (const material of indexed) {
    expect(material.processingMetadata.embeddingCollection).toMatch(/^create-audio-local-ui-/);
    expect(material.processingMetadata.chunkCount).toBeGreaterThan(0);
    expect(material.processingMetadata.embeddedChunkCount).toBe(material.processingMetadata.chunkCount);
    const stored = await data(await request.get(`${api}/materials/${material._id}/preview`));
    expect(stored.chunkCount).toBeGreaterThan(0); expect(stored.content).toMatch(/Lumen|talva|faren/);
  }
  const pdf = indexed.find((item: any) => item.type === 'pdf'); expect(pdf.processingMetadata.pageCount).toBe(2);
  await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=materials`);
  for (const material of materials) {
    const assigned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/materials`) && response.request().method() === 'PUT');
    await page.locator('.material-assignment-card').filter({ hasText: material.name }).getByText('Click to assign', { exact: true }).click();
    expect((await assigned).ok()).toBe(true);
  }
  await page.getByRole('button', { name: 'Next: Set Learning Objectives' }).click();
  await page.getByRole('button', { name: 'Generate Complete Learning Objectives', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Next: Generate Questions' })).toBeVisible({ timeout: 60000 });
  const objectives = (await data(await request.get(`${api}/objectives/quiz/${quizId}`))).objectives;
  expect(objectives).toHaveLength(1); const objective = objectives[0]; expect(objective.text).toBe(replay.objective.text);
  references(objective.generationMetadata.sourceReferences, ids, pdf._id);

  // Blueprint and durable normal generation are submitted by the real page.
  await page.getByRole('button', { name: 'Next: Generate Questions' }).click();
  await page.locator('label.pedagogical-stream').filter({ has: page.getByRole('radio', { name: 'SUPPORT', exact: true }) }).click();
  await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Standalone', exact: true }) }).click();
  const update = page.getByRole('button', { name: 'Update plan', exact: true }); if (await update.isVisible()) await update.click();
  await test.step('Standalone count and actual AI Auto Mode readiness', async () => {
    const manualCount = page.locator('.plan-col-count input.count-input');
    await expect(manualCount).toHaveCount(1);
    await manualCount.fill('1');
    await manualCount.press('Tab');
    await page.getByRole('button', { name: 'AI Auto Mode', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'Let CREATE recommend the quiz length based on LO complexity and materials' }))
      .toBeEnabled({ timeout: 15000 });
  }, { timeout: 20000 });
  await page.getByRole('checkbox', { name: 'Let CREATE recommend the quiz length based on LO complexity and materials' }).uncheck();
  await page.getByLabel('How many questions do you want to generate?').fill('1');
  await page.getByLabel('Additional Instructions (Optional)').fill('AUDIO_UI_BLUEPRINT_REPLAY. E2E requested type: audio. ' + normalInstruction);
  await page.getByRole('button', { name: 'Generate Plan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate 1 Question', exact: true })).toBeEnabled({ timeout: 30000 });
  expect(await page.locator('.plan-col-type select').first().inputValue()).toBe('audio');
  // Blueprint-level Additional Instructions shape planning. The editable row's
  // Focus Area is the actual question brief; keep the generated LO linked.
  const blueprintRow = page.locator('.plan-editor-row'); await expect(blueprintRow).toHaveCount(1);
  await expect(blueprintRow.locator('.plan-col-lo select')).toHaveValue(objective._id);
  await blueprintRow.getByText('Blueprint details', { exact: true }).click();
  const focus = blueprintRow.getByLabel('Focus Area', { exact: true });
  await focus.fill(normalFocus); await focus.press('Tab'); await expect(focus).toHaveValue(normalFocus);
  await expect(blueprintRow.locator('.plan-col-lo select')).toHaveValue(objective._id);
  const normalDispatch = page.waitForRequest(req => req.method() === 'POST'
    && req.url().endsWith('/streaming/generate-questions'), { timeout: 20000 });
  await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
  const dispatchedConfig = (await normalDispatch).postDataJSON().questionConfigs;
  expect(dispatchedConfig).toHaveLength(1);
  expect(dispatchedConfig[0]).toMatchObject({ questionType: 'audio', learningObjectiveId: objective._id, focusArea: normalFocus });
  expect(dispatchedConfig[0].customPrompt).toContain(normalFocus);
  const savedNormalPlan = (await data(await request.get(`${api}/quizzes/${quizId}`))).quiz.settings.planItems;
  expect(savedNormalPlan).toHaveLength(1); expect(savedNormalPlan[0].focusArea).toBe(normalFocus);
  expect(String(savedNormalPlan[0].learningObjective?._id || savedNormalPlan[0].learningObjective)).toBe(objective._id);
  await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 60000 });
  const questions = (await data(await request.get(`${api}/questions/quiz/${quizId}`))).questions;
  expect(questions).toHaveLength(1); const question = questions[0];
  expect(question.type).toBe('audio'); expect(question.correctAnswer).toBeNull();
  expect(question.content.narrationText).toBe(replay.samples.normal.text);
  expect(question.generationMetadata.reviewSummary.checks).toMatchObject({ contentIsValid: true, evidenceIsSufficient: true });
  references(question.generationMetadata.sourceReferences, ids, pdf._id);
  expect(submissions).toHaveLength(1); expect(submissions[0]).toMatch(/^[a-zA-Z0-9-]{16,80}$/);
  const script = page.getByRole('region', { name: 'Narration script', exact: true }).locator('p');
  expect(await script.textContent()).toBe(replay.samples.normal.text);
  expect(await page.locator('.question-item .question-text').first().textContent()).toBe(replay.samples.normal.draft.questionText);
  await expect(page.locator('.question-item .question-explanation').first()).toContainText(replay.samples.normal.draft.explanation);
  expect(await script.locator('input, textarea').count()).toBe(0);
  const resolved = page.waitForResponse(response => response.url().endsWith('/reference/resolve') && response.request().method() === 'POST');
  await page.locator('.question-item').first().locator('.source-reference-summary').click();
  const evidence = await data(await resolved); expect(ids).toContain(String(evidence.materialId)); expect(evidence.excerpt).toBeTruthy();
  await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: 'Close source preview', exact: true }).click();
  const normalCounts = (await fixtureProof(request)).counts;
  await page.reload(); await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible();
  expect(await script.textContent()).toBe(replay.samples.normal.text); expect((await fixtureProof(request)).counts).toEqual(normalCounts); expect(submissions).toHaveLength(1);
  await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
  const normalFrame = page.frameLocator('iframe[title="H5P Quiz Preview"]');
  await expect(normalFrame.locator('#h5p-native-preview')).toBeVisible({ timeout: 30000 });
  observations.normalPlayback = await nativeControls(page, request, normalFrame, replay.samples.normal, true);
  expect((await fixtureProof(request)).counts).toEqual(normalCounts);
  await page.screenshot({ path: test.info().outputPath('normal-audio-preview.png'), fullPage: true });
  const normalDownload = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
  packageBytes(await fs.readFile((await (await normalDownload).path())!), replay.samples.normal);

  expect((await fixtureProof(request)).counts).toEqual(normalCounts);
  // Native chat creates a saved, source-scoped plan through its actual UI.
  await page.goto(`/h5p-studio?create=workspace&courseId=${folder._id}`); await skipTutorials(page);
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  await page.getByRole('button', { name: `Remove context ${folder.name}`, exact: true }).click();
  for (const material of materials) {
    await page.getByRole('button', { name: 'Add tools and materials' }).click();
    await page.getByRole('option', { name: /^Materials/ }).click();
    await page.getByRole('option', { name: material.name, exact: false }).click();
  }
  await page.getByRole('button', { name: 'Add tools and materials' }).click();
  await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: objective.text, exact: false }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(nativeInstruction);
  const created = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start learning activity', exact: true }).click();
  const creation = await created; expect(creation.request().postDataJSON()).toMatchObject({ materialIds: ids, objectiveIds: [objective._id], contextCourse: false });
  const sessionId = (await data(creation)).session.id;
  const readSession = async () => (await data(await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`))).session;
  const settled = async (wanted: string) => {
    await expect.poll(async () => { const value = await readSession(); if (value.status === 'needs_attention') throw new Error('AUDIO_UI_NATIVE_NEEDS_ATTENTION'); return value.status; }, { timeout: 60000 }).toBe(wanted);
  };
  await settled('awaiting_approval'); expect((await readSession()).nativePlan.library).toBe('H5P.Audio 1.5'); expect((await readSession()).mode).toBe('build');
  expect((await fixtureProof(request)).counts.nativeSpeech).toBe(0);
  expect((await fixtureProof(request)).counts.nativeDraft).toBe(0);
  await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).click(); await settled('ready');
  const candidate = await readSession(), version = candidate.versions.find((item: any) => item.id === candidate.candidateVersionId);
  expect(version.state).toBe('candidate'); expect(version.audioNarration).toMatchObject({ available: true,
    narrationText: replay.samples.native.text, questionText: replay.samples.native.draft.questionText, explanation: replay.samples.native.draft.explanation });
  references(version.sourceReferences, ids, pdf._id);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  expect(await page.getByRole('region', { name: 'Narration script', exact: true }).locator('p').textContent()).toBe(replay.samples.native.text);
  await expect(page.getByRole('region', { name: 'Listening task', exact: true })).toContainText(replay.samples.native.draft.questionText);
  await expect(page.getByRole('region', { name: 'Activity notes', exact: true })).toContainText(replay.samples.native.draft.explanation);
  const studioFrame = page.frameLocator('iframe[title^="Preview "]');
  await expect(studioFrame.locator('.h5p-container')).toBeVisible({ timeout: 30000 });
  const beforeNativePlayback = (await fixtureProof(request)).counts;
  observations.nativePlayback = await nativeControls(page, request, studioFrame, replay.samples.native, false);
  expect((await fixtureProof(request)).counts).toEqual(beforeNativePlayback);
  await page.screenshot({ path: test.info().outputPath('native-audio-preview.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Questions & sources', exact: true }).click();
  expect(await page.getByRole('region', { name: 'Narration script', exact: true }).locator('p').textContent()).toBe(replay.samples.native.text);
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => { const value = await readSession(); return [value.currentVersionId, value.candidateVersionId]; }, { timeout: 30000 }).toEqual([version.id, null]);
  const finalCounts = (await fixtureProof(request)).counts;
  await page.reload(); await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  expect(await page.getByRole('region', { name: 'Narration script', exact: true }).locator('p').textContent()).toBe(replay.samples.native.text);
  const reloaded = await readSession(); expect(reloaded.versions.find((item: any) => item.id === version.id).state).toBe('accepted');
  packageBytes(await (await request.get(`${api}/h5p-editor/contents/${version.contentId}/download`)).body(), replay.samples.native);
  const proof = await fixtureProof(request); expect(proof.counts).toEqual(finalCounts); expect(proof.violations).toEqual([]);
  for (const key of ['profile', 'digest', 'objectives', 'blueprint', 'normalDraft', 'normalReview', 'normalSpeech', 'nativeDraft', 'nativeReview', 'nativeSpeech']) expect(proof.counts[key]).toBe(1);
  for (const [key, cap] of Object.entries(caps)) expect(proof.counts[key]).toBeLessThanOrEqual(cap as number);
  expect(errors).toEqual([]); expect(forbidden).toEqual([]);
  await test.info().attach('audio-ui-proof', { body: Buffer.from(JSON.stringify({ ...observations, counts: proof.counts,
    voiceAssets: proof.samples, completeNormalTranscript: true, completeNativeTranscript: true, nativeAcceptedAndReloaded: true,
    realProviderAcceptance: false, nativeProviderAccepted: false, sameQualifiedNormalSampleForBothLanes: true, newExternalCalls: 0 }, null, 2)), contentType: 'application/json' });
  await test.info().attach('audio-ui-owned-app-state', { body: Buffer.from(JSON.stringify({ materialParsers: indexed.map((item: any) => ({
    id: item._id, type: item.type, processingMetadata: item.processingMetadata })), objective, normalQuestion: question,
    acceptedNativeVersion: reloaded.versions.find((item: any) => item.id === version.id), generationRequestId: submissions[0] }, null, 2)), contentType: 'application/json' });
});
