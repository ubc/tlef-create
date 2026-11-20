import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, request as requestFactory, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { decodeHTML } from 'entities';
import { createOwnedAudioDictationPackage, audioDictationOwnedFixture, audioDictationLumiSaveFixture, audioDictationTaskTextFixture, audioDictationBodyHTML, audioDictationPlainBody } from './support/audioDictationFixtures.mjs';
import { createOwnedMemoryPackage, memoryFileSha, memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedAudioDictation } from './support/audioDictationPlayback.mjs';
import { renderMixedActivityPreview } from '../routes/create/services/h5pNativePreviewService.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, verifyReferences, type GroundedCase, type GroundedContext } from './support/groundedGeneration';

// Genuine parser/Qdrant/jobs/UI/native Dictation with deterministic model and embeddings.
// The teacher supplies synthetic speech WAVs and the original listening/transcription task; no AI audio, ASR or microphone.
// AI revises only instructions; the original listening target and transcript key remain immutable.
const cases: GroundedCase[] = ['text', 'docx', 'pdf'].map((kind, index) => ({ kind, type: 'audio-dictation', purpose: 'ASSESS',
  root: 'H5P.Dictation', library: 'H5P.Dictation 1.3', code: `RAGDICT15${kind.toUpperCase()}`,
  energy: ['LISTENLUX', 'AUDIOLUX', 'SOUNDLUX'][index], sugar: ['LISTENSAP', 'AUDIOSAP', 'LISTENSAP'][index], organism: ['LISTENLEAF', 'AUDIOLEAF', 'LISTENLEAF'][index] }));
