import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { source, objective as expectedObjective, normalInstruction, normalFocus, nativeInstruction, samples, editedNormal, caps,
  orderIFrameUploadedMaterials } from './support/iframeTextFixture.mjs';
import { api, data, processed, uploads, references, packageBytes, readNativeText, fixtureProof, hash } from './support/iframeTextUi';
import { skipTutorials } from './support/groundedGeneration';
import { safeBrowserRequestFailure } from './support/iframeTextDiagnostics.mjs';
import { readingEditorIdentity } from './support/iframeTextInteraction.mjs';

// Actual application and RAG services; only model/embedding HTTP is a declared
// local deterministic fixture. This is not real-provider quality evidence.
test('IFrame complete material/RAG normal workflow and saved Studio AI conversation', async ({ page, request, context, browser }) => {
  const forbidden: string[] = [], errors: string[] = [], submissions: string[] = [];
  const browserFailures: ReturnType<typeof safeBrowserRequestFailure>[] = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['http://localhost:8155', 'http://localhost:8156'].includes(url.origin)) { forbidden.push('NON_LOOPBACK_BROWSER_REQUEST'); await route.abort(); return; }
    await route.continue();
  });
  page.on('pageerror', () => errors.push('BROWSER_PAGE_ERROR'));
  page.on('requestfailed', req => { if (browserFailures.length < 30) browserFailures.push(safeBrowserRequestFailure({ url: req.url(),
    method: req.method(), errorText: req.failure()?.errorText })); });
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/streaming/generate-questions')) submissions.push(req.postDataJSON().requestId); });
  const folder = (await data(await request.post(`${api}/folders`, { data: { name: 'IFrame UI fictional Cedar course', quizCount: 1 } }))).folder;
  const quizId = folder.quizzes[0]._id, observations: Record<string, unknown> = { deterministicModelAndEmbedding: true,
    externalProviderRequests: 0, browserVersion: browser.version() };
  const browserReady = { authenticated: false, courseVisible: false, sameOriginAuth: false, status: null as number | null };
  try {
    await test.step('Actual browser authentication and course readiness', async () => {
      const authResponse = page.waitForResponse(response => response.url() === 'http://localhost:8156/api/create/auth/me'
        && response.request().method() === 'GET', { timeout: 18000 }).then(async response => {
        browserReady.status = response.status(); browserReady.sameOriginAuth = true;
        expect(response.ok()).toBe(true);
        expect((await response.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'iframe-ui-admin' } });
        browserReady.authenticated = true;
      });
      // Attach the rejection handler before navigation so an early network error
      // cannot become an unhandled promise while the actual document loads.
      const authenticated = authResponse.then(() => null, () => 'IFRAME_UI_BROWSER_AUTH_UNCONFIRMED');
      await page.goto(`/course/${folder._id}`, { timeout: 18000 });
      if (await authenticated) throw new Error('IFRAME_UI_BROWSER_AUTH_UNCONFIRMED');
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
  const fileMaterials = orderIFrameUploadedMaterials((await Promise.all(uploadResponses.map(response => data(response))))
    .flatMap(payload => payload.materials), sourceFiles);
  const materials = [textMaterial, ...fileMaterials], ids = materials.map(item => String(item._id));
  expect(materials).toHaveLength(3); expect(new Set(ids).size).toBe(3);
  for (const material of materials) await processed(request, material._id);
  const indexed = (await data(await request.get(`${api}/materials/folder/${folder._id}`))).materials;
  expect(indexed).toHaveLength(3); expect(new Set(indexed.map((item: any) => item.type))).toEqual(new Set(['text', 'pdf', 'docx']));
  expect(indexed.map((material: any) => String(material._id)).sort()).toEqual([...ids].sort());
  for (const material of indexed) {
    expect(material.processingMetadata.embeddingCollection).toMatch(/^create-iframe-ui-[a-f0-9]{32}$/);
    expect(material.processingMetadata.chunkCount).toBeGreaterThan(0);
    expect(material.processingMetadata.embeddedChunkCount).toBe(material.processingMetadata.chunkCount);
    const stored = await data(await request.get(`${api}/materials/${material._id}/preview`));
    expect(stored.chunkCount).toBeGreaterThan(0); expect(stored.content).toMatch(/Cedar|nira|arlen/);
    if (material.type === 'text') for (const fact of ['nira measures wind direction', 'vesta records temperature', 'loren logs rainfall']) expect(stored.content).toContain(fact);
    if (material.type === 'pdf') for (const fact of ['sunrise', 'noon', 'sunset']) expect(stored.content).toContain(fact);
    if (material.type === 'docx') for (const literal of ['arlen marker means ready', 'veska marker means wait', 'noren marker means stop',
      '中文 café 🧠', '2 < 3', '<script>plain text only</script>', 'https://example.invalid/lesson']) expect(stored.content).toContain(literal);
  }
  const pdf = indexed.find((item: any) => item.type === 'pdf'); expect(pdf.processingMetadata.pageCount).toBe(2);
  await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=materials`);
  for (const material of materials) {
    const assigned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/materials`) && response.request().method() === 'PUT');
    await page.locator('.material-assignment-card').filter({ hasText: material.name }).getByText('Click to assign', { exact: true }).click(); expect((await assigned).ok()).toBe(true);
  }
  await page.getByRole('button', { name: 'Next: Set Learning Objectives' }).click();
  await page.getByRole('button', { name: 'Generate Complete Learning Objectives', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Next: Generate Questions' })).toBeVisible({ timeout: 60000 });
  const objectives = (await data(await request.get(`${api}/objectives/quiz/${quizId}`))).objectives;
  expect(objectives).toHaveLength(1); const objective = objectives[0]; expect(objective.text).toBe(expectedObjective);
  references(objective.generationMetadata.sourceReferences, ids, pdf._id);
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
  await page.getByLabel('Additional Instructions (Optional)').fill('IFRAME_UI_BLUEPRINT. E2E requested type: iframe-embed. ' + normalInstruction);
  await page.getByRole('button', { name: 'Generate Plan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate 1 Question', exact: true })).toBeEnabled({ timeout: 30000 });
  expect(await page.locator('.plan-col-type select').first().inputValue()).toBe('iframe-embed');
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
  expect(dispatchedConfig[0]).toMatchObject({ questionType: 'iframe-embed', learningObjectiveId: objective._id, focusArea: normalFocus });
  expect(dispatchedConfig[0].customPrompt).toContain(normalFocus);
  const savedNormalPlan = (await data(await request.get(`${api}/quizzes/${quizId}`))).quiz.settings.planItems;
  expect(savedNormalPlan).toHaveLength(1); expect(savedNormalPlan[0].focusArea).toBe(normalFocus);
  expect(String(savedNormalPlan[0].learningObjective?._id || savedNormalPlan[0].learningObjective)).toBe(objective._id);
  await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 60000 });
  const readQuestions = async () => (await data(await request.get(`${api}/questions/quiz/${quizId}`))).questions;
  let questions = await readQuestions(); expect(questions).toHaveLength(1); let question = questions[0];
  expect(question).toMatchObject({ type: 'iframe-embed', correctAnswer: null, questionText: samples.normal.questionText, content: samples.normal.content, explanation: samples.normal.explanation });
  references(question.generationMetadata.sourceReferences, ids, pdf._id);
  expect(question.generationMetadata.reviewSummary.checks).toMatchObject({ contentIsValid: true, evidenceIsSufficient: true });
  expect(submissions).toHaveLength(1); expect(submissions[0]).toMatch(/^[a-zA-Z0-9-]{16,80}$/);
  const card = page.locator('.question-item').first();
  expect(await card.getByRole('region', { name: 'Reading text', exact: true }).textContent()).toBe(samples.normal.content.readingText);
  expect(await card.locator('.question-text').textContent()).toBe(samples.normal.questionText);
  expect(await card.locator('.question-explanation').textContent()).toBe('Explanation: ' + samples.normal.explanation);
  expect(await card.locator('script, img, audio, video').count()).toBe(0);
  const resolved = page.waitForResponse(response => response.url().endsWith('/reference/resolve') && response.request().method() === 'POST');
  await card.locator('.source-reference-summary').click();
  const evidence = await data(await resolved); expect(ids).toContain(String(evidence.materialId)); expect(evidence.excerpt).toBeTruthy();
  await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: 'Close source preview', exact: true }).click();
  const beforeEditCounts = (await fixtureProof(request)).counts;
  await card.getByTitle('Edit question', { exact: true }).click();
  const readingEditor = card.locator('.text-activity-fields').getByRole('textbox');
  await expect(readingEditor).toHaveCount(1); await expect(readingEditor).toBeVisible();
  expect(await readingEditor.evaluate(readingEditorIdentity)).toEqual({ tag: 'TEXTAREA', maximum: 6000,
    readOnly: false, disabled: false, labels: ['Reading text'] });
  await expect(readingEditor).toHaveValue(samples.normal.content.readingText);
  await readingEditor.fill(editedNormal.content.readingText);
  await expect(readingEditor).toHaveValue(editedNormal.content.readingText);
  const saved = page.waitForResponse(response => response.url().endsWith(`/questions/${question._id}`) && response.request().method() === 'PUT');
  await card.getByRole('button', { name: 'Save', exact: true }).click(); expect((await saved).ok()).toBe(true);
  questions = await readQuestions(); question = questions[0]; expect(question.content).toEqual(editedNormal.content);
  await page.reload(); await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible();
  expect(await page.getByRole('region', { name: 'Reading text', exact: true }).textContent()).toBe(editedNormal.content.readingText);
  expect((await fixtureProof(request)).counts).toEqual(beforeEditCounts); expect(submissions).toHaveLength(1);
  await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
  const normalFrame = page.frameLocator('iframe[title="H5P Quiz Preview"]');
  observations.normalReading = await readNativeText(page, request, normalFrame, editedNormal.content.readingText, true);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
  const normalPackage = await fs.readFile((await (await download).path())!);
  observations.normalPackage = packageBytes(normalPackage, editedNormal.content.readingText);
  await test.info().attach('normal-iframe.h5p', { body: normalPackage, contentType: 'application/zip' });

  await page.goto(`/h5p-studio?create=workspace&courseId=${folder._id}`); await skipTutorials(page);
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  await page.getByRole('button', { name: `Remove context ${folder.name}`, exact: true }).click();
  for (const material of materials) { await page.getByRole('button', { name: 'Add tools and materials' }).click();
    await page.getByRole('option', { name: /^Materials/ }).click();
    await page.getByRole('option', { name: material.name, exact: false }).click(); }
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: objective.text, exact: false }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(nativeInstruction);
  const created = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start learning activity', exact: true }).click(); const creation = await created;
  expect(creation.request().postDataJSON()).toMatchObject({ materialIds: ids, objectiveIds: [objective._id], contextCourse: false });
  const sessionId = (await data(creation)).session.id;
  const readSession = async () => (await data(await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`))).session;
  const settled = async (wanted: string) => { await expect.poll(async () => { const value = await readSession();
    if (value.status === 'needs_attention') throw Error('IFRAME_UI_NATIVE_NEEDS_ATTENTION'); return value.status; }, { timeout: 60000 }).toBe(wanted); };
  await settled('awaiting_approval'); expect((await readSession()).nativePlan.library).toBe('H5P.IFrameEmbed 1.0');
  expect((await fixtureProof(request)).counts.nativeDraft).toBe(0);
  await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).click(); await settled('ready');
  const candidate = await readSession(), version = candidate.versions.find((item: any) => item.id === candidate.candidateVersionId);
  expect(version.state).toBe('candidate'); expect(version.iframeText).toMatchObject({ available: true, questionText: samples.native.questionText,
    readingText: samples.native.content.readingText, explanation: samples.native.explanation }); references(version.sourceReferences, ids, pdf._id);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  const nativePanel = page.getByRole('region', { name: "This version's IFrame reading", exact: true });
  expect(await nativePanel.getByRole('region', { name: 'Reading text', exact: true }).locator('p').textContent()).toBe(samples.native.content.readingText);
  expect(await nativePanel.getByRole('region', { name: 'Reading task', exact: true }).locator('p').textContent()).toBe(samples.native.questionText);
  expect(await nativePanel.getByRole('region', { name: 'Activity notes', exact: true }).locator('p').textContent()).toBe(samples.native.explanation);
  observations.nativeReading = await readNativeText(page, request, page.frameLocator('iframe[title^="Preview "]'), samples.native.content.readingText, false);
  await page.getByRole('tab', { name: 'Questions & sources', exact: true }).click();
  expect(await nativePanel.getByRole('region', { name: 'Reading text', exact: true }).locator('p').textContent()).toBe(samples.native.content.readingText);
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => { const value = await readSession(); return [value.currentVersionId, value.candidateVersionId]; }, { timeout: 30000 }).toEqual([version.id, null]);
  const finalCounts = (await fixtureProof(request)).counts; await page.reload();
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  expect(await page.getByRole('region', { name: 'Reading text', exact: true }).locator('p').textContent()).toBe(samples.native.content.readingText);
  const reloaded = await readSession(); expect(reloaded.versions.find((item: any) => item.id === version.id).state).toBe('accepted');
  const nativeDownload = await request.get(`${api}/h5p-editor/contents/${version.contentId}/download`); expect(nativeDownload.ok()).toBe(true);
  const nativePackage = await nativeDownload.body(); observations.nativePackage = packageBytes(nativePackage, samples.native.content.readingText);
  await test.info().attach('native-iframe.h5p', { body: nativePackage, contentType: 'application/zip' });
  const proof = await fixtureProof(request); expect(proof.counts).toEqual(finalCounts); expect(proof.violations).toEqual([]);
  for (const key of ['profile', 'digest', 'objectives', 'blueprint', 'normalDraft', 'normalReview', 'nativeDraft', 'nativeReview']) expect(proof.counts[key]).toBe(1);
  for (const [key, cap] of Object.entries(caps)) expect(proof.counts[key]).toBeLessThanOrEqual(cap as number);
  expect(errors).toEqual([]); expect(forbidden).toEqual([]);
  await test.info().attach('iframe-ui-proof', { body: Buffer.from(JSON.stringify({ ...observations, counts: proof.counts,
    normalEditedAndReloaded: true, nativeAcceptedAndReloaded: true, realProviderAcceptance: false, externalCalls: 0 }, null, 2)), contentType: 'application/json' });
  await test.info().attach('iframe-ui-owned-app-state', { body: Buffer.from(JSON.stringify({ materialParsers: indexed.map((item: any) => ({ id: item._id,
    type: item.type, processingMetadata: item.processingMetadata })), objective, normalQuestion: question, acceptedNativeVersion: reloaded.versions.find((item: any) => item.id === version.id),
    generationRequestId: submissions[0], nativeTextSHA256: hash(Buffer.from(samples.native.content.readingText)) }, null, 2)), contentType: 'application/json' });
});
