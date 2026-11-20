import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { decodeHTML } from 'entities';
import { createOwnedMultimediaChoicePackage, multimediaChoiceOwnedFixture, multimediaChoiceLumiSaveFixture, multimediaChoiceBodyTextFixture, multimediaChoiceBodyHTML, multimediaChoicePlainBody } from './support/multimediaChoiceFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedMultimediaChoice } from './support/multimediaChoicePlayback.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Multimedia Choice with deterministic model and embeddings.
// The teacher supplies geometric PNGs and the original image-choice task; no AI images or vision.
// AI revises only the existing question body; the original teacher-defined visual target and option key remain immutable.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'multimedia-choice', purpose: 'ASSESS',
  root: 'H5P.MultiMediaChoice', library: 'H5P.MultiMediaChoice 0.3', code: `RAGMMC14${kind.toUpperCase()}`,
  energy: ['CHOICELUX', 'IMAGELUX', 'OPTIONLUX'][index], sugar: ['CHOICESAP', 'IMAGESAP', 'CHOICESAP'][index], organism: ['CHOICELEAF', 'IMAGELEAF', 'CHOICELEAF'][index] }));
const sourceFixture = (item: GroundedCase, variant = 'alpha') => multimediaChoiceOwnedFixture({ variant, header: item.kind === 'docx', singlePoint: item.kind === 'pdf' });
const groundedFixture = (item: GroundedCase, variant = 'alpha') => {
  const fixture = sourceFixture(item, variant), text = multimediaChoiceBodyTextFixture(item);
  fixture.params.question = multimediaChoiceBodyHTML(text); fixture.readingText = text; return fixture;
};
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300); expect(groundedFixture(item).readingText.length).toBeLessThanOrEqual(2000);
}); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
async function playChoice(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, _native = false, index = 0) {
  // Mixed frames start at about:blank and navigate after real scrolling. Wait
  // for the actual widget before retaining a handle to that frame's body.
  await locator.locator('.h5p-multi-media-choice').nth(index).waitFor({ state: 'visible' });
  const body = await locator.locator('body').elementHandle(); const frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  let proof;
  try { proof = await playOwnedMultimediaChoice(page, frame!, fixture, { requireRootIdentity: !_native, instanceIndex: index }); }
  catch (error) {
    const diagnostic = await frame!.evaluate(() => ({
      expectedNativeLoaded: { MultiMediaChoice: typeof (window as any).H5P?.MultiMediaChoice },
      // Only static asset paths are recorded; signed teacher-image tokens stay private.
      scripts: [...document.scripts].map(script => new URL(script.src, location.href).pathname),
      requests: performance.getEntriesByType('resource').map(entry => ({ path: new URL(entry.name, location.href).pathname,
        duration: entry.duration, responseStatus: (entry as any).responseStatus })),
      rootLibraries: ((window as any).H5P?.instances || []).map((instance: any) => instance.libraryInfo?.versionedName),
      rawRootEvents: (window as any).__multimediaChoiceQAEvents || [],
      imageStatus: [...document.querySelectorAll('img')].map(image => ({ alt: image.alt, complete: image.complete, width: image.naturalWidth, height: image.naturalHeight }))
    })).catch(() => ({ frameDetached: true }));
    await test.info().attach('multimedia-choice-runtime-failure-diagnostic', { body: Buffer.from(JSON.stringify(diagnostic, null, 2)), contentType: 'application/json' });
    throw error;
  }
  await test.info().attach('multimedia-choice-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-multimedia-choice.h5p`, mimeType: 'application/zip', buffer: await createOwnedMultimediaChoicePackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.MultiMediaChoice');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-multimedia-choice-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.MultiMediaChoice 0.3'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
function nativeChoices(value: any, result: any[] = [], metadata = false): any[] {
  if (Array.isArray(value)) value.forEach(child => nativeChoices(child, result, metadata));
  else if (value && typeof value === 'object') {
    if (value.library === 'H5P.MultiMediaChoice 0.3') result.push(metadata ? value.metadata : value.params);
    for (const child of Object.values(value)) nativeChoices(child, result, metadata);
  } return result;
}
function verifyOptionalMetadataPresence(actual: any, expected: any, location: string) {
  for (const field of ['extraTitle', 'contentType']) {
    const present = Object.hasOwn(expected, field);
    expect(Object.hasOwn(actual, field), `${location}.${field} own presence`).toBe(present);
    if (present) expect(actual[field], `${location}.${field} exact value`).toEqual(expected[field]);
  }
}
function verifyChoiceParams(params: any, fixture: any, readBytes: (path: string) => Buffer) {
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
  expect(params.options).toHaveLength(fixture.options.length);
  expect(params.options.map((option: any) => option.correct)).toEqual(fixture.options.map((option: any) => option.correct));
  expect(params.options.map((option: any) => option.media.subContentId)).toEqual(fixture.options.map((option: any) => option.childId));
  params.options.forEach((option: any, index: number) => verifyOptionalMetadataPresence(option.media.metadata,
    fixture.params.options[index].media.metadata, `options.${index}.media.metadata`));
  if (fixture.header) verifyOptionalMetadataPresence(params.media.type.metadata, fixture.params.media.type.metadata, 'header.media.metadata');
  expect(normalize(params, fixture.params)).toEqual(fixture.params);
  expect(JSON.stringify(params)).not.toContain('DECOYQA');
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string, expectedEnvelopeTitle?: string) {
  const archive = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach(`${mainLibrary.replaceAll('.', '-')}-owned-multimedia-choice.h5p`, { body: archive, contentType: 'application/zip' });
  const zip = new AdmZip(archive), h5p = JSON.parse(zip.readAsText('h5p.json'));
  expect(h5p.mainLibrary).toBe(mainLibrary);
  if (mainLibrary === 'H5P.MultiMediaChoice') {
    expect(h5p).toMatchObject({ ...fixtures[0].metadata, title: expectedEnvelopeTitle ?? fixtures[0].metadata.title });
    verifyOptionalMetadataPresence(h5p, fixtures[0].metadata, 'root.metadata');
  }
  else if (expectedEnvelopeTitle !== undefined) expect(h5p.title).toBe(expectedEnvelopeTitle);
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === 'H5P.MultiMediaChoice').map((dependency: any) => [String(dependency.majorVersion), String(dependency.minorVersion)])).toEqual([['0', '3']]);
  expect(JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json'))).toMatchObject({ majorVersion: 0, minorVersion: 3, patchVersion: 44 });
  expect(memoryFileSha(zip.readFile('H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js'))).toBe('c51b3ab53820a35b470131935caeaac6feade3a15a87639534cd346e3f6cceaf');
  const params = JSON.parse(zip.readAsText('content/content.json')), memories = mainLibrary === 'H5P.MultiMediaChoice' ? [params] : nativeChoices(params);
  expect(memories).toHaveLength(fixtures.length);
  if (mainLibrary !== 'H5P.MultiMediaChoice') nativeChoices(params, [], true).forEach((metadata, index) => {
    expect(metadata).toMatchObject(fixtures[index].metadata);
    verifyOptionalMetadataPresence(metadata, fixtures[index].metadata, `nestedMMC.${index}.metadata`);
  });
  const mediaPaths = new Set<string>(), mediaReferences: any[] = [];
  for (const [index, memory] of memories.entries()) verifyChoiceParams(memory, fixtures[index], path => {
    mediaPaths.add(path); const entry = zip.getEntry(`content/${path}`); expect(entry).toBeTruthy(); const bytes = entry!.getData();
    mediaReferences.push({ fixtureIndex: index, path, sha256: memoryFileSha(bytes) }); return bytes;
  });
  const contentFiles = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort();
  expect(contentFiles).toEqual(['content/content.json', ...[...mediaPaths].map(path => `content/${path}`)].sort());
  const expectedDistinctSHA256 = [...new Set(fixtures.flatMap(fixture => fixture.media.map((file: any) => file.sha256)))].sort();
  const actualDistinctSHA256 = [...new Set(mediaReferences.map(reference => reference.sha256))].sort();
  expect(actualDistinctSHA256).toEqual(expectedDistinctSHA256);
  // Native cloneDocument may copy an aliased header/option file separately.
  // Every declared reference must still match its exact teacher image bytes;
  // no undeclared ZIP files or additional distinct image bytes are admitted.
  expect(mediaPaths.size).toBeGreaterThanOrEqual(expectedDistinctSHA256.length);
  expect(mediaPaths.size).toBeLessThanOrEqual(fixtures.reduce((total, fixture) => total + fixture.options.length + Number(fixture.header), 0));
  await test.info().attach('owned-multimedia-choice-archive', { body: Buffer.from(JSON.stringify({ mainLibrary, rootDependency: h5p.preloadedDependencies,
    memories, mediaReferences, physicalMediaFiles: mediaPaths.size, actualDistinctSHA256, expectedDistinctSHA256,
    media: [...mediaPaths].map(path => ({ path, sha256: memoryFileSha(zip.readFile(`content/${path}`)) })) }, null, 2)), contentType: 'application/json' });
  return zip;
}
const persistedQuizEnvelopeTitles = new Map<string, string>();
async function quizEnvelopeTitle(request: APIRequestContext, quizId: string) {
  if (!persistedQuizEnvelopeTitles.has(quizId)) {
    const response = await request.get(`${api}/quizzes/${quizId}`); expect(response.ok(), await response.text()).toBeTruthy();
    const quiz = (await response.json()).data.quiz; expect(quiz._id).toBe(quizId); expect(quiz.name).toEqual(expect.any(String));
    expect(quiz.name.length).toBeGreaterThan(0); persistedQuizEnvelopeTitles.set(quizId, quiz.name);
    await test.info().attach('multimedia-choice-persisted-quiz-envelope-title', { body: Buffer.from(JSON.stringify({ quizId,
      persistedQuizName: quiz.name, rule: 'Normal learning-object H5P package and from-quiz draft root title use persisted Quiz.name; immutable native teacher metadata.title and every nested MMC title stay separately protected.' })), contentType: 'application/json' });
  }
  return persistedQuizEnvelopeTitles.get(quizId)!;
}
async function verifyNormalArchive(request: APIRequestContext, quizId: string, input: Buffer | string, fixtures: any[], root: string) {
  return verifyArchive(input, fixtures, root, await quizEnvelopeTitle(request, quizId));
}
function ordinaryEditorSaveFixture(fixture: any, { nested = false, envelopeTitle = fixture.metadata.title } = {}) {
  const expected = { ...fixture, params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) };
  // Exact absent-only native constructor additions proved by the independent
  // full root form + Enforcer/storage receipt. Never use this for AI/private
  // materialization, source imports, or native chat baseline/candidate oracles.
  // output/h5p-ai-batch14/editor-bookkeeping-absence-first.json
  for (const image of [expected.params.media?.type, ...expected.params.options.map((option: any) => option.media)].filter(Boolean))
    if (!Object.hasOwn(image.metadata, 'contentType')) image.metadata.contentType = 'Image';
  if (nested && !Object.hasOwn(expected.metadata, 'contentType')) expected.metadata.contentType = 'Multimedia Choice';
  if (!Object.hasOwn(expected.metadata, 'extraTitle')) expected.metadata.extraTitle = nested ? expected.metadata.title : envelopeTitle;
  return expected;
}
function nativeDocumentChanges(before: any, after: any, path = ''): any[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (before && after && typeof before === 'object' && typeof after === 'object')
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => {
      const pointer = `${path}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      if (!Object.hasOwn(before, key)) return [{ kind: 'added', path: pointer, after: after[key] }];
      if (!Object.hasOwn(after, key)) return [{ kind: 'removed', path: pointer, before: before[key] }];
      return nativeDocumentChanges(before[key], after[key], pointer);
    });
  return [{ kind: 'changed', path, before, after }];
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
    // Multimedia Choice introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('multimedia-choice-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.overallFeedback[0].feedback = 'Changed source feedback after pinning.';
  changed.question = '<p>Changed teacher instructions after pinning.</p>';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy();
  expect((await modelOf(request, contentId)).params.overallFeedback[0].feedback).toBe(changed.overallFeedback[0].feedback);
  expect((await request.delete(`${api}/h5p-editor/contents/${contentId}`)).ok()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Multimedia Choice RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = sourceFixture(item), expected = groundedFixture(item); let contentId = '', templateId = '', normalQuizId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async (input, _item, kind) => {
      if (kind === 'normal') { expect(normalQuizId).not.toBe(''); await verifyNormalArchive(request, normalQuizId, input, [expected], 'H5P.MultiMediaChoice'); }
      else await verifyArchive(input, [expected], 'H5P.MultiMediaChoice');
    }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      normalQuizId = context.quizId; await quizEnvelopeTitle(request, context.quizId);
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'multimedia-choice');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('multimedia-choice'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'multimedia-choice', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('multimedia-choice');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playChoice(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, imageCount: 3, optionCount: 3, slotCount: 1, cardCount: 0 });
      await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], 'H5P.MultiMediaChoice');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], 'H5P.MultiMediaChoice');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [multimediaChoiceLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playChoice(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only the existing question body wording using assigned course evidence. Keep the same teacher-defined visual target. Preserve the images, option bindings, correct flags, order, feedback, choice mode, localization, copyright and licenses.');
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
  await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-multimedia-choice-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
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
  const initialZip = await verifyNormalArchive(request, context.quizId, await before.body(), [multimediaChoiceLumiSaveFixture(expected)], item.root);
  const initialDocument = { metadata: JSON.parse(initialZip.readAsText('h5p.json')), parameters: JSON.parse(initialZip.readAsText('content/content.json')) };
  const edited = { ...expected, params: structuredClone(expected.params), readingText: `${expected.readingText} Teacher review.` };
  if (item.kind === 'text') {
    const tail = '\nExplain 2 < 3 & 3 > 2, "choice", literal "&amp;" 教师阅读.';
    edited.readingText = `${expected.readingText} Preserve the original teacher-defined visual target. `.padEnd(2000 - tail.length, '.') + tail;
    expect(edited.readingText).toHaveLength(2000);
  }
  expect(edited.readingText.length).toBeLessThanOrEqual(2000);
  const editor = page.frameLocator('.h5p-editor-iframe');
  // Use the actual installed HTML editor, its native input/focus callbacks,
  // and the toolbar Save request. No native params/state setter is invoked.
  const field = editor.locator('.field-name-question');
  await expect(field).toBeVisible({ timeout: 30000 });
  const surface = field.locator('[contenteditable="true"]').first();
  await expect(surface).toBeVisible(); await surface.click();
  const editable = field.locator('.ck-editor__editable[contenteditable="true"]');
  await expect(editable).toBeVisible();
  await editable.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  if (item.kind === 'text') {
    // Reproduce the first attempt's real CK5 paragraph interpretation without
    // saving that probe. The first attempt retained its exact plain-LF diff,
    // but did not attach the original submitted HTML before its assertion.
    await page.keyboard.insertText(edited.readingText);
    const paragraphProbe = await editable.innerHTML(), paragraphPlain = multimediaChoicePlainBody(paragraphProbe);
    expect(paragraphPlain).toBe(edited.readingText.replaceAll('\n', '\n\n'));
    await test.info().attach('multimedia-choice-CK5-original-input-paragraph-reproduction', {
      body: Buffer.from(JSON.stringify({ paragraphProbe, paragraphPlain, intendedPlain: edited.readingText,
        actualCK5DOMReproduction: true, probeSaved: false, originalFirstAttemptSubmittedHTMLNotRetained: true }, null, 2)), contentType: 'application/json' });
    await editable.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  }
  for (const [index, line] of edited.readingText.split('\n').entries()) {
    if (index) await editable.press('Shift+Enter');
    await page.keyboard.insertText(line);
  }
  await editable.press('Tab');
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
  const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
  const submittedPayload = savedResponse.request().postDataJSON(), submitted = submittedPayload.params.params;
  const submittedReading = submitted.question;
  await test.info().attach('multimedia-choice-actual-CK5-Save-payload', { body: Buffer.from(JSON.stringify({ contentId,
    submittedPayload, submitted, submittedReading, intendedPlain: edited.readingText, actualSoftBreakKeyboardInput: true }, null, 2)), contentType: 'application/json' });
  expect(multimediaChoicePlainBody(submittedReading)).toBe(edited.readingText);
  // Only this deliberately edited reading body may adopt editor-owned inert
  // paragraph/line-break markup. Every other field remains an exact oracle.
  const unexpectedTags = submittedReading.match(/<(?!\/?(?:p|div|br)\s*\/?\s*>)[^>]*>/gi) || [];
  expect(unexpectedTags).toEqual([]); edited.params.question = submittedReading;
  const savedExpected = ordinaryEditorSaveFixture(multimediaChoiceLumiSaveFixture(edited), { envelopeTitle: await quizEnvelopeTitle(request, context.quizId) });
  const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy();
  const downloadedBytes = await downloaded.body(), afterEditorZip = new AdmZip(downloadedBytes);
  const afterEditorDocument = { metadata: JSON.parse(afterEditorZip.readAsText('h5p.json')), parameters: JSON.parse(afterEditorZip.readAsText('content/content.json')) };
  await test.info().attach('multimedia-choice-ordinary-editor-actual-path-differences', { body: Buffer.from(JSON.stringify({
    contentId, differences: nativeDocumentChanges(initialDocument, afterEditorDocument),
    deliberateMutableBodyEdit: true, absentOnlyBookkeepingReceipt: 'editor-bookkeeping-absence-first.json' }, null, 2)), contentType: 'application/json' });
  await verifyNormalArchive(request, context.quizId, downloadedBytes, [savedExpected], item.root);
  await page.reload();
  await expect(editor.locator('.field-name-question [contenteditable="true"]').first()).toBeVisible({ timeout: 30000 });
  expect(multimediaChoicePlainBody(await editor.locator('.field-name-question [contenteditable="true"]').first().innerHTML())).toBe(edited.readingText);
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame);
  await playChoice(page, frame, request, savedExpected, true);
  const question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(question.content).toEqual(context.question.content); expect(question.questionText).toBe(context.question.questionText);
  await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-multimedia-choice-advanced-editor', { body: Buffer.from(JSON.stringify({ contentId,
    questionId: context.question._id, preservedVersionId: context.question.content.nativeActivityVersionId,
    editedReading: edited.readingText, submittedReading, independentStudioDraft: true, nativeBodyPlainTextMaximum: 2000,
    exactVisible2000Boundary: item.kind === 'text', protectedPlainTextAndChildMetadataUnchanged: true,
    expectedAbsentOnlyEditorBookkeeping: { imageContentType: 'Image', rootExtraTitle: await quizEnvelopeTitle(request, context.quizId),
      proof: 'editor-bookkeeping-absence-first.json; AI/private/native chat oracles stay original' },
    sourceMediaHashes: edited.media.map((file: any) => file.sha256) }, null, 2)), contentType: 'application/json' });
}

async function editNestedNativeDraft(page: Page, request: APIRequestContext, folderId: string, quizId: string,
  format: string, fixtures: any[], nativeContentIds: string[]) {
  await page.goto(`/course/${folderId}/quiz/${quizId}?tab=preview`);
  const prepared = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/from-quiz/${quizId}`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Advanced H5P Editor', exact: true }).click();
  const imported = await prepared; expect(imported.ok(), await imported.text()).toBeTruthy();
  const contentId = String((await imported.json()).data.content.contentId); nativeContentIds.push(contentId);
  const root = format === 'interactive-book' ? 'H5P.InteractiveBook' : 'H5P.QuestionSet';
  const expected = fixtures.map(multimediaChoiceLumiSaveFixture);
  const initial = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(initial.ok()).toBeTruthy();
  const initialZip = await verifyNormalArchive(request, quizId, await initial.body(), expected, root);
  const initialMetadata = JSON.parse(initialZip.readAsText('h5p.json'));
  const initialChildMetadata = nativeChoices(JSON.parse(initialZip.readAsText('content/content.json')), [], true);
  const afterEditorExpected = expected.map(fixture => ordinaryEditorSaveFixture(fixture, { nested: true }));
  let previousDocument = { metadata: initialMetadata, parameters: JSON.parse(initialZip.readAsText('content/content.json')) };
  const expectedStudioLibrary = format === 'question-set' ? 'H5P.QuestionSet 1.21' : 'H5P.InteractiveBook 1.11';
  let studioQuestionSetDescriptor: any;
  if (format === 'question-set') {
    // Authority comes from frozen installed configuration, not the saved ZIP.
    const target = getStudioCatalog().types.find((type: any) => type.machineName === 'H5P.QuestionSet');
    expect(target).toMatchObject({ library: 'H5P.QuestionSet 1.21', version: '1.21.11', problems: [] });
    studioQuestionSetDescriptor = JSON.parse(readFileSync('routes/create/h5p-libs/H5P.QuestionSet-1.21/library.json', 'utf8'));
    expect(studioQuestionSetDescriptor).toMatchObject({ machineName: 'H5P.QuestionSet', majorVersion: 1, minorVersion: 21, patchVersion: 11 });
    expect(JSON.parse(initialZip.readAsText('H5P.QuestionSet-1.20/library.json')))
      .toMatchObject({ majorVersion: 1, minorVersion: 20, patchVersion: 31 });
    expect(initialMetadata.preloadedDependencies.filter((item: any) => item.machineName === 'H5P.QuestionSet'))
      .toEqual([{ machineName: 'H5P.QuestionSet', majorVersion: 1, minorVersion: 20 }]);
    await test.info().attach('multimedia-choice-fixed-Studio-QuestionSet-target', { body: Buffer.from(JSON.stringify({
      configuredCatalogTarget: target, configuredDescriptor: studioQuestionSetDescriptor, normalAndInitialFromQuiz: 'H5P.QuestionSet 1.20.31',
      independentStudioSaveTarget: 'H5P.QuestionSet 1.21.11', rule: 'Lumi contentTypeRepository selects the highest usable Studio catalog parent; normal export remains pinned.' }, null, 2)), contentType: 'application/json' });
  }
  const editor = page.frameLocator('.h5p-editor-iframe'), title = editor.locator('input[id^="field-extratitle"]').first(), saves: any[] = [];
  for (const cycle of [1, 2]) {
    await expect(title).toBeVisible({ timeout: 30000 });
    // Both child forms must actually exist. Protected Text fields are read
    // and committed by their real native callbacks during the root Save.
    await expect(editor.locator('.field-name-question')).toHaveCount(2, { timeout: 30000 });
    const changedTitle = `Synthetic ${format} nested choice preservation cycle ${cycle}`;
    await title.click(); await title.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await title.pressSequentially(changedTitle); await title.press('Tab');
    const saving = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
    await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
    const response = await saving; expect(response.ok(), await response.text()).toBeTruthy();
    const submitted = response.request().postDataJSON();
    await test.info().attach(`multimedia-choice-nested-actual-Save-cycle-${cycle}`, { body: Buffer.from(JSON.stringify({ format,
      contentId, changedTitle, submitted }, null, 2)), contentType: 'application/json' });
    expect(submitted.library).toBe(expectedStudioLibrary);
    const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy();
    const downloadedBytes = await downloaded.body(), actualZip = new AdmZip(downloadedBytes);
    const actualDocument = { metadata: JSON.parse(actualZip.readAsText('h5p.json')), parameters: JSON.parse(actualZip.readAsText('content/content.json')) };
    const differences = nativeDocumentChanges(previousDocument, actualDocument);
    await test.info().attach(`multimedia-choice-nested-actual-path-differences-cycle-${cycle}`, { body: Buffer.from(JSON.stringify({ format,
      contentId, differences, deliberateRootTitleEdit: changedTitle,
      absentOnlyBookkeepingReceipt: 'editor-bookkeeping-absence-first.json' }, null, 2)), contentType: 'application/json' });
    const zip = await verifyArchive(downloadedBytes, afterEditorExpected, root, changedTitle);
    const metadata = JSON.parse(zip.readAsText('h5p.json')); expect(metadata.title).toBe(changedTitle);
    // The root container title is deliberately edited through its native
    // field. Its linked extraTitle follows that same edit; every other root
    // metadata field and every existing teacher MMC metadata field is exact.
    const expectedParentMetadata = { ...initialMetadata, title: changedTitle, extraTitle: changedTitle,
      preloadedDependencies: initialMetadata.preloadedDependencies.map((dependency: any) => format === 'question-set' && dependency.machineName === 'H5P.QuestionSet'
        ? { ...dependency, majorVersion: studioQuestionSetDescriptor.majorVersion, minorVersion: studioQuestionSetDescriptor.minorVersion } : dependency) };
    expect(metadata).toEqual(expectedParentMetadata);
    if (format === 'question-set') {
      expect(JSON.parse(zip.readAsText('H5P.QuestionSet-1.21/library.json')))
        .toMatchObject({ majorVersion: 1, minorVersion: 21, patchVersion: 11 });
      expect(metadata.preloadedDependencies.filter((item: any) => item.machineName === 'H5P.QuestionSet'))
        .toEqual([{ machineName: 'H5P.QuestionSet', majorVersion: 1, minorVersion: 21 }]);
    }
    nativeChoices(JSON.parse(zip.readAsText('content/content.json')), [], true).forEach((actual, index) => {
      const before = initialChildMetadata[index], expected = { ...before };
      if (!Object.hasOwn(before, 'contentType')) expected.contentType = 'Multimedia Choice';
      if (!Object.hasOwn(before, 'extraTitle')) expected.extraTitle = before.title;
      expect(actual).toEqual(expected);
    });
    saves.push({ cycle, title: changedTitle, submitted, metadata, differences }); previousDocument = actualDocument;
    await page.reload(); await expect(title).toHaveValue(changedTitle, { timeout: 30000 });
  }
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame);
  await expect.poll(() => frame.locator('body').evaluate(() => (window as any).H5P?.instances?.[0]?.libraryInfo?.versionedName),
    { timeout: 30000 }).toBe(expectedStudioLibrary);
  if (format === 'interactive-book') { const start = frame.getByRole('button', { name: /Start/ }); if (await start.isVisible()) await start.click(); }
  await playChoice(page, frame, request, afterEditorExpected[0], true, 0);
  if (format === 'interactive-book') await frame.getByRole('button', { name: 'Next page', exact: true }).first().click();
  else await frame.getByRole('button', { name: 'Next', exact: true }).click();
  await playChoice(page, frame, request, afterEditorExpected[1], true, 1);
  // Editing this independent Studio draft must leave the normal private
  // question versions and their original export representation untouched.
  await verifyNormalArchive(request, quizId, await exportQuiz(request, quizId), fixtures, root);
  await test.info().attach('multimedia-choice-nested-real-editor-save-reopen', { body: Buffer.from(JSON.stringify({ format,
    contentId, actualRootLibrary: root, actualCycles: 2, saves,
    allChildQuestionAndProtectedTextParametersCompared: true, metadataAndChildIDsCompared: true,
    expectedAbsentOnlyEditorBookkeeping: { nestedMMC: { contentType: 'Multimedia Choice', extraTitle: 'unchanged teacher title' },
      imageContentType: 'Image', rootLinkedExtraTitle: 'actual deliberately edited container title', proof: 'editor-bookkeeping-absence-first.json' },
    independentStudioParentLibrary: expectedStudioLibrary, normalFromQuizParentRemainsPinned: format === 'question-set' ? 'H5P.QuestionSet 1.20.31' : 'H5P.InteractiveBook 1.11',
    imageHashes: fixtures.flatMap(fixture => fixture.media.map((media: any) => media.sha256)),
    normalPrivateVersionsUntouched: true }, null, 2)), contentType: 'application/json' });
}

