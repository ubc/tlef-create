import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { source, objective as expectedObjective, normalRowInstruction, nativeInstruction, caps } from './support/arScavengerFixture.mjs';
import { api, data, processed, uploads, references, fixtureProof, assertARPreserved, assertARImported, findNativeARFrame, startActualAR, assertARCamera, assertActualARReading, scanActualARMarker } from './support/arScavengerUi';
import { skipTutorials } from './support/groundedGeneration';

test('AR actual owned import, normal pin/RAG and saved native revision/Accept with SDK permissions', async ({ page, request, context, browser }) => {
  const runId = process.env.CREATE_AR_UI_RUN_ID!, output = path.resolve('output/h5p-ar-workflow', runId);
  const isolation = JSON.parse(await fs.readFile(path.join(output, 'isolation.json'), 'utf8'));
  const sinkURL = isolation.fixtureOrigin + '/ar-link-sink', errors: string[] = [], forbidden: string[] = [], generated: any[] = [];
  await context.grantPermissions(['camera'], { origin: 'http://localhost:8166' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (['http://localhost:8165', 'http://localhost:8166'].includes(url.origin) || ['data:', 'blob:', 'about:'].includes(url.protocol)
      || url.href === sinkURL && route.request().method() === 'GET') return route.continue();
    forbidden.push('NON_OWNED_BROWSER_DESTINATION'); await route.abort();
  });
  context.on('page', owned => owned.on('pageerror', () => errors.push('BROWSER_PAGE_ERROR')));
  page.on('pageerror', () => errors.push('BROWSER_PAGE_ERROR'));
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/streaming/generate-questions')) generated.push(req.postDataJSON()); });
  const folder = (await data(await request.post(`${api}/folders`, { data: { name: 'AR fictional Cedar field course', quizCount: 1 } }))).folder;
  const quizId = folder.quizzes[0]._id, observations: any = { fixtureOnly: true, realProviderAcceptance: false, externalProviderRequests: 0, browserVersion: browser.version() };
  await test.step('Actual same-origin authenticated browser and course readiness', async () => {
    const auth = page.waitForResponse(response => response.url() === 'http://localhost:8166/api/create/auth/me' && response.request().method() === 'GET', { timeout: 18000 })
      .then(async response => { expect(response.ok()).toBe(true); expect((await response.json()).data).toMatchObject({ authenticated: true, user: { cwlId: 'ar-ui-admin' } }); });
    const authenticated = auth.then(() => null, () => 'AR_UI_BROWSER_AUTH_UNCONFIRMED');
    await page.goto(`/course/${folder._id}`, { timeout: 18000 }); if (await authenticated) throw Error('AR_UI_BROWSER_AUTH_UNCONFIRMED');
    await skipTutorials(page); await expect(page.getByRole('heading', { name: folder.name, exact: true })).toBeVisible({ timeout: 18000 });
    await expect(page.getByRole('button', { name: 'Add Text', exact: true })).toBeVisible({ timeout: 18000 });
  }, { timeout: 20000 });
  await page.getByRole('button', { name: 'Add Text', exact: true }).click();
  await page.getByPlaceholder('Paste your text content here...').fill(source.text);
  const textResponse = page.waitForResponse(response => response.url().endsWith('/materials/text') && response.request().method() === 'POST');
  await page.locator('.text-form').getByRole('button', { name: 'Add Text', exact: true }).click();
  const materials = [(await data(await textResponse)).material];
  // The real upload input is single-file: each submission has its own response.
  for (const file of await uploads()) {
    const response = page.waitForResponse(value => value.url().endsWith('/materials/upload') && value.request().method() === 'POST');
    await page.locator('.material-upload input[type="file"]').setInputFiles(file);
    materials.push(...(await data(await response)).materials);
  }
  expect(materials).toHaveLength(3);
  await Promise.all(materials.map(material => processed(request, material._id)));
  const ids = materials.map(material => String(material._id));
  const indexed = (await data(await request.get(`${api}/materials/folder/${folder._id}`))).materials;
  expect(indexed).toHaveLength(3); expect(new Set(indexed.map((item: any) => item.type))).toEqual(new Set(['text', 'pdf', 'docx']));
  for (const material of indexed) {
    expect(material.processingMetadata.embeddingCollection).toBe('create-ar-ui-' + runId);
    expect(material.processingMetadata.chunkCount).toBeGreaterThan(0);
    expect(material.processingMetadata.embeddedChunkCount).toBe(material.processingMetadata.chunkCount);
    const preview = await data(await request.get(`${api}/materials/${material._id}/preview`)); expect(preview.chunkCount).toBeGreaterThan(0);
    for (const fact of material.type === 'pdf' ? ['sunrise', 'noon', 'sunset'] : material.type === 'docx' ? ['arlen', 'veska', 'noren', '中文 café'] : ['inspections', 'hazards', 'nira', 'vesta', 'loren']) expect(preview.content).toContain(fact);
  }
  const pdf = indexed.find((material: any) => material.type === 'pdf'); expect(pdf.processingMetadata.pageCount).toBe(2);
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

  const imported: Record<string, any> = {}, baselines: Record<string, Buffer> = {}; observations.imports = {};
  for (const kind of ['model', 'link']) {
    await page.goto(`/h5p-studio?quizId=${quizId}&courseId=${folder._id}`); await skipTutorials(page);
    const response = page.waitForResponse(value => value.url().endsWith('/h5p-editor/contents/import') && value.request().method() === 'POST');
    await page.locator('input[type="file"][accept*=".h5p"]').setInputFiles(path.join(output, `teacher-${kind}.h5p`));
    imported[kind] = (await data(await response)).content; expect(imported[kind].mainLibrary).toBe('H5P.ARScavenger');
    const baseline = await request.get(`${api}/h5p-editor/contents/${imported[kind].contentId}/download`); expect(baseline.ok()).toBe(true);
    baselines[kind] = await baseline.body();
    observations.imports[kind] = assertARImported(baselines[kind], await fs.readFile(path.join(output, `teacher-${kind}.h5p`)));
    await test.info().attach('imported-' + kind + '.h5p', { body: baselines[kind], contentType: 'application/zip' });
  }
  const preGenerationProof = await fixtureProof(request);
  expect(preGenerationProof.counts.normalDraft).toBe(0); expect(preGenerationProof.counts.nativeDraft).toBe(0); expect(preGenerationProof.counts.blueprint).toBe(0); expect(preGenerationProof.violations).toEqual([]);
  await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=generation`);
  await page.locator('label.pedagogical-stream').filter({ has: page.getByRole('radio', { name: 'SUPPORT', exact: true }) }).click();
  await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Standalone', exact: true }) }).click();
  const update = page.getByRole('button', { name: 'Update plan', exact: true }); if (await update.isVisible()) await update.click();
  await addManualBlueprintRow(page, 'ar-scavenger');
  await expect(page.locator('.plan-col-type select').first()).toHaveValue('ar-scavenger');
  await expect(page.locator('.plan-col-lo select').first()).toHaveValue(objective._id);
  const manualCount = page.locator('.plan-col-count input.count-input').first(); await expect(manualCount).toBeEnabled({ timeout: 30000 }); await manualCount.fill('1'); await manualCount.press('Tab');
  await page.locator('details.plan-row-details summary').first().click();
  await page.getByLabel('Focus Area', { exact: true }).fill(normalRowInstruction);
  await page.getByLabel('Focus Area', { exact: true }).press('Tab');
  await page.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(imported.model.contentId);
  const pinnedResponse = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/media-templates/pin`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Use saved media template', exact: true }).click();
  const pinned = (await data(await pinnedResponse)).template; expect(pinned.textSlots).toHaveLength(3); expect(pinned.modelCount).toBe(1);
  await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(pinned.id);
  await expect(page.getByRole('button', { name: 'Generate 1 Question', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 60000 });
  const questions = (await data(await request.get(`${api}/questions/quiz/${quizId}`))).questions; expect(questions).toHaveLength(1); const question = questions[0];
  expect(question.type).toBe('ar-scavenger'); expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f0-9]{24}$/);
  expect(question.generationMetadata.nativeTemplateVersionId).toBe(pinned.id); references(question.generationMetadata.sourceReferences, ids, pdf._id);
  expect(generated).toHaveLength(1); expect(generated[0].questionConfigs[0]).toMatchObject({ questionType: 'ar-scavenger', nativeTemplateVersionId: pinned.id });
  expect(generated[0].questionConfigs[0].customPrompt).toContain(normalRowInstruction);
  const normalDraft = (await fixtureProof(request)).drafts.normal, normalTexts = normalDraft.content.textPatches.map((item: any) => item.text);
  const normalReading = page.getByRole('region', { name: 'AR reading text', exact: true });
  for (const [index, label] of ['Start introduction', 'Marker 1 reading', 'End outro'].entries()) expect(await normalReading.getByRole('region', { name: label, exact: true }).locator('p').textContent()).toBe(normalTexts[index]);
  const resolved = page.waitForResponse(response => response.url().endsWith('/reference/resolve') && response.request().method() === 'POST');
  await page.locator('.question-item').first().locator('.source-reference-summary').click(); expect(ids).toContain(String((await data(await resolved)).materialId));
  await page.getByRole('button', { name: 'Close source preview', exact: true }).click();
  await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
  const normalFrame = await findNativeARFrame(page); await startActualAR(normalFrame);
  await normalFrame.waitForFunction(() => (window as any).H5P.instances.find((root: any) => root.libraryInfo?.machineName === 'H5P.ARScavenger').content.currentInstanceId === 0, null, { timeout: 90000 });
  observations.normalCamera = await assertARCamera(normalFrame);
  observations.normalReading = await assertActualARReading(page, normalFrame, normalTexts[1], 'normal');
  await page.screenshot({ path: path.join(output, 'normal-ar.png'), fullPage: true });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
  observations.normalPackage = assertARPreserved(await fs.readFile((await (await download).path())!), baselines.model, normalTexts);

  // Exercise the actual normal Open in Studio saver before revising the original teacher source.
  await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`);
  const opened = page.waitForResponse(response => response.url().endsWith(`/contents/from-quiz/${quizId}`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Advanced H5P Editor', exact: true }).click(); const normalStudio = (await data(await opened)).content;
  const normalSaved = await request.get(`${api}/h5p-editor/contents/${normalStudio.contentId}/download`); expect(normalSaved.ok()).toBe(true);
  observations.normalStudioPackage = assertARPreserved(await normalSaved.body(), baselines.model, normalTexts);

  await page.goto(`/h5p-studio?contentId=${imported.model.contentId}&quizId=${quizId}&courseId=${folder._id}`);
  await expect(page.getByRole('button', { name: 'Revise with AI', exact: true })).toBeEnabled({ timeout: 40000 });
  const beforeAdoption = (await fixtureProof(request)).counts;
  const created = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click(); const creation = await created;
  expect(creation.request().postDataJSON()).toMatchObject({ templateContentId: imported.model.contentId, materialIds: [], objectiveIds: [], courseId: folder._id });
  const sessionId = (await data(creation)).session.id;
  const readSession = async () => (await data(await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`))).session;
  const adopted = await readSession(); expect(adopted.status).toBe('ready'); expect(adopted.currentVersionId).toBeTruthy(); expect(adopted.candidateVersionId).toBeNull();
  expect((await fixtureProof(request)).counts).toEqual(beforeAdoption);
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  for (const material of materials) { await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click(); await page.getByRole('option', { name: material.name, exact: false }).click(); }
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click(); await page.getByRole('option', { name: objective.text, exact: false }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(nativeInstruction);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(async () => { const value = await readSession(); if (value.status === 'needs_attention') throw Error('AR_UI_NATIVE_NEEDS_ATTENTION'); return !!value.candidateVersionId && value.status; }, { timeout: 90000 }).toBe('ready');
  const candidate = await readSession(), version = candidate.versions.find((value: any) => value.id === candidate.candidateVersionId);
  expect(candidate.currentVersionId).toBe(adopted.currentVersionId); expect(candidate.materialIds.sort()).toEqual(ids.sort()); expect(candidate.objectiveIds).toEqual([objective._id]);
  expect(version.arScavengerText.available).toBe(true); const nativeTexts = (await fixtureProof(request)).drafts.native.content.textPatches.map((item: any) => item.text);
  expect(version.arScavengerText.slots.map((slot: any) => slot.text)).toEqual(nativeTexts);
  expect(await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).count()).toBe(0);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  const panel = page.getByRole('region', { name: "This version's AR reading", exact: true });
  for (const text of nativeTexts) await expect(panel).toContainText(text);
  const nativeFrame = await findNativeARFrame(page); await startActualAR(nativeFrame);
  await nativeFrame.waitForFunction(() => (window as any).H5P.instances.find((root: any) => root.libraryInfo?.machineName === 'H5P.ARScavenger').content.currentInstanceId === 0, null, { timeout: 90000 });
  observations.nativeSDKCamera = await assertARCamera(nativeFrame);
  observations.nativeReading = await assertActualARReading(page, nativeFrame, nativeTexts[1], 'native');
  await page.screenshot({ path: path.join(output, 'native-ar.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Questions & sources', exact: true }).click(); for (const text of nativeTexts) await expect(panel).toContainText(text);
  const beforeAccept = (await fixtureProof(request)).counts;
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => { const value = await readSession(); return [value.currentVersionId, value.candidateVersionId]; }, { timeout: 30000 }).toEqual([version.id, null]);
  await page.reload(); const accepted = await readSession(); expect(accepted.versions.find((item: any) => item.id === version.id).state).toBe('accepted');
  const nativeDownload = await request.get(`${api}/h5p-editor/contents/${version.contentId}/download`); expect(nativeDownload.ok()).toBe(true);
  observations.nativePackage = assertARPreserved(await nativeDownload.body(), baselines.model, nativeTexts);
  expect((await fixtureProof(request)).counts).toEqual(beforeAccept);

  // Separate imported Link family: actual Studio SDK permission lane, no AI.
  const deviceResponse = page.waitForResponse(response => response.url() === `http://localhost:8166/api/create/h5p-editor/contents/${imported.link.contentId}/device-profile` && response.request().method() === 'GET', { timeout: 30000 }).then(value => value, () => null);
  const playerResponse = page.waitForResponse(response => response.url() === `http://localhost:8166/api/create/h5p-editor/contents/${imported.link.contentId}/preview` && response.request().method() === 'GET', { timeout: 40000 }).then(value => value, () => null);
  await page.goto(`/h5p-studio?contentId=${imported.link.contentId}&view=preview&quizId=${quizId}&courseId=${folder._id}`);
  const device = await deviceResponse; expect(device).not.toBeNull(); expect(await data(device!)).toEqual({ camera: true, recording: false, popups: true });
  const player = await playerResponse; expect(player).not.toBeNull(); expect(player!.ok()).toBe(true); expect(player!.request().redirectedFrom()).toBeNull();
  expect(player!.headers()['content-security-policy']).toBe('sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  expect(player!.headers()['permissions-policy']).toBe('camera=(self), microphone=()'); expect(player!.headers()['x-frame-options']).toBe('SAMEORIGIN');
  const outer = page.locator('iframe.h5p-studio-preview'); await expect(outer).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  expect(await outer.getAttribute('allow')).toContain("camera 'self'");
  const linkFrame = await findNativeARFrame(page); await startActualAR(linkFrame);
  observations.linkScan = await scanActualARMarker(linkFrame, 3);
  const anchor = linkFrame.locator('.h5p-ar-scavenger-content-action-library-wrapper.h5p-link > a:visible'); await expect(anchor).toBeVisible();
  const originalAnchor = await anchor.elementHandle(); expect(originalAnchor).not.toBeNull();
  const link = await anchor.evaluate(node => { const root = (window as any).H5P.instances.find((value: any) => value.libraryInfo?.machineName === 'H5P.ARScavenger'), raw = root.content.instanceDOMs[3], wrapper = raw?.jquery ? raw.get(0) : raw;
    return { owned: wrapper === node.parentElement && wrapper.contains(node) && wrapper.querySelector('a') === node, href: (node as HTMLAnchorElement).href,
      library: root.content.instances[3].libraryInfo.versionedName, nativeURL: root.content.instances[3].getUrl(),
      target: (node as HTMLAnchorElement).target, rel: node.getAttribute('rel'), policy: (node as HTMLAnchorElement).referrerPolicy }; });
  expect(link).toEqual({ owned: true, href: sinkURL, library: 'H5P.Link 1.3', nativeURL: sinkURL, target: '_blank', rel: 'noopener noreferrer', policy: 'no-referrer' });
  expect(await anchor.evaluate((node, original) => node === original, originalAnchor)).toBe(true);
  observations.linkCamera = await assertARCamera(linkFrame);
  await page.screenshot({ path: path.join(output, 'sdk-link-before.png'), fullPage: true });
  const popupEvent = context.waitForEvent('page'); await anchor.click(); const popup = await popupEvent;
  await popup.waitForURL(sinkURL, { waitUntil: 'domcontentloaded', timeout: 10000 }); expect(popup.url()).toBe(sinkURL);
  observations.popup = await popup.evaluate(() => ({ openerNull: window.opener === null, referrer: document.referrer, text: document.body.innerText }));
  expect(observations.popup).toEqual({ openerNull: true, referrer: '', text: 'Local synthetic reference opened.' });
  observations.nativeLinkTrusted = await linkFrame.evaluate(() => (window as any).__AR_PRODUCTION_QA.trusted);
  expect(observations.nativeLinkTrusted.some((value: any) => value.trusted && value.type === 'click' && value.tag === 'A' && value.text === 'Open local safety reference')).toBe(true);
  await popup.screenshot({ path: path.join(output, 'sdk-link-popup.png'), fullPage: true }); await popup.close();
  const proof = await fixtureProof(request); expect(proof.sinkRequests).toEqual([{ method: 'GET', refererEmpty: true, originEmpty: true }]);
  expect(proof.hubMetadataRequests.length).toBeGreaterThan(0); expect(proof.hubMetadataRequests.every((value: any) => value.action === 'content-hub-metadata-cache' && value.language === null)).toBe(true);
  expect(proof.counts).toEqual(beforeAccept); expect(proof.violations).toEqual([]); expect(errors).toEqual([]); expect(forbidden).toEqual([]);
  expect(proof.counts.blueprint).toBe(0);
  for (const key of ['profile', 'digest', 'objectives', 'agent', 'normalDraft', 'normalReview', 'nativeDraft', 'nativeReview']) expect(proof.counts[key]).toBe(1);
  for (const [key, maximum] of Object.entries(caps)) expect(proof.counts[key]).toBeLessThanOrEqual(maximum as number);
  await test.info().attach('ar-full-app-proof', { body: Buffer.from(JSON.stringify({ ...observations, counts: proof.counts, selectedMaterials: ids, savedObjective: objective._id,
    manualTemplateBlueprint: true, autoBlueprintSupportedForAR: false, currentVersionRevisionDirectCandidate: true, extraInitialPlanApprovalManufactured: false, physicalCamera: false, modelVisualMeaningAccepted: false })), contentType: 'application/json' });
});
