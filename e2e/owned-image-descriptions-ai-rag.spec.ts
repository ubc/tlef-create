import { addManualBlueprintRow } from './support/manualBlueprint';
// OUTPUT-ONLY runnable candidate. Not canonical registration or acceptance.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, runGroundedGenerationCase, skipTutorials, verifyReferences,
  type GroundedCase, type GroundedContext } from './support/groundedGeneration';
import { sourceFixture, expectedRevisionFixture, createOwnedImageDescriptionPackage as createOwnedDescriptionPackage,
  projectMeasuredDescriptionSlots } from './support/ownedImageDescriptionFixtures.mjs';
import { assertOwnedImageDescriptionArchive as assertOwnedDescriptionArchive,
  assertStrictOwnedImageDescriptionPackage } from './support/ownedImageDescriptionAssertions.mjs';
import { assertNativeDescriptionDisplay, assertPreviewBoundary } from './support/ownedImageDescriptionPlayback.mjs';
import { assertPinnedReferenceOwnership, runFourContainerProfilesWithMemory,
  attachCurrentFixtureErrorsAndRequireNone } from './support/ownedImageDescriptionApplication';

// Runnable output candidate. The fixture storage encoder uses candidate callback→actual SDK S;
// genuine native-sixth passed separately; canonical promotion and application execution still require root GO.
type DescriptionSlot = { kind: 'alt' | 'title'; label: string; text: string };
type ImageType = 'collage' | 'image-slider';
const TYPES = [
  { type: 'collage', label: 'Collage', root: 'H5P.Collage', library: 'H5P.Collage 0.3' },
  { type: 'image-slider', label: 'Image Slider', root: 'H5P.ImageSlider', library: 'H5P.ImageSlider 1.1' }
] as const;
const cases: GroundedCase[] = TYPES.flatMap((entry, typeIndex) => ['text', 'docx', 'pdf'].map((kind, index) => ({
  ...entry, kind, purpose: 'SUPPORT', code: `RAGDESC${typeIndex}${kind.toUpperCase()}`,
  energy: ['DESCLUX', 'READLUX', 'NOTELUX'][index], sugar: ['DESCSAP', 'READSAP', 'NOTESAP'][index],
  organism: ['DESCLEAF', 'READLEAF', 'NOTELEAF'][index]
})));
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
const restrictions = 'Retain each existing teacher meaning. Preserve images, layout, crop, image order, decorative flags, the native activity title and all root and child metadata and licenses. Do not inspect images. Do not create new description fields. Do not add hover text where it is empty. Do not add alternative text to decorative images. Do not change images, layout, crop or order.';

