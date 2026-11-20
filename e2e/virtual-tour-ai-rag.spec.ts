import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { randomUUID,createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { verifyVirtualTourArchive } from './support/virtualTourAssertions';
import { virtualTourFixturePlainText } from '../scripts/e2e-virtual-tour-model.mjs';
import { createOwnedVirtualTourPackage, virtualTourOwnedFixture, virtualTourLumiSaveFixture, virtualTourGroundedFixture, virtualTourAfterHumanFormSaveFixture } from './support/virtualTourFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedVirtualTour } from './support/virtualTourPlayback.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Virtual Tour (360) with deterministic model and embeddings.
// The teacher supplies geometric PNGs and reading slots; no AI images or vision.
// Four scene/popup reading slots are editable; routes, all7 action kinds,
// child keys, media, titles and full metadata are teacher-protected.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'virtual-tour', purpose: 'SUPPORT',
  root: 'H5P.ThreeImage', library: 'H5P.ThreeImage 0.5', code: `RAGTOUR18${kind.toUpperCase()}`,
  energy: ['TOURLUX', 'VIEWLUX', 'PANOLUX'][index], sugar: ['TOURSAP', 'VIEWSAP', 'TOURSAP'][index], organism: ['TOURLEAF', 'VIEWLEAF', 'TOURLEAF'][index] }));
const sourceFixture = (_item: GroundedCase, variant = 'alpha') => virtualTourOwnedFixture({ variant });
const groundedFixture = (item: GroundedCase, variant = 'alpha') => virtualTourGroundedFixture(item, { variant });
const humanFormOracle={path:'output/h5p-ai-batch18/prefilled-all7-oracle/9d957d6d703049a89a745d251a7b583a/report.json',sha256:'3d053989be69c5c478bec734043ab7926e620099aedef77ab958930c8fb56460'};
test.beforeAll(async () => { const bytes=await readFile(humanFormOracle.path);expect(createHash('sha256').update(bytes).digest('hex')).toBe(humanFormOracle.sha256); expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300); expect(groundedFixture(item).params.threeImage.scenes).toHaveLength(2);
}); });
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20000);
  const receipt = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/); expect(receipt.collectionName).toBe(`create-e2e-materials-${receipt.runId}`);
  expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  await test.info().attach('virtual-tour-allocation-receipt', { body: Buffer.from(JSON.stringify(receipt, null, 2)), contentType: 'application/json' });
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
async function playTour(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, _native = false, options: Record<string, any> = {}) {
  // Mixed frames start at about:blank and navigate after real scrolling. Wait
  // for the actual widget before retaining a handle to that frame's body.
  await locator.locator('.h5p-three-sixty-wrapper').first().waitFor({ state: 'visible' });
  const body = await locator.locator('body').elementHandle(); const frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  let proof;
  try { proof = await playOwnedVirtualTour(page, frame!, fixture, { ...options, requireRootIdentity: !_native }); }
  catch (error) {
    const diagnostic = await frame!.evaluate(() => ({
      expectedNativeLoaded: { ThreeImage: typeof (window as any).H5P?.ThreeImage },
      // Only static asset paths are recorded; signed teacher-image tokens stay private.
      scripts: [...document.scripts].map(script => new URL(script.src, location.href).pathname),
      requests: performance.getEntriesByType('resource').map(entry => ({ path: new URL(entry.name, location.href).pathname,
        duration: entry.duration, responseStatus: (entry as any).responseStatus })),
      rootLibraries: ((window as any).H5P?.instances || []).map((instance: any) => instance.libraryInfo?.versionedName),
      rawRootEvents: (window as any).__virtualTourProbe?.proof?.events || [],
      imageStatus: [...document.querySelectorAll('img')].map(image => ({ alt: image.alt, complete: image.complete, width: image.naturalWidth, height: image.naturalHeight }))
    })).catch(() => ({ frameDetached: true }));
    await test.info().attach('virtual-tour-runtime-failure-diagnostic', { body: Buffer.from(JSON.stringify(diagnostic, null, 2)), contentType: 'application/json' });
    throw error;
  }
  await test.info().attach('virtual-tour-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-virtual-tour.h5p`, mimeType: 'application/zip', buffer: await createOwnedVirtualTourPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.ThreeImage');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-virtual-tour-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.ThreeImage 0.5'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string) {
  expect(mainLibrary).toBe('H5P.ThreeImage'); expect(fixtures).toHaveLength(1); return verifyVirtualTourArchive(input, fixtures[0]);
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
    // Virtual Tour (360) introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('virtual-tour-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.threeImage.scenes[0].scenedescription = '<p>Changed original teacher scene description after pinning.</p>';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy(); expect((await modelOf(request, contentId)).params.threeImage.scenes[0].scenedescription).toBe(changed.threeImage.scenes[0].scenedescription);
  const removed = await request.delete(`${api}/h5p-editor/contents/${contentId}`); expect(removed.ok(), await removed.text()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Virtual Tour (360) RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = sourceFixture(item), expected = groundedFixture(item); let contentId = '', templateId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async input => { await verifyArchive(input, [expected], 'H5P.ThreeImage'); }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'virtual-tour');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('virtual-tour'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'virtual-tour', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('virtual-tour');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playTour(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, sceneCount: 2, slotCount: 4, imageCount: 2, audioCount: 1, videoCount: 2, textTrackCount: 1 });
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ThreeImage');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyArchive(await exportQuiz(request, context.quizId), [expected], 'H5P.ThreeImage');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [virtualTourLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playTour(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only existing scene descriptions and AdvancedText reading bodies using assigned course evidence. Preserve teacher scenes, routes, positions, camera settings, child questions, keys, feedback, media, metadata and licenses. Do not inspect images, audio or video.');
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
  await test.info().attach('normal-virtual-tour-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
    questionId: question._id, originalVersion, regeneratedVersion: question.content.nativeActivityVersionId,
    replayedVersion: replayed.content.nativeActivityVersionId, unchangedUpdatedAt: replayed.updatedAt,
    unchangedEditHistory: replayed.editHistory, changedIntentStatus: conflict.status(), laterEditReplayStatus: staleReplay.status(), sourceReferences: question.generationMetadata.sourceReferences,
    templateId, selectedMaterialId: context.material._id }, null, 2)), contentType: 'application/json' });
}

