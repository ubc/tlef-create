// Actual Chrome ASR against the four reviewed synthetic provider outputs.
// The browser reads synthesized WAVs as its fake hardware input. Recognition
// constructors, start methods, results, H5P scoring and retries are unchanged.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import AdmZip from 'adm-zip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'output/h5p-speech-real-qa');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'create-speech-player-'));
const activeWav = path.join(temporary, 'active.wav');
const run = promisify(execFile);
const clips = new Map();
const results = [];
let browser;
let page;
const selected = process.argv.find(argument => argument.startsWith('--only='))?.slice(7);
const playerNames = ['normal-speak-the-words', 'normal-speak-the-words-set', 'native-speak-the-words', 'native-speak-the-words-set'];
if (selected && !playerNames.includes(selected)) throw Error('KNOWN_SYNTHETIC_PLAYER_REQUIRED');

async function clip(word) {
  if (clips.has(word)) return clips.get(word);
  const originalPath = path.join(temporary, `clip-${clips.size}.wav`);
  await run('/usr/bin/say', ['-v', 'Samantha', '-r', '140', '--file-format=WAVE', '--data-format=LEI16@16000', '-o', originalPath, word]);
  const original = await fs.readFile(originalPath);
  let offset = 12, format, data;
  while (offset + 8 <= original.length) {
    const length = original.readUInt32LE(offset + 4), name = original.toString('ascii', offset, offset + 4);
    if (name === 'fmt ') format = original.subarray(offset + 8, offset + 8 + length);
    if (name === 'data') data = original.subarray(offset + 8, offset + 8 + length);
    offset += 8 + length + length % 2;
  }
  if (!format || !data || format.readUInt16LE(0) !== 1 || format.readUInt16LE(2) !== 1 || format.readUInt32LE(4) !== 16000 || format.readUInt16LE(14) !== 16) throw Error('SYNTHETIC_PCM_REQUIRED');
  const payload = Buffer.concat([Buffer.alloc(48000), data, Buffer.alloc(96000)]);
  const padded = Buffer.alloc(44 + payload.length);
  padded.write('RIFF'); padded.writeUInt32LE(padded.length - 8, 4); padded.write('WAVEfmt ', 8); padded.writeUInt32LE(16, 16);
  format.copy(padded, 20, 0, 16); padded.write('data', 36); padded.writeUInt32LE(payload.length, 40); payload.copy(padded, 44);
  clips.set(word, padded); return padded;
}