async function runNativeChatRevision(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any, expected: any) {
  // Canonical adoption copies an existing owned native activity as the accepted
  // baseline. It performs no generation and never seeds a version through DB QA.
  await page.goto(`/h5p-studio?contentId=${sourceId}&courseId=${context.folder._id}&quizId=${context.quizId}`); await skipTutorials(page);
  const adoption = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click();
  const adopted = await adoption, adoptionRequest = adopted.request().postDataJSON();
  expect(adoptionRequest).toMatchObject({ templateContentId: sourceId, courseId: context.folder._id, quizId: context.quizId, mode: 'explore', materialIds: [], objectiveIds: [] });
  await test.info().attach('multimedia-choice-actual-adoption-request', { body: Buffer.from(JSON.stringify(adoptionRequest, null, 2)), contentType: 'application/json' });
  expect(adopted.ok(), await adopted.text()).toBeTruthy();
  let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [multimediaChoiceLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: revise only the existing question body wording using the selected glossary evidence and learning objective. Keep the same teacher-defined visual target. Preserve the images, option bindings, correct flags, order, feedback, choice mode, localization, copyright and licenses. Do not inspect or describe images.`);
  const sent = page.waitForResponse(response => response.url().endsWith(`/authoring/sessions/${sessionId}/message`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const response = await sent; expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ context: { materialIds: [context.material._id], objectiveIds: [context.objective._id], contextCourse: false } });
  await expect.poll(async () => {
    session = await readSession();
    if (session.status === 'needs_attention') {
      await test.info().attach('multimedia-choice-native-chat-public-session-failure-trace', {
        body: Buffer.from(JSON.stringify(session, null, 2)), contentType: 'application/json' });
      await attachIsolatedFixtureCompletionErrors();
      throw new Error(session.error);
    }
    return !!session.candidateVersionId;
  }, { timeout: 60000 }).toBe(true);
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playChoice(page, frame, request, multimediaChoiceLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [multimediaChoiceLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [multimediaChoiceLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-multimedia-choice-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
    selectedMaterials: [context.material._id], selectedObjectives: [context.objective._id], restoredCurrentVersionId: restored.currentVersionId }, null, 2)), contentType: 'application/json' });
  return { baseline: baseline.contentId, candidate: candidate.contentId };
}

async function attachIsolatedFixtureCompletionErrors() {
  const receipt = JSON.parse(await readFile('test-results/e2e-isolation.json', 'utf8'));
  expect(receipt.runId).toMatch(/^[a-f\d]{8}$/);
  expect(path.basename(receipt.storageRoot)).toMatch(/^create-e2e-h5p-/);
  const directory = path.join(receipt.storageRoot, 'uploads', 'e2e-fixture-errors');
  const names = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error; return [] as string[];
  });
  for (const name of names) {
    expect(name).toMatch(/^completion-[a-f\d-]+\.json$/i);
    await test.info().attach(`isolated-fixture-${name}`, { body: await readFile(path.join(directory, name)), contentType: 'application/json' });
  }
  await test.info().attach('isolated-fixture-completion-error-file-count', { body: Buffer.from(JSON.stringify({ runId: receipt.runId,
    files: names.length, noFixtureErrorFileDoesNotProveModelPhaseSucceeded: true })), contentType: 'application/json' });
}

async function assertDeniedReferences(request: APIRequestContext, quizId: string, versionId: string, page: Page, frame: FrameLocator, expected: any) {
  const imageSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__multimediaChoiceQAPlayer; return (window as any).H5P.getPath(JSON.parse((window as any).H5PIntegration.contents[`cid-${player.contentId}`].jsonContent).options[0].media.params.file.path, player.contentId); }), signed = new URL(imageSrc!, page.url());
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
    expect(memoryFileSha(await authorized.body())).toBe(memoryFileSha(expected.images.get(expected.params.options[0].media.params.file.path))); statuses.signedImageBytesPreserved = true;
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
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-multimedia-choice-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-multimedia-choice-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    const foreignConfigured = await foreign.put(`${api}/quizzes/${foreignFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(foreignConfigured.ok(), await foreignConfigured.text()).toBeTruthy(); statuses.validComparisonTargets = true;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'multimedia-choice', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'multimedia-choice', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    const actualPrivateImagePath = signed.pathname.split(`/media-assets/${versionId}/`)[1]; expect(actualPrivateImagePath).toBeTruthy();
    statuses.publicLumiMount = (await request.get(`${api}/h5p-editor/content/${versionId}/${actualPrivateImagePath}`)).status(); expect(statuses.publicLumiMount).not.toBe(200);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-multimedia-choice-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}

for (const format of ['column', 'interactive-book', 'question-set', 'mixed-activity']) test(`Multimedia Choice ${format}: immutable colliding-media snapshots, native pointer/keyboard answers, Retry and root grades`, async ({ page, request }) => {
  test.setTimeout(180000); const created = await request.post(`${api}/folders`, { data: { name: `Multimedia Choice media closure ${format}`, quizCount: 1 } });
  expect(created.ok()).toBeTruthy(); const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id;
  const fixtures = [multimediaChoiceOwnedFixture({ variant: 'alpha', header: false }), multimediaChoiceOwnedFixture({ variant: 'beta', header: true, retry: format !== 'column', mode: format === 'question-set' ? 'single' : 'multi' })], sourceIds: string[] = [], questionIds: string[] = [], versionIds: string[] = [], errors: string[] = [], responses: any[] = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => { const url = new URL(response.url()); if (/h5p-preview|h5p-media/.test(url.pathname)) responses.push({ pathname: url.pathname, status: response.status(), contentType: response.headers()['content-type'], csp: response.headers()['content-security-policy'], cors: response.headers()['access-control-allow-origin'] }); });
  try {
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID(), type: 'multimedia-choice' } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template; versionIds.push(summary.id);
      expect(summary).toMatchObject({ library: 'H5P.MultiMediaChoice 0.3', imageCount: 3, optionCount: 3, slotCount: 1, cardCount: 0 });
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'multimedia-choice', difficulty: 'easy', questionText: `${fixture.title}: read the teacher-selected image notes.`, content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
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
        await playChoice(page, shell.frameLocator('iframe').nth(index), request, fixture);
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
      await expect.poll(() => shell.locator('body').evaluate(() => (window as any).H5P?.instances?.[0]?.libraryInfo?.versionedName), { timeout: 30000 }).toBe(({ column: 'H5P.Column 1.18', 'interactive-book': 'H5P.InteractiveBook 1.11', 'question-set': 'H5P.QuestionSet 1.20' } as Record<string, string>)[format]);
      if (format === 'interactive-book') { const start = shell.getByRole('button', { name: /Start/ }); if (await start.isVisible()) await start.click(); }
      await playChoice(page, shell, request, fixtures[0], true, 0);
      if (format === 'interactive-book') await shell.getByRole('button', { name: 'Next page', exact: true }).first().click();
      if (format === 'question-set') await shell.locator('.h5p-question-next:visible').click();
      await playChoice(page, shell, request, fixtures[1], true, 1);
      // Actual child answered statements above certify each grade; the
      // parent completion below proves genuine container aggregation.
      if (format === 'question-set') {
        await shell.locator('body').evaluate(() => {
          const w = window as any, root = w.H5P.instances.find((instance: any) => instance.libraryInfo.machineName === 'H5P.QuestionSet');
          if (!root) throw new Error('Actual QuestionSet root missing');
          w.__mmcContainerEvents = []; w.__mmcContainerObject = root.createXAPIEventTemplate('completed').data.statement.object;
          root.on('xAPI', (event: any) => w.__mmcContainerEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
        });
        await shell.locator('.h5p-question-finish:visible').click();
        await expect(shell.locator('.questionset-results .h5p-joubelui-score-bar')).toContainText('3/3');
        const completed = await shell.locator('body').evaluate(() => {
          const w = window as any; return w.__mmcContainerEvents.find((event: any) => event.object.id === w.__mmcContainerObject.id && event.verb.id.endsWith('/completed'));
        });
        expect(completed).toMatchObject({ result: { score: { raw: 3, max: 3 }, completion: true, success: true } });
        expect(completed.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
        await test.info().attach('multimedia-choice-QuestionSet-root-completion', { body: Buffer.from(JSON.stringify(completed, null, 2)), contentType: 'application/json' });
      }
      if (format === 'interactive-book') {
        const aggregate = await shell.locator('body').evaluate(() => {
          const root = (window as any).H5P.instances.find((instance: any) => instance.libraryInfo.machineName === 'H5P.InteractiveBook');
          return { score: root.getScore(), max: root.getMaxScore() };
        });
        expect(aggregate).toEqual({ score: 4, max: 4 });
        await shell.getByRole('button', { name: 'Summary & submit', exact: true }).click();
        await expect(shell.locator('.h5p-interactive-book-summary-score-bar .h5p-joubelui-score-bar')).toContainText('4/4');
        await test.info().attach('multimedia-choice-Book-summary-aggregate', { body: Buffer.from(JSON.stringify(aggregate)), contentType: 'application/json' });
      }
      const rootLibrary = ({ column: 'H5P.Column', 'interactive-book': 'H5P.InteractiveBook', 'question-set': 'H5P.QuestionSet' } as Record<string, string>)[format];
      const zip = await verifyNormalArchive(request, quizId, await exportQuiz(request, quizId), fixtures, rootLibrary);
      nativeChoices(JSON.parse(zip.readAsText('content/content.json'))).forEach((native, index) => {
        for (const [optionIndex, option] of native.options.entries()) {
          const path = option.media.params.file.path;
          expect(path).toContain(`media/${versionIds[index]}/`);
          expect(path.replace(`media/${versionIds[index]}/`, '')).toBe(fixtures[index].params.options[optionIndex].media.params.file.path);
        }
      });
      if (['interactive-book', 'question-set'].includes(format))
        await editNestedNativeDraft(page, request, folder._id, quizId, format, fixtures, sourceIds);
    }
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('multimedia-choice-container-runtime-diagnostics', { body: Buffer.from(JSON.stringify({ format, errors, responses }, null, 2)), contentType: 'application/json' });
    for (const id of sourceIds) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {}); await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedDenominator(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-multimedia-choice-grade', posted: any[] = [], childRequests: any[] = [], childFailures: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic Mixed denominator QA', items, scoreEndpoint: endpoint });
  // A route.fulfill top-level sandbox response lacks a real loopback address
  // space in current Chromium, which then blocks local child navigations.
  // Serve the unchanged application builder over actual loopback HTTP instead.
  // Keep the same opaque sandbox and use the application's signed child URLs.
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/e2e-multimedia-choice-mixed-wrapper') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  const wrapper = `http://127.0.0.1:${(server.address() as { port: number }).port}/e2e-multimedia-choice-mixed-wrapper`;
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
    await playChoice(page, page.frameLocator('iframe').nth(0), request, fixtures[0]);
    expect(posted).toEqual([]);
    await children.nth(1).scrollIntoViewIfNeeded();
    await expect(children.nth(1)).toHaveAttribute('src', items[1].url);
    await page.frameLocator('iframe').nth(1).locator('.h5p-multi-media-choice').waitFor({ state: 'visible' });
    const body = await page.frameLocator('iframe').nth(1).locator('body').elementHandle(), frame = await body!.ownerFrame();
    const proof = await playOwnedMultimediaChoice(page, frame!, fixtures[1], { afterPartial: async () => {
      expect(posted).toEqual([]);
      await children.nth(2).scrollIntoViewIfNeeded();
      await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(2), request, memory);
      await expect.poll(() => posted.length).toBeGreaterThanOrEqual(1);
      posted.forEach(body => expect(body).toEqual({ score: 4, maxScore: 5 }));
      await children.nth(1).scrollIntoViewIfNeeded();
    } });
    await test.info().attach('multimedia-choice-partial-full-playback', { body: Buffer.from(JSON.stringify(proof)), contentType: 'application/json' });
    await expect.poll(() => posted.at(-1)).toEqual({ score: 5, maxScore: 5 });
    expect(posted.some(body => body.score === 4 && body.maxScore === 5)).toBe(true);
    expect(posted.every(body => body.maxScore === 5 && [4, 5].includes(body.score))).toBe(true);
    await test.info().attach('multimedia-choice-mixed-real-denominator', { body: Buffer.from(JSON.stringify({ scored: items.map(item => item.scored), posted,
      actualSignedChildURLs: true, pureApplicationShellBuilder: true, actualLoopbackWrapperResponse: true, opaqueTopLevelSandbox: true,
      syntheticObservationEndpoint: true, nativeEventsOrScoreOverridden: false,
      externalCanvasLaunchOrGradePassback: false })), contentType: 'application/json' });
  } finally {
    const frames = page.frames().map(frame => ({ pathname: frame.url().startsWith('http') ? new URL(frame.url()).pathname : frame.url() }));
    const attributes = await page.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ src: node.src.startsWith('http') ? new URL(node.src).pathname : node.src,
      dataSrc: node.dataset.src?.startsWith('http') ? new URL(node.dataset.src).pathname : node.dataset.src, started: node.dataset.started, scored: node.dataset.scored })));
    await test.info().attach('multimedia-choice-mixed-wrapper-loading', { body: Buffer.from(JSON.stringify({ signedChildPaths: items.map(item => new URL(item.url).pathname), childRequests, childFailures, frames, attributes }, null, 2)), contentType: 'application/json' });
    page.off('response', observe); page.off('requestfailed', failed); await page.unroute(endpoint);
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

