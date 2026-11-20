import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { agamottoReadingTextFixture } from '../scripts/e2e-model-fixture.mjs';
import { createOwnedAgamottoPackage, agamottoOwnedFixture } from './support/agamottoFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedAgamotto } from './support/agamottoPlayback.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Agamotto with deterministic model and embeddings.
// The teacher supplies geometric PNGs and reading slots; no AI images or vision.
// AI revises bounded existing heading/labels/reading text, preserving the media sequence.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'agamotto', purpose: 'SUPPORT',
  root: 'H5P.Agamotto', library: 'H5P.Agamotto 1.6', code: `RAGAG9${kind.toUpperCase()}`,
  energy: ['AGLUX', 'READLUX', 'VIEWLUX'][index], sugar: ['AGSAP', 'READSAP', 'VIEWSAP'][index], organism: ['AGLEAF', 'READLEAF', 'VIEWLEAF'][index] }));
const groundedFixture = (item: GroundedCase, variant = 'alpha') => {
  const fixture = agamottoOwnedFixture(variant, item.kind === 'text' ? 2 : 3);
  fixture.params.title = agamottoReadingTextFixture(item, 'title');
  fixture.params.items.forEach((native: any, index: number) => {
    native.labelText = agamottoReadingTextFixture(item, 'label', index);
    native.description = `<p>${agamottoReadingTextFixture(item, 'description', index)}</p>`;
    fixture.slots[index].labelText = native.labelText; fixture.slots[index].description = agamottoReadingTextFixture(item, 'description', index);
  });
  return fixture;
};
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300);
  groundedFixture(item).slots.forEach((slot: any) => { expect(slot.labelText.length).toBeLessThanOrEqual(60); expect(slot.description.length).toBeLessThanOrEqual(2000); });
}); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
async function playAg(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, _native = false, index = 0) {
  const body = await locator.locator('body').elementHandle(); const frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  const proof = await playOwnedAgamotto(page, frame!, fixture, index);
  await test.info().attach('agamotto-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-agamotto.h5p`, mimeType: 'application/zip', buffer: await createOwnedAgamottoPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.Agamotto');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-agamotto-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return content.contentId as string;
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.Agamotto 1.6'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
function nativeAgamottos(value: any, result: any[] = [], metadata = false): any[] {
  if (Array.isArray(value)) value.forEach(child => nativeAgamottos(child, result, metadata));
  else if (value && typeof value === 'object') {
    if (value.library === 'H5P.Agamotto 1.6') result.push(metadata ? value.metadata : value.params);
    for (const child of Object.values(value)) nativeAgamottos(child, result, metadata);
  } return result;
}
function verifyAgamottoParams(params: any, fixture: any, readBytes: (path: string) => Buffer) {
  expect(params.items).toHaveLength(fixture.slots.length); expect(params.title).toBe(fixture.params.title);
  expect(params.behaviour).toEqual(fixture.params.behaviour); expect(params.a11y).toEqual(fixture.params.a11y);
  for (const [index, item] of params.items.entries()) {
    expect(item.labelText).toBe(fixture.slots[index].labelText);
    // Native descriptions may retain teacher markup or app-owned paragraph
    // encoding. Read content exactly and compare every protected image field.
    expect(item.description.replace(/<\/?p>/g, '')).toBe(fixture.slots[index].description);
    expect(item.description).not.toContain('DECOYQA');
    const file = item.image.params.file, expected = fixture.params.items[index].image;
    expect(file.mime).toBe('image/png'); expect(file.path).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
    const image = structuredClone(item.image); image.params.file.path = expected.params.file.path;
    expect(image).toEqual(expected); expect(memoryFileSha(readBytes(file.path))).toBe(fixture.slots[index].sha256);
    expect(item.audio).toBeUndefined();
    expect(Object.keys(item).sort()).toEqual(Object.keys(fixture.params.items[index]).sort());
  }
  expect(Object.keys(params).sort()).toEqual(Object.keys(fixture.params).sort());
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string) {
  const archive = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach(`${mainLibrary.replaceAll('.', '-')}-owned-agamotto.h5p`, { body: archive, contentType: 'application/zip' });
  const zip = new AdmZip(archive), h5p = JSON.parse(zip.readAsText('h5p.json'));
  expect(h5p.mainLibrary).toBe(mainLibrary);
  if (mainLibrary === 'H5P.Agamotto') expect(h5p).toMatchObject(fixtures[0].metadata);
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === 'H5P.Agamotto').map((dependency: any) => [String(dependency.majorVersion), String(dependency.minorVersion)])).toEqual([['1', '6']]);
  expect(JSON.parse(zip.readAsText('H5P.Agamotto-1.6/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 6, patchVersion: 8 });
  const params = JSON.parse(zip.readAsText('content/content.json')), memories = mainLibrary === 'H5P.Agamotto' ? [params] : nativeAgamottos(params);
  expect(memories).toHaveLength(fixtures.length);
  if (mainLibrary !== 'H5P.Agamotto') nativeAgamottos(params, [], true).forEach((metadata, index) => expect(metadata).toMatchObject(fixtures[index].metadata));
  const mediaPaths = new Set<string>();
  for (const [index, memory] of memories.entries()) verifyAgamottoParams(memory, fixtures[index], path => {
    mediaPaths.add(path); const entry = zip.getEntry(`content/${path}`); expect(entry).toBeTruthy(); return entry!.getData();
  });
  const contentFiles = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort();
  expect(contentFiles).toEqual(['content/content.json', ...[...mediaPaths].map(path => `content/${path}`)].sort());
  expect(mediaPaths.size).toBe(fixtures.reduce((total, fixture) => total + fixture.slots.length, 0));
  await test.info().attach('owned-agamotto-archive', { body: Buffer.from(JSON.stringify({ mainLibrary, rootDependency: h5p.preloadedDependencies,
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
    // Agamotto introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('agamotto-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId);
  const changed = { ...model.params, items: model.params.items.map((item: any) => ({ ...item,
    description: 'Changed teacher reading source after pinning.', image: { ...item.image, params: { ...item.image.params, alt: 'Changed teacher alternative text.' } } })) };
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy(); expect((await modelOf(request, contentId)).params.items[0].image.params.alt).toBe('Changed teacher alternative text.');
  const removed = await request.delete(`${api}/h5p-editor/contents/${contentId}`); expect(removed.ok(), await removed.text()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Agamotto RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = agamottoOwnedFixture('alpha', item.kind === 'text' ? 2 : 3), expected = groundedFixture(item); let contentId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => { await verifyArchive(input, [expected], 'H5P.Agamotto'); }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'agamotto');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('agamotto'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'agamotto', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('agamotto');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playAg(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, imageCount: source.slots.length });
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.Agamotto');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.Agamotto');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [fixture], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playAg(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only the existing heading, labels and reading descriptions using assigned course evidence. Preserve teacher images, alternative text, sequence, slider settings and licenses.');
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
  await test.info().attach('normal-agamotto-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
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
  const before = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(before.ok()).toBeTruthy(); await verifyArchive(await before.body(), [expected], item.root);
  const edited = { ...expected, params: structuredClone(expected.params), slots: structuredClone(expected.slots) };
  edited.params.title += ' Edited.'; expect(edited.params.title.length).toBeLessThanOrEqual(120);
  // The real official editor adds these two inert metadata defaults when
  // saving Image children. Retain exact equality for all source metadata,
  // author/license/copyright fields, child IDs and image parameters/bytes.
  edited.params.items.forEach((item: any) => { item.image.metadata = { ...item.image.metadata, changes: [], contentType: 'Image' }; });
  const field = page.frameLocator('.h5p-editor-iframe').locator('.field-name-title input[id^="field-title-"]').first();
  await expect(field).toBeVisible({ timeout: 30000 }); await expect(field).toHaveValue(expected.params.title);
  await field.fill(edited.params.title); await field.press('Tab');
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
  const saveResponse = await saved; expect(saveResponse.ok(), await saveResponse.text()).toBeTruthy();
  await page.reload(); await expect(page.frameLocator('.h5p-editor-iframe').locator('.field-name-title input[id^="field-title-"]').first()).toHaveValue(edited.params.title);
  const after = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(after.ok()).toBeTruthy(); await verifyArchive(await after.body(), [edited], item.root);
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playAg(page, frame, request, edited, true);
  const preserved = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(preserved.content).toEqual(context.question.content); expect(preserved.questionText).toBe(context.question.questionText);
  await verifyArchive(await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-agamotto-advanced-editor', { body: Buffer.from(JSON.stringify({ contentId,
    questionId: context.question._id, preservedVersionId: context.question.content.nativeActivityVersionId,
    editedHeading: edited.params.title, independentStudioDraft: true, metadata: expected.metadata,
    editorAddedImageMetadata: { changes: [], contentType: 'Image' },
    sourceMediaHashes: edited.slots.map((slot: any) => slot.sha256) }, null, 2)), contentType: 'application/json' });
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
  await verifyArchive(await baselinePackage.body(), [source], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: update only the existing heading, labels and reading descriptions using the selected glossary evidence and learning objective. Preserve every teacher image, alternative text, image order and slider setting. Do not inspect or describe images.`);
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playAg(page, frame, request, expected, false);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [expected], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [source], item.root);
  await test.info().attach('source-grounded-agamotto-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

async function assertDeniedReferences(request: APIRequestContext, quizId: string, versionId: string, page: Page, frame: FrameLocator, expected: any) {
  const imageSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__agamottoQAPlayer; return (window as any).H5P.getPath(player.params.items[0].image.params.file.path, player.contentId); }), signed = new URL(imageSrc!, page.url());
  // Playwright's request factory inherits project storageState unless it is
  // overridden explicitly. These identities must start without admin cookies.
  const anonymous = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const foreign = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const otherFolder = (await (await request.post(`${api}/folders`, { data: { name: 'Wrong owned media scope', quizCount: 1 } })).json()).data.folder;
  let foreignFolder: any; const statuses: Record<string, number | boolean> = {};
  try {
    expect((await anonymous.storageState()).cookies).toHaveLength(0);
    const anonymousIdentity = (await (await anonymous.get(`${api}/auth/me`)).json()).data;
    const foreignIdentityBeforeLogin = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(anonymousIdentity.authenticated).toBe(false); expect(foreignIdentityBeforeLogin.authenticated).toBe(false);
    statuses.anonymousAuthenticated = anonymousIdentity.authenticated;
    expect(signed.pathname).toContain(versionId);
    const authorized = await anonymous.get(signed.href, { headers: { Origin: 'null' } }); expect(authorized.ok()).toBeTruthy(); statuses.signedAsset = authorized.status(); expect(authorized.headers()['cache-control']).toBe('private, no-store');
    expect(authorized.headers()['access-control-allow-origin']).toBe('*'); statuses.cookieLessNullOriginCors = true;
    expect(memoryFileSha(await authorized.body())).toBe(expected.slots[0].sha256); statuses.signedImageBytesPreserved = true;
    const crossOrigin = await frame.locator('body').evaluate((_node, url) => ({ exact: (window as any).H5P.getCrossOrigin(url), unrelated: (window as any).H5P.getCrossOrigin(`${url}&qa-altered=1`) }), signed.href);
    expect(crossOrigin.exact).toBe('anonymous'); expect(crossOrigin.unrelated).not.toBe('anonymous'); statuses.scopedAnonymousCanvasHook = true;
    expect(authorized.headers()['x-content-type-options']).toBe('nosniff');
    statuses.anonymousSummary = (await anonymous.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.anonymousSummary).toBe(401);
    statuses.anonymousDebug = (await anonymous.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.anonymousDebug).toBe(401);
    const unsigned = new URL(signed); unsigned.search = ''; statuses.unsignedAsset = (await anonymous.get(unsigned.href)).status(); expect(statuses.unsignedAsset).toBe(403);
    const forged = new URL(signed); forged.searchParams.set('token', 'invalid-token'); statuses.forgedAsset = (await anonymous.get(forged.href)).status(); expect(statuses.forgedAsset).toBe(403);
    const wrongFile = new URL(signed); wrongFile.pathname = wrongFile.pathname.replace(/[^/]+$/, 'unlisted.png'); statuses.wrongFile = (await anonymous.get(wrongFile.href)).status(); expect(statuses.wrongFile).toBe(403);
    const wrongVersion = new URL(signed); wrongVersion.pathname = wrongVersion.pathname.replace(versionId, '0123456789abcdef01234567'); statuses.wrongVersion = (await anonymous.get(wrongVersion.href)).status(); expect(statuses.wrongVersion).toBe(403);
    statuses.wrongQuizSummary = (await request.get(`${api}/quizzes/${otherFolder.quizzes[0]._id}/media-activities/${versionId}`)).status(); expect(statuses.wrongQuizSummary).toBe(404);
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-agamotto-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-agamotto-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'agamotto', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'agamotto', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    statuses.publicLumiMount = (await request.get(`${api}/h5p-editor/content/${versionId}/images/view-1.png`)).status(); expect(statuses.publicLumiMount).not.toBe(200);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-agamotto-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}

for (const format of ['column', 'interactive-book', 'mixed-activity']) test(`Agamotto ${format}: immutable colliding-media snapshots, real slider reading and ungraded boundary`, async ({ page, request }) => {
  test.setTimeout(180000); const created = await request.post(`${api}/folders`, { data: { name: `Agamotto media closure ${format}`, quizCount: 1 } });
  expect(created.ok()).toBeTruthy(); const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id;
  const fixtures = [agamottoOwnedFixture('alpha', 2), agamottoOwnedFixture('beta', 3)], sourceIds: string[] = [], questionIds: string[] = [], versionIds: string[] = [], errors: string[] = [], responses: any[] = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => { const url = new URL(response.url()); if (/h5p-preview|h5p-media/.test(url.pathname)) responses.push({ pathname: url.pathname, status: response.status(), contentType: response.headers()['content-type'], csp: response.headers()['content-security-policy'], cors: response.headers()['access-control-allow-origin'] }); });
  try {
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID(), type: 'agamotto' } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template; versionIds.push(summary.id);
      expect(summary).toMatchObject({ library: 'H5P.Agamotto 1.6', imageCount: fixture.slots.length, slotCount: 1 + fixture.slots.length * 2 });
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'agamotto', difficulty: 'easy', questionText: `${fixture.title}: read the teacher-selected image notes.`, content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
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
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('data-scored', 'false');
        await playAg(page, shell.frameLocator('iframe').nth(index), request, fixture);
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
      await playAg(page, shell, request, fixtures[0], false, 0);
      if (format === 'interactive-book') await shell.getByRole('button', { name: 'Next page', exact: true }).first().click();
      await playAg(page, shell, request, fixtures[1], false, 1);
      const aggregate = await shell.locator('body').evaluate(() => { const root = (window as any).H5P.instances[0]; return { hasScoreApi: typeof root.getScore === 'function', hasMaxScoreApi: typeof root.getMaxScore === 'function', raw: root.getScore?.(), max: root.getMaxScore?.() }; });
      // The container API can return zero totals; its Agamotto children have
      // no score methods or scored xAPI result, as asserted in real playback.
      expect(aggregate.max || 0).toBe(0); expect(aggregate.raw || 0).toBe(0);
      await test.info().attach('agamotto-container-ungraded-observation', { body: Buffer.from(JSON.stringify(aggregate)), contentType: 'application/json' });
      const zip = await verifyArchive(await exportQuiz(request, quizId), fixtures, format === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook');
      const params = nativeAgamottos(JSON.parse(zip.readAsText('content/content.json')));
      for (const [index, native] of params.entries()) for (const [itemIndex, item] of native.items.entries()) {
        expect(item.image.params.file.path).toContain(`media/${versionIds[index]}/`);
        expect(item.image.params.file.path.replace(`media/${versionIds[index]}/`, '')).toBe(fixtures[index].params.items[itemIndex].image.params.file.path);
      }
    }
    const rejected = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`); expect(rejected.status()).toBe(400); expect(await rejected.text()).toContain('not supported by the selected layout');
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('agamotto-container-runtime-diagnostics', { body: Buffer.from(JSON.stringify({ format, errors, responses }, null, 2)), contentType: 'application/json' });
    for (const id of sourceIds) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {}); await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedDenominator(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-agamotto-grade', posted: any[] = [], childRequests: any[] = [], childFailures: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic Mixed denominator QA', items, scoreEndpoint: endpoint });
  // A route.fulfill top-level sandbox response lacks a real loopback address
  // space in current Chromium, which then blocks local child navigations.
  // Serve the unchanged application builder over actual loopback HTTP instead.
  // Keep the same opaque sandbox and use the application's signed child URLs.
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/e2e-agamotto-mixed-wrapper') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  const wrapper = `http://127.0.0.1:${(server.address() as { port: number }).port}/e2e-agamotto-mixed-wrapper`;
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
      await playAg(page, page.frameLocator('iframe').nth(index), request, fixture);
    }
    expect(posted).toEqual([]);
    await children.nth(2).scrollIntoViewIfNeeded(); await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(2), request, memory);
    await expect.poll(() => posted.length).toBeGreaterThanOrEqual(1); posted.forEach(body => expect(body).toEqual({ score: 1, maxScore: 1 }));
    await test.info().attach('agamotto-mixed-real-denominator', { body: Buffer.from(JSON.stringify({ scored: items.map(item => item.scored), posted,
      actualSignedChildURLs: true, pureApplicationShellBuilder: true, actualLoopbackWrapperResponse: true, opaqueTopLevelSandbox: true,
      syntheticObservationEndpoint: true, nativeEventsOrScoreOverridden: false,
      externalCanvasLaunchOrGradePassback: false })), contentType: 'application/json' });
  } finally {
    const frames = page.frames().map(frame => ({ pathname: frame.url().startsWith('http') ? new URL(frame.url()).pathname : frame.url() }));
    const attributes = await page.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ src: node.src.startsWith('http') ? new URL(node.src).pathname : node.src,
      dataSrc: node.dataset.src?.startsWith('http') ? new URL(node.dataset.src).pathname : node.dataset.src, started: node.dataset.started, scored: node.dataset.scored })));
    await test.info().attach('agamotto-mixed-wrapper-loading', { body: Buffer.from(JSON.stringify({ signedChildPaths: items.map(item => new URL(item.url).pathname), childRequests, childFailures, frames, attributes }, null, 2)), contentType: 'application/json' });
    page.off('response', observe); page.off('requestfailed', failed); await page.unroute(endpoint);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

