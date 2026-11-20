import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { decodeHTML } from 'entities';
import { verifyImageMultipleHotspotQuestionArchive } from './support/imageMultipleHotspotQuestionAssertions';
import { imageMultipleHotspotsTaskTextFixture } from '../scripts/e2e-image-multiple-hotspots-model.mjs';
import { createOwnedImageMultipleHotspotQuestionPackage, imageMultipleHotspotQuestionOwnedFixture, imageMultipleHotspotQuestionLumiSaveFixture, imageMultipleHotspotQuestionNativeTaskText } from './support/imageMultipleHotspotQuestionFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedImageMultipleHotspotQuestion } from './support/imageMultipleHotspotAcceptance.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Find Multiple Hotspots with deterministic model and embeddings.
// The teacher supplies geometric PNGs and reading slots; no AI images or vision.
// AI revises only the existing task-description slot, preserving the teacher background, source region key/order, completion threshold, hotspot name, feedback and settings.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'find-multiple-hotspots', purpose: 'GAMIFY',
  root: 'H5P.ImageMultipleHotspotQuestion', library: 'H5P.ImageMultipleHotspotQuestion 1.0', code: `RAGMULTI17${kind.toUpperCase()}`,
  energy: ['MULTILUX', 'REGIONLUX', 'TARGETLUX'][index], sugar: ['MULTISAP', 'REGIONSAP', 'MULTISAP'][index], organism: ['MULTILEAF', 'REGIONLEAF', 'MULTILEAF'][index] }));
