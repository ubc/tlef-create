import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { decodeHTML } from 'entities';
import { imageHotspotQuestionTaskTextFixture } from '../scripts/e2e-model-fixture.mjs';
import { createOwnedImageHotspotQuestionPackage, imageHotspotQuestionOwnedFixture, imageHotspotQuestionLumiSaveFixture, imageHotspotQuestionPlainText } from './support/imageHotspotQuestionFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedImageHotspotQuestion } from './support/imageHotspotQuestionPlayback.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Find the Hotspot with deterministic model and embeddings.
// The teacher supplies geometric PNGs and reading slots; no AI images or vision.
// AI revises only the existing task-description slot, preserving the teacher background, visual target, regions and settings.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'find-the-hotspot', purpose: 'GAMIFY',
  root: 'H5P.ImageHotspotQuestion', library: 'H5P.ImageHotspotQuestion 1.8', code: `RAGFIND13${kind.toUpperCase()}`,
  energy: ['FINDLUX', 'TARGETLUX', 'REGIONLUX'][index], sugar: ['FINDSAP', 'TARGETSAP', 'FINDSAP'][index], organism: ['FINDLEAF', 'TARGETLEAF', 'FINDLEAF'][index] }));
const sourceFixture = (item: GroundedCase, variant = 'alpha') => imageHotspotQuestionOwnedFixture({ variant, popup: item.kind === 'docx' });
const groundedFixture = (item: GroundedCase, variant = 'alpha') => {
  const fixture = sourceFixture(item, variant), text = imageHotspotQuestionTaskTextFixture(item);
  fixture.params.imageHotspotQuestion.hotspotSettings.taskDescription = imageHotspotQuestionPlainText(text); fixture.readingText = text; return fixture;
};
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300); expect(groundedFixture(item).readingText.length).toBeLessThanOrEqual(255);
}); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
async function playFind(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, _native = false, index = 0) {
  // Mixed frames start at about:blank and navigate after real scrolling. Wait
  // for the actual widget before retaining a handle to that frame's body.
  await locator.locator('.h5p-image-hotspot-question:has(> .image-wrapper)').first().waitFor({ state: 'visible' });
  const body = await locator.locator('body').elementHandle(); const frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  let proof;
  try { proof = await playOwnedImageHotspotQuestion(page, frame!, fixture, { requireRootIdentity: !_native, instanceIndex: index }); }
  catch (error) {
    const diagnostic = await frame!.evaluate(() => ({
      expectedNativeLoaded: { ImageHotspotQuestion: typeof (window as any).H5P?.ImageHotspotQuestion },
      // Only static asset paths are recorded; signed teacher-image tokens stay private.
      scripts: [...document.scripts].map(script => new URL(script.src, location.href).pathname),
      requests: performance.getEntriesByType('resource').map(entry => ({ path: new URL(entry.name, location.href).pathname,
        duration: entry.duration, responseStatus: (entry as any).responseStatus })),
      rootLibraries: ((window as any).H5P?.instances || []).map((instance: any) => instance.libraryInfo?.versionedName),
      rawRootEvents: (window as any).__findHotspotQAEvents || [],
      imageStatus: [...document.querySelectorAll('img')].map(image => ({ alt: image.alt, complete: image.complete, width: image.naturalWidth, height: image.naturalHeight }))
    })).catch(() => ({ frameDetached: true }));
    await test.info().attach('find-the-hotspot-runtime-failure-diagnostic', { body: Buffer.from(JSON.stringify(diagnostic, null, 2)), contentType: 'application/json' });
    throw error;
  }
  await test.info().attach('find-the-hotspot-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-find-the-hotspot.h5p`, mimeType: 'application/zip', buffer: await createOwnedImageHotspotQuestionPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.ImageHotspotQuestion');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-find-the-hotspot-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.ImageHotspotQuestion 1.8'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
function nativeFinds(value: any, result: any[] = [], metadata = false): any[] {
  if (Array.isArray(value)) value.forEach(child => nativeFinds(child, result, metadata));
  else if (value && typeof value === 'object') {
    if (value.library === 'H5P.ImageHotspotQuestion 1.8') result.push(metadata ? value.metadata : value.params);
    for (const child of Object.values(value)) nativeFinds(child, result, metadata);
  } return result;
}
function protectedMetadata(metadata: any) { const { title: _title, ...protectedFields } = metadata; return protectedFields; }
function verifyFindParams(params: any, fixture: any, readBytes: (path: string) => Buffer) {
  const normalize = (actual: any, expected: any): any => {
    if (Array.isArray(actual)) return actual.map((child, index) => normalize(child, expected?.[index]));
    if (actual && typeof actual === 'object') return Object.fromEntries(Object.entries(actual).map(([key, value]) => {
      if (key === 'path' && typeof expected?.path === 'string' && fixture.images.has(expected.path)) {
        expect(typeof value).toBe('string'); expect(value).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
        expect(memoryFileSha(readBytes(value as string))).toBe(memoryFileSha(fixture.images.get(expected.path)));
        return [key, expected.path];
      } return [key, normalize(value, expected?.[key])];
    }));
    return actual;
  };
  expect(params.imageHotspotQuestion.hotspotSettings.hotspot).toHaveLength(fixture.hotspots.length);
  expect(normalize(params, fixture.params)).toEqual(fixture.params);
  expect(JSON.stringify(params)).not.toContain('DECOYQA');
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string) {
  const archive = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach(`${mainLibrary.replaceAll('.', '-')}-owned-find-the-hotspot.h5p`, { body: archive, contentType: 'application/zip' });
  const zip = new AdmZip(archive), h5p = JSON.parse(zip.readAsText('h5p.json'));
  expect(h5p.mainLibrary).toBe(mainLibrary);
  if (mainLibrary === 'H5P.ImageHotspotQuestion') expect(h5p).toMatchObject(protectedMetadata(fixtures[0].metadata));
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === 'H5P.ImageHotspotQuestion').map((dependency: any) => [String(dependency.majorVersion), String(dependency.minorVersion)])).toEqual([['1', '8']]);
  expect(JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 8, patchVersion: 22 });
  const params = JSON.parse(zip.readAsText('content/content.json')), memories = mainLibrary === 'H5P.ImageHotspotQuestion' ? [params] : nativeFinds(params);
  expect(memories).toHaveLength(fixtures.length);
  if (mainLibrary !== 'H5P.ImageHotspotQuestion') nativeFinds(params, [], true).forEach((metadata, index) => expect(metadata).toMatchObject(protectedMetadata(fixtures[index].metadata)));
  const mediaPaths = new Set<string>();
  for (const [index, memory] of memories.entries()) verifyFindParams(memory, fixtures[index], path => {
    mediaPaths.add(path); const entry = zip.getEntry(`content/${path}`); expect(entry).toBeTruthy(); return entry!.getData();
  });
  const contentFiles = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort();
  expect(contentFiles).toEqual(['content/content.json', ...[...mediaPaths].map(path => `content/${path}`)].sort());
  expect(mediaPaths.size).toBe(fixtures.reduce((total, fixture) => total + fixture.media.length, 0));
  await test.info().attach('owned-find-the-hotspot-archive', { body: Buffer.from(JSON.stringify({ mainLibrary, rootDependency: h5p.preloadedDependencies,
    memories, media: [...mediaPaths].map(path => ({ path, sha256: memoryFileSha(zip.readFile(`content/${path}`)) })) }, null, 2)), contentType: 'application/json' });
  return zip;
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
    // Find the Hotspot introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('find-the-hotspot-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.imageHotspotQuestion.hotspotSettings.noneSelectedFeedback = 'Changed source feedback after pinning.';
  changed.imageHotspotQuestion.hotspotSettings.taskDescription = 'Changed teacher instructions after pinning.';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy();
  expect((await modelOf(request, contentId)).params.imageHotspotQuestion.hotspotSettings.noneSelectedFeedback).toBe(changed.imageHotspotQuestion.hotspotSettings.noneSelectedFeedback);
  expect((await request.delete(`${api}/h5p-editor/contents/${contentId}`)).ok()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Find the Hotspot RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = sourceFixture(item), expected = groundedFixture(item); let contentId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => { await verifyArchive(input, [expected], 'H5P.ImageHotspotQuestion'); }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'find-the-hotspot');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('find-the-hotspot'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'find-the-hotspot', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('find-the-hotspot');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playFind(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, imageCount: source.media.length, hotspotCount: source.hotspots.length });
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ImageHotspotQuestion');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ImageHotspotQuestion');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [imageHotspotQuestionLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playFind(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only the existing hotspot task wording using assigned course evidence. Keep the same teacher-defined visual target. Preserve the background, regions, geometry, correct flags, order, feedback, popup, localization, copyright and licenses.');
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
  await test.info().attach('normal-find-the-hotspot-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
    questionId: question._id, originalVersion, regeneratedVersion: question.content.nativeActivityVersionId,
    replayedVersion: replayed.content.nativeActivityVersionId, unchangedUpdatedAt: replayed.updatedAt,
    unchangedEditHistory: replayed.editHistory, changedIntentStatus: conflict.status(), laterEditReplayStatus: staleReplay.status(), sourceReferences: question.generationMetadata.sourceReferences,
    templateId, selectedMaterialId: context.material._id }, null, 2)), contentType: 'application/json' });
}