function verifyReferenceQuestion(question: any) {
  expect(question.correctAnswer).toBeNull();
  expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null
    && !(Array.isArray(value) && !value.length)
    && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
function verifySlots(actual: unknown, expected: DescriptionSlot[]) {
  expect(actual).toEqual(expected);
  for (const slot of actual as DescriptionSlot[]) {
    expect(Object.keys(slot).sort()).toEqual(['kind', 'label', 'text']);
    expect(['alt', 'title']).toContain(slot.kind);
  }
}
async function verifyReadonlyDescriptions(page: Page, expected: DescriptionSlot[], native = false) {
  const region = page.getByRole('region', { name: native ? "This version's image descriptions" : 'Saved image descriptions', exact: true });
  await expect(region).toBeVisible();
  // Exact textContent: no innerText whitespace folding, entity decoding,
  // Unicode normalization, tag stripping, clipping or seed fallback.
  await expect.poll(() => region.locator('dd').evaluateAll(nodes => nodes.map(node => node.textContent))).toEqual(expected.map(slot => slot.text));
  await expect(region.locator('input, textarea, button, img')).toHaveCount(0);
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const created = await request.post(`${api}/export/h5p/${quizId}`); expect(created.ok(), await created.text()).toBeTruthy();
  const response = await request.get(`${api}/export/${(await created.json()).data.exportId}/download`);
  expect(response.ok(), await response.text()).toBeTruthy(); return response.body();
}
async function archive(input: Buffer | string, fixture: any, mode: 'normal' | 'native') {
  // Raw bytes MUST be attached before invoking the strict parser/SDK checker.
  // The verifier owns exact current descriptor, JS/CSS/font/SVG/media
  // closure, complete metadata/alias fields and actual codec checks.
  const bytes = typeof input === 'string' ? await (await import('node:fs/promises')).readFile(input) : input;
  await test.info().attach(`${fixture.type}-${mode}-returned.h5p`, { body: bytes, contentType: 'application/zip' });
  assertOwnedDescriptionArchive(bytes, fixture, { dependencyProfile: mode === 'normal' ? 'normal-standalone' : 'native-sdk' }); await assertStrictOwnedImageDescriptionPackage(bytes);
}
async function importSource(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `teacher-${fixture.type}.h5p`, mimeType: 'application/zip', buffer: await createOwnedDescriptionPackage(fixture)
  } } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const content = (await response.json()).data.content; expect(content.mainLibrary).toBe(fixture.root);
  return String(content.contentId);
}
async function pinViaBlueprint(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any) {
  await addManualBlueprintRow(page, item.type);
  const row = page.locator('.plan-editor-row').first();
  await row.locator('.plan-col-lo select').selectOption(context.objective._id);
  await row.locator('.count-input').fill('1');
  await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
  await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(sourceId);
  const saved = page.waitForResponse(result => result.url().endsWith(`/quizzes/${context.quizId}`) && result.request().method() === 'PUT');
  const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
  await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
  const response = await pinned; expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ type: item.type, contentId: sourceId, requestId: expect.stringMatching(/^[a-f\d-]{36}$/i) });
  const summary = (await response.json()).data.template;
  verifySlots(summary.descriptionSlots, projectMeasuredDescriptionSlots(source));
  await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(summary.id);
  expect((await saved).ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('.plan-col-type select').first()).toHaveValue(item.type);
  await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(summary.id);
  return summary.id as string;
}
async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const before = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill(`Revise only existing alternative text and nonempty hover text using assigned course evidence. ${restrictions}`);
  const generated = page.waitForResponse(response => response.url().endsWith(`/questions/${context.question._id}/regenerate`) && response.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Regenerate Question', exact: true }).click();
  const response = await generated; expect(response.ok(), await response.text()).toBeTruthy();
  const body = response.request().postDataJSON(), question = (await response.json()).data.question;
  expect(body.requestId).toMatch(/^[a-f\d-]{36}$/i); verifyReferenceQuestion(question);
  expect(question.content.nativeActivityVersionId).not.toBe(before);
  expect(question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
  verifyReferences(question.generationMetadata.sourceReferences, item, context.material._id, context.decoyId, true);
  const replay = await request.post(`${api}/questions/${question._id}/regenerate`, { data: body }); expect(replay.ok(), await replay.text()).toBeTruthy();
  const replayed = (await replay.json()).data.question;
  for (const key of ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata', 'editHistory', 'updatedAt']) expect(replayed[key]).toEqual(question[key]);
  const conflict = await request.post(`${api}/questions/${question._id}/regenerate`, { data: { ...body, customPrompt: `${body.customPrompt} Different intent.` } }); expect(conflict.status()).toBe(409);
  context.question = question; await page.reload();
  const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${question.content.nativeActivityVersionId}`); expect(activity.ok()).toBeTruthy();
  const actual = (await activity.json()).data.activity; verifySlots(actual.descriptionSlots, projectMeasuredDescriptionSlots(expected));
  await verifyReadonlyDescriptions(page, actual.descriptionSlots); await archive(await exportQuiz(request, context.quizId), expected, 'normal');
  const changed = await request.put(`${api}/questions/${question._id}`, { data: { questionText: `${question.questionText} Teacher post-review note.` } });
  expect(changed.ok(), await changed.text()).toBeTruthy();
  const stale = await request.post(`${api}/questions/${question._id}/regenerate`, { data: body }); expect(stale.status()).toBe(409);
  context.question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(context.question.content).toEqual(question.content);
}
async function reviseNative(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any, expected: any) {
  await page.goto(`/h5p-studio?contentId=${sourceId}&courseId=${context.folder._id}&quizId=${context.quizId}`); await skipTutorials(page);
  const adoption = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click();
  const response = await adoption; expect(response.ok(), await response.text()).toBeTruthy();
  let session = (await response.json()).data.session; const baseline = session.versions.find((value: any) => value.id === session.currentVersionId);
  expect(baseline.state).toBe('accepted'); expect(baseline.contentId).not.toBe(sourceId);
  context.nativeContentIds.push(baseline.contentId);
  verifySlots(baseline.descriptionSlots, projectMeasuredDescriptionSlots(source));
  await archive(await (await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`)).body(), source, 'native');
  const sessionId = session.id;
  const readSession = async () => {
    const read = await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`); expect(read.ok()).toBeTruthy(); return (await read.json()).data.session;
  };
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const course = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await course.isVisible()) await course.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/gu, ' ').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: only existing alternative text and nonempty hover text using the selected glossary evidence. ${restrictions}`);
  const sent = page.waitForResponse(result => result.url().endsWith(`/authoring/sessions/${sessionId}/message`) && result.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const sentResponse = await sent; expect(sentResponse.ok()).toBeTruthy();
  expect(sentResponse.request().postDataJSON()).toMatchObject({ context: { materialIds: [context.material._id], objectiveIds: [context.objective._id], contextCourse: false } });
  await expect.poll(async () => { session = await readSession(); if (session.status === 'needs_attention') throw new Error(session.error); return session.candidateVersionId; }, { timeout: 60000 }).toBeTruthy();
  const candidate = session.versions.find((value: any) => value.id === session.candidateVersionId);
  context.nativeContentIds.push(candidate.contentId);
  expect(candidate.library).toBe(item.library); expect(candidate.contentId).not.toBe(baseline.contentId);
  expect(candidate.descriptionSlots).not.toEqual(baseline.descriptionSlots);
  verifySlots(candidate.descriptionSlots, projectMeasuredDescriptionSlots(expected));
  verifyReferences(candidate.sourceReferences, item, context.material._id, context.decoyId, false);
  expect(session.currentVersionId).toBe(baseline.id);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  await expect(page.getByRole('combobox', { name: 'Viewing' })).toHaveValue(candidate.id);
  await verifyReadonlyDescriptions(page, candidate.descriptionSlots, true);
  await expect(page.locator('iframe[title^="Preview "]')).toHaveAttribute('src', `/api/create/h5p-editor/contents/${candidate.contentId}/preview`);
  await page.getByRole('combobox', { name: 'Viewing' }).selectOption(baseline.id);
  await verifyReadonlyDescriptions(page, baseline.descriptionSlots, true);
  await page.getByRole('combobox', { name: 'Viewing' }).selectOption(candidate.id);
  await verifyReadonlyDescriptions(page, candidate.descriptionSlots, true);
  await archive(await (await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`)).body(), expected, 'native');
  await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
  await expect.poll(async () => (await readSession()).currentVersionId).toBe(candidate.id);
  await page.reload(); const restored = await readSession(); expect(restored.candidateVersionId).toBeNull();
  const accepted = restored.versions.find((value: any) => value.id === candidate.id); expect(accepted.state).toBe('accepted');
  verifySlots(accepted.descriptionSlots, candidate.descriptionSlots);
  await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
  await verifyReadonlyDescriptions(page, accepted.descriptionSlots, true);
  await assertPreviewBoundary(page, 'native');
  await assertNativeDescriptionDisplay(page, page.frameLocator('iframe[title^="Preview "]'), expected, { expectedUngraded: true, requireDecodedImageBytes: true });
  await archive(await (await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`)).body(), source, 'native');
  await test.info().attach('actual-native-description-version-binding', { body: Buffer.from(JSON.stringify({
    sessionId, baseline, candidate, accepted, selectedMaterialId: context.material._id, selectedObjectiveId: context.objective._id,
    frontendProjectionFromActualCandidate: true, seedFallbackUsed: false
  }, null, 2)), contentType: 'application/json' });
}