const sourceFixture = (item: GroundedCase) => audioDictationOwnedFixture({ slow: item.kind !== 'pdf' });
const ordinaryDictationFormDefaultGroups: Record<string, Record<string, string>> = {};
for (const group of JSON.parse(readFileSync('routes/create/h5p-libs/H5P.Dictation-1.3/semantics.json', 'utf8'))) {
  if (group.name !== 'l10n' && group.name !== 'a11y') continue;
  ordinaryDictationFormDefaultGroups[group.name] = {};
  for (const field of group.fields) ordinaryDictationFormDefaultGroups[group.name][field.name] = field.default;
}
const groundedFixture = async (item: GroundedCase) => {
  const fixture = await sourceFixture(item), text = audioDictationTaskTextFixture(item);
  fixture.params.taskDescription = audioDictationBodyHTML(text); fixture.readingText = text; return fixture;
};
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); cases.forEach(item => {
  expect(sourceText(item).length).toBeLessThan(300); expect(audioDictationTaskTextFixture(item).length).toBeLessThanOrEqual(2000);
}); });
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
async function playDictation(page: Page, locator: FrameLocator, _request: APIRequestContext, fixture: any, native = false) {
  await locator.locator('.h5p-dictation').waitFor({ state: 'visible' });
  const body = await locator.locator('body').elementHandle(), frame = await body!.ownerFrame(); expect(frame).toBeTruthy();
  const proof = await playOwnedAudioDictation(page, frame!, fixture, { requireRootIdentity: !native });
  await test.info().attach('audio-dictation-native-playback', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return proof;
}

async function importOwned(request: APIRequestContext, fixture: any) {
  const response = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: {
    name: `${fixture.variant}-teacher-audio-dictation.h5p`, mimeType: 'application/zip', buffer: await createOwnedAudioDictationPackage(fixture) } } });
  expect(response.ok(), await response.text()).toBeTruthy(); const content = (await response.json()).data.content;
  expect(content.mainLibrary).toBe('H5P.Dictation');
  const saved = await modelOf(request, content.contentId);
  await test.info().attach('imported-audio-dictation-editor-model', { body: Buffer.from(JSON.stringify({ contentId: content.contentId,
    library: saved.library, metadata: saved.metadata, params: saved.params }, null, 2)), contentType: 'application/json' });
  return String(content.contentId);
}
async function modelOf(request: APIRequestContext, contentId: string) {
  const response = await request.get(`${api}/h5p-editor/editor-model/${contentId}`); expect(response.ok(), await response.text()).toBeTruthy();
  const model = (await response.json()).data.model; expect(model.library).toBe('H5P.Dictation 1.3'); return model;
}
function verifyReferenceQuestion(question: { content: Record<string, any>; correctAnswer: unknown }) {
  expect(question.correctAnswer).toBeNull(); expect(question.content.nativeActivityVersionId).toMatch(/^[a-f\d]{24}$/i);
  const authored = Object.fromEntries(Object.entries(question.content).filter(([, value]) => value != null && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)));
  expect(Object.keys(authored)).toEqual(['nativeActivityVersionId']);
}
function verifyOptionalMetadataPresence(actual: any, expected: any, location: string) {
  for (const field of ['extraTitle', 'contentType']) {
    const present = Object.hasOwn(expected, field);
    expect(Object.hasOwn(actual, field), `${location}.${field} own presence`).toBe(present);
    if (present) expect(actual[field], `${location}.${field} exact value`).toEqual(expected[field]);
  }
}
async function verifyArchive(input: Buffer | string, fixtures: any[], mainLibrary: string, expectedEnvelopeTitle?: string) {
  expect(mainLibrary).toBe('H5P.Dictation'); expect(fixtures).toHaveLength(1);
  const fixture = fixtures[0], bytes = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach('owned-dictation.h5p', { body: bytes, contentType: 'application/zip' });
  const zip = new AdmZip(bytes), h5p = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
  expect(h5p.mainLibrary).toBe('H5P.Dictation');
  expect(h5p).toMatchObject({ ...fixture.metadata, title: expectedEnvelopeTitle ?? fixture.metadata.title });
  verifyOptionalMetadataPresence(h5p, fixture.metadata, 'root.metadata');
  const metadataProjection = { ...h5p };
  for (const key of ['mainLibrary', 'language', 'embedTypes', 'preloadedDependencies', 'editorDependencies', 'dynamicDependencies'])
    if (!Object.hasOwn(fixture.metadata, key)) delete metadataProjection[key];
  expect(metadataProjection).toEqual({ ...fixture.metadata, title: expectedEnvelopeTitle ?? fixture.metadata.title });
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === 'H5P.Dictation'))
    .toEqual([{ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 }]);
  expect(JSON.parse(zip.readAsText('H5P.Dictation-1.3/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 3, patchVersion: 9 });
  expect(memoryFileSha(zip.readFile('H5P.Dictation-1.3/dist/h5p-dictation.js'))).toBe('c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f');
  expect(zip.getEntry('H5P.Dictation-1.3/LICENSE')).toBeNull();
  expect(zip.readFile('H5P.Dictation-1.3/LICENSE.txt')).toEqual(readFileSync('routes/create/h5p-libs/H5P.Dictation-1.3/LICENSE'));
  const references: any[] = [];
  const normalize = (actual: any, expected: any): any => {
    if (Array.isArray(actual)) return actual.map((child, index) => normalize(child, expected?.[index]));
    if (actual && typeof actual === 'object') return Object.fromEntries(Object.entries(actual).map(([key, value]) => {
      if (key === 'path' && typeof expected?.path === 'string' && fixture.files.has(expected.path)) {
        expect(typeof value).toBe('string'); expect(value).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
        const file = zip.readFile(`content/${value}`); expect(file).toBeTruthy();
        expect(memoryFileSha(file)).toBe(memoryFileSha(fixture.files.get(expected.path)));
        references.push({ path: value, source: expected.path, sha256: memoryFileSha(file) }); return [key, expected.path];
      } return [key, normalize(value, expected?.[key])];
    }));
    return actual;
  };
  expect(normalize(params, fixture.params)).toEqual(fixture.params);
  expect(params.sentences.map((sentence: any) => sentence.text)).toEqual(fixture.params.sentences.map((sentence: any) => sentence.text));
  const paths = [...new Set(references.map(reference => `content/${reference.path}`))];
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort())
    .toEqual(['content/content.json', ...paths].sort());
  expect([...new Set(references.map(reference => reference.sha256))].sort()).toEqual([...new Set(fixture.media.map((clip: any) => clip.sha256))].sort());
  await test.info().attach('owned-dictation-archive', { body: Buffer.from(JSON.stringify({ h5p, params, references,
    exactTeacherTranscriptsAndSettings: true, modelAuthoredAudioOrTranscription: false }, null, 2)), contentType: 'application/json' });
  return zip;
}
const persistedQuizDisplayNames = new Map<string, string>();
async function quizDisplayName(request: APIRequestContext, quizId: string) {
  if (!persistedQuizDisplayNames.has(quizId)) {
    const response = await request.get(`${api}/quizzes/${quizId}`); expect(response.ok(), await response.text()).toBeTruthy();
    const quiz = (await response.json()).data.quiz; expect(quiz._id).toBe(quizId); expect(quiz.name).toEqual(expect.any(String));
    expect(quiz.name.length).toBeGreaterThan(0); persistedQuizDisplayNames.set(quizId, quiz.name);
    await test.info().attach('audio-dictation-persisted-quiz-envelope-title', { body: Buffer.from(JSON.stringify({ quizId,
      persistedQuizName: quiz.name, rule: 'Dictation alone preserves the native teacher title/extraTitle in normal packages and independent from-quiz editor drafts; CREATE display name and download filename remain the persisted learning-object name.' })), contentType: 'application/json' });
  }
  return persistedQuizDisplayNames.get(quizId)!;
}
async function verifyNormalArchive(request: APIRequestContext, quizId: string, input: Buffer | string, fixtures: any[], root: string) {
  await quizDisplayName(request, quizId);
  return verifyArchive(input, fixtures, root, fixtures[0].metadata.title);
}
function ordinaryEditorSaveFixture(fixture: any) {
  // The source explicitly includes inert media.disableImageZooming=false,
  // disablePause and linked extraTitle; no absent-only teacher field waiver.
  const saved = { ...audioDictationLumiSaveFixture(fixture), metadata: structuredClone(fixture.metadata) };
  // Actual Form/MetadataForm adds these values only when absent. This oracle
  // is used exclusively after the genuine keyboard edit and toolbar Save below.
  // Source, private versions and AI exports continue to preserve its absence.
  if (!Object.hasOwn(saved.metadata, 'defaultLanguage')) saved.metadata.defaultLanguage = 'en';
  for (const [name, defaults] of Object.entries(ordinaryDictationFormDefaultGroups)) {
    if (!Object.hasOwn(saved.params, name)) saved.params[name] = structuredClone(defaults);
  }
  return saved;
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
    // Dictation introduces no microphone delegation or new origin permission.
    expect(boundary.origin).not.toBe('null');
  }
  await test.info().attach('audio-dictation-preview-boundary', { body: Buffer.from(JSON.stringify({ kind, ...boundary,
    allow: await element.getAttribute('allow'), sandbox: await element.getAttribute('sandbox') })), contentType: 'application/json' });
}
async function exportQuiz(request: APIRequestContext, quizId: string) {
  const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
  const downloaded = await request.get(`${api}/export/${(await exported.json()).data.exportId}/download`); expect(downloaded.ok(), await downloaded.text()).toBeTruthy(); return downloaded.body();
}
async function mutateThenDeleteSource(request: APIRequestContext, contentId: string) {
  const model = await modelOf(request, contentId), changed = structuredClone(model.params);
  changed.overallFeedback[0].feedback = 'Changed source feedback after pinning.';
  changed.taskDescription = '<div>Changed teacher instructions after pinning.</div>';
  const mutation = await request.patch(`${api}/h5p-editor/contents/${contentId}`, { data: { library: model.library, params: { params: changed, metadata: model.metadata } } });
  expect(mutation.ok(), await mutation.text()).toBeTruthy();
  expect((await modelOf(request, contentId)).params.overallFeedback[0].feedback).toBe(changed.overallFeedback[0].feedback);
  expect((await request.delete(`${api}/h5p-editor/contents/${contentId}`)).ok()).toBeTruthy();
  expect((await request.get(`${api}/h5p-editor/editor-model/${contentId}`)).status()).toBe(404);
}

