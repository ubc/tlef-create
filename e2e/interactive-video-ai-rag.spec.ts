import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { verifyInteractiveVideoArchive } from './support/interactiveVideoAssertions.mjs';
import { createOwnedInteractiveVideoPackage, interactiveVideoOwnedFixture, interactiveVideoLumiSaveFixture, interactiveVideoGroundedFixture } from './support/interactiveVideoFixtures.mjs';
import { playOwnedInteractiveVideo } from './support/interactiveVideoPlayback.mjs';
import { createOwnedMemoryPackage, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Actual parser, Qdrant, jobs, UI and native playback; deterministic model/embedding
// transport only. Real-provider acceptance is a separate bounded supplement.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'interactive-video', purpose: 'SUPPORT',
  root: 'H5P.InteractiveVideo', library: 'H5P.InteractiveVideo 1.28', code: `RAGVIDEO19${kind.toUpperCase()}`,
  energy: ['VIDEOLUX', 'CLIPLUX', 'PLAYLUX'][index], sugar: ['VIDEOSAP', 'CLIPSAP', 'PLAYSAP'][index], organism: ['VIDEOLEAF', 'CLIPLEAF', 'PLAYLEAF'][index] }));
// Exercise AI revision across all grading profiles, including all eighteen
// protected action families, rather than inferring them from a graded source.
const profileFor = (item: GroundedCase) => item.kind === 'text' ? 'text-only' : item.kind === 'docx' ? 'all-actions' : 'graded';
const sourceFixture = (item: GroundedCase) => interactiveVideoOwnedFixture({ profile: profileFor(item) });
const groundedFixture = (item: GroundedCase) => interactiveVideoGroundedFixture(item, { profile: profileFor(item) });
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => expect(sourceText(item).length).toBeLessThan(300)); });
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20000);
  const receipt = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/); expect(receipt.collectionName).toBe(`create-e2e-materials-${receipt.runId}`);
  expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  await test.info().attach('interactive-video-allocation-receipt', { body: Buffer.from(JSON.stringify(receipt, null, 2)), contentType: 'application/json' });
});
test.afterEach(async () => {
  const receipt = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/); expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  const directory = path.join(receipt.storageRoot, 'uploads', 'e2e-fixture-errors');
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; return [] as string[]; });
  for (const name of files) {
    expect(name).toMatch(/^completion-[a-f\d-]+\.json$/i);
    await test.info().attach(`isolated-fixture-${name}`, { body: await readFile(path.join(directory, name)), contentType: 'application/json' });
  }
  expect(files, 'No deterministic model/embedding fixture errors may be hidden by a fallback.').toEqual([]);
});
async function playVideo(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, native = false) {
  const frame = await nativeFrameOf(locator.owner());
  const proof = await playOwnedInteractiveVideo(page, frame!, fixture, { requireRootIdentity: !native });
  await test.info().attach('interactive-video-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}
async function nativeFrameOf(iframe: Locator) {
  await iframe.scrollIntoViewIfNeeded();
  await expect(iframe).not.toHaveAttribute('src', 'about:blank');
  // The parent iframe survives its lazy child navigation; an initial blank
  // child body is destroyed as soon as the actual player page arrives.
  const element = await iframe.elementHandle(); expect(element).toBeTruthy();
  const frame = await element!.contentFrame(); expect(frame).toBeTruthy();
  // Layout changes in other players can move this frame offscreen. Readiness
  // polling must not depend on an offscreen frame receiving animation frames.
  await frame!.waitForFunction(() => (window as any).H5P?.instances?.some((root: any) =>
    root.libraryInfo?.machineName === 'H5P.InteractiveVideo' && root.controls && root.video?.isLoaded?.()), undefined, { polling: 100 });
  return frame!;
}
async function attachFrameDiagnostics(page: Page) {
  const frames = await Promise.all(page.frames().map(async frame => ({
    url: new URL(frame.url()).origin + new URL(frame.url()).pathname,
    box: await frame.frameElement().then(element => element.boundingBox()).catch(() => null),
    state: await frame.evaluate(() => ({ visibility: document.visibilityState, readyState: document.readyState,
      body: document.body?.innerText.slice(0, 4000),
      roots: (window as any).H5P?.instances?.map((root: any) => ({ library: root.libraryInfo?.machineName,
        contentId: root.contentId, subContentId: root.subContentId, controls: !!root.controls,
        videoLoaded: root.video?.isLoaded?.(), score: root.getScore?.(), max: root.getMaxScore?.() }))
    })).catch(error => ({ readError: String(error) }))
  })));
  await test.info().attach('interactive-video-frame-diagnostics', { body: Buffer.from(JSON.stringify(frames, null, 2)), contentType: 'application/json' });
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-interactive-video.h5p`, mimeType: 'application/zip', buffer: await createOwnedInteractiveVideoPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.InteractiveVideo');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-interactive-video-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.InteractiveVideo 1.28'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string) {
  expect(mainLibrary).toBe('H5P.InteractiveVideo'); expect(fixtures).toHaveLength(1); return verifyInteractiveVideoArchive(input, fixtures[0]);
}
async function assertPreviewPolicy(page: Page, kind: 'normal' | 'native', frame: FrameLocator) {
  const element = page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  await element.scrollIntoViewIfNeeded();
  expect(await element.getAttribute('allow') || '').not.toMatch(/microphone/);
  if (kind === 'normal') await expect(element).toHaveAttribute('sandbox', 'allow-scripts');
  else expect(await element.getAttribute('sandbox')).toBeNull();
  const boundary = await frame.locator('body').evaluate(() => ({ origin: window.origin, microphone: ((document as any).permissionsPolicy || (document as any).featurePolicy).allowsFeature('microphone') }));
  if (kind === 'normal') { expect(boundary.microphone).toBe(false); expect(boundary.origin).toBe('null'); }
  else {
    // Existing authenticated Lumi previews are ordinary same-origin frames.
    // Their browser-default device policy differs from generated opaque frames;
    // Interactive Video introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('interactive-video-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.interactiveVideo.assets.interactions[0].action.params.text = '<p>Changed original teacher timed reading after pinning.</p>';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy(); expect((await modelOf(request, contentId)).params.interactiveVideo.assets.interactions[0].action.params.text).toBe(changed.interactiveVideo.assets.interactions[0].action.params.text);
  const removed = await request.delete(`${api}/h5p-editor/contents/${contentId}`); expect(removed.ok(), await removed.text()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Interactive Video RAG ${item.kind} (${profileFor(item)}): normal AI and native chat preserve teacher media and native scoring policy`, async ({ page, request }) => {
  test.setTimeout(260000); const source = sourceFixture(item), expected = groundedFixture(item); let contentId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => { await verifyArchive(input, [expected], 'H5P.InteractiveVideo'); }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'interactive-video');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('interactive-video'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'interactive-video', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('interactive-video');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playVideo(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, slotCount: 2, imageCount: 1, audioCount: 0, videoCount: 2, textTrackCount: 1, scoringMode: 'source-native', hasSubmitScreen: true });
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.InteractiveVideo');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.InteractiveVideo');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [interactiveVideoLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playVideo(page, frame, request, expected);
      await verifySignedMediaAndScope(page, frame, request, context, expected);
    }
  });
});

