import { test, expect, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { isAbsolute, dirname, basename, join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { runGroundedGenerationCase, type GroundedCase } from './support/groundedGeneration';
import { assertMicrophoneFrame } from './support/controlledSpeech';
import { findRoot, firstTask, scores, speechQuestions, verifyNormalizedContent, verifyPackage } from './support/speechFixtures';
import { installRealSpeechInput, prepareRealSpeechClip, realSpeechEvents, type RealSpeechClip } from './support/realSpeechInput';

// Explicit opt-in: real Chrome speech service, synthetic default capture WAV.
// Model/embedding fixtures remain deterministic, with real material/RAG/jobs/UI.
// Native result events are observed, never generated. No physical mic is used.
const enabled = process.env.CREATE_E2E_REAL_ASR === 'true';
test.skip(!enabled, 'Set CREATE_E2E_REAL_ASR=true with an explicitly prepared synthetic audio manifest.');
// Both scenarios share one mutable synthetic capture file.
test.describe.configure({ mode: 'serial' });
type Manifest = { schemaVersion: 1; glossary: Omit<GroundedCase, 'kind' | 'type' | 'purpose' | 'library' | 'root'>;
  audio: Record<'wrong' | 'energy' | 'sugar', RealSpeechClip>; activeFile: string };
const manifestPath = process.env.CREATE_E2E_REAL_ASR_MANIFEST;
if (enabled && (!manifestPath || !isAbsolute(manifestPath))) throw new Error('Real ASR requires an absolute synthetic audio manifest path.');
const manifest: Manifest | null = enabled ? JSON.parse(readFileSync(manifestPath!, 'utf8')) : null;
if (enabled && (!isAbsolute(manifest!.activeFile) || dirname(manifest!.activeFile) !== dirname(manifestPath!)
  || basename(manifest!.activeFile) !== 'active.wav' || Object.values(manifest!.audio).some(clip => clip.file === manifest!.activeFile))) {
  throw new Error('The mutable active.wav must be distinct from source clips and inside its synthetic manifest directory.');
}
test.use({ channel: 'chrome', launchOptions: {
  ignoreDefaultArgs: ['--disable-background-networking', '--disable-component-update'],
  args: ['--disable-audio-input', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    ...(enabled ? [`--use-file-for-fake-audio-capture=${manifest!.activeFile}%noloop`] : [])]
} });
const normalize = (text: string) => text.replaceAll('.', '').trim().toLowerCase();
test.beforeAll(() => {
  if (!enabled) return;
  expect(process.env.CREATE_E2E_REQUIRE_RAG).toBe('true'); expect(manifest!.schemaVersion).toBe(1);
  expect(manifest!.glossary.code).toMatch(/^[A-Z0-9]+$/);
  for (const key of ['energy', 'sugar', 'organism'] as const) expect(manifest!.glossary[key]).toMatch(/^[^\s"'<>\\]+$/u);
  const accepted = [manifest!.glossary.energy, manifest!.glossary.energyAlias!, manifest!.glossary.sugar, manifest!.glossary.sugarAlias!].map(normalize);
  expect(accepted).not.toContain(normalize(manifest!.audio.wrong.spokenText));
  expect(accepted.slice(0, 2)).toContain(normalize(manifest!.audio.energy.spokenText));
  expect(accepted.slice(2)).toContain(normalize(manifest!.audio.sugar.spokenText));
  for (const clip of Object.values(manifest!.audio)) expect(isAbsolute(clip.file)).toBe(true);
});
test.beforeEach(async ({ page }, testInfo) => {
  page.setDefaultTimeout(25000);
  testInfo.annotations.push({ type: 'speech-recognition', description: 'Actual Chrome native ASR over its default fake-capture device; no constructor/start/result override and no physical microphone recording.' });
});

for (const type of ['speak-the-words', 'speak-the-words-set']) test(`real ASR ${type}: authenticated normal RAG + native Studio, wrong/correct/retry`, async ({ page, request }, testInfo) => {
  test.setTimeout(420000);
  const item: GroundedCase = { ...manifest!.glossary, kind: type.endsWith('-set') ? 'pdf' : 'docx', type, purpose: 'ASSESS',
    root: type.endsWith('-set') ? 'H5P.SpeakTheWordsSet' : 'H5P.SpeakTheWords', library: type.endsWith('-set') ? 'H5P.SpeakTheWordsSet 1.3' : 'H5P.SpeakTheWords 1.5' };
  const evidence: any[] = [];
  const assertPreviewPolicy = async (page: Page, kind: 'normal' | 'native', frame: FrameLocator) => {
    await assertMicrophoneFrame(page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]'), frame, kind === 'normal' ? 'generated' : 'studio');
  };
  const play = async (frame: FrameLocator, item: GroundedCase, _scope?: unknown, _index = 0, preview = true) => {
    const rootIndex = await findRoot(frame, item); const isSet = type.endsWith('-set');
    const pathEvidence: any = { path: preview ? 'normal' : 'native', library: item.library, attempts: [] }; evidence.push(pathEvidence);
    await installRealSpeechInput(frame);
    await frame.locator('body').evaluate(() => { (window as any).__realSpeechXapi = []; (window as any).H5P.externalDispatcher.on('xAPI', (event: any) => (window as any).__realSpeechXapi.push(event.data.statement)); });
    const active = () => isSet ? frame.locator('.h5p-speak-the-words-set .question:not(.hidden)') : frame.locator('.h5p-speak-the-words').first();
    const attempt = async (clip: RealSpeechClip, accepted: string[], correct: boolean, language: string) => {
      const audio = await prepareRealSpeechClip(frame, clip, manifest!.activeFile); const before = (await realSpeechEvents(frame)).length;
      await active().getByRole('button', { name: /Push to speak$/ }).click();
      let observed: Awaited<ReturnType<typeof realSpeechEvents>> = [];
      try {
        await expect.poll(async () => {
          observed = (await realSpeechEvents(frame)).slice(before);
          const hasFinal = observed.some(event => event.kind === 'result' && event.results?.some(result => result.final));
          // H5P aborts after consuming a final result. That native aborted
          // event is expected; failures before any final transcript are not.
          if (!hasFinal && observed.some(event => event.kind === 'error')) throw new Error(`Real browser recognition failed: ${observed.find(event => event.kind === 'error')!.error}`);
          return hasFinal;
        }, { timeout: 25000, intervals: [200, 400, 1000] }).toBe(true);
        const final = observed.filter(event => event.kind === 'result').flatMap(event => event.results || []).filter(result => result.final);
        const alternatives = final.flatMap(result => result.alternatives.map(alternative => alternative.transcript));
        expect(alternatives.length).toBeGreaterThan(0);
        expect(observed.filter(event => event.kind === 'result').every(event => event.trusted === true)).toBe(true);
        expect(observed.some(event => event.kind === 'native-stop-after-audio')).toBe(false);
        expect(observed.find(event => event.kind === 'start')).toMatchObject({ language, continuous: true, nativeStartUnchanged: true });
        expect(alternatives.some(transcript => accepted.map(normalize).includes(normalize(transcript)))).toBe(correct);
        await expect(active()).toContainText(correct ? 'Correct answer' : 'Incorrect answer');
      } finally { pathEvidence.attempts.push({ audio, expectedCorrect: correct, expectedLanguage: language, events: observed }); }
    };
    const energy = [item.energy, item.energyAlias!]; const sugar = [item.sugar, item.sugarAlias!];
    await expect(active()).toContainText(firstTask(item));
    await attempt(manifest!.audio.wrong, energy, false, 'en-US'); expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [0, 0] : [0]);
    await active().getByRole('button', { name: /^Retry the task/ }).click();
    await attempt(manifest!.audio.energy, energy, true, 'en-US'); expect(await scores(frame, rootIndex, isSet)).toEqual(isSet ? [1, 0] : [1]);
    const completeSet = async () => {
      await active().getByRole('link', { name: 'Next question', exact: true }).click(); await expect(active()).toContainText(speechQuestions(item)[1].question);
      await attempt(manifest!.audio.sugar, sugar, true, 'en-CA'); expect(await scores(frame, rootIndex, true)).toEqual([1, 1]);
      await active().getByRole('button', { name: /Finish$/ }).click(); await expect(frame.locator('.solution-screen')).toContainText('2/2');
    };
    if (isSet) {
      await completeSet();
      await frame.locator('.solution-screen').getByRole('button', { name: /Retry$/ }).click();
      await expect(active()).toContainText(firstTask(item)); expect(await scores(frame, rootIndex, true)).toEqual([0, 0]);
      await attempt(manifest!.audio.energy, energy, true, 'en-US'); await completeSet();
    }
    const xapi = await frame.locator('body').evaluate((_body, index) => ({ rootObject: (window as any).H5P.instances[index].createXAPIEventTemplate('completed').data.statement.object,
      statements: (window as any).__realSpeechXapi }), rootIndex);
    if (isSet) {
      const completed = xapi.statements.filter((statement: any) => /completed$/.test(statement.verb.id) && statement.result?.score?.max === 2);
      expect(completed).toHaveLength(2);
      for (const statement of completed) { expect(statement.object.id).toBe(xapi.rootObject.id); expect(statement.object.definition.extensions).toEqual(xapi.rootObject.definition.extensions); expect(statement.result).toMatchObject({ score: { raw: 2, max: 2 }, completion: true, success: true }); }
      if (preview) expect(xapi.rootObject.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
    }
    pathEvidence.xapi = xapi.statements; pathEvidence.status = 'passed';
    await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
    const screenshotDirectory = join(process.cwd(), 'output/h5p-speech-real-qa'); await mkdir(screenshotDirectory, { recursive: true });
    const screenshot = join(screenshotDirectory, `app-${pathEvidence.path}-${type}-completed.png`);
    await (isSet ? frame.locator('.solution-screen') : active()).scrollIntoViewIfNeeded();
    await page.screenshot({ path: screenshot }); pathEvidence.screenshot = screenshot;
    await testInfo.attach(`actual-${pathEvidence.path}-${type}-score`, { path: screenshot, contentType: 'image/png' });
  };
  try { await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, playSourceAnswers: play, assertPreviewPolicy }); }
  finally { await testInfo.attach(`real-asr-${type}-evidence`, { body: Buffer.from(JSON.stringify({ syntheticAudioOnly: true, realNativeRecognition: true, physicalMicrophoneRecorded: false, browser: await page.context().browser()?.version(), evidence }, null, 2)), contentType: 'application/json' }); }
});