// Six complete material/RAG workflows. The generic helper performs
// real text/DOCX/two-page PDF import, completed/index metadata, selected chunks,
// unassigned decoy exclusion, assignment, LO generation, normal generation,
// outer Review Save/reload, source references, native preview and UI export.
for (const item of cases) test(`${item.type} ${item.kind}: grounded existing descriptions and actual native candidate`, async ({ page, request }) => {
  test.setTimeout(280000); const source = sourceFixture(item); const expected = expectedRevisionFixture(item, source);
  let sourceId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => archive(input, expected, 'normal'),
    assertPreviewPolicy: (page, kind) => assertPreviewBoundary(page, kind),
    configureBlueprint: async (page, request, _item, context) => {
      sourceId = await importSource(request, source); context.nativeContentIds.push(sourceId);
      templateId = await pinViaBlueprint(page, request, item, context, sourceId, source);
    },
    playSourceAnswers: frame => assertNativeDescriptionDisplay(page, frame, expected, { expectedUngraded: true, requireDecodedImageBytes: true }),
    afterNormal: async (page, request, _item, context) => {
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
      const summaryResponse = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(summaryResponse.ok()).toBeTruthy(); const summary = (await summaryResponse.json()).data.activity;
      verifySlots(summary.descriptionSlots, projectMeasuredDescriptionSlots(expected)); await verifyReadonlyDescriptions(page, summary.descriptionSlots);
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await assertPinnedReferenceOwnership(page, request, context, item.type);
    },
    nativeTemplateWorkflow: (page, request, _item, context) => reviseNative(page, request, item, context, sourceId, source, expected)
  });
});
// Two container tests, each with four separately attached profiles.
// Mixed uses actual resource children(false,false) + native Memory(true):
// no resource grade; real Memory completion leads to synthetic POST 1/1 only.
for (const item of TYPES) test(`${item.label}: Column, healthy Book, Standalone and Mixed keep teacher images and descriptions`, async ({ page, request }) => {
  test.setTimeout(300000);
  await runFourContainerProfilesWithMemory(page, request, item, {
    formats: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
    rejectFormats: ['question-set'], rawBeforeVerification: true,
    expectedResourceGrades: false, expectedMixedDenominator: 1,
    preserveEmptyAndAbsentHover: true, preserveDecorativeAltAbsenceOnlyWhereNativeImageSupportsIt: true,
    noCompletionEventInjected: true, noRuntimeScoreOverrides: true,
    externalCanvasPassbackProven: false
  });
});
// Fixture validation failure must be attached, then fatal; no successful
// fallback response may conceal malformed model/schema/context routing.
test.afterEach(async ({ request }) => { await attachCurrentFixtureErrorsAndRequireNone(request, test.info()); });