async function verifySignedMediaAndScope(page: Page, frame: FrameLocator, request: APIRequestContext, context: GroundedContext, fixture: any) {
  const url = await frame.locator('body').evaluate(() => {
    const root = (window as any).__interactiveVideoProbe.root;
    return (window as any).H5P.getPath(root.params.interactiveVideo.video.files[0].path, root.contentId);
  });
  const signed = new URL(url, page.url()); expect(signed.pathname).toContain('/h5p-preview/media-assets/'); expect(signed.searchParams.get('token')).toBeTruthy();
  const anonymous = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const statuses: Record<string, unknown> = {};
  let otherFolder: any;
  try {
    const response = await anonymous.get(signed.href); statuses.signedAnonymous = response.status(); expect(response.status()).toBe(200);
    const bytes = await response.body(), expected = fixture.files.get(fixture.params.interactiveVideo.video.files[0].path);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(createHash('sha256').update(expected).digest('hex'));
    const head = await anonymous.head(signed.href); expect(head.status()).toBe(200); expect(Number(head.headers()['content-length'])).toBe(expected.length); statuses.signedHead = head.status();
    const ranged = await anonymous.get(signed.href, { headers: { Range: 'bytes=0-15' } }); expect(ranged.status()).toBe(206);
    expect(await ranged.body()).toEqual(expected.subarray(0, 16)); statuses.signedRange = ranged.status();
    const unsigned = new URL(signed); unsigned.search = ''; statuses.unsigned = (await anonymous.get(unsigned.href)).status(); expect(statuses.unsigned).toBe(403);
    const forged = new URL(signed); forged.searchParams.set('token', 'invalid-token'); statuses.forged = (await anonymous.get(forged.href)).status(); expect(statuses.forged).toBe(403);
    const folderResponse = await request.post(`${api}/folders`, { data: { name: 'Independent video reference scope', quizCount: 1 } }); expect(folderResponse.ok()).toBeTruthy(); otherFolder = (await folderResponse.json()).data.folder;
    const otherQuiz = otherFolder.quizzes[0]._id;
    const configured = await request.put(`${api}/quizzes/${otherQuiz}`, { data: { settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } }); expect(configured.ok(), await configured.text()).toBeTruthy();
    const version = context.question.content.nativeActivityVersionId;
    statuses.otherQuizSummary = (await request.get(`${api}/quizzes/${otherQuiz}/media-activities/${version}`)).status(); expect(statuses.otherQuizSummary).toBe(404);
    const added = await request.post(`${api}/questions`, { data: { quizId: otherQuiz, type: 'interactive-video', difficulty: 'easy', questionText: 'Unrelated video reference.', content: { nativeActivityVersionId: version } } });
    statuses.otherQuizReference = added.status(); expect(added.status()).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${otherQuiz}`)).json()).data.questions).toEqual([]);
  } finally {
    await test.info().attach('interactive-video-signed-media-scope', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    await anonymous.dispose(); if (otherFolder) await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only existing Text reading bodies using assigned course evidence. Preserve teacher video, timing, existing interactions, questions, keys, feedback, media, settings, metadata and licenses. Do not inspect images. Do not listen to audio. Do not watch or transcribe video.');
  const generated = page.waitForResponse(response => response.url().endsWith(`/questions/${context.question._id}/regenerate`) && response.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Regenerate Question', exact: true }).click();
  const response = await generated; expect(response.ok(), await response.text()).toBeTruthy();
  const body = response.request().postDataJSON(); expect(body.requestId).toMatch(/^[a-f\d-]{36}$/i);
  const question = (await response.json()).data.question;
  verifyReferenceQuestion(question); expect(question.content.nativeActivityVersionId).not.toBe(originalVersion);
  expect(question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
  expect(question.generationMetadata.useCustomPromptOnly).toBe(false);
  expect([...new Set(question.generationMetadata.generatedFrom)]).toEqual([context.material._id]);
  verifyReferences(question.generationMetadata.sourceReferences, item, context.material._id, context.decoyId, true);
  const replay = await request.post(`${api}/questions/${question._id}/regenerate`, { data: body }); expect(replay.ok(), await replay.text()).toBeTruthy();
  const replayed = (await replay.json()).data.question;
  for (const field of ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata', 'editHistory', 'updatedAt']) expect(replayed[field]).toEqual(question[field]);
  const conflict = await request.post(`${api}/questions/${question._id}/regenerate`, { data: { ...body, customPrompt: `${body.customPrompt} Different client intent.` } });
  expect(conflict.status()).toBe(409);
  context.question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  for (const field of ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata', 'editHistory', 'updatedAt']) expect(context.question[field]).toEqual(question[field]);
  const laterEdit = await request.put(`${api}/questions/${question._id}`, { data: { questionText: `${question.questionText} Teacher later edit.`,
    content: { nativeActivityVersionId: question.content.nativeActivityVersionId }, correctAnswer: null, explanation: question.explanation } });
  expect(laterEdit.ok(), await laterEdit.text()).toBeTruthy(); const editedQuestion = (await laterEdit.json()).data.question;
  const staleReplay = await request.post(`${api}/questions/${question._id}/regenerate`, { data: body }); expect(staleReplay.status()).toBe(409);
  context.question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  for (const field of ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata', 'editHistory', 'updatedAt']) expect(context.question[field]).toEqual(editedQuestion[field]);
  await verifyArchive(await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-interactive-video-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
    questionId: question._id, originalVersion, regeneratedVersion: question.content.nativeActivityVersionId,
    replayedVersion: replayed.content.nativeActivityVersionId, unchangedUpdatedAt: replayed.updatedAt,
    unchangedEditHistory: replayed.editHistory, changedIntentStatus: conflict.status(), laterEditReplayStatus: staleReplay.status(), sourceReferences: question.generationMetadata.sourceReferences,
    templateId, selectedMaterialId: context.material._id }, null, 2)), contentType: 'application/json' });
}

async function runNativeChatRevision(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any, expected: any) {
  // Canonical adoption copies an existing owned native activity as the accepted
  // baseline. It performs no generation and never seeds a version through DB QA.
  await page.goto(`/h5p-studio?contentId=${sourceId}&courseId=${context.folder._id}&quizId=${context.quizId}`); await skipTutorials(page);
  const adoption = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click();
  const adopted = await adoption, adoptionRequest = adopted.request().postDataJSON();
  expect(adoptionRequest).toMatchObject({ templateContentId: sourceId, courseId: context.folder._id, quizId: context.quizId, mode: 'explore', materialIds: [], objectiveIds: [] });
  expect(adopted.ok(), await adopted.text()).toBeTruthy();
  await test.info().attach('interactive-video-actual-adoption-body', { body: Buffer.from(JSON.stringify(adoptionRequest, null, 2)), contentType: 'application/json' });
  expect(adoptionRequest.instructions).toContain('all existing Text reading bodies');
  expect(adoptionRequest.instructions).toContain('Do not inspect images. Do not listen to audio. Do not watch or transcribe video.');
  let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [interactiveVideoLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: revise only the existing Text reading bodies using the selected glossary evidence and learning objective. Preserve teacher video, captions, timing, interactions, navigation, child questions, answers, feedback, submission settings and full metadata. Do not inspect images. Do not listen to audio. Do not watch or transcribe video.`);
  const sent = page.waitForResponse(response => response.url().endsWith(`/authoring/sessions/${sessionId}/message`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const response = await sent; expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ context: { materialIds: [context.material._id], objectiveIds: [context.objective._id], contextCourse: false } });
  await expect.poll(async () => { session = await readSession(); if (session.status === 'needs_attention') throw new Error(session.error); return !!session.candidateVersionId; }, { timeout: 60000 }).toBe(true);
  const candidate = session.versions.find((version: any) => version.id === session.candidateVersionId); context.nativeContentIds.push(candidate.contentId);
  expect(candidate.state).toBe('candidate'); expect(candidate.library).toBe(item.library); expect(candidate.contentId).not.toBe(baseline.contentId);
  expect(session.currentVersionId).toBe(baseline.id); verifyReferences(candidate.sourceReferences, item, context.material._id, context.decoyId, false);
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => (await readSession()).currentVersionId).toBe(candidate.id);
  await page.reload(); await expect(page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ })).toBeVisible();
  const restored = await readSession(); expect(restored.candidateVersionId).toBeNull();
  expect(restored.versions.find((version: any) => version.id === candidate.id)).toMatchObject({ contentId: candidate.contentId, library: item.library, state: 'accepted' });
  const adoptionReplay = await request.post(`${api}/h5p-editor/authoring/sessions`, { data: adoptionRequest });
  expect(adoptionReplay.ok(), await adoptionReplay.text()).toBeTruthy(); expect((await adoptionReplay.json()).data.session.currentVersionId).toBe(candidate.id);
  verifyReferences(restored.versions.find((version: any) => version.id === candidate.id).sourceReferences, item, context.material._id, context.decoyId, false);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playVideo(page, frame, request, interactiveVideoLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [interactiveVideoLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [interactiveVideoLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-interactive-video-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

test('Mixed Activity uses actual submitted video grades and excludes text-only and manually graded video sources', async ({ page, request }) => {
  test.setTimeout(240000);
  const created = await request.post(`${api}/folders`, { data: { name: 'Teacher Interactive Video scoring profiles', quizCount: 1 } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id, sources: string[] = [], errors: string[] = [];
  const fixtures = ['graded', 'text-only', 'all-actions'].map(profile => interactiveVideoOwnedFixture({ profile }));
  const memory = memoryGameOwnedFixture('alpha');
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  try {
    const configured = await request.put(`${api}/quizzes/${quizId}`, { data: { containerMode: 'column', settings: { deliveryTarget: 'canvas-lti', targetFormat: 'mixed-activity' } } });
    expect(configured.ok(), await configured.text()).toBeTruthy();
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sources.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { type: 'interactive-video', contentId, requestId: randomUUID() } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template;
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'interactive-video', difficulty: 'easy', questionText: 'Read and use the existing teacher video activity.',
        content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy(); await mutateThenDeleteSource(request, contentId);
    }
    const imported = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: { name: 'teacher-memory-companion.h5p', mimeType: 'application/zip', buffer: await createOwnedMemoryPackage(memory) } } });
    expect(imported.ok(), await imported.text()).toBeTruthy(); const contentId = String((await imported.json()).data.content.contentId); sources.push(contentId);
    const pin = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID() } }); expect(pin.ok(), await pin.text()).toBeTruthy();
    const added = await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the existing teacher pairs.', content: { nativeActivityVersionId: (await pin.json()).data.template.id }, correctAnswer: null, explanation: '' } });
    expect(added.ok(), await added.text()).toBeTruthy();
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', shell);
    await expect(shell.locator('iframe')).toHaveCount(4);
    for (const index of [0, 1, 2]) {
      await shell.locator('iframe').nth(index).scrollIntoViewIfNeeded();
      const frame = await nativeFrameOf(shell.locator('iframe').nth(index));
      const proof = await playOwnedInteractiveVideo(page, frame!, fixtures[index], { requireRootIdentity: true, bridge: index === 0, mode: fixtures[index].profile });
      await test.info().attach(`interactive-video-mixed-native-${fixtures[index].profile}`, { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
    }
    await expect.poll(() => shell.locator('iframe').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-scored')))).toEqual(['true', 'false', 'false', 'true']);
    const items = await shell.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ title: node.title,
      url: new URL(node.getAttribute('data-src')!, location.href).href, scored: node.getAttribute('data-scored') === 'true',
      ...(node.getAttribute('data-score-policy') ? { scorePolicy: node.getAttribute('data-score-policy'), rootContentId: node.getAttribute('data-root-content-id'), rootSubContentId: node.getAttribute('data-root-sub-content-id') } : {}) })));
    await verifyMixedSubmittedScores(page, request, items, fixtures, memory);
    for (const format of ['column', 'interactive-book', 'question-set']) {
      const denied = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=${format}`);
      expect(denied.status()).toBe(400); expect(await denied.text()).toContain('not supported by the selected layout');
    }
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('interactive-video-mixed-errors', { body: Buffer.from(JSON.stringify(errors)), contentType: 'application/json' });
    for (const id of sources) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {});
    await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedSubmittedScores(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-interactive-video-grade', posted: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic observation of actual video submission', items, scoreEndpoint: endpoint });
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/video-score-wrapper') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  await page.route(endpoint, async route => {
    if (route.request().method() === 'POST') posted.push(route.request().postDataJSON());
    await route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }, body: route.request().method() === 'OPTIONS' ? '' : '{}' });
  });
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/video-score-wrapper`);
    expect(await page.evaluate(() => window.origin)).toBe('null'); const children = page.locator('iframe'); await expect(children).toHaveCount(4);
    for (const index of [1, 2]) {
      await children.nth(index).scrollIntoViewIfNeeded();
      const frame = await nativeFrameOf(children.nth(index));
      await playOwnedInteractiveVideo(page, frame!, fixtures[index], { requireRootIdentity: true, bridge: false, mode: fixtures[index].profile });
      await expect(children.nth(index)).toHaveAttribute('data-scored', 'false'); expect(posted).toEqual([]);
    }
    await children.nth(3).scrollIntoViewIfNeeded(); await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(3), request, memory);
    expect(posted).toEqual([]);
    const frame = await nativeFrameOf(children.nth(0));
    const proof = await playOwnedInteractiveVideo(page, frame!, fixtures[0], { requireRootIdentity: true, bridge: true,
      afterWrong: async () => { await expect.poll(() => posted.at(-1)).toEqual({ score: 1, maxScore: 2 }); },
      afterCorrect: async () => { await expect.poll(() => posted.at(-1)).toEqual({ score: 2, maxScore: 2 }); } });
    expect(posted.every(value => value.maxScore === 2 && [1, 2].includes(value.score))).toBe(true);
    await test.info().attach('interactive-video-mixed-actual-submission-denominator', { body: Buffer.from(JSON.stringify({ posted, proof,
      actualNativeChildren: true, textAndManualExcluded: true, syntheticObservationEndpoint: true, externalCanvasPassbackExecuted: false, scoreOrEventOverrides: false }, null, 2)), contentType: 'application/json' });
  } catch (error) {
    await attachFrameDiagnostics(page);
    throw error;
  } finally {
    await page.unroute(endpoint); server.closeIdleConnections(); const closed = new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); server.closeAllConnections(); await closed;
  }
}