const sourceFixture = (_item: GroundedCase, variant = 'alpha') => imageMultipleHotspotQuestionOwnedFixture({ variant });
const groundedFixture = (item: GroundedCase, variant = 'alpha') => {
  const fixture = sourceFixture(item, variant), text = imageMultipleHotspotsTaskTextFixture(item);
  fixture.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription = imageMultipleHotspotQuestionNativeTaskText(text); fixture.readingText = text; return fixture;
};
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300); expect(groundedFixture(item).readingText.length).toBeLessThanOrEqual(2000);
}); });
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20000);
  const receipt = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/); expect(receipt.collectionName).toBe(`create-e2e-materials-${receipt.runId}`);
  expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  await test.info().attach('find-multiple-hotspots-allocation-receipt', { body: Buffer.from(JSON.stringify(receipt, null, 2)), contentType: 'application/json' });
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
});
async function playMultiple(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, _native = false, options: Record<string, any> = {}) {
  // Mixed frames start at about:blank and navigate after real scrolling. Wait
  // for the actual widget before retaining a handle to that frame's body.
  await locator.locator('.image-hotspot-question:has(> .image-wrapper)').first().waitFor({ state: 'visible' });
  const body = await locator.locator('body').elementHandle(); const frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  let proof;
  try { proof = await playOwnedImageMultipleHotspotQuestion(page, frame!, fixture, { ...options, requireRootIdentity: !_native }); }
  catch (error) {
    const diagnostic = await frame!.evaluate(() => ({
      expectedNativeLoaded: { ImageMultipleHotspotQuestion: typeof (window as any).H5P?.ImageMultipleHotspotQuestion },
      // Only static asset paths are recorded; signed teacher-image tokens stay private.
      scripts: [...document.scripts].map(script => new URL(script.src, location.href).pathname),
      requests: performance.getEntriesByType('resource').map(entry => ({ path: new URL(entry.name, location.href).pathname,
        duration: entry.duration, responseStatus: (entry as any).responseStatus })),
      rootLibraries: ((window as any).H5P?.instances || []).map((instance: any) => instance.libraryInfo?.versionedName),
      rawRootEvents: (window as any).__multipleHotspotAcceptanceEvents || [],
      imageStatus: [...document.querySelectorAll('img')].map(image => ({ alt: image.alt, complete: image.complete, width: image.naturalWidth, height: image.naturalHeight }))
    })).catch(() => ({ frameDetached: true }));
    await test.info().attach('find-multiple-hotspots-runtime-failure-diagnostic', { body: Buffer.from(JSON.stringify(diagnostic, null, 2)), contentType: 'application/json' });
    throw error;
  }
  await test.info().attach('find-multiple-hotspots-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-find-multiple-hotspots.h5p`, mimeType: 'application/zip', buffer: await createOwnedImageMultipleHotspotQuestionPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.ImageMultipleHotspotQuestion');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-find-multiple-hotspots-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string) {
  return verifyImageMultipleHotspotQuestionArchive(input, fixtures, mainLibrary);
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
    // Find Multiple Hotspots introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('find-multiple-hotspots-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.imageMultipleHotspotQuestion.hotspotSettings.noneSelectedFeedback = 'Changed teacher feedback after pinning.'; changed.imageMultipleHotspotQuestion.hotspotSettings.taskDescription = 'Changed teacher instructions after pinning.';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy(); expect((await modelOf(request, contentId)).params.imageMultipleHotspotQuestion.hotspotSettings.noneSelectedFeedback).toBe(changed.imageMultipleHotspotQuestion.hotspotSettings.noneSelectedFeedback);
  const removed = await request.delete(`${api}/h5p-editor/contents/${contentId}`); expect(removed.ok(), await removed.text()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Find Multiple Hotspots RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = sourceFixture(item), expected = groundedFixture(item); let contentId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => { await verifyArchive(input, [expected], 'H5P.ImageMultipleHotspotQuestion'); }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'find-multiple-hotspots');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('find-multiple-hotspots'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'find-multiple-hotspots', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('find-multiple-hotspots');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playMultiple(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, imageCount: 1, hotspotCount: 3, effectiveRequiredCount: 2, slotCount: 1 });
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ImageMultipleHotspotQuestion');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ImageMultipleHotspotQuestion');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [imageMultipleHotspotQuestionLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playMultiple(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only the existing multiple-hotspot task instructions using assigned course evidence. Preserve the teacher background, region shapes, coordinates, correct flags, order, threshold, hotspot name, feedback, copyright and licenses.');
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
  await test.info().attach('normal-find-multiple-hotspots-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
    questionId: question._id, originalVersion, regeneratedVersion: question.content.nativeActivityVersionId,
    replayedVersion: replayed.content.nativeActivityVersionId, unchangedUpdatedAt: replayed.updatedAt,
    unchangedEditHistory: replayed.editHistory, changedIntentStatus: conflict.status(), laterEditReplayStatus: staleReplay.status(), sourceReferences: question.generationMetadata.sourceReferences,
    templateId, selectedMaterialId: context.material._id }, null, 2)), contentType: 'application/json' });
}