for (const item of cases) test(`Dictation RAG ${item.kind}: pinned normal AI and native chat revision preserve teacher media`, async ({ page, request }) => {
  test.setTimeout(260000); const source = await sourceFixture(item), expected = await groundedFixture(item); let contentId = '', templateId = '', normalQuizId = '';
  await runGroundedGenerationCase(page, request, item, {
    verifyNormalizedContent: verifyReferenceQuestion,
    verifyPackage: async (input, _item, kind) => {
      if (kind === 'normal') { expect(normalQuizId).not.toBe(''); await verifyNormalArchive(request, normalQuizId, input, [expected], 'H5P.Dictation'); }
      else await verifyArchive(input, [expected], 'H5P.Dictation');
    }, assertPreviewPolicy,
    configureBlueprint: async (page, request, _item, context) => {
      normalQuizId = context.quizId; await quizDisplayName(request, context.quizId);
      contentId = await importOwned(request, source); context.nativeContentIds.push(contentId);
      await addManualBlueprintRow(page, 'audio-dictation');
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.plan-col-lo select').selectOption(context.objective._id); await row.locator('.count-input').fill('1');
      await expect(row.getByRole('combobox', { name: 'Saved Studio activity', exact: true })).toBeEnabled();
      await row.getByRole('combobox', { name: 'Saved Studio activity', exact: true }).selectOption(contentId);
      const saved = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}`) && response.request().method() === 'PUT');
      const pinned = page.waitForResponse(response => response.url().endsWith(`/quizzes/${context.quizId}/media-templates/pin`) && response.request().method() === 'POST');
      await row.getByRole('button', { name: 'Use saved media template', exact: true }).click();
      const response = await pinned; expect(response.request().postDataJSON().type).toBe('audio-dictation'); expect(response.ok(), await response.text()).toBeTruthy(); templateId = (await response.json()).data.template.id;
      expect(templateId).toMatch(/^[a-f\d]{24}$/); await expect(row.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
      const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
      const quiz = (await (await request.get(`${api}/quizzes/${context.quizId}`)).json()).data.quiz;
      expect(quiz.settings.planItems[0]).toMatchObject({ type: 'audio-dictation', nativeTemplateVersionId: templateId, count: 1 });
      await page.reload(); await expect(page.locator('.plan-col-type select').first()).toHaveValue('audio-dictation');
      await expect(page.getByRole('combobox', { name: 'Saved media template', exact: true })).toHaveValue(templateId);
    },
    playSourceAnswers: async frame => { await playDictation(page, frame, request, expected); },
    afterNormal: async (page, request, _item, context) => {
      expect(context.question.content.nativeActivityVersionId).not.toBe(templateId);
      expect(context.question.generationMetadata.nativeTemplateVersionId).toBe(templateId);
      const activity = await request.get(`${api}/quizzes/${context.quizId}/media-activities/${context.question.content.nativeActivityVersionId}`);
      expect(activity.ok(), await activity.text()).toBeTruthy(); expect((await activity.json()).data.activity).toMatchObject({ id: context.question.content.nativeActivityVersionId, library: item.library, audioCount: expected.media.length, sentenceCount: 2, slotCount: 1, cardCount: 0 });
      await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], 'H5P.Dictation');
      await regenerateAndReplay(page, request, item, context, templateId, expected);
      await editNormalNativeDraft(page, request, item, context, expected);
    },
    nativeTemplateWorkflow: async (page, request, _item, context) => {
      const nativeIds = await runNativeChatRevision(page, request, item, context, contentId, source, expected);
      await mutateThenDeleteSource(request, contentId);
      await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], 'H5P.Dictation');
      for (const [id, fixture] of [[nativeIds.baseline, source], [nativeIds.candidate, expected]] as const) {
        const saved = await request.get(`${api}/h5p-editor/contents/${id}/download`); expect(saved.ok()).toBeTruthy(); await verifyArchive(await saved.body(), [audioDictationLumiSaveFixture(fixture)], item.root);
      }
      await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=preview`);
      const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', frame);
      await playDictation(page, frame, request, expected);
      await assertDeniedReferences(request, context.quizId, context.question.content.nativeActivityVersionId, page, frame, expected);
    }
  });
});

