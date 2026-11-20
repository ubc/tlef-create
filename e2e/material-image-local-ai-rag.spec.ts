import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { loadMaterialImageLocalRun, source, normalInstruction, nativeInstruction, caps } from './support/materialImageLocalFixture.mjs';
import { api, data, processed, references, nativeQuestion, packageBytes, fixtureProof, hash } from './support/materialImageLocalUi';
import { safeBrowserRequestFailure } from './support/audioLocalDiagnostics.mjs';
import { skipTutorials } from './support/groundedGeneration';

test('uploaded PDF and DOCX pictures ground distinct normal and native chat questions through real material import/RAG', async ({ page, request, context, browser }) => {
  const run = await loadMaterialImageLocalRun(), forbidden: string[] = [], errors: string[] = [], submissions: string[] = [];
  const browserFailures: ReturnType<typeof safeBrowserRequestFailure>[] = [];
  page.on('requestfailed', req => { if (browserFailures.length < 30) browserFailures.push(safeBrowserRequestFailure({ url: req.url(), method: req.method(), errorText: req.failure()?.errorText })); });
  await context.route('**/*', async route => {
    if (!['http://localhost:8151', 'http://localhost:8152'].includes(new URL(route.request().url()).origin)) { forbidden.push('NON_LOOPBACK_BROWSER_REQUEST'); await route.abort(); return; }
    await route.continue();
  });
  page.on('pageerror', () => errors.push('BROWSER_PAGE_ERROR'));
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/streaming/generate-questions')) submissions.push(req.postDataJSON().requestId); });
  const folder = (await data(await request.post(`${api}/folders`, { data: { name: 'Material image UI fictional Lumen course', quizCount: 1 } }))).folder;
  const quizId = folder.quizzes[0]._id, observations: Record<string, unknown> = { proofKind: 'real-react-and-app-with-loopback-vision-model',
    fixtureOnly: true, realProviderAcceptance: false, browserVersion: browser.version(), externalProviderRequests: 0 };
  const ready = { authenticated: false, courseVisible: false, status: null as number | null };
  try {
    await test.step('Actual same-origin Passport session and React course page', async () => {
      const auth = page.waitForResponse(response => response.url() === 'http://localhost:8152/api/create/auth/me' && response.request().method() === 'GET', { timeout: 18000 })
        .then(async response => { ready.status = response.status(); expect(response.ok()).toBe(true);
          expect((await response.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'material-image-local-ui-admin' } }); ready.authenticated = true; });
      const settled = auth.then(() => null, () => 'MATERIAL_IMAGE_UI_BROWSER_AUTH_UNCONFIRMED');
      await page.goto(`/course/${folder._id}`, { timeout: 18000 }); if (await settled) throw new Error('MATERIAL_IMAGE_UI_BROWSER_AUTH_UNCONFIRMED');
      await skipTutorials(page); await expect(page.getByRole('heading', { name: folder.name, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Course Materials', exact: true })).toBeVisible(); ready.courseVisible = true;
    }, { timeout: 20000 });
  } finally { await fs.writeFile(test.info().outputPath('browser-readiness.json'), JSON.stringify({ ...ready, requestFailures: browserFailures, sensitiveValuesRetained: false }, null, 2)); }
  await page.getByRole('button', { name: 'Add Text', exact: true }).click();
  await page.getByPlaceholder('Paste your text content here...').fill(source.text);
  const textResponse = page.waitForResponse(response => response.url().endsWith('/materials/text') && response.request().method() === 'POST');
  await page.locator('.text-form').getByRole('button', { name: 'Add Text', exact: true }).click();
  const textMaterial = (await data(await textResponse)).material; await processed(request, textMaterial._id);
  const sourceFiles = run.uploads;
  for (const file of sourceFiles) await test.info().attach('source-' + file.name, { body: file.buffer, contentType: file.mimeType });
  const uploaded = Promise.all(sourceFiles.map(file => page.waitForResponse(async response => {
    if (!response.url().endsWith('/materials/upload') || response.request().method() !== 'POST') return false;
    const payload = await response.json(); return payload?.data?.materials?.some((material: any) => material.originalFileName === file.name);
  }, { timeout: 30000 })));
  await page.locator('.material-upload input[type="file"]').setInputFiles(sourceFiles);
  const responses = await uploaded; expect(new Set(responses.map(response => response.request())).size).toBe(2);
  const fileMaterials = (await Promise.all(responses.map(response => data(response)))).flatMap(value => value.materials);
  expect(fileMaterials).toHaveLength(2); expect(new Set(fileMaterials.map((material: any) => material._id)).size).toBe(2);
  const materials = [textMaterial, ...fileMaterials], ids = materials.map(material => String(material._id));
  for (const material of materials) await processed(request, material._id);
  const indexed = (await data(await request.get(`${api}/materials/folder/${folder._id}`))).materials;
  expect(indexed).toHaveLength(3); expect(new Set(indexed.map((material: any) => material.type))).toEqual(new Set(['text', 'pdf', 'docx']));
  for (const material of indexed) {
    expect(material.processingMetadata.embeddingCollection).toMatch(/^create-material-image-local-ui-/);
    expect(material.processingMetadata.chunkCount).toBeGreaterThan(0); expect(material.processingMetadata.embeddedChunkCount).toBe(material.processingMetadata.chunkCount);
    const preview = await data(await request.get(`${api}/materials/${material._id}/preview`)); expect(preview.chunkCount).toBeGreaterThan(0); expect(preview.content).toContain('Lumen');
  }
  const pdf = indexed.find((material: any) => material.type === 'pdf'), docx = indexed.find((material: any) => material.type === 'docx');
  const pdfInventory = await data(await request.get(`${api}/materials/${pdf._id}/images`)), docxInventory = await data(await request.get(`${api}/materials/${docx._id}/images`));
  expect(pdfInventory.extraction).toMatchObject({ status: 'ready', imageCount: 1, pageCount: 1 });
  expect(docxInventory.extraction).toMatchObject({ status: 'ready', imageCount: 1 });
  const normalImage = pdfInventory.images[0], nativeImage = docxInventory.images[0];
  expect(normalImage).toMatchObject({ sourceKind: 'pdf-page-render', pageNumber: 1, sha256: run.samples.normal.imageSHA256 });
  expect(nativeImage).toMatchObject({ sourceKind: 'docx-embedded', docxImageIndex: 1, sha256: run.samples.native.imageSHA256 });
  expect(nativeImage.pageNumber).toBeUndefined(); expect(normalImage.sha256).not.toBe(nativeImage.sha256);
  for (const image of [normalImage, nativeImage]) expect(hash(await (await request.get(`${api}/materials/${image.materialId}/images/${image.imageId}`)).body())).toBe(image.sha256);
  await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=materials`);
  for (const material of materials) {
    const assigned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/materials`) && response.request().method() === 'PUT');
    await page.locator('.material-assignment-card').filter({ hasText: material.name }).getByText('Click to assign', { exact: true }).click(); expect((await assigned).ok()).toBe(true);
  }
  await page.getByRole('button', { name: 'Next: Set Learning Objectives' }).click();
  await page.getByRole('button', { name: 'Generate Complete Learning Objectives', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Next: Generate Questions' })).toBeVisible({ timeout: 60000 });
  const objectives = (await data(await request.get(`${api}/objectives/quiz/${quizId}`))).objectives; expect(objectives).toHaveLength(1);
  const objective = objectives[0]; expect(objective.text).toBe(run.objective.text);
  expect(objective.generationMetadata.sourceReferences.length).toBeGreaterThan(0);
  for (const ref of objective.generationMetadata.sourceReferences) expect(ids).toContain(String(ref.materialId));
  await page.getByRole('button', { name: 'Next: Generate Questions' }).click();
  await page.locator('label.pedagogical-stream').filter({ has: page.getByRole('radio', { name: 'ASSESS', exact: true }) }).click();
  await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Column', exact: true }) }).click();
  const update = page.getByRole('button', { name: 'Update plan', exact: true }); if (await update.isVisible()) await update.click();
  await addManualBlueprintRow(page, 'multiple-choice');
  const row = page.locator('.plan-editor-row'); await expect(row).toHaveCount(1);
  await row.locator('.plan-col-lo select').selectOption(objective._id);
  const count = row.locator('.plan-col-count input.count-input'); await count.fill('1'); await count.press('Tab');
  await row.getByText('Blueprint details', { exact: true }).click();
  const focus = row.getByLabel('Focus Area', { exact: true }); await focus.fill(normalInstruction); await focus.press('Tab');
  await row.getByRole('checkbox', { name: 'Use material image', exact: true }).check();
  const picture = row.getByRole('radio', { name: `${normalImage.materialName}: PDF page 1`, exact: true });
  const pictureCard = row.locator('label').filter({ has: page.getByRole('radio', { name: `${normalImage.materialName}: PDF page 1`, exact: true }) });
  await expect(picture).toBeVisible(); await expect.poll(() => pictureCard.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await picture.check(); await expect(picture).toHaveAttribute('aria-checked', 'true');
  const dispatch = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/streaming/generate-questions'));
  await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
  expect((await dispatch).postDataJSON().questionConfigs).toEqual([expect.objectContaining({ questionType: 'multiple-choice', learningObjectiveId: objective._id,
    materialImage: { materialId: normalImage.materialId, imageId: normalImage.imageId, sha256: normalImage.sha256 } })]);
  await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 60000 });
  const questions = (await data(await request.get(`${api}/questions/quiz/${quizId}`))).questions; expect(questions).toHaveLength(1);
  const question = questions[0]; expect(question.questionText).toBe(run.samples.normal.draft.questionText); expect(question.correctAnswer).toBe('Green');
  expect(question.content.materialImage).toMatchObject({ materialId: pdf._id, sha256: normalImage.sha256, imageId: normalImage.imageId });
  expect(question.generationMetadata.reviewSummary).toMatchObject({ mediaInspection: 'vision-performed', imageSHA256: normalImage.sha256,
    policyVersion: 'material-image-vision-review-v2', optionFeedbackChecks: run.samples.normal.draft.options.map((_option: any, optionIndex: number) => ({ optionIndex,
      chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true })),
    visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true } });
  references(question.generationMetadata.sourceReferences, ids, normalImage);
  await expect(page.locator('.question-item').first()).toContainText(question.questionText);
  await expect(page.locator('.question-item').first().getByRole('img', { name: run.samples.normal.draft.alt, exact: true })).toBeVisible();
  const normalCounts = (await fixtureProof(request)).counts;
  await page.reload(); await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible();
  await expect(page.locator('.question-item').first().getByRole('img', { name: run.samples.normal.draft.alt, exact: true })).toBeVisible();
  expect((await fixtureProof(request)).counts).toEqual(normalCounts); expect(submissions).toHaveLength(1);
  const savedPlan = (await data(await request.get(`${api}/quizzes/${quizId}`))).quiz.settings.planItems;
  expect(savedPlan).toHaveLength(1); expect(savedPlan[0].materialImage).toEqual({ materialId: normalImage.materialId, imageId: normalImage.imageId, sha256: normalImage.sha256 });
  await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
  const normalFrame = page.frameLocator('iframe[title="H5P Quiz Preview"]');
  observations.normalNativePlay = await nativeQuestion(page, request, normalFrame, run.samples.normal, true);
  await page.screenshot({ path: test.info().outputPath('normal-material-image-preview.png'), fullPage: true });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
  const normalPackage = await fs.readFile((await (await download).path())!); observations.normalExport = packageBytes(normalPackage, run.samples.normal, 'H5P.Column');
  await fs.writeFile(test.info().outputPath('normal-material-image.h5p'), normalPackage);
  expect((await fixtureProof(request)).counts).toEqual(normalCounts);

  await page.goto(`/h5p-studio?create=workspace&courseId=${folder._id}`); await skipTutorials(page);
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  await page.getByRole('button', { name: `Remove context ${folder.name}`, exact: true }).click();
  const nativeMaterials = [textMaterial, docx], nativeIds = nativeMaterials.map(material => String(material._id));
  for (const material of nativeMaterials) {
    await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
    await page.getByRole('option', { name: material.name, exact: false }).click();
  }
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: objective.text, exact: false }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(nativeInstruction);
  const created = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start learning activity', exact: true }).click();
  const creation = await created; expect(creation.request().postDataJSON()).toMatchObject({ materialIds: nativeIds, objectiveIds: [objective._id], contextCourse: false });
  const sessionId = (await data(creation)).session.id;
  const readSession = async () => (await data(await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`))).session;
  const settled = async (wanted: string) => { await expect.poll(async () => { const value = await readSession();
    if (value.status === 'needs_attention') throw new Error('MATERIAL_IMAGE_UI_NATIVE_NEEDS_ATTENTION'); return value.status; }, { timeout: 60000 }).toBe(wanted); };
  await settled('awaiting_approval');
  const proposed = await readSession();
  expect(proposed.nativePlan).toMatchObject({ library: 'H5P.MultiChoice 1.16', materialImage: {
    materialId: nativeImage.materialId, imageId: nativeImage.imageId, sha256: nativeImage.sha256, sourceKind: 'docx-embedded' } });
  expect(proposed.teachingBrief.objectives.map((goal: any) => ({ id: goal.id, text: goal.text }))).toEqual([{ id: objective._id, text: objective.text }]);
  expect(new Set(proposed.teachingBrief.materials.map((material: any) => material.id))).toEqual(new Set(nativeIds));
  expect(proposed.teachingBrief.materials.every((material: any) => material.readStatus === 'sampled')).toBe(true);
  expect(proposed.teachingBrief.scope.coverage).toBe('sampled');
  expect((await fixtureProof(request)).counts.nativeDraft).toBe(0); expect((await fixtureProof(request)).counts.nativeReview).toBe(0);
  const planCounts = (await fixtureProof(request)).counts;
  expect(planCounts.objectives).toBe(1); expect(planCounts.requirements).toBe(0); expect(planCounts.agent).toBe(3);
  const planningRequests = (await fixtureProof(request)).requests.filter((item: any) => item.kind === 'agent');
  const firstPlanning = planningRequests[0], thirdPlanning = planningRequests[2];
  expect(firstPlanning).toMatchObject({ beforeAnyNativeVision: true, planningImageInventory: { status: 'ready', pixelsRead: false,
    imageId: nativeImage.imageId, imageSHA256: nativeImage.sha256, sourceKind: 'docx-embedded' } });
  expect(planningRequests.every((item: any) => item.beforeAnyNativeVision === true && item.planningFullSelectedText === true)).toBe(true);
  expect(thirdPlanning.planningScopeHash).not.toBe(firstPlanning.planningScopeHash);
  expect(thirdPlanning.planningRequirementCheckScopeHash).toBe(thirdPlanning.planningScopeHash);
  expect(thirdPlanning.planningCapabilityScopeHash).toBe(thirdPlanning.planningScopeHash);
  expect(thirdPlanning.planningRequirementTopic).toBe('Identify the colour filling the lower half of the Lumen lower panel image.');
  expect(thirdPlanning.planningRequirementCheckBeforeCapability).toBe(true);
  expect(new Set(thirdPlanning.planningSourceMaterialIds)).toEqual(new Set(nativeIds));
  observations.nativePlanningScopeRefresh = { actualAgentDecisions: planningRequests.length, firstScopeHash: firstPlanning.planningScopeHash,
    currentScopeHash: thirdPlanning.planningScopeHash, freshCurrentFullTextAndImageInventory: true, currentRequirementsAndCapability: true,
    noVisionBeforeExplicitApproval: true };
  await page.getByRole('button', { name: 'Review plan', exact: true }).click();
  const plannedImage = page.getByRole('region', { name: 'Planned material image', exact: true }).getByRole('img');
  await expect(plannedImage).toBeVisible();
  await expect.poll(() => plannedImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const planned = await plannedImage.evaluate((image: HTMLImageElement) => ({ src: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight }));
  expect(planned.width).toBe(run.samples.native.width); expect(planned.height).toBe(run.samples.native.height);
  expect(new URL(planned.src).origin).toBe('http://localhost:8152');
  const plannedBytes = await (await request.get(planned.src)).body(); expect(hash(plannedBytes)).toBe(nativeImage.sha256);
  expect((await fixtureProof(request)).counts).toEqual(planCounts);
  observations.nativePlanImage = { actualImageLoaded: true, imageSHA256: hash(plannedBytes), beforeExplicitApproval: true };
  await page.screenshot({ path: test.info().outputPath('native-material-image-plan.png'), fullPage: true });
  await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).click(); await settled('ready');
  const candidate = await readSession(), version = candidate.versions.find((item: any) => item.id === candidate.candidateVersionId); expect(version.state).toBe('candidate');
  references(version.sourceReferences, nativeIds, nativeImage);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  const nativeFrame = page.frameLocator('iframe[title^="Preview "]');
  observations.nativeNativePlay = await nativeQuestion(page, request, nativeFrame, run.samples.native, false);
  await page.screenshot({ path: test.info().outputPath('native-material-image-preview.png'), fullPage: true });
  const beforeAccept = (await fixtureProof(request)).counts;
  await page.getByRole('tab', { name: 'Questions & sources', exact: true }).click();
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => { const value = await readSession(); return [value.currentVersionId, value.candidateVersionId]; }).toEqual([version.id, null]);
  await page.reload(); await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  const accepted = await readSession(); expect(accepted.versions.find((item: any) => item.id === version.id).state).toBe('accepted');
  await expect(nativeFrame.getByRole('img', { name: run.samples.native.draft.alt, exact: true })).toBeVisible();
  const nativePackage = await (await request.get(`${api}/h5p-editor/contents/${version.contentId}/download`)).body(); observations.nativeExport = packageBytes(nativePackage, run.samples.native, 'H5P.MultiChoice');
  await fs.writeFile(test.info().outputPath('native-material-image.h5p'), nativePackage);
  const proof = await fixtureProof(request); expect(proof.counts).toEqual(beforeAccept); expect(proof.violations).toEqual([]);
  for (const key of ['profile', 'digest', 'objectives', 'normalDraft', 'normalReview', 'nativeDraft', 'nativeReview']) expect(proof.counts[key]).toBe(1);
  expect(proof.counts.requirements).toBe(0);
  expect(proof.counts.agent).toBe(3);
  for (const [key, cap] of Object.entries(caps)) expect(proof.counts[key]).toBeLessThanOrEqual(cap as number);
  for (const lane of ['normal', 'native']) expect(proof.requests.filter((item: any) => [lane + 'Draft', lane + 'Review'].includes(item.kind))
    .map((item: any) => item.imageSHA256)).toEqual([run.samples[lane].imageSHA256, run.samples[lane].imageSHA256]);
  expect(errors).toEqual([]); expect(forbidden).toEqual([]);
  await test.info().attach('material-image-ui-proof', { body: Buffer.from(JSON.stringify({ ...observations, counts: proof.counts,
    distinctPdfDocxPixelSHA256s: [normalImage.sha256, nativeImage.sha256], nativeAcceptedAndReloaded: true,
    allThreeMaterialsImportedAndIndexed: true, draftAndReviewSamePixels: true, noManualTemplate: true, newExternalCalls: 0 }, null, 2)), contentType: 'application/json' });
  await test.info().attach('material-image-ui-owned-app-state', { body: Buffer.from(JSON.stringify({ indexed: indexed.map((material: any) => ({
    id: material._id, type: material.type, processingMetadata: material.processingMetadata, imageExtraction: material.imageExtraction })),
    objective, normalQuestion: question, nativePlan: accepted.nativePlan, acceptedNativeVersion: accepted.versions.find((item: any) => item.id === version.id),
    generationRequestId: submissions[0] }, null, 2)), contentType: 'application/json' });
});