async function editNormalNativeDraft(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, expected: any) {
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
  const prepared = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/from-quiz/${context.quizId}`) && response.request().method() === 'POST');
  const editorSemantics = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.searchParams.get('action') === 'libraries' && url.searchParams.get('machineName') === 'H5P.ImageMultipleHotspotQuestion'
      && url.searchParams.get('majorVersion') === '1' && url.searchParams.get('minorVersion') === '0';
  }, { timeout: 30000 });
  await page.getByRole('button', { name: 'Advanced H5P Editor', exact: true }).click();
  const response = await prepared; expect(response.ok(), await response.text()).toBeTruthy();
  const contentId = (await response.json()).data.content.contentId; context.nativeContentIds.push(contentId);
  await expect(page).toHaveURL(new RegExp(`contentId=${contentId}`));
  const lumiExpected = imageMultipleHotspotQuestionLumiSaveFixture(expected);
  const before = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(before.ok()).toBeTruthy(); await verifyArchive(await before.body(), [lumiExpected], item.root);
  const edited = { ...lumiExpected, params: structuredClone(lumiExpected.params), metadata: structuredClone(lumiExpected.metadata), readingText: `${expected.readingText} Teacher edited instructions. Explain the selected source fact in your own words before following the teacher-defined multiple-region task. Do not infer picture content or change the original region key.` };
  if (item.kind === 'text') {
    const tail = ' Preserve source images & explain 2 < 3 and 3 > 2 using "source evidence" and literal "&amp;".';
    const repeated = `${edited.readingText}${' Review the selected course evidence and preserve teacher-defined region key.'.repeat(40)}`;
    edited.readingText = repeated.slice(0, 2000 - tail.length).trimEnd().padEnd(2000 - tail.length, '.') + tail;
    expect(edited.readingText).toHaveLength(2000); expect(edited.readingText.slice(-tail.length)).toBe(tail);
  }
  expect(edited.readingText.length).toBeGreaterThan(255); expect(edited.readingText.length).toBeLessThanOrEqual(2000);
  const editor = page.frameLocator('.h5p-editor-iframe');
  await editor.getByRole('link', { name: /Step 2 Hotspots/ }).click();
  const input = editor.locator('.field-name-taskDescription input.h5peditor-text');
  await expect(input).toBeVisible({ timeout: 30000 }); await expect(input).toHaveAttribute('maxlength', '2000');
  const semanticsResponse = await editorSemantics; expect(semanticsResponse.ok(), await semanticsResponse.text()).toBeTruthy();
  const actualSemantics = (await semanticsResponse.json()).semantics;
  const taskField = actualSemantics[0].fields.find((field: any) => field.name === 'hotspotSettings').fields.find((field: any) => field.name === 'taskDescription');
  expect(taskField).toMatchObject({ type: 'text', maxLength: 2000 }); expect(taskField.optional).toBe(true);
  await test.info().attach('find-multiple-hotspots-actual-editor-semantics', { body: Buffer.from(JSON.stringify({
    library: 'H5P.ImageMultipleHotspotQuestion 1.0', responsePath: new URL(semanticsResponse.url()).pathname,
    status: semanticsResponse.status(), taskField, actualInputMaximum: await input.getAttribute('maxlength')
  }, null, 2)), contentType: 'application/json' });
  await expect(input).toHaveValue(expected.readingText); await input.click(); await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await input.pressSequentially(edited.readingText); await input.press('Tab');
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
  const saveResponse = await saved; expect(saveResponse.ok(), await saveResponse.text()).toBeTruthy();
  const submittedReading = saveResponse.request().postDataJSON().params.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription;
  expect(decodeHTML(submittedReading)).toBe(edited.readingText); expect(submittedReading).not.toMatch(/<\/?[a-z][^>]*>/i);
  if (item.kind === 'text') expect(submittedReading).toContain('&amp;amp;');
  edited.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription = imageMultipleHotspotQuestionNativeTaskText(edited.readingText);
  // Only a genuine human Form Save may add the measured absent default language.
  // Private snapshots/from-quiz before Save/native AI archives remain exact.
  if (!Object.hasOwn(edited.metadata, 'defaultLanguage')) edited.metadata.defaultLanguage = 'en';
  let rawServerBoundary: any;
  if (item.kind === 'text') {
    const rawModel = await modelOf(request, contentId);
    const rawSaved = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: rawModel.library,
      // Native JSON uses the actual official widget's submitted representation.
      // A literal entity-looking word must remain literal after one decode.
      params: { params: { ...rawModel.params, imageMultipleHotspotQuestion: { ...rawModel.params.imageMultipleHotspotQuestion, hotspotSettings: { ...rawModel.params.imageMultipleHotspotQuestion.hotspotSettings, taskDescription: submittedReading } } }, metadata: rawModel.metadata } } });
    expect(rawSaved.ok(), await rawSaved.text()).toBeTruthy();
    const stored = await modelOf(request, contentId);
    expect(decodeHTML(stored.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription)).toBe(edited.readingText);
    rawServerBoundary = { status: rawSaved.status(), plainTextLength: edited.readingText.length,
      literalTail: edited.readingText.slice(-90), nativePayloadExactlyWidgetSubmission: true,
      editorResponseTask: stored.params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription };
  }
  await page.reload(); await editor.getByRole('link', { name: /Step 2 Hotspots/ }).click(); await expect(editor.locator('.field-name-taskDescription input.h5peditor-text')).toHaveValue(edited.readingText);
  const after = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(after.ok()).toBeTruthy(); await verifyArchive(await after.body(), [edited], item.root);
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playMultiple(page, frame, request, edited, true);
  const preserved = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(preserved.content).toEqual(context.question.content); expect(preserved.questionText).toBe(context.question.questionText);
  await verifyArchive(await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-find-multiple-hotspots-advanced-editor', { body: Buffer.from(JSON.stringify({ contentId,
    questionId: context.question._id, preservedVersionId: context.question.content.nativeActivityVersionId,
    editedReading: edited.readingText, submittedReading, independentStudioDraft: true, metadata: expected.metadata,
    nativePlainTextInputMaximum: 2000, editedOverLegacy255: true, rawServerBoundary,
    sourceMediaHashes: edited.media.map((file: any) => file.sha256) }, null, 2)), contentType: 'application/json' });
}

async function runNativeChatRevision(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any, expected: any) {
  // Canonical adoption copies an existing owned native activity as the accepted
  // baseline. It performs no generation and never seeds a version through DB QA.
  await page.goto(`/h5p-studio?contentId=${sourceId}&courseId=${context.folder._id}&quizId=${context.quizId}`); await skipTutorials(page);
  const adoption = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click();
  const adopted = await adoption, adoptionRequest = adopted.request().postDataJSON();
  expect(adoptionRequest).toMatchObject({ templateContentId: sourceId, courseId: context.folder._id, quizId: context.quizId, mode: 'explore', materialIds: [], objectiveIds: [] });
  expect(adopted.ok(), await adopted.text()).toBeTruthy(); let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [imageMultipleHotspotQuestionLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: update only the existing multiple-hotspot task instructions using the selected glossary evidence and learning objective. Preserve the teacher background, region shapes, coordinates, correct flags, order, threshold, hotspot name, feedback, copyright and licenses. Do not inspect or describe images.`);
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playMultiple(page, frame, request, imageMultipleHotspotQuestionLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [imageMultipleHotspotQuestionLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [imageMultipleHotspotQuestionLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-find-multiple-hotspots-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

async function assertDeniedReferences(request: APIRequestContext, quizId: string, versionId: string, page: Page, frame: FrameLocator, expected: any) {
  const imageSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__multipleHotspotAcceptancePlayer; return (window as any).H5P.getPath(JSON.parse((window as any).H5PIntegration.contents[`cid-${player.contentId}`].jsonContent).imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path, player.contentId); }), signed = new URL(imageSrc!, page.url());
  // Playwright's request factory inherits project storageState unless it is
  // overridden explicitly. These identities must start without admin cookies.
  const anonymous = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const foreign = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const otherFolder = (await (await request.post(`${api}/folders`, { data: { name: 'Wrong owned media scope', quizCount: 1 } })).json()).data.folder;
  let foreignFolder: any; const statuses: Record<string, number | boolean> = {};
  try {
    // These otherwise-valid multiple-hotspot quizzes exercise private-reference
    // ownership rather than being rejected first by the default Column layout.
    const otherConfigured = await request.put(`${api}/quizzes/${otherFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(otherConfigured.ok(), await otherConfigured.text()).toBeTruthy();
    expect((await anonymous.storageState()).cookies).toHaveLength(0);
    const anonymousIdentity = (await (await anonymous.get(`${api}/auth/me`)).json()).data;
    const foreignIdentityBeforeLogin = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(anonymousIdentity.authenticated).toBe(false); expect(foreignIdentityBeforeLogin.authenticated).toBe(false);
    statuses.anonymousAuthenticated = anonymousIdentity.authenticated;
    expect(signed.pathname).toContain(versionId);
    const authorized = await anonymous.get(signed.href, { headers: { Origin: 'null' } }); expect(authorized.ok()).toBeTruthy(); statuses.signedAsset = authorized.status(); expect(authorized.headers()['cache-control']).toBe('private, no-store');
    expect(authorized.headers()['access-control-allow-origin']).toBe('*'); statuses.cookieLessNullOriginCors = true;
    expect(memoryFileSha(await authorized.body())).toBe(memoryFileSha(expected.images.get(expected.params.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path))); statuses.signedImageBytesPreserved = true;
    const crossOrigin = await frame.locator('body').evaluate((_node, url) => ({ exact: (window as any).H5P.getCrossOrigin(url), unrelated: (window as any).H5P.getCrossOrigin(`${url}&qa-altered=1`) }), signed.href);
    expect(crossOrigin.exact).toBe('anonymous'); expect(crossOrigin.unrelated).not.toBe('anonymous'); statuses.scopedAnonymousMediaGetter = true;
    expect(authorized.headers()['x-content-type-options']).toBe('nosniff');
    statuses.anonymousSummary = (await anonymous.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.anonymousSummary).toBe(401);
    statuses.anonymousDebug = (await anonymous.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.anonymousDebug).toBe(401);
    const unsigned = new URL(signed); unsigned.search = ''; statuses.unsignedAsset = (await anonymous.get(unsigned.href)).status(); expect(statuses.unsignedAsset).toBe(403);
    const forged = new URL(signed); forged.searchParams.set('token', 'invalid-token'); statuses.forgedAsset = (await anonymous.get(forged.href)).status(); expect(statuses.forgedAsset).toBe(403);
    const wrongFile = new URL(signed); wrongFile.pathname = wrongFile.pathname.replace(/[^/]+$/, 'unlisted.png'); statuses.wrongFile = (await anonymous.get(wrongFile.href)).status(); expect(statuses.wrongFile).toBe(403);
    const wrongVersion = new URL(signed); wrongVersion.pathname = wrongVersion.pathname.replace(versionId, '0123456789abcdef01234567'); statuses.wrongVersion = (await anonymous.get(wrongVersion.href)).status(); expect(statuses.wrongVersion).toBe(403);
    statuses.wrongQuizSummary = (await request.get(`${api}/quizzes/${otherFolder.quizzes[0]._id}/media-activities/${versionId}`)).status(); expect(statuses.wrongQuizSummary).toBe(404);
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-find-multiple-hotspots-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-find-multiple-hotspots-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    const foreignConfigured = await foreign.put(`${api}/quizzes/${foreignFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(foreignConfigured.ok(), await foreignConfigured.text()).toBeTruthy(); statuses.validComparisonTargets = true;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'find-multiple-hotspots', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'find-multiple-hotspots', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    const actualPrivateImagePath = signed.pathname.split(`/media-assets/${versionId}/`)[1]; expect(actualPrivateImagePath).toBeTruthy();
    statuses.publicLumiMount = (await request.get(`${api}/h5p-editor/content/${versionId}/${actualPrivateImagePath}`)).status(); expect(statuses.publicLumiMount).not.toBe(200);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-find-multiple-hotspots-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}

for (const profile of [
  { name: 'standalone physical pointer', format: 'standalone', threshold: 2 },
  { name: 'standalone native threshold zero fallback', format: 'standalone', threshold: 0 },
  { name: 'mixed-activity real denominator5', format: 'mixed-activity', threshold: 2 }
] as const) test(`Find Multiple Hotspots ${profile.name}: immutable media, native region clicks and Retry and real root grades`, async ({ page, request }) => {
  test.setTimeout(180000); const created = await request.post(`${api}/folders`, { data: { name: `Teacher multiple-region closure ${profile.name}`, quizCount: 1 } });
  expect(created.ok()).toBeTruthy(); const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id;
  const fixtures = [imageMultipleHotspotQuestionOwnedFixture({ numberHotspots: profile.threshold })];
  if (profile.format === 'mixed-activity') fixtures.push(imageMultipleHotspotQuestionOwnedFixture({ variant: 'beta' }));
  const sourceIds: string[] = [], errors: string[] = [], responses: any[] = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => { const url = new URL(response.url()); if (/h5p-preview|h5p-media/.test(url.pathname)) responses.push({ pathname: url.pathname, status: response.status(), contentType: response.headers()['content-type'], csp: response.headers()['content-security-policy'], cors: response.headers()['access-control-allow-origin'] }); });
  try {
    const configured = await request.put(`${api}/quizzes/${quizId}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: profile.format === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: profile.format } } });
    expect(configured.ok(), await configured.text()).toBeTruthy();
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID(), type: 'find-multiple-hotspots' } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template;
      expect(summary).toMatchObject({ library: 'H5P.ImageMultipleHotspotQuestion 1.0', imageCount: 1, hotspotCount: 3, effectiveRequiredCount: 2, slotCount: 1, cardCount: 0 });
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'find-multiple-hotspots', difficulty: 'easy', questionText: 'Use the teacher-selected multiple-region task and existing instructions.', content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy(); await mutateThenDeleteSource(request, contentId);
    }
    const memory = memoryGameOwnedFixture('alpha');
    if (profile.format === 'mixed-activity') {
      const imported = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: { name: 'teacher-memory-companion.h5p', mimeType: 'application/zip', buffer: await createOwnedMemoryPackage(memory) } } });
      expect(imported.ok(), await imported.text()).toBeTruthy(); const contentId = String((await imported.json()).data.content.contentId); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID() } }); expect(pinned.ok(), await pinned.text()).toBeTruthy();
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the teacher supplied memory pairs.', content: { nativeActivityVersionId: (await pinned.json()).data.template.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy();
    }
    if (profile.threshold === 0) await page.setViewportSize({ width: 620, height: 950 });
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', shell);
    if (profile.format === 'mixed-activity') {
      await expect(shell.locator('iframe')).toHaveCount(3);
      for (const [index, fixture] of fixtures.entries()) {
        await shell.locator('iframe').nth(index).scrollIntoViewIfNeeded(); await expect(shell.locator('iframe').nth(index)).toHaveAttribute('sandbox', 'allow-scripts');
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('data-scored', 'true'); await playMultiple(page, shell.frameLocator('iframe').nth(index), request, fixture);
      }
      await shell.locator('iframe').nth(2).scrollIntoViewIfNeeded(); await expect(shell.locator('iframe').nth(2)).toHaveAttribute('data-scored', 'true');
      await playOwnedMemoryGame(page, shell.frameLocator('iframe').nth(2), request, memory);
      const items = await shell.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ title: node.title, url: new URL(node.getAttribute('data-src')!, location.href).href, scored: node.getAttribute('data-scored') === 'true' })));
      items.forEach(item => { const url = new URL(item.url); expect(url.pathname).toContain(`/h5p-preview/quiz/${quizId}/render-item/`); expect(url.searchParams.get('token')).toBeTruthy(); });
      await verifyMixedDenominator(page, request, items, fixtures, memory);
    } else {
      await playMultiple(page, shell, request, fixtures[0]);
      await verifyArchive(await exportQuiz(request, quizId), fixtures, 'H5P.ImageMultipleHotspotQuestion');
    }
    for (const format of ['column', 'interactive-book', 'question-set']) {
      const rejected = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=${format}`);
      expect(rejected.status()).toBe(400); expect(await rejected.text()).toContain('not supported by the selected layout');
    }
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('find-multiple-hotspots-container-runtime-diagnostics', { body: Buffer.from(JSON.stringify({ profile, errors, responses }, null, 2)), contentType: 'application/json' });
    for (const id of sourceIds) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {}); await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedDenominator(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-find-multiple-hotspots-grade', posted: any[] = [], childRequests: any[] = [], childFailures: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic Mixed denominator QA', items, scoreEndpoint: endpoint });
  // A route.fulfill top-level sandbox response lacks a real loopback address
  // space in current Chromium, which then blocks local child navigations.
  // Serve the unchanged application builder over actual loopback HTTP instead.
  // Keep the same opaque sandbox and use the application's signed child URLs.
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/e2e-find-multiple-hotspots-mixed-wrapper') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  const wrapper = `http://127.0.0.1:${(server.address() as { port: number }).port}/e2e-find-multiple-hotspots-mixed-wrapper`;
  const observe = (response: any) => { if (items.some(item => response.url() === item.url)) childRequests.push({ pathname: new URL(response.url()).pathname, status: response.status() }); };
  const failed = (request: any) => { if (items.some(item => request.url() === item.url)) childFailures.push({ pathname: new URL(request.url()).pathname, error: request.failure()?.errorText }); };
  page.on('response', observe); page.on('requestfailed', failed);
  await page.route(endpoint, async route => {
    if (route.request().method() === 'POST') posted.push(route.request().postDataJSON());
    await route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }, body: route.request().method() === 'OPTIONS' ? '' : '{}' });
  });
  try {
    await page.goto(wrapper); expect(await page.evaluate(() => window.origin)).toBe('null');
    const children = page.locator('iframe'); await expect(children).toHaveCount(3);
    for (const [index, fixture] of fixtures.entries()) {
      await children.nth(index).scrollIntoViewIfNeeded();
      await expect(children.nth(index)).toHaveAttribute('src', items[index].url);
      await playMultiple(page, page.frameLocator('iframe').nth(index), request, fixture, false, index === 1 ? {
        afterWrong: async () => {
          expect(posted).toEqual([]);
          await children.nth(2).scrollIntoViewIfNeeded();
          await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(2), request, memory);
          await expect.poll(() => posted.at(-1)).toEqual({ score: 3, maxScore: 5 });
          // Return through the actual parent iframe before resuming native
          // Retry in this child; the companion interaction moved the viewport.
          await children.nth(1).scrollIntoViewIfNeeded();
        },
        afterPartial: async () => { await expect.poll(() => posted.at(-1)).toEqual({ score: 4, maxScore: 5 }); }
      } : {});
    }
    await expect.poll(() => posted.at(-1)).toEqual({ score: 5, maxScore: 5 });
    expect(posted.some(body => body.score === 3 && body.maxScore === 5)).toBe(true);
    expect(posted.some(body => body.score === 4 && body.maxScore === 5)).toBe(true);
    expect(posted.every(body => body.maxScore === 5 && [3, 4, 5].includes(body.score))).toBe(true);
    await test.info().attach('find-multiple-hotspots-mixed-real-denominator', { body: Buffer.from(JSON.stringify({ scored: items.map(item => item.scored), posted,
      actualSignedChildURLs: true, pureApplicationShellBuilder: true, actualLoopbackWrapperResponse: true, opaqueTopLevelSandbox: true,
      syntheticObservationEndpoint: true, nativeEventsOrScoreOverridden: false,
      externalCanvasLaunchOrGradePassback: false })), contentType: 'application/json' });
  } finally {
    const frames = page.frames().map(frame => ({ pathname: frame.url().startsWith('http') ? new URL(frame.url()).pathname : frame.url() }));
    const attributes = await page.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ src: node.src.startsWith('http') ? new URL(node.src).pathname : node.src,
      dataSrc: node.dataset.src?.startsWith('http') ? new URL(node.dataset.src).pathname : node.dataset.src, started: node.dataset.started, scored: node.dataset.scored })));
    await test.info().attach('find-multiple-hotspots-mixed-wrapper-loading', { body: Buffer.from(JSON.stringify({ signedChildPaths: items.map(item => new URL(item.url).pathname), childRequests, childFailures, frames, attributes }, null, 2)), contentType: 'application/json' });
    page.off('response', observe); page.off('requestfailed', failed); await page.unroute(endpoint);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

