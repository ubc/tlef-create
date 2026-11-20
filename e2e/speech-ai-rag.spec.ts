import { expect, test, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { buildTextLessonFixtureContent } from '../scripts/e2e-model-fixture.mjs';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, type GroundedCase } from './support/groundedGeneration';
import { firstTask, speechQuestions, verifyNormalizedContent, verifyPackage, findRoot, scores } from './support/speechFixtures';
import { assertMicrophoneFrame, installControlledSpeech, speechError, speechEvents, speechResult } from './support/controlledSpeech';

// Model/embedding responses and Web Speech events are deterministic fixtures.
// Parsers, selected-source Qdrant retrieval, jobs, native H5P scoring/xAPI and
// browser UI are real. Simulated recognition is not a microphone/ASR test.
const cases: GroundedCase[] = [
  { kind: 'docx', type: 'speak-the-words', purpose: 'ASSESS', library: 'H5P.SpeakTheWords 1.5', root: 'H5P.SpeakTheWords',
    code: 'RAGSAY20261013', energy: 'VOICELUX', sugar: 'VOICESUGAR', organism: 'VOICELEAF', energyAlias: 'VOICE LUX', sugarAlias: 'VOICE SUGAR' },
  { kind: 'pdf', type: 'speak-the-words-set', purpose: 'ASSESS', library: 'H5P.SpeakTheWordsSet 1.3', root: 'H5P.SpeakTheWordsSet',
    code: 'RAGSET20261013', energy: 'SETLUX', sugar: 'SETSUGAR', organism: 'SETLEAF', energyAlias: 'SET LUX', sugarAlias: 'SET SUGAR' }
];
test.beforeAll(() => expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'));
test.beforeEach(async ({ page }, testInfo) => {
  page.setDefaultTimeout(20000);
  await installControlledSpeech(page, !testInfo.title.startsWith('Unsupported speech API:'));
  testInfo.annotations.push({ type: 'speech-recognition', description: 'Controlled Web Speech events; no actual microphone or ASR.' });
});

async function startListening(frame: FrameLocator, player: Locator | FrameLocator, language: string) {
  await player.getByRole('button', { name: /Push to speak$/ }).click();
  await expect(player.getByRole('button', { name: /Listening\.\.\.$/ })).toBeVisible();
  await expect.poll(async () => (await speechEvents(frame)).filter(event => event.type === 'start').at(-1)).toMatchObject({ lang: language, maxAlternatives: 5 });
}
function normalizedTranscript(answer: string) { return `  ${answer.toLowerCase().split('').map(character => character === ' ' ? ' ' : `${character}.`).join('')}  `; }
async function playSourceAnswers(frame: FrameLocator, item: GroundedCase, _scope?: Locator, _index = 0, requirePreviewRoot = true) {
  const rootIndex = await findRoot(frame, item);
  await frame.locator('body').evaluate(() => {
    (window as any).__speechXapi = [];
    (window as any).H5P.externalDispatcher.on('xAPI', (event: any) => (window as any).__speechXapi.push(event.data.statement));
  });
  const isSet = item.type === 'speak-the-words-set';
  const active = () => isSet ? frame.locator('.h5p-speak-the-words-set .question:not(.hidden)') : frame.locator('.h5p-speak-the-words').first();
  await expect(active()).toContainText(firstTask(item));
  // Exercise the application recovery guard in both generated and Studio
  // players, including the real Set child. Transport failures never answer it.
  for (const code of ['not-allowed', 'network', 'no-speech']) {
    await startListening(frame, active(), 'en-US'); await speechError(frame, code);
    await expect(active().getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    await expect(frame.locator('[data-speech-error]')).toHaveAttribute('data-speech-error', code);
    expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [0, 0] : [0]);
  }
  expect(await frame.locator('body').evaluate(() => (window as any).__speechXapi.filter((statement: any) => /answered$/.test(statement.verb.id)).length)).toBe(0);
  await startListening(frame, active(), 'en-US');
  // A second press stops listening without answering or changing a score.
  await active().getByRole('button', { name: /Listening\.\.\.$/ }).click();
  await expect(active().getByRole('button', { name: /Push to speak$/ })).toBeVisible();
  await expect(frame.locator('#create-h5p-speech-status')).toBeHidden();
  expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [0, 0] : [0]);
  if (isSet) {
    await startListening(frame, active(), 'en-US');
    await active().getByRole('link', { name: 'Next question', exact: true }).click();
    await expect(active()).toContainText(speechQuestions(item)[1].question);
    await expect(active().getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    await expect(frame.locator('#create-h5p-speech-status')).toBeHidden();
    expect(await frame.locator('body').evaluate(() => (window as any).__createSpeechQA.state.instances.some((instance: any) => instance.running))).toBe(false);
    await active().getByRole('link', { name: 'Previous question', exact: true }).click();
    await expect(active()).toContainText(firstTask(item));
  }
  await startListening(frame, active(), 'en-US');
  await speechResult(frame, [`${item.energy},`]); // Commas are not normalized away.
  await expect(active()).toContainText('Incorrect answer');
  expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [0, 0] : [0]);
  await active().getByRole('button', { name: /^Retry the task/ }).click();
  await startListening(frame, active(), 'en-US');
  const accepted = requirePreviewRoot ? item.energyAlias! : item.energy;
  await speechResult(frame, ['unrelated response', normalizedTranscript(accepted)]);
  await expect(active()).toContainText('Correct answer');
  expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [1, 0] : [1]);
  if (isSet) {
    await active().getByRole('link', { name: 'Next question', exact: true }).click();
    await expect(active()).toContainText(speechQuestions(item)[1].question);
    await startListening(frame, active(), 'en-CA');
    await speechResult(frame, [normalizedTranscript(item.sugarAlias!)]);
    await expect(active()).toContainText('Correct answer');
    expect(await scores(frame, rootIndex, true)).toEqual([1, 1]);
    await active().getByRole('button', { name: /Finish$/ }).click();
    await expect(frame.locator('.solution-screen')).toBeVisible();
    await expect(frame.locator('.solution-screen')).toContainText('2/2');
    const rootCompleted = await frame.locator('body').evaluate((_body, index) => ({
      rootId: (window as any).H5P.instances[index].subContentId,
      rootObject: (window as any).H5P.instances[index].createXAPIEventTemplate('completed').data.statement.object,
      statements: (window as any).__speechXapi.filter((statement: any) => /completed$/.test(statement.verb.id) && statement.result?.score?.max === 2)
    }), rootIndex);
    expect(rootCompleted.statements).toHaveLength(1);
    expect(rootCompleted.statements[0].object.id).toBe(rootCompleted.rootObject.id);
    expect(rootCompleted.statements[0].object.definition.extensions).toEqual(rootCompleted.rootObject.definition.extensions);
    expect(rootCompleted.statements[0].result).toMatchObject({ score: { raw: 2, max: 2 }, completion: true, success: true });
    if (requirePreviewRoot) expect(rootCompleted.rootId).toBe('preview-container');
    if (requirePreviewRoot || rootCompleted.rootId === 'preview-container') expect(rootCompleted.statements[0].object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
    await frame.locator('.solution-screen').getByRole('button', { name: /Retry$/ }).click();
    await expect(active()).toContainText(firstTask(item));
    await expect(active().getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    expect(await scores(frame, rootIndex, true)).toEqual([0, 0]);
    await expect(frame.getByRole('button', { name: /Finish$/ })).toBeHidden();
  }
  const answered = await frame.locator('body').evaluate(() => (window as any).__speechXapi.filter((statement: any) => /answered$/.test(statement.verb.id) && statement.result?.score?.max === 1));
  expect(answered).toHaveLength(isSet ? 3 : 2);
  expect(answered.some((statement: any) => statement.result.score.raw === 0)).toBe(true);
  expect(answered.some((statement: any) => statement.result.score.raw === 1)).toBe(true);
}
async function assertPreviewPolicy(page: Page, kind: 'normal' | 'native', frame: FrameLocator) {
  expect(await page.evaluate(() => ((document as any).permissionsPolicy || (document as any).featurePolicy).allowsFeature('microphone'))).toBe(true);
  await assertMicrophoneFrame(page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]'), frame, kind === 'normal' ? 'generated' : 'studio');
}
for (const item of cases) test(`speech RAG ${item.kind}: ${item.type}, normal/native with simulated recognition`, async ({ page, request }) => {
  test.setTimeout(180000);
  expect(sourceText(item).length, 'Source facts and explicit spoken alternatives fit one real parser chunk.').toBeLessThan(300);
  await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, playSourceAnswers, assertPreviewPolicy });
});