// Observe native Html.validate's actual CK5 data pipeline. The editing DOM may
// contain inline fillers; persisted request/ZIP comparisons remain exact.
async function readVirtualTourEditingData(input: Locator, stage: string) {
  const observation = await input.evaluate(element => {
    const current = (window as any).H5PEditor?.Html?.current, editor = current?.ckeditor;
    if (!editor || editor.ui.getEditableElement() !== element) throw new Error('The actual native Html/CK5 instance must own this editable.');
    return { innerText: (element as HTMLElement).innerText, innerHTML: element.innerHTML, data: editor.getData(), actualNativeEditableIdentity: true };
  });
  await test.info().attach(`virtual-tour-editing-data-${stage}`, { body: Buffer.from(JSON.stringify(observation, null, 2)), contentType: 'application/json' });
  return virtualTourFixturePlainText(observation.data);
}

async function editNormalNativeDraft(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, expected: any) {
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
  const prepared = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/from-quiz/${context.quizId}`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Advanced H5P Editor', exact: true }).click();
  const response = await prepared; expect(response.ok(), await response.text()).toBeTruthy();
  const contentId = (await response.json()).data.content.contentId; context.nativeContentIds.push(contentId);
  await expect(page).toHaveURL(new RegExp(`contentId=${contentId}`));
  const before = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(before.ok()).toBeTruthy(); await verifyArchive(await before.body(), [expected], item.root);
  const editor = page.frameLocator('.h5p-editor-iframe');
  const openScene = async () => {
    await editor.locator('#scene-selector').click();
    const row = editor.locator('.expanded-scene-selector .h5p-scene-row').filter({ hasText: expected.params.threeImage.scenes[0].scenename });
    await expect(row).toHaveCount(1); await row.hover(); await row.locator('button.edit').click();
    await expect(editor.locator('.h5p-editing-dialog .field-name-scenedescription [contenteditable=true]')).toBeVisible();
  };
  await openScene();
  const field = editor.locator('.h5p-editing-dialog .field-name-scenedescription');
  await field.locator('[contenteditable=true]').click();
  const input = field.locator('.ck-editor__editable'); await expect(input).toBeVisible();
  const originalReading = virtualTourFixturePlainText(expected.params.threeImage.scenes[0].scenedescription);
  expect(await readVirtualTourEditingData(input, 'before-edit')).toBe(originalReading);
  const tail = ' Explain 2 < 3 and 3 > 2 using "source evidence", & and literal &amp;. 保留教师路线。';
  const reading = item.kind === 'text' ? (originalReading + ' Explain the selected source reading.'.repeat(100)).slice(0, 2000-tail.length).padEnd(2000-tail.length,'.') + tail : originalReading + ' Teacher asks learners to explain the selected reading in their own words.';
  if(item.kind==='text') expect(reading).toHaveLength(2000);
  await input.press(process.platform==='darwin'?'Meta+A':'Control+A');
  for(const [index,line] of reading.split('\n').entries()){if(index)await input.press('Shift+Enter');await page.keyboard.insertText(line);}
  expect(await readVirtualTourEditingData(input, 'after-trusted-typing')).toBe(reading);
  await editor.locator('.h5p-editing-dialog .done-button').click();
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method()==='PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button',{name:'Save',exact:true}).click();
  const saveResponse=await saved, submitted=saveResponse.request().postDataJSON();
  await test.info().attach('virtual-tour-actual-ordinary-save-body',{body:Buffer.from(JSON.stringify(submitted,null,2)),contentType:'application/json'});
  expect(saveResponse.ok(),await saveResponse.text()).toBeTruthy(); expect(submitted.library).toBe(item.library);
  const submittedReading=submitted.params.params.threeImage.scenes[0].scenedescription;
  expect(virtualTourFixturePlainText(submittedReading)).toBe(reading);
  expect(submittedReading.replace(/<\/?(?:p|div)>|<br\s*\/?\s*>/gi,'')).not.toMatch(/<[^>]+>/);
  const edited=virtualTourAfterHumanFormSaveFixture(expected); edited.params.threeImage.scenes[0].scenedescription=submittedReading.replaceAll('<br>','<br />');
  await test.info().attach('virtual-tour-human-save-expected-oracle',{body:Buffer.from(JSON.stringify({...humanFormOracle,actualHumanToolbarSaveCompleted:true,sourceDefaultLanguageOwn:Object.hasOwn(expected.metadata,'defaultLanguage'),expectedDefaultLanguage:edited.metadata.defaultLanguage,allowedAbsentOnlyAddition:'metadata.defaultLanguage=en',popupContentTypeAdditionUsed:false,editedReadingPath:'threeImage.scenes[0].scenedescription',submittedReading,storedExpectedReading:edited.params.threeImage.scenes[0].scenedescription,submittedPlainReading:virtualTourFixturePlainText(submittedReading),storedExpectedPlainReading:virtualTourFixturePlainText(edited.params.threeImage.scenes[0].scenedescription),readingLengthUTF16:reading.length,humanEditedFieldOnlyBRSerialization:{from:'<br>',to:'<br />',sourcePrivateAIUnchanged:true}},null,2)),contentType:'application/json'});
  // This human-only expected copy permits the measured absent root defaultLanguage='en'
  // and literal BR serialization on the human-edited sceneDescription only.
  // No popup metadata addition or protected/private/AI HTML normalization is borrowed.
  await page.reload(); await openScene(); await field.locator('[contenteditable=true]').click();
  expect(await readVirtualTourEditingData(field.locator('.ck-editor__editable'), 'after-save-reopen')).toBe(reading);
  await editor.locator('.h5p-editing-dialog .done-button').click();
  const after=await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(after.ok()).toBeTruthy(); await verifyArchive(await after.body(),[edited],item.root);
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button',{name:'Preview',exact:true}).click();
  const frame=page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page,'native',frame); await playTour(page,frame,request,edited,true);
  const preserved=(await(await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(preserved.content).toEqual(context.question.content);expect(preserved.questionText).toBe(context.question.questionText);
  await verifyArchive(await exportQuiz(request,context.quizId),[expected],item.root);
  await test.info().attach('virtual-tour-independent-advanced-editor',{body:Buffer.from(JSON.stringify({contentId,reading,submittedReading,ordinaryStudioDraftOnly:true,questionVersionUnchanged:true,sourceMediaHashes:edited.media},null,2)),contentType:'application/json'});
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
  await test.info().attach('virtual-tour-actual-adoption-body', { body: Buffer.from(JSON.stringify(adoptionRequest, null, 2)), contentType: 'application/json' });
  expect(adoptionRequest.instructions).toContain('all existing scene descriptions and AdvancedText reading bodies');
  expect(adoptionRequest.instructions).toContain('Do not inspect images. Do not listen to audio. Do not watch or transcribe video.');
  let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [virtualTourLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: revise only the existing scene descriptions and AdvancedText reading bodies using the selected glossary evidence and learning objective. Preserve teacher scenes, navigation, positions, camera settings, labels, child questions, answers, feedback, media and full metadata. Do not inspect images. Do not listen to audio. Do not watch or transcribe video.`);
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playTour(page, frame, request, virtualTourLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [virtualTourLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [virtualTourLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-virtual-tour-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

async function assertDeniedReferences(request: APIRequestContext, quizId: string, versionId: string, page: Page, frame: FrameLocator, expected: any) {
  const imageSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__virtualTourProbe.root; return (window as any).H5P.getPath(JSON.parse((window as any).H5PIntegration.contents[`cid-${player.contentId}`].jsonContent).threeImage.scenes[0].scenesrc.path, player.contentId); }), signed = new URL(imageSrc!, page.url());
  // Playwright's request factory inherits project storageState unless it is
  // overridden explicitly. These identities must start without admin cookies.
  const anonymous = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const foreign = await requestFactory.newContext({ storageState: { cookies: [], origins: [] } });
  const otherFolder = (await (await request.post(`${api}/folders`, { data: { name: 'Wrong owned media scope', quizCount: 1 } })).json()).data.folder;
  let foreignFolder: any; const statuses: Record<string, number | boolean> = {};
  try {
    // These otherwise-valid standalone tour quizzes exercise private-reference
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
    expect(memoryFileSha(await authorized.body())).toBe(memoryFileSha(expected.images.get(expected.params.threeImage.scenes[0].scenesrc.path))); statuses.signedImageBytesPreserved = true;
    const crossOrigin = await frame.locator('body').evaluate((_node, url) => ({ exact: (window as any).H5P.getCrossOrigin(url), unrelated: (window as any).H5P.getCrossOrigin(`${url}&qa-altered=1`) }), signed.href);
    expect(crossOrigin.exact).toBe('anonymous'); expect(crossOrigin.unrelated).not.toBe('anonymous'); statuses.scopedAnonymousMediaGetter = true;
    expect(authorized.headers()['x-content-type-options']).toBe('nosniff');
    const selectedMedia: any[]=[];
    const mediaWalk=(value:any,keyPath:(string|number)[]=[])=>{if(Array.isArray(value)){value.forEach((v,i)=>mediaWalk(v,[...keyPath,i]));return;}if(!value||typeof value!=='object')return;
      if(typeof value.path==='string'&&typeof value.mime==='string'&&/^(?:video\/|audio\/|text\/vtt)/.test(value.mime))selectedMedia.push({keyPath:[...keyPath,'path'],sourcePath:value.path,mime:value.mime});
      for(const[key,child]of Object.entries(value))if(!['metadata','copyright'].includes(key))mediaWalk(child,[...keyPath,key]);};
    mediaWalk(expected.params);
    const uniqueMedia=[...new Map(selectedMedia.map(ref=>[ref.sourcePath,ref])).values()];
    expect(uniqueMedia.map(ref=>ref.mime).sort()).toEqual(['audio/wav','text/vtt','video/mp4','video/webm']);
    const mediaReceipts:any[]=[];
    for(const ref of uniqueMedia){
      const url=await frame.locator('body').evaluate((_node,keyPath)=>{const root=(window as any).__virtualTourProbe.root;let file=JSON.parse((window as any).H5PIntegration.contents[`cid-${root.contentId}`].jsonContent);for(const key of keyPath)file=file[key];return(window as any).H5P.getPath(file,root.contentId);},ref.keyPath);
      const expectedBytes=expected.files.get(ref.sourcePath);expect(expectedBytes).toBeTruthy();
      const full=await anonymous.get(url,{headers:{Origin:'null'}});expect(full.status()).toBe(200);expect(await full.body()).toEqual(expectedBytes);
      expect(full.headers()['access-control-allow-origin']).toBe('*');expect(full.headers()['x-content-type-options']).toBe('nosniff');expect(full.headers()['content-type']).toMatch(new RegExp('^'+ref.mime.replace('/','\\/')));
      const head=await anonymous.head(url);expect(head.status()).toBe(200);expect(await head.body()).toHaveLength(0);expect(Number(head.headers()['content-length'])).toBe(expectedBytes.length);
      const ranged=await anonymous.get(url,{headers:{Origin:'null',Range:'bytes=0-15'}});expect(ranged.status()).toBe(206);expect(ranged.headers()['content-range']).toBe(`bytes 0-15/${expectedBytes.length}`);expect(await ranged.body()).toEqual(expectedBytes.subarray(0,16));
      const invalid=new URL(url);invalid.searchParams.set('token','invalid-token');expect((await anonymous.get(invalid.href,{headers:{Range:'bytes=0-15','If-None-Match':'*'}})).status()).toBe(403);
      mediaReceipts.push({mime:ref.mime,sourcePath:ref.sourcePath,sha256:memoryFileSha(expectedBytes),fullStatus:full.status(),headStatus:head.status(),rangeStatus:ranged.status(),rangeLength:16});
    }
    await test.info().attach('virtual-tour-signed-audio-video-track-boundary',{body:Buffer.from(JSON.stringify({mediaReceipts,cookieLessIdentityProven:true,tokenCheckedBeforeConditionalRange:true},null,2)),contentType:'application/json'});

    statuses.anonymousSummary = (await anonymous.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.anonymousSummary).toBe(401);
    statuses.anonymousDebug = (await anonymous.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.anonymousDebug).toBe(401);
    const unsigned = new URL(signed); unsigned.search = ''; statuses.unsignedAsset = (await anonymous.get(unsigned.href)).status(); expect(statuses.unsignedAsset).toBe(403);
    const forged = new URL(signed); forged.searchParams.set('token', 'invalid-token'); statuses.forgedAsset = (await anonymous.get(forged.href)).status(); expect(statuses.forgedAsset).toBe(403);
    const wrongFile = new URL(signed); wrongFile.pathname = wrongFile.pathname.replace(/[^/]+$/, 'unlisted.png'); statuses.wrongFile = (await anonymous.get(wrongFile.href)).status(); expect(statuses.wrongFile).toBe(403);
    const wrongVersion = new URL(signed); wrongVersion.pathname = wrongVersion.pathname.replace(versionId, '0123456789abcdef01234567'); statuses.wrongVersion = (await anonymous.get(wrongVersion.href)).status(); expect(statuses.wrongVersion).toBe(403);
    statuses.wrongQuizSummary = (await request.get(`${api}/quizzes/${otherFolder.quizzes[0]._id}/media-activities/${versionId}`)).status(); expect(statuses.wrongQuizSummary).toBe(404);
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-virtual-tour-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-virtual-tour-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    const foreignConfigured = await foreign.put(`${api}/quizzes/${foreignFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(foreignConfigured.ok(), await foreignConfigured.text()).toBeTruthy(); statuses.validComparisonTargets = true;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'virtual-tour', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'virtual-tour', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    const actualPrivateImagePath = signed.pathname.split(`/media-assets/${versionId}/`)[1]; expect(actualPrivateImagePath).toBeTruthy();
    statuses.actualLegacyPublicMount = (await anonymous.get(`${api}/h5p/content/${versionId}/${actualPrivateImagePath}`)).status();expect(statuses.actualLegacyPublicMount).toBe(404);
    statuses.actualAuthenticatedSDKMount = (await request.get(`${api}/h5p-editor/runtime/content/${versionId}/${actualPrivateImagePath}`)).status();expect([400,403,404]).toContain(statuses.actualAuthenticatedSDKMount);
    statuses.actualAnonymousSDKMount = (await anonymous.get(`${api}/h5p-editor/runtime/content/${versionId}/${actualPrivateImagePath}`)).status();expect(statuses.actualAnonymousSDKMount).toBe(401);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-virtual-tour-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}
for(const profile of [
  {name:'standalone static all seven actions',format:'standalone',start:'static',mode:'all-actions'},
  {name:'standalone panorama camera and audio',format:'standalone',start:'360',mode:'panorama'},
  {name:'mixed tour children remain ungraded',format:'mixed-activity',start:'static',mode:'all-actions'}
] as const)test(`Virtual Tour ${profile.name}: protected teacher scenes and media`,async({page,request})=>{
  test.setTimeout(220000);
  const created=await request.post(`${api}/folders`,{data:{name:`Teacher tour ${profile.name}`,quizCount:1}});expect(created.ok(),await created.text()).toBeTruthy();
  const folder=(await created.json()).data.folder,quizId=folder.quizzes[0]._id,fixtures=[virtualTourOwnedFixture({start:profile.start})],sourceIds:string[]=[],errors:string[]=[];
  if(profile.format==='mixed-activity')fixtures.push(virtualTourOwnedFixture({variant:'beta'}));
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='error'||/Failed to create instance|rendering placeholder/.test(m.text()))errors.push(m.text());});
  try{
    const configured=await request.put(`${api}/quizzes/${quizId}`,{data:{containerMode:'column',settings:{deliveryTarget:profile.format==='mixed-activity'?'canvas-lti':'h5p-package',targetFormat:profile.format}}});expect(configured.ok(),await configured.text()).toBeTruthy();
    for(const fixture of fixtures){
      const contentId=await importOwned(request,fixture);sourceIds.push(contentId);
      const pinned=await request.post(`${api}/quizzes/${quizId}/media-templates/pin`,{data:{type:'virtual-tour',contentId,requestId:randomUUID()}});expect(pinned.ok(),await pinned.text()).toBeTruthy();
      const summary=(await pinned.json()).data.template;expect(summary).toMatchObject({library:'H5P.ThreeImage 0.5',sceneCount:2,slotCount:4,imageCount:2,audioCount:1,videoCount:2,textTrackCount:1,cardCount:0});
      const added=await request.post(`${api}/questions`,{data:{quizId,type:'virtual-tour',difficulty:'easy',questionText:'Read the teacher safety tour using its existing route and practice.',content:{nativeActivityVersionId:summary.id},correctAnswer:null,explanation:''}});expect(added.ok(),await added.text()).toBeTruthy();
      await mutateThenDeleteSource(request,contentId);
    }
    const memory=memoryGameOwnedFixture('alpha');
    if(profile.format==='mixed-activity'){
      const imported=await request.post(`${api}/h5p-editor/contents/import`,{multipart:{file:{name:'teacher-memory-companion.h5p',mimeType:'application/zip',buffer:await createOwnedMemoryPackage(memory)}}});expect(imported.ok(),await imported.text()).toBeTruthy();
      const contentId=String((await imported.json()).data.content.contentId);sourceIds.push(contentId);
      const pinned=await request.post(`${api}/quizzes/${quizId}/media-templates/pin`,{data:{contentId,requestId:randomUUID()}});expect(pinned.ok(),await pinned.text()).toBeTruthy();
      const added=await request.post(`${api}/questions`,{data:{quizId,type:'memory-game',difficulty:'easy',questionText:'Match the existing teacher memory pairs.',content:{nativeActivityVersionId:(await pinned.json()).data.template.id},correctAnswer:null,explanation:''}});expect(added.ok(),await added.text()).toBeTruthy();
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`);await skipTutorials(page);
    const shell=page.frameLocator('iframe[title="H5P Quiz Preview"]');await assertPreviewPolicy(page,'normal',shell);
    if(profile.format==='mixed-activity'){
      await expect(shell.locator('iframe')).toHaveCount(3);
      expect(await shell.locator('iframe').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-scored')))).toEqual(['false','false','true']);
      for(const[index,fixture]of fixtures.entries()){
        await shell.locator('iframe').nth(index).scrollIntoViewIfNeeded();await expect(shell.locator('iframe').nth(index)).toHaveAttribute('sandbox','allow-scripts');
        await playTour(page,shell.frameLocator('iframe').nth(index),request,fixture,false,{mode:'all-actions'});
      }
      await shell.locator('iframe').nth(2).scrollIntoViewIfNeeded();await playOwnedMemoryGame(page,shell.frameLocator('iframe').nth(2),request,memory);
      const items=await shell.locator('iframe').evaluateAll(nodes=>nodes.map(n=>({title:n.title,url:new URL(n.getAttribute('data-src')!,location.href).href,scored:n.getAttribute('data-scored')==='true'})));
      items.forEach(item=>{const url=new URL(item.url);expect(url.pathname).toContain(`/h5p-preview/quiz/${quizId}/render-item/`);expect(url.searchParams.get('token')).toBeTruthy();});
      await verifyMixedUngraded(page,request,items,fixtures,memory);
    }else{
      await playTour(page,shell,request,fixtures[0],false,{mode:profile.mode});await verifyArchive(await exportQuiz(request,quizId),fixtures,'H5P.ThreeImage');
    }
    for(const format of ['column','interactive-book','question-set']){
      const rejected=await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=${format}`);expect(rejected.status()).toBe(400);expect(await rejected.text()).toContain('not supported by the selected layout');
    }
    expect(errors).toEqual([]);
  }finally{
    await test.info().attach('virtual-tour-container-diagnostics',{body:Buffer.from(JSON.stringify({profile,errors},null,2)),contentType:'application/json'});
    for(const id of sourceIds)await request.delete(`${api}/h5p-editor/contents/${id}`).catch(()=>{});await request.delete(`${api}/folders/${folder._id}`).catch(()=>{});
  }
});
async function verifyMixedUngraded(page:Page,request:APIRequestContext,items:any[],fixtures:any[],memory:any){
  const endpoint='http://localhost:8092/e2e-virtual-tour-grade',posted:any[]=[];
  const html=renderMixedActivityPreview({title:'Synthetic ungraded tour wrapper observation',items,scoreEndpoint:endpoint});
  const server=createServer((incoming,response)=>{if(incoming.url!=='/e2e-virtual-tour-wrapper'){response.writeHead(404);response.end();return;}response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':'sandbox allow-scripts'});response.end(html);});
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
  const wrapper=`http://127.0.0.1:${(server.address() as {port:number}).port}/e2e-virtual-tour-wrapper`;
  await page.route(endpoint,async route=>{if(route.request().method()==='POST')posted.push(route.request().postDataJSON());await route.fulfill({status:route.request().method()==='OPTIONS'?204:200,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'},body:route.request().method()==='OPTIONS'?'':'{}'});});
  try{
    await page.goto(wrapper);expect(await page.evaluate(()=>window.origin)).toBe('null');const children=page.locator('iframe');await expect(children).toHaveCount(3);
    for(const[index,fixture]of fixtures.entries()){
      await children.nth(index).scrollIntoViewIfNeeded();await expect(children.nth(index)).toHaveAttribute('src',items[index].url);await expect(children.nth(index)).toHaveAttribute('data-scored','false');
      const proof=await playTour(page,page.frameLocator('iframe').nth(index),request,fixture,false,{mode:'all-actions',afterPractice:async()=>{expect(posted).toEqual([]);}});
      expect(proof.detail.protectedPractice.events.some((e:any)=>e.result?.score?.raw===1&&e.result.score.max===1)).toBe(true);expect(posted).toEqual([]);
    }
    await children.nth(2).scrollIntoViewIfNeeded();await playOwnedMemoryGame(page,page.frameLocator('iframe').nth(2),request,memory);
    await expect.poll(()=>posted.at(-1)).toEqual({score:1,maxScore:1});expect(posted.every(body=>body.score===1&&body.maxScore===1)).toBe(true);
    await test.info().attach('virtual-tour-mixed-ungraded-real-children',{body:Buffer.from(JSON.stringify({scored:items.map(item=>item.scored),posted,actualNativeSummaryAndChoiceEvents:true,tourChildrenNeverEnterRootDenominator:true,actualSignedChildURLs:true,unchangedApplicationBuilder:true,syntheticObservationEndpoint:true,externalCanvasLaunchOrGradePassback:false,nativeEventOrScoreOverrides:false},null,2)),contentType:'application/json'});
  }finally{
    await page.unroute(endpoint);server.closeIdleConnections();const closed=new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));server.closeAllConnections();await closed;
  }
}