try {
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(activeWav, await clip('ready'));
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    ignoreDefaultArgs: ['--disable-background-networking', '--disable-component-update'],
    args: ['--disable-audio-input', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${activeWav}%noloop`] });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.name));
  await page.goto('http://127.0.0.1:8063/', { waitUntil: 'networkidle' });
  for (const scope of ['normal', 'native']) {
    for (const type of ['speak-the-words', 'speak-the-words-set']) {
      const name = `${scope}-${type}`;
      if (selected && name !== selected) continue;
      const isSet = type.endsWith('-set');
      const archive = new AdmZip(await fs.readFile(path.join(root, `output/h5p-ai-batch3/packages/${name}.h5p`)));
      const parameters = JSON.parse(archive.readAsText('content/content.json'));
      const tasks = isSet ? parameters.questions.map(item => item.params) : [parameters];
      const frame = page.frames().find(candidate => new URL(candidate.url()).pathname === '/' + name);
      if (!frame) throw Error('REVIEWED_PLAYER_MISSING');
      await frame.waitForFunction(() => window.H5P?.instances?.length === 1);
      const capability = await frame.evaluate(() => {
        window.__realSpeechEvents = [];
        window.__realSpeechXapi = [];
        window.__realSpeechClicks = [];
        const observe = () => {
          const recognizer = annyang.getSpeechRecognizer();
          if (!recognizer || window.__observedRealRecognizer === recognizer) return;
          window.__observedRealRecognizer = recognizer;
          if (Object.hasOwn(recognizer, 'start') || !/\[native code\]/.test(recognizer.start.toString())) throw Error('UNCHANGED_NATIVE_START_REQUIRED');
          for (const kind of ['start', 'end', 'error', 'result']) recognizer.addEventListener(kind, event => {
            const record = { kind, trusted: event.isTrusted };
            if (kind === 'error') record.error = event.error;
            if (kind === 'result') record.results = Array.from(event.results).map(result => ({ final: result.isFinal, alternatives: Array.from(result).map(item => item.transcript) }));
            window.__realSpeechEvents.push(record);
          });
        };
        // The native engine initializes lazily inside its click handler. Add
        // observers after that handler, before asynchronous browser events.
        document.addEventListener('click', event => {
          const control = event.target.closest('button,a');
          window.__realSpeechClicks.push({ label: control?.getAttribute('aria-label'), text: control?.textContent, className: control?.className });
          queueMicrotask(observe);
        }, true);
        observe();
        H5P.externalDispatcher.on('xAPI', event => window.__realSpeechXapi.push(event.data.statement));
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        return { origin: globalThis.origin, microphonePolicy: (document.permissionsPolicy || document.featurePolicy).allowsFeature('microphone'),
          root: H5P.instances[0].libraryInfo.machineName,
          constructorNative: /\[native code\]/.test(Recognition.toString()),
          startNative: /\[native code\]/.test(Recognition.prototype.start.toString()), startPrototypeOwnProperty: Object.hasOwn(Recognition.prototype, 'start') };
      });
      expect(capability.microphonePolicy).toBe(true); expect(capability.constructorNative).toBe(true); expect(capability.startNative).toBe(true);
      expect(capability.origin).toBe(scope === 'normal' ? 'null' : 'http://127.0.0.1:8063');
      const record = { scope, type, capability, attempts: [], passed: false };
      results.push(record);
      const active = () => isSet ? frame.locator('.h5p-speak-the-words-set .question:not(.hidden)') : frame.locator('#h5p-native-preview');
      const scores = () => frame.evaluate(isSet => isSet ? H5P.instances[0].questionInstances.map(child => child.getScore()) : [H5P.instances[0].getScore()], isSet);
      async function speak(word) {
        const pending = activeWav + '.next'; await fs.writeFile(pending, await clip(word)); await fs.rename(pending, activeWav);
        const before = await frame.evaluate(() => window.__realSpeechEvents.length);
        await active().getByRole('button', { name: /Push to speak$/ }).click();
        await expect.poll(async () => frame.evaluate(before => window.__realSpeechEvents.slice(before).filter(event => event.kind === 'result').flatMap(event => event.results).filter(result => result.final).length, before), { timeout: 25000 }).toBeGreaterThan(0);
        await expect.poll(async () => frame.evaluate(before => window.__realSpeechEvents.slice(before).some(event => event.kind === 'end'), before), { timeout: 5000 }).toBe(true);
        const final = await frame.evaluate(before => window.__realSpeechEvents.slice(before).filter(event => event.kind === 'result').flatMap(event => event.results).filter(result => result.final).flatMap(result => result.alternatives), before);
        expect(await frame.evaluate(before => window.__realSpeechEvents.slice(before).filter(event => event.kind === 'result').every(event => event.trusted), before)).toBe(true);
        expect(final.some(value => value.replace(/\./g, '').trim().toLowerCase() === word.toLowerCase())).toBe(true);
        const scored = await scores(); record.attempts.push({ spoken: word, final, scores: scored });
        console.log(JSON.stringify({ player: name, spoken: word, final, scores: scored }));
      }
      await speak('banana'); expect(await scores()).toEqual(tasks.map(() => 0));
      await expect(active().getByRole('button', { name: /^Retry the task|Retry$/ })).toBeVisible();
      await active().getByRole('button', { name: /^Retry the task|Retry$/ }).click();
      for (let index = 0; index < tasks.length; index++) {
        await speak(tasks[index].acceptedAnswers[0]);
        expect((await scores())[index]).toBe(1);
        if (index < tasks.length - 1) {
          await active().getByRole('link', { name: 'Next question' }).click();
          await expect(active()).toContainText(tasks[index + 1].question);
        }
      }
      if (isSet) {
        await frame.getByRole('button', { name: /Finish$/ }).click();
        await expect.poll(() => frame.evaluate(() => window.__realSpeechXapi.filter(statement => /completed$/.test(statement.verb.id)).map(statement => statement.result.score))).toEqual([expect.objectContaining({ raw: tasks.length, max: tasks.length })]);
        await frame.getByRole('button', { name: /Retry$/ }).click();
        expect(await scores()).toEqual(tasks.map(() => 0));
        for (let index = 0; index < tasks.length; index++) {
          await speak(tasks[index].acceptedAnswers[0]); expect((await scores())[index]).toBe(1);
          if (index < tasks.length - 1) {
            await active().getByRole('link', { name: 'Next question' }).click();
            await expect(active()).toContainText(tasks[index + 1].question);
          }
        }
        await frame.getByRole('button', { name: /Finish$/ }).click();
        await expect.poll(() => frame.evaluate(() => window.__realSpeechXapi.filter(statement => /completed$/.test(statement.verb.id)).length)).toBe(2);
      }
      record.finalScores = await scores(); record.passed = true;
      await page.locator(`iframe[title="${name}"]`).scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, name + '-real-score.png') });
    }
  }
  expect(pageErrors).toEqual([]);
  await fs.writeFile(path.join(output, selected ? `reviewed-player-real-asr-${selected}.json` : 'reviewed-player-real-asr.json'), JSON.stringify({ success: results.length === (selected ? 1 : 4) && results.every(item => item.passed),
    browser: browser.version(), actualRecognition: true, defaultMicrophoneStart: true, physicalMicrophoneRecorded: false, input: 'synthetic WAV via forced fake Chrome audio input',
    source: 'four already-reviewed configured-provider material/RAG outputs', recognitionMocked: false, pageErrors, results }, null, 2));
} catch (error) {
  const snapshot = page ? await Promise.all(page.frames().slice(1).map(async frame => ({ player: new URL(frame.url()).pathname,
    text: await frame.locator('body').innerText(), clicks: await frame.evaluate(() => window.__realSpeechClicks), scores: await frame.evaluate(() => window.H5P?.instances?.map(instance => ({ root: instance.libraryInfo?.machineName, score: instance.getScore?.(), children: instance.questionInstances?.map(child => ({ score: child.getScore(), engineState: child.engine?.state })) }))) }))) : [];
  await page?.screenshot({ path: path.join(output, 'reviewed-player-failure.png') });
  await fs.writeFile(path.join(output, 'reviewed-player-real-asr-failed.json'), JSON.stringify({ success: false, failure: error.message, results, snapshot }, null, 2));
  throw error;
} finally { await browser?.close(); await fs.rm(temporary, { recursive: true, force: true }); }