async function seeded(request: APIRequestContext, items: GroundedCase[], mixed = false) {
  const response = await request.post(`${api}/folders`, { data: { name: `Speech runtime QA ${Date.now()}`, quizCount: 1 } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const folder = (await response.json()).data.folder; const quizId = folder.quizzes[0]._id;
  const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: mixed ? 'canvas-lti' : 'h5p-package', targetFormat: mixed ? 'mixed-activity' : 'standalone' } } });
  expect(layout.ok(), await layout.text()).toBeTruthy();
  for (const item of items) {
    const created = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate', questionText: firstTask(item),
      content: buildTextLessonFixtureContent(item.type, item), explanation: `${item.organism} uses ${item.energy} to produce ${item.sugar}.` } });
    expect(created.ok(), await created.text()).toBeTruthy();
  }
  return { folder, quizId };
}
function runtimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  return errors;
}
test('Mixed speech native players: genuine Set navigation/root completion with simulated recognition', async ({ page, request }) => {
  test.setTimeout(120000);
  const { folder, quizId } = await seeded(request, cases, true); const errors = runtimeErrors(page);
  try {
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const outer = page.locator('iframe[title="H5P Quiz Preview"]'); await outer.scrollIntoViewIfNeeded();
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await assertMicrophoneFrame(outer, shell);
    await expect(shell.locator('.mixed-item-frame')).toHaveCount(2);
    for (const [index, item] of cases.entries()) {
      const childElement = shell.locator('.mixed-item-frame').nth(index); await childElement.scrollIntoViewIfNeeded();
      await expect(childElement).toHaveAttribute('data-scored', 'true');
      const child = shell.frameLocator('.mixed-item-frame').nth(index);
      await expect(child.locator('#h5p-native-preview')).toBeVisible(); await assertMicrophoneFrame(childElement, child);
      await playSourceAnswers(child, item); await expect(child.locator('.h5p-placeholder')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`); }
});
test('Speech permission/network/no-speech/end recovery does not fabricate a scored answer (simulated API)', async ({ page, request }) => {
  const item = cases[0]; const { folder, quizId } = await seeded(request, [item]); const errors = runtimeErrors(page);
  try {
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    const root = await findRoot(frame, item); await assertPreviewPolicy(page, 'normal', frame);
    await frame.locator('body').evaluate(() => { (window as any).__speechXapi = []; (window as any).H5P.externalDispatcher.on('xAPI', (event: any) => (window as any).__speechXapi.push(event.data.statement)); });
    // Controlled persisted-page lifecycle events exercise the recovery guard;
    // this does not claim a real BFCache navigation or microphone session.
    await startListening(frame, frame, 'en-US');
    await frame.locator('body').evaluate(() => {
      (window as any).__createSpeechQA.deferEnds();
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });
    await expect(frame.getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    expect(await frame.locator('body').evaluate(() => (window as any).__createSpeechQA.state.instances.some((instance: any) => instance.running))).toBe(false);
    expect(await frame.locator('body').evaluate(() => (window as any).__createSpeechQA.state.pendingEnds.length)).toBeGreaterThan(0);
    await frame.locator('body').evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await frame.locator('body').evaluate(() => (window as any).__createSpeechQA.flushEnds());
    await expect(frame.locator('#create-h5p-speech-status')).toBeHidden();
    await expect(frame.getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    expect(await scores(frame, root, false)).toEqual([0]);
    for (const code of ['not-allowed', 'network', 'no-speech']) {
      await startListening(frame, frame, 'en-US'); await speechError(frame, code);
      await expect(frame.getByRole('button', { name: /Push to speak$/ })).toBeVisible();
      await expect(frame.locator('[data-speech-error]')).toHaveAttribute('data-speech-error', code);
      expect(await scores(frame, root, false)).toEqual([0]);
    }
    await startListening(frame, frame, 'en-US');
    await frame.locator('body').evaluate(() => (window as any).__createSpeechQA.end());
    await expect(frame.getByRole('button', { name: /Push to speak$/ })).toBeVisible();
    expect(await frame.locator('body').evaluate(() => (window as any).__speechXapi.filter((statement: any) => /answered$/.test(statement.verb.id)).length)).toBe(0);
    await startListening(frame, frame, 'en-US'); await speechResult(frame, [item.energyAlias!]);
    await expect(frame.locator('body')).toContainText('Correct answer'); expect(await scores(frame, root, false)).toEqual([1]);
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`); }
});
for (const item of cases) test(`Unsupported speech API: ${item.type} shows the installed browser fallback`, async ({ page, request }) => {
  const { folder, quizId } = await seeded(request, [item]); const errors = runtimeErrors(page);
  try {
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const frame = page.frameLocator('iframe[title="H5P Quiz Preview"]'); await findRoot(frame, item);
    await expect(frame.locator('body')).toContainText('browser does not support speech recognition');
    await expect(frame.getByRole('button', { name: /Push to speak$/ })).toHaveCount(0);
    await expect(frame.getByRole('button', { name: /Finish$/ })).toHaveCount(0);
    await expect(frame.locator('.h5p-placeholder')).toHaveCount(0); expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`); }
});