async function editNormalNativeDraft(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, expected: any) {
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
  const prepared = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/from-quiz/${context.quizId}`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Advanced H5P Editor', exact: true }).click();
  const response = await prepared; expect(response.ok(), await response.text()).toBeTruthy();
  const contentId = (await response.json()).data.content.contentId; context.nativeContentIds.push(contentId);
  await expect(page).toHaveURL(new RegExp(`contentId=${contentId}`));
  const before = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(before.ok()).toBeTruthy();
  await verifyArchive(await before.body(), [expected], item.root);
  const edited = { ...expected, params: structuredClone(expected.params), readingText: `${expected.readingText} Teacher review.` };
  if (item.kind === 'text') {
    const tail = ' Explain 2 < 3 & 3 > 2, "target", literal "&amp;" 正确.';
    edited.readingText = `${expected.readingText} Preserve the teacher-defined visual target. `.padEnd(255 - tail.length, '.') + tail;
    expect(edited.readingText).toHaveLength(255);
  }
  expect(edited.readingText.length).toBeLessThanOrEqual(255);
  const editor = page.frameLocator('.h5p-editor-iframe');
  // The real Find editor opens at its Background image step. Enter the
  // existing Hotspots step through its visible native navigation link.
  await editor.getByRole('link', { name: /Step 2 Hotspots/ }).click();
  const input = editor.locator('.field-name-taskDescription input.h5peditor-text');
  await expect(input).toBeVisible({ timeout: 30000 }); await expect(input).toHaveAttribute('maxlength', '255');
  await expect(input).toHaveValue(expected.readingText); await input.fill(edited.readingText); await input.press('Tab');
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
  const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
  const submitted = savedResponse.request().postDataJSON().params.params;
  const submittedReading = submitted.imageHotspotQuestion.hotspotSettings.taskDescription;
  expect(decodeHTML(submittedReading)).toBe(edited.readingText);
  edited.params.imageHotspotQuestion.hotspotSettings.taskDescription = imageHotspotQuestionPlainText(edited.readingText);
  const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy();
  await verifyArchive(await downloaded.body(), [edited], item.root);
  await page.reload(); await editor.getByRole('link', { name: /Step 2 Hotspots/ }).click();
  await expect(editor.locator('.field-name-taskDescription input.h5peditor-text')).toHaveValue(edited.readingText);
  // All protected plain Text fields, including hidden hotspot feedback and
  // localization, are checked through the real saved archive above.
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playFind(page, frame, request, edited, true);
  const question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(question.content).toEqual(context.question.content); expect(question.questionText).toBe(context.question.questionText);
  await verifyArchive(await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-find-hotspot-advanced-editor', { body: Buffer.from(JSON.stringify({ contentId,
    questionId: context.question._id, preservedVersionId: context.question.content.nativeActivityVersionId,
    editedReading: edited.readingText, submittedReading, independentStudioDraft: true, nativeInputMaximum: 255,
    exactVisible255Boundary: item.kind === 'text', protectedPlainTextDefinitionCount: 7,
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
  expect(adopted.ok(), await adopted.text()).toBeTruthy();
  await test.info().attach('find-hotspot-actual-adoption-request', { body: Buffer.from(JSON.stringify(adoptionRequest, null, 2)), contentType: 'application/json' });
  let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [imageHotspotQuestionLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: revise only the existing hotspot task wording using the selected glossary evidence and learning objective. Keep the same teacher-defined visual target. Preserve the background, geometry, correct flags, order, feedback, popup, localization, copyright and licenses. Do not inspect or describe images.`);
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playFind(page, frame, request, imageHotspotQuestionLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [imageHotspotQuestionLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [imageHotspotQuestionLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-find-the-hotspot-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

async function assertDeniedReferences(request: APIRequestContext, quizId: string, versionId: string, page: Page, frame: FrameLocator, expected: any) {
  const imageSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__findHotspotQAPlayer; return (window as any).H5P.getPath(JSON.parse((window as any).H5PIntegration.contents[`cid-${player.contentId}`].jsonContent).imageHotspotQuestion.backgroundImageSettings.path, player.contentId); }), signed = new URL(imageSrc!, page.url());
  // Playwright's request factory inherits project storageState unless it is
  // overridden explicitly. These identities must start without admin cookies.
  const anonymous = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const foreign = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const otherFolder = (await (await request.post(`${api}/folders`, { data: { name: 'Wrong owned media scope', quizCount: 1 } })).json()).data.folder;
  let foreignFolder: any; const statuses: Record<string, number | boolean> = {};
  try {
    // These otherwise-valid owned-media quizzes exercise private-reference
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
    expect(memoryFileSha(await authorized.body())).toBe(memoryFileSha(expected.images.get(expected.params.imageHotspotQuestion.backgroundImageSettings.path))); statuses.signedImageBytesPreserved = true;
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
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-find-the-hotspot-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-find-the-hotspot-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    const foreignConfigured = await foreign.put(`${api}/quizzes/${foreignFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(foreignConfigured.ok(), await foreignConfigured.text()).toBeTruthy(); statuses.validComparisonTargets = true;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'find-the-hotspot', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'find-the-hotspot', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    const actualPrivateImagePath = signed.pathname.split(`/media-assets/${versionId}/`)[1]; expect(actualPrivateImagePath).toBeTruthy();
    statuses.publicLumiMount = (await request.get(`${api}/h5p-editor/content/${versionId}/${actualPrivateImagePath}`)).status(); expect(statuses.publicLumiMount).not.toBe(200);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-find-the-hotspot-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}

for (const format of ['column', 'interactive-book', 'mixed-activity']) test(`Find the Hotspot ${format}: immutable colliding-media snapshots, real pointer answers, Retry and root grades`, async ({ page, request }) => {
  test.setTimeout(180000); const created = await request.post(`${api}/folders`, { data: { name: `Find the Hotspot media closure ${format}`, quizCount: 1 } });
  expect(created.ok()).toBeTruthy(); const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id;
  const fixtures = [imageHotspotQuestionOwnedFixture({ variant: 'alpha', popup: false }), imageHotspotQuestionOwnedFixture({ variant: 'beta', popup: true })], sourceIds: string[] = [], questionIds: string[] = [], versionIds: string[] = [], errors: string[] = [], responses: any[] = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => { const url = new URL(response.url()); if (/h5p-preview|h5p-media/.test(url.pathname)) responses.push({ pathname: url.pathname, status: response.status(), contentType: response.headers()['content-type'], csp: response.headers()['content-security-policy'], cors: response.headers()['access-control-allow-origin'] }); });
  try {
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID(), type: 'find-the-hotspot' } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template; versionIds.push(summary.id);
      expect(summary).toMatchObject({ library: 'H5P.ImageHotspotQuestion 1.8', imageCount: fixture.media.length, hotspotCount: fixture.hotspots.length, slotCount: 1 });
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'find-the-hotspot', difficulty: 'easy', questionText: `${fixture.title}: read the teacher-selected image notes.`, content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy(); questionIds.push((await added.json()).data.question._id);
      await mutateThenDeleteSource(request, contentId);
    }
    const memory = memoryGameOwnedFixture('alpha');
    if (format === 'mixed-activity') {
      const imported = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: { name: 'teacher-memory-companion.h5p', mimeType: 'application/zip', buffer: await createOwnedMemoryPackage(memory) } } });
      expect(imported.ok(), await imported.text()).toBeTruthy(); const contentId = (await imported.json()).data.content.contentId; sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID() } }); expect(pinned.ok(), await pinned.text()).toBeTruthy();
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the teacher supplied pairs.', content: { nativeActivityVersionId: (await pinned.json()).data.template.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy(); questionIds.push((await added.json()).data.question._id);
    }
    const configured = await request.put(`${api}/quizzes/${quizId}`, { data: { containerMode: format === 'mixed-activity' ? 'column' : format,
      settings: { deliveryTarget: format === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: format },
      ...(format === 'interactive-book' ? { chapters: fixtures.map((fixture, index) => ({ title: fixture.title, containerType: 'column', questionIds: [questionIds[index]] })) } : {}) } });
    expect(configured.ok(), await configured.text()).toBeTruthy();
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', shell);
    if (format === 'mixed-activity') {
      await expect(shell.locator('iframe')).toHaveCount(3);
      for (const [index, fixture] of fixtures.entries()) {
        await shell.locator('iframe').nth(index).scrollIntoViewIfNeeded();
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('sandbox', 'allow-scripts');
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('data-scored', 'true');
        await playFind(page, shell.frameLocator('iframe').nth(index), request, fixture);
      }
      await shell.locator('iframe').nth(2).scrollIntoViewIfNeeded(); await expect(shell.locator('iframe').nth(2)).toHaveAttribute('data-scored', 'true');
      await playOwnedMemoryGame(page, shell.frameLocator('iframe').nth(2), request, memory);
      const items = await shell.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ title: node.title, url: new URL(node.getAttribute('data-src')!, location.href).href, scored: node.getAttribute('data-scored') === 'true' })));
      items.forEach(item => { const url = new URL(item.url); expect(url.pathname).toContain(`/h5p-preview/quiz/${quizId}/render-item/`); expect(url.searchParams.get('token')).toBeTruthy(); });
      await verifyMixedDenominator(page, request, items, fixtures, memory);
      // The unchanged authenticated Preview uses no active grade endpoint.
      // The separate app-built shell below supplies a synthetic observation
      // endpoint; it is not a Canvas launch or external grade passback.
    } else {
      await expect.poll(() => shell.locator('body').evaluate(() => (window as any).H5P?.instances?.[0]?.libraryInfo?.versionedName), { timeout: 30000 }).toBe(format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11');
      if (format === 'interactive-book') { const start = shell.getByRole('button', { name: /Start/ }); if (await start.isVisible()) await start.click(); }
      await playFind(page, shell, request, fixtures[0], true, 0);
      if (format === 'interactive-book') await shell.getByRole('button', { name: 'Next page', exact: true }).first().click();
      await playFind(page, shell, request, fixtures[1], true, 1);
      // Score evidence comes from both real child answered statements. No
      // native getScore/getXAPIData snapshot is called by this harness.
      const zip = await verifyArchive(await exportQuiz(request, quizId), fixtures, format === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook');
      nativeFinds(JSON.parse(zip.readAsText('content/content.json'))).forEach((native, index) => {
        const path = native.imageHotspotQuestion.backgroundImageSettings.path;
        expect(path).toContain(`media/${versionIds[index]}/`);
        expect(path.replace(`media/${versionIds[index]}/`, '')).toBe(fixtures[index].params.imageHotspotQuestion.backgroundImageSettings.path);
      });
    }
    const rejected = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`); expect(rejected.status()).toBe(400); expect(await rejected.text()).toContain('not supported by the selected layout');
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('find-the-hotspot-container-runtime-diagnostics', { body: Buffer.from(JSON.stringify({ format, errors, responses }, null, 2)), contentType: 'application/json' });
    for (const id of sourceIds) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {}); await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedDenominator(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-find-the-hotspot-grade', posted: any[] = [], childRequests: any[] = [], childFailures: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic Mixed denominator QA', items, scoreEndpoint: endpoint });
  // A route.fulfill top-level sandbox response lacks a real loopback address
  // space in current Chromium, which then blocks local child navigations.
  // Serve the unchanged application builder over actual loopback HTTP instead.
  // Keep the same opaque sandbox and use the application's signed child URLs.
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/e2e-find-the-hotspot-mixed-wrapper') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  const wrapper = `http://127.0.0.1:${(server.address() as { port: number }).port}/e2e-find-the-hotspot-mixed-wrapper`;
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
    await children.nth(0).scrollIntoViewIfNeeded();
    await expect(children.nth(0)).toHaveAttribute('src', items[0].url);
    await playFind(page, page.frameLocator('iframe').nth(0), request, fixtures[0]);
    expect(posted).toEqual([]);
    await children.nth(1).scrollIntoViewIfNeeded();
    await expect(children.nth(1)).toHaveAttribute('src', items[1].url);
    await page.frameLocator('iframe').nth(1).locator('.h5p-image-hotspot-question:has(> .image-wrapper)').waitFor({ state: 'visible' });
    const body = await page.frameLocator('iframe').nth(1).locator('body').elementHandle(), frame = await body!.ownerFrame();
    const proof = await playOwnedImageHotspotQuestion(page, frame!, fixtures[1], { afterWrong: async () => {
      expect(posted).toEqual([]);
      await children.nth(2).scrollIntoViewIfNeeded();
      await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(2), request, memory);
      await expect.poll(() => posted.length).toBeGreaterThanOrEqual(1);
      posted.forEach(body => expect(body).toEqual({ score: 2, maxScore: 3 }));
      await children.nth(1).scrollIntoViewIfNeeded();
    } });
    await test.info().attach('find-hotspot-partial-full-playback', { body: Buffer.from(JSON.stringify(proof)), contentType: 'application/json' });
    await expect.poll(() => posted.at(-1)).toEqual({ score: 3, maxScore: 3 });
    expect(posted.some(body => body.score === 2 && body.maxScore === 3)).toBe(true);
    expect(posted.every(body => body.maxScore === 3 && [2, 3].includes(body.score))).toBe(true);
    await test.info().attach('find-the-hotspot-mixed-real-denominator', { body: Buffer.from(JSON.stringify({ scored: items.map(item => item.scored), posted,
      actualSignedChildURLs: true, pureApplicationShellBuilder: true, actualLoopbackWrapperResponse: true, opaqueTopLevelSandbox: true,
      syntheticObservationEndpoint: true, nativeEventsOrScoreOverridden: false,
      externalCanvasLaunchOrGradePassback: false })), contentType: 'application/json' });
  } finally {
    const frames = page.frames().map(frame => ({ pathname: frame.url().startsWith('http') ? new URL(frame.url()).pathname : frame.url() }));
    const attributes = await page.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ src: node.src.startsWith('http') ? new URL(node.src).pathname : node.src,
      dataSrc: node.dataset.src?.startsWith('http') ? new URL(node.dataset.src).pathname : node.dataset.src, started: node.dataset.started, scored: node.dataset.scored })));
    await test.info().attach('find-the-hotspot-mixed-wrapper-loading', { body: Buffer.from(JSON.stringify({ signedChildPaths: items.map(item => new URL(item.url).pathname), childRequests, childFailures, frames, attributes }, null, 2)), contentType: 'application/json' });
    page.off('response', observe); page.off('requestfailed', failed); await page.unroute(endpoint);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