async function regenerateAndReplay(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, templateId: string, expected: any) {
  const originalVersion = context.question.content.nativeActivityVersionId;
  await page.goto(`/course/${context.folder._id}/quiz/${context.quizId}?tab=review`);
  await page.locator('.question-item').first().getByTitle('Regenerate question with custom prompt', { exact: true }).click();
  const modal = page.locator('.regenerate-prompt-modal');
  await modal.getByLabel('Additional Instructions (Optional)').fill('Revise only the existing listening task instructions using assigned course evidence. Keep the same teacher listening/transcription target. Preserve the recordings, transcripts, spelling alternatives, order, feedback, scoring settings, localization, copyright and licenses.');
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
  await test.info().attach('normal-audio-dictation-regeneration-replay', { body: Buffer.from(JSON.stringify({ requestId: body.requestId,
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
  const initialZip = await verifyNormalArchive(request, context.quizId, await before.body(), [audioDictationLumiSaveFixture(expected)], item.root);
  const initialDocument = { metadata: JSON.parse(initialZip.readAsText('h5p.json')), parameters: JSON.parse(initialZip.readAsText('content/content.json')) };
  const edited = { ...expected, params: structuredClone(expected.params), readingText: `${expected.readingText} Teacher review.` };
  if (item.kind === 'text') {
    const tail = '\nExplain 2 < 3 & 3 > 2, "choice", literal "&amp;" 教师阅读.';
    edited.readingText = `${expected.readingText} Preserve the original teacher listening/transcription target. `.padEnd(2000 - tail.length, '.') + tail;
    expect(edited.readingText).toHaveLength(2000);
  }
  expect(edited.readingText.length).toBeLessThanOrEqual(2000);
  const editor = page.frameLocator('.h5p-editor-iframe');
  // Use the actual installed HTML editor, its native input/focus callbacks,
  // and the toolbar Save request. No native params/state setter is invoked.
  const field = editor.locator('.field-name-taskDescription');
  await expect(field).toBeVisible({ timeout: 30000 });
  const surface = field.locator('[contenteditable="true"]').first();
  await expect(surface).toBeVisible(); await surface.click();
  const editable = field.locator('.ck-editor__editable[contenteditable="true"]');
  await expect(editable).toBeVisible();
  await editable.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  for (const [index, line] of edited.readingText.split('\n').entries()) {
    if (index) await editable.press('Shift+Enter');
    await page.keyboard.insertText(line);
  }
  await editable.press('Tab');
  const saved = page.waitForResponse(response => response.url().endsWith(`/h5p-editor/contents/${contentId}`) && response.request().method() === 'PATCH');
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Save', exact: true }).click();
  const savedResponse = await saved; expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
  const submittedPayload = savedResponse.request().postDataJSON(), submitted = submittedPayload.params.params;
  const submittedReading = submitted.taskDescription;
  await test.info().attach('audio-dictation-actual-CK5-Save-payload', { body: Buffer.from(JSON.stringify({ contentId,
    submittedPayload, submitted, submittedReading, intendedPlain: edited.readingText, actualSoftBreakKeyboardInput: true }, null, 2)), contentType: 'application/json' });
  expect(audioDictationPlainBody(submittedReading)).toBe(edited.readingText);
  // Only this deliberately edited reading body may adopt editor-owned inert
  // paragraph/line-break markup. Every other field remains an exact oracle.
  const unexpectedTags = submittedReading.match(/<(?!\/?(?:p|div|br)\s*\/?\s*>)[^>]*>/gi) || [];
  expect(unexpectedTags).toEqual([]); edited.params.taskDescription = submittedReading;
  const savedExpected = ordinaryEditorSaveFixture(edited);
  const downloaded = await request.get(`${api}/h5p-editor/contents/${contentId}/download`); expect(downloaded.ok()).toBeTruthy();
  const downloadedBytes = await downloaded.body(), afterEditorZip = new AdmZip(downloadedBytes);
  const afterEditorDocument = { metadata: JSON.parse(afterEditorZip.readAsText('h5p.json')), parameters: JSON.parse(afterEditorZip.readAsText('content/content.json')) };
  await test.info().attach('audio-dictation-ordinary-editor-actual-path-differences', { body: Buffer.from(JSON.stringify({
    contentId, differences: nativeDocumentChanges(initialDocument, afterEditorDocument),
    deliberateMutableBodyEdit: true, sourceExplicitlyAuthorsMeasuredInertDefaults: true,
    metadataOracle: { proof: 'output/h5p-ai-batch15/metadata-absence-form-review.json',
      sourceDefaultLanguageOwn: Object.hasOwn(edited.metadata, 'defaultLanguage'),
      expectedSavedDefaultLanguageOwn: Object.hasOwn(savedExpected.metadata, 'defaultLanguage'),
      expectedSavedDefaultLanguage: savedExpected.metadata.defaultLanguage,
      allowedAbsentOnlyAddition: Object.hasOwn(edited.metadata, 'defaultLanguage') ? [] : ['/metadata/defaultLanguage'] },
    parameterOracle: { proof: 'output/h5p-ai-batch15/appfixture-human-form-additions-review-summary.json',
      priorActualBrowserSaveProof: 'output/h5p-ai-batch15/browser-main-fourth-full-2026-10-15/case-evidence-index.json',
      independentlyDerivedDefaults: 'routes/create/h5p-libs/H5P.Dictation-1.3/semantics.json',
      groupOwnPresence: Object.fromEntries(['l10n', 'a11y'].map(name => [name, { source: Object.hasOwn(edited.params, name),
        expectedSaved: Object.hasOwn(savedExpected.params, name) }])),
      allowedAbsentOnlyAddition: ['l10n', 'a11y'].filter(name => !Object.hasOwn(edited.params, name)).map(name => `/parameters/${name}`),
      existingGroupsAndFieldsRemainExact: true } }, null, 2)), contentType: 'application/json' });
  await verifyNormalArchive(request, context.quizId, downloadedBytes, [savedExpected], item.root);
  await page.reload();
  await expect(editor.locator('.field-name-taskDescription [contenteditable="true"]').first()).toBeVisible({ timeout: 30000 });
  expect(audioDictationPlainBody(await editor.locator('.field-name-taskDescription [contenteditable="true"]').first().innerHTML())).toBe(edited.readingText);
  await page.locator('.h5p-studio-toolbar-actions').getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame);
  await playDictation(page, frame, request, savedExpected, true);
  const question = (await (await request.get(`${api}/questions/quiz/${context.quizId}`)).json()).data.questions[0];
  expect(question.content).toEqual(context.question.content); expect(question.questionText).toBe(context.question.questionText);
  await verifyNormalArchive(request, context.quizId, await exportQuiz(request, context.quizId), [expected], item.root);
  await test.info().attach('normal-audio-dictation-advanced-editor', { body: Buffer.from(JSON.stringify({ contentId,
    questionId: context.question._id, preservedVersionId: context.question.content.nativeActivityVersionId,
    editedReading: edited.readingText, submittedReading, independentStudioDraft: true, nativeBodyPlainTextMaximum: 2000,
    exactVisible2000Boundary: item.kind === 'text', protectedTranscriptsDescriptionsLocalizationAndCopyrightUnchanged: true,
    expectedAbsentOnlyEditorBookkeeping: { rootExtraTitle: expected.metadata.extraTitle,
      proof: 'B15 editor-roundtrip-accepted-final.json; source explicitly authors inert media/default and native chat stays strict' },
    sourceMediaHashes: edited.media.map((file: any) => file.sha256) }, null, 2)), contentType: 'application/json' });
}

async function runNativeChatRevision(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext, sourceId: string, source: any, expected: any) {
  // Canonical adoption copies an existing owned native activity as the accepted
  // baseline. It performs no generation and never seeds a version through DB QA.
  await page.goto(`/h5p-studio?contentId=${sourceId}&courseId=${context.folder._id}&quizId=${context.quizId}`); await skipTutorials(page);
  const adoption = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Revise with AI', exact: true }).click();
  const adopted = await adoption, adoptionRequest = adopted.request().postDataJSON();
  expect(adoptionRequest).toMatchObject({ templateContentId: sourceId, courseId: context.folder._id, quizId: context.quizId, mode: 'explore', materialIds: [], objectiveIds: [],
    instructions: 'Help me revise only the existing listening task instructions in this saved Dictation while preserving recordings, slower variants, transcription answers and alternatives, sentence descriptions and order, feedback, scoring, retry settings and full metadata and licenses. Do not listen to or transcribe audio. Do not change the transcription target or teacher answers. Do not change audio, hints, feedback or settings.' });
  await test.info().attach('audio-dictation-actual-adoption-request', { body: Buffer.from(JSON.stringify(adoptionRequest, null, 2)), contentType: 'application/json' });
  expect(adopted.ok(), await adopted.text()).toBeTruthy();
  let session = (await adopted.json()).data.session;
  expect(session.status).toBe('ready'); expect(session.versions).toHaveLength(1); const baseline = session.versions[0];
  expect(baseline.state).toBe('accepted'); expect(baseline.library).toBe(item.library); expect(baseline.contentId).not.toBe(sourceId); context.nativeContentIds.push(baseline.contentId);
  const baselinePackage = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); expect(baselinePackage.ok()).toBeTruthy();
  await verifyArchive(await baselinePackage.body(), [audioDictationLumiSaveFixture(source)], item.root);
  const sessionId = session.id, readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
  await expect(page).toHaveURL(new RegExp(`authoringSession=${sessionId}`));
  await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
  const courseChip = page.getByRole('button', { name: `Remove context ${context.folder.name}`, exact: true }); if (await courseChip.isVisible()) await courseChip.click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Materials/ }).click();
  await page.getByRole('option', { name: new RegExp(context.material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await page.getByRole('button', { name: 'Add tools and materials' }).click(); await page.getByRole('option', { name: /^Learning objectives/ }).click();
  await page.getByRole('option', { name: new RegExp(context.objective.text) }).click();
  await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Revise native ${item.library}: revise only the existing listening task instructions using the selected glossary evidence and learning objective. Keep the same teacher listening/transcription target. Preserve the recordings, transcripts, spelling alternatives, order, feedback, scoring settings, localization, copyright and licenses. Do not listen to or transcribe audio. Do not change the transcription target or teacher answers. Do not change audio, hints, feedback or settings.`);
  const sent = page.waitForResponse(response => response.url().endsWith(`/authoring/sessions/${sessionId}/message`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const response = await sent; expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ context: { materialIds: [context.material._id], objectiveIds: [context.objective._id], contextCourse: false } });
  await expect.poll(async () => {
    session = await readSession();
    if (session.status === 'needs_attention') {
      await test.info().attach('audio-dictation-native-chat-public-session-failure-trace', {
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
  const frame = page.frameLocator('iframe[title^="Preview "]'); await assertPreviewPolicy(page, 'native', frame); await playDictation(page, frame, request, audioDictationLumiSaveFixture(expected), true);
  const nativePackage = await request.get(`${api}/h5p-editor/contents/${candidate.contentId}/download`); expect(nativePackage.ok()).toBeTruthy(); await verifyArchive(await nativePackage.body(), [audioDictationLumiSaveFixture(expected)], item.root);
  // Accepting the revision does not mutate the accepted teacher baseline.
  const original = await request.get(`${api}/h5p-editor/contents/${baseline.contentId}/download`); await verifyArchive(await original.body(), [audioDictationLumiSaveFixture(source)], item.root);
  await test.info().attach('source-grounded-audio-dictation-chat-version', { body: Buffer.from(JSON.stringify({ sessionId, baseline, candidate,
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
  const audioSrc = await frame.locator('body').evaluate(() => { const player = (window as any).__audioDictationQAPlayer; return (window as any).H5P.getPath(JSON.parse((window as any).H5PIntegration.contents[`cid-${player.contentId}`].jsonContent).sentences[0].sample[0].path, player.contentId); }), signed = new URL(audioSrc!, page.url());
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
    expect(memoryFileSha(await authorized.body())).toBe(memoryFileSha(expected.files.get(expected.params.sentences[0].sample[0].path))); statuses.signedAudioBytesPreserved = true;
    const ranged = await anonymous.get(signed.href, { headers: { Origin: 'null', Range: 'bytes=0-63' } });
    expect([200, 206]).toContain(ranged.status()); statuses.audioRangeRequestStatus = ranged.status();
    const originalAudio = expected.files.get(expected.params.sentences[0].sample[0].path);
    expect(await ranged.body()).toEqual(ranged.status() === 206 ? originalAudio.subarray(0, 64) : originalAudio);
    statuses.byteRangesActuallyHonored = ranged.status() === 206;
    const crossOrigin = await frame.locator('body').evaluate((_node, url) => ({ exact: (window as any).H5P.getCrossOrigin(url), unrelated: (window as any).H5P.getCrossOrigin(`${url}&qa-altered=1`) }), signed.href);
    expect(crossOrigin.exact).toBe('anonymous'); expect(crossOrigin.unrelated).not.toBe('anonymous'); statuses.scopedAnonymousMediaGetter = true;
    expect(authorized.headers()['x-content-type-options']).toBe('nosniff');
    statuses.anonymousSummary = (await anonymous.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.anonymousSummary).toBe(401);
    statuses.anonymousDebug = (await anonymous.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.anonymousDebug).toBe(401);
    const unsigned = new URL(signed); unsigned.search = ''; statuses.unsignedAsset = (await anonymous.get(unsigned.href)).status(); expect(statuses.unsignedAsset).toBe(403);
    const forged = new URL(signed); forged.searchParams.set('token', 'invalid-token'); statuses.forgedAsset = (await anonymous.get(forged.href)).status(); expect(statuses.forgedAsset).toBe(403);
    const wrongFile = new URL(signed); wrongFile.pathname = wrongFile.pathname.replace(/[^/]+$/, 'unlisted.wav'); statuses.wrongFile = (await anonymous.get(wrongFile.href)).status(); expect(statuses.wrongFile).toBe(403);
    const wrongVersion = new URL(signed); wrongVersion.pathname = wrongVersion.pathname.replace(versionId, '0123456789abcdef01234567'); statuses.wrongVersion = (await anonymous.get(wrongVersion.href)).status(); expect(statuses.wrongVersion).toBe(403);
    statuses.wrongQuizSummary = (await request.get(`${api}/quizzes/${otherFolder.quizzes[0]._id}/media-activities/${versionId}`)).status(); expect(statuses.wrongQuizSummary).toBe(404);
    expect((await foreign.post(`${api}/auth/auto-login`, { data: { cwlId: 'e2e-audio-dictation-foreign' } })).ok()).toBeTruthy();
    const foreignIdentity = (await (await foreign.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity).toMatchObject({ authenticated: true, user: { cwlId: 'e2e-audio-dictation-foreign' } });
    const ownerIdentity = (await (await request.get(`${api}/auth/me`)).json()).data;
    expect(foreignIdentity.user.id).not.toBe(ownerIdentity.user.id); statuses.foreignIdentityDistinct = true;
    foreignFolder = (await (await foreign.post(`${api}/folders`, { data: { name: 'Foreign instructor media scope', quizCount: 1 } })).json()).data.folder;
    const foreignConfigured = await foreign.put(`${api}/quizzes/${foreignFolder.quizzes[0]._id}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } } });
    expect(foreignConfigured.ok(), await foreignConfigured.text()).toBeTruthy(); statuses.validComparisonTargets = true;
    statuses.foreignSummary = (await foreign.get(`${api}/quizzes/${quizId}/media-activities/${versionId}`)).status(); expect(statuses.foreignSummary).toBe(404);
    statuses.foreignDebug = (await foreign.get(`${api}/debug/lumi-test/${quizId}`)).status(); expect(statuses.foreignDebug).toBe(404);
    const rejected = await foreign.post(`${api}/questions`, { data: { quizId: foreignFolder.quizzes[0]._id, type: 'audio-dictation', difficulty: 'easy', questionText: 'Foreign media reference.', content: { nativeActivityVersionId: versionId } } }); statuses.foreignReference = rejected.status();
    expect((await (await foreign.get(`${api}/questions/quiz/${foreignFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.foreignQuestionCreated = false; expect(rejected.status()).toBe(404);
    const closure = await request.post(`${api}/questions`, { data: { quizId: otherFolder.quizzes[0]._id, type: 'audio-dictation', difficulty: 'easy', questionText: 'Cross learning object reference.', content: { nativeActivityVersionId: versionId } } }); statuses.wrongQuizReference = closure.status();
    expect((await (await request.get(`${api}/questions/quiz/${otherFolder.quizzes[0]._id}`)).json()).data.questions).toEqual([]); statuses.wrongQuizQuestionCreated = false; expect(closure.status()).toBe(404);
    const actualPrivateAudioPath = signed.pathname.split(`/media-assets/${versionId}/`)[1]; expect(actualPrivateAudioPath).toBeTruthy();
    statuses.publicLumiMount = (await request.get(`${api}/h5p-editor/content/${versionId}/${actualPrivateAudioPath}`)).status(); expect(statuses.publicLumiMount).not.toBe(200);
    const beforeCount = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions.length;
    statuses.crossTypeReference = (await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Wrong media activity type.', content: { nativeActivityVersionId: versionId } } })).status();
    expect(statuses.crossTypeReference).toBe(404);
    expect((await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions).toHaveLength(beforeCount); statuses.crossTypeQuestionCreated = false;
  } finally {
    await test.info().attach('owned-audio-dictation-access-boundaries', { body: Buffer.from(JSON.stringify(statuses, null, 2)), contentType: 'application/json' });
    if (foreignFolder) await foreign.delete(`${api}/folders/${foreignFolder._id}`); await anonymous.dispose(); await foreign.dispose(); await request.delete(`${api}/folders/${otherFolder._id}`);
  }
}


const profiles = [
  { name: 'Standalone slow recordings and preserved no-pause', format: 'standalone', slow: true, retry: true, disablePause: true },
  { name: 'Standalone normal recordings and Retry disabled', format: 'standalone', slow: false, retry: false, disablePause: false },
  { name: 'Mixed two Dictations and Memory real denominator13', format: 'mixed-activity', slow: true, retry: true, disablePause: false }
];
for (const profile of profiles) test(`Dictation ${profile.name}`, async ({ page, request }) => {
  test.setTimeout(180000);
  const created = await request.post(`${api}/folders`, { data: { name: `Dictation owned audio ${profile.name}`, quizCount: 1 } });
  expect(created.ok(), await created.text()).toBeTruthy(); const folder = (await created.json()).data.folder, quizId = folder.quizzes[0]._id;
  const fixtures = [await audioDictationOwnedFixture(profile), ...(profile.format === 'mixed-activity' ? [await audioDictationOwnedFixture({ slow: false })] : [])];
  const sourceIds: string[] = [], versionIds: string[] = [], errors: string[] = [], responses: any[] = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (message.type() === 'error' || /Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  page.on('response', response => { const url = new URL(response.url()); if (/h5p-preview|h5p-media/.test(url.pathname)) responses.push({ pathname: url.pathname,
    status: response.status(), contentType: response.headers()['content-type'], csp: response.headers()['content-security-policy'], cors: response.headers()['access-control-allow-origin'] }); });
  try {
    const configured = await request.put(`${api}/quizzes/${quizId}`, { data: { containerMode: 'column',
      settings: { deliveryTarget: profile.format === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: profile.format } } });
    expect(configured.ok(), await configured.text()).toBeTruthy();
    for (const fixture of fixtures) {
      const contentId = await importOwned(request, fixture); sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID(), type: 'audio-dictation' } });
      expect(pinned.ok(), await pinned.text()).toBeTruthy(); const summary = (await pinned.json()).data.template; versionIds.push(summary.id);
      expect(summary).toMatchObject({ library: 'H5P.Dictation 1.3', audioCount: fixture.media.length, sentenceCount: 2, slotCount: 1, cardCount: 0 });
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'audio-dictation', difficulty: 'easy',
        questionText: 'Listen to the unchanged teacher recordings and complete the original transcription task.',
        content: { nativeActivityVersionId: summary.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy(); await mutateThenDeleteSource(request, contentId);
    }
    const memory = memoryGameOwnedFixture('alpha');
    if (profile.format === 'mixed-activity') {
      const imported = await request.post(`${api}/h5p-editor/contents/import`, { multipart: { file: { name: 'teacher-memory-companion.h5p', mimeType: 'application/zip', buffer: await createOwnedMemoryPackage(memory) } } });
      expect(imported.ok(), await imported.text()).toBeTruthy(); const contentId = (await imported.json()).data.content.contentId; sourceIds.push(contentId);
      const pinned = await request.post(`${api}/quizzes/${quizId}/media-templates/pin`, { data: { contentId, requestId: randomUUID() } }); expect(pinned.ok(), await pinned.text()).toBeTruthy();
      const added = await request.post(`${api}/questions`, { data: { quizId, type: 'memory-game', difficulty: 'easy', questionText: 'Match the teacher supplied pairs.',
        content: { nativeActivityVersionId: (await pinned.json()).data.template.id }, correctAnswer: null, explanation: '' } });
      expect(added.ok(), await added.text()).toBeTruthy();
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertPreviewPolicy(page, 'normal', shell);
    if (profile.format === 'mixed-activity') {
      await expect(shell.locator('iframe')).toHaveCount(3);
      for (const [index, fixture] of fixtures.entries()) {
        await shell.locator('iframe').nth(index).scrollIntoViewIfNeeded();
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('sandbox', 'allow-scripts');
        await expect(shell.locator('iframe').nth(index)).toHaveAttribute('data-scored', 'true');
        await playDictation(page, shell.frameLocator('iframe').nth(index), request, fixture);
      }
      await shell.locator('iframe').nth(2).scrollIntoViewIfNeeded(); await expect(shell.locator('iframe').nth(2)).toHaveAttribute('data-scored', 'true');
      await playOwnedMemoryGame(page, shell.frameLocator('iframe').nth(2), request, memory);
      const items = await shell.locator('iframe').evaluateAll(nodes => nodes.map(node => ({ title: node.title,
        url: new URL(node.getAttribute('data-src')!, location.href).href, scored: node.getAttribute('data-scored') === 'true' })));
      items.forEach(item => { const url = new URL(item.url); expect(url.pathname).toContain(`/h5p-preview/quiz/${quizId}/render-item/`); expect(url.searchParams.get('token')).toBeTruthy(); });
      await verifyMixedDenominator(page, request, items, fixtures, memory);
    } else await playDictation(page, shell, request, fixtures[0]);
    if (profile.format === 'standalone') await verifyNormalArchive(request, quizId, await exportQuiz(request, quizId), fixtures, 'H5P.Dictation');
    for (const unsupported of ['column', 'interactive-book', 'question-set']) {
      const denied = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=${unsupported}`);
      expect(denied.status()).toBe(400); expect(await denied.text()).toContain('not supported by the selected layout');
    }
    expect(errors).toEqual([]);
  } finally {
    await test.info().attach('audio-dictation-container-runtime-diagnostics', { body: Buffer.from(JSON.stringify({ profile, versionIds, errors, responses }, null, 2)), contentType: 'application/json' });
    for (const id of sourceIds) await request.delete(`${api}/h5p-editor/contents/${id}`).catch(() => {});
    await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});

async function verifyMixedDenominator(page: Page, request: APIRequestContext, items: any[], fixtures: any[], memory: any) {
  const endpoint = 'http://localhost:8092/e2e-audio-dictation-grade', posted: any[] = [];
  const html = renderMixedActivityPreview({ title: 'Synthetic Dictation Mixed denominator QA', items, scoreEndpoint: endpoint });
  // Real loopback response preserves local address-space loading and unchanged
  // sandboxed builder/signed children. This endpoint only observes test grades.
  const server = createServer((incoming, response) => {
    if (incoming.url !== '/e2e-dictation-mixed') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' }); response.end(html);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  await page.route(endpoint, async route => {
    if (route.request().method() === 'POST') posted.push(route.request().postDataJSON());
    await route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, headers: { 'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }, body: route.request().method() === 'OPTIONS' ? '' : '{}' });
  });
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/e2e-dictation-mixed`);
    expect(await page.evaluate(() => window.origin)).toBe('null'); const children = page.locator('iframe'); await expect(children).toHaveCount(3);
    await children.nth(0).scrollIntoViewIfNeeded(); await expect(children.nth(0)).toHaveAttribute('src', items[0].url);
    await playDictation(page, page.frameLocator('iframe').nth(0), request, fixtures[0]); expect(posted).toEqual([]);
    await children.nth(1).scrollIntoViewIfNeeded(); await expect(children.nth(1)).toHaveAttribute('src', items[1].url);
    await page.frameLocator('iframe').nth(1).locator('.h5p-dictation').waitFor({ state: 'visible' });
    const body = await page.frameLocator('iframe').nth(1).locator('body').elementHandle(), frame = await body!.ownerFrame();
    const proof = await playOwnedAudioDictation(page, frame!, fixtures[1], { afterPartial: async () => {
      expect(posted).toEqual([]); await children.nth(2).scrollIntoViewIfNeeded();
      await playOwnedMemoryGame(page, page.frameLocator('iframe').nth(2), request, memory);
      await expect.poll(() => posted.length).toBeGreaterThanOrEqual(1);
      posted.forEach(body => expect(body).toEqual({ score: 10, maxScore: 13 })); await children.nth(1).scrollIntoViewIfNeeded();
    } });
    await expect.poll(() => posted.at(-1)).toEqual({ score: 13, maxScore: 13 });
    expect(posted.some(body => body.score === 10 && body.maxScore === 13)).toBe(true);
    expect(posted.every(body => body.maxScore === 13 && [10, 13].includes(body.score))).toBe(true);
    await test.info().attach('dictation-mixed-real-denominator', { body: Buffer.from(JSON.stringify({ posted, proof,
      actualSignedChildrenAndApplicationBuilder: true, syntheticObservationEndpoint: true, nativeEventsOrScoreOverridden: false,
      externalCanvasLaunchOrGradePassback: false }, null, 2)), contentType: 'application/json' });
  } finally {
    await page.unroute(endpoint); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}
