import { expect, type FrameLocator } from '@playwright/test';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

export type RealSpeechClip = { file: string; spokenText: string };

// Observe the real annyang/browser recognizer. Never replace its constructor,
// prototype, start method, result callback or result events. Chrome's actual
// audio-input implementation reads locally synthesized WAVs as a fake device.
export async function installRealSpeechInput(frame: FrameLocator) {
  await frame.locator('body').evaluate(() => {
    const runtime = window as any;
    if (runtime.__createSpeechQA) throw new Error('A simulated recognizer is installed.');
    const constructor = runtime.SpeechRecognition || runtime.webkitSpeechRecognition;
    if (!constructor || !Function.prototype.toString.call(constructor).includes('[native code]')
      || !Function.prototype.toString.call(constructor.prototype.start).includes('[native code]')) {
      throw new Error('The installed H5P recognizer must be the native browser implementation.');
    }
    const prototypeStart = constructor.prototype.start;
    const observed = new WeakSet();
    const state: any = { events: [], active: false, sequence: 0 };
    const event = (kind: string, detail: any = {}) => state.events.push({ kind, ms: performance.now(), sequence: state.sequence, ...detail });
    const observe = () => {
      const recognizer = runtime.annyang?.getSpeechRecognizer();
      if (!recognizer || observed.has(recognizer)) return;
      if (!(recognizer instanceof constructor) || recognizer.start !== prototypeStart) throw new Error('Native recognition.start was replaced.');
      observed.add(recognizer);
      recognizer.addEventListener('start', (value: Event) => {
        if (recognizer.start !== prototypeStart) throw new Error('Native recognition.start was replaced.');
        state.sequence += 1; state.active = true;
        event('start', { trusted: value.isTrusted, language: recognizer.lang, continuous: recognizer.continuous, maxAlternatives: recognizer.maxAlternatives, nativeStartUnchanged: true });
      });
      for (const kind of ['soundstart', 'speechstart', 'speechend', 'soundend', 'audioend']) {
        recognizer.addEventListener(kind, (value: Event) => event(kind, { trusted: value.isTrusted }));
      }
      recognizer.addEventListener('audiostart', (value: Event) => {
        event('audiostart', { trusted: value.isTrusted });
      });
      recognizer.addEventListener('result', (value: any) => event('result', {
        trusted: value.isTrusted,
        results: Array.from(value.results).map((result: any) => ({ final: result.isFinal,
          alternatives: Array.from(result).map((alternative: any) => ({ transcript: alternative.transcript, confidence: alternative.confidence })) }))
      }));
      recognizer.addEventListener('error', (value: any) => event('error', { trusted: value.isTrusted, error: value.error }));
      recognizer.addEventListener('end', (value: Event) => { event('end', { trusted: value.isTrusted }); state.active = false; });
    };
    // H5P lazily creates its recognizer in the real synchronous button handler.
    // Observe immediately afterward, before asynchronous browser speech events.
    observe();
    for (const kind of ['mousedown', 'click']) document.addEventListener(kind, () => queueMicrotask(observe), true);
    runtime.__createRealSpeechInput = {
      events: state.events,
      prepare() {
        if (state.active) throw new Error('The previous real recognition session has not ended.');
        if (constructor.prototype.start !== prototypeStart) throw new Error('Native recognition.start was replaced.');
      },
      isActive() { return state.active; }
    };
  });
}

export async function prepareRealSpeechClip(frame: FrameLocator, clip: RealSpeechClip, activeFile: string) {
  const bytes = await readFile(clip.file);
  expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
  expect(bytes.subarray(0, 4).toString()).toBe('RIFF'); expect(bytes.subarray(8, 12).toString()).toBe('WAVE');
  // Fixtures use the simple PCM header,16kHz mono PCM16. Chromium reopens its
  // fake stream on each session (independently probed6/6 times).
  expect(bytes.subarray(12, 16).toString()).toBe('fmt '); expect(bytes.readUInt16LE(20)).toBe(1);
  expect(bytes.readUInt16LE(22)).toBe(1); expect(bytes.readUInt32LE(24)).toBe(16000); expect(bytes.readUInt16LE(34)).toBe(16);
  expect(bytes.subarray(36, 40).toString()).toBe('data');
  const duration = bytes.readUInt32LE(40) / 32000;
  await expect.poll(() => frame.locator('body').evaluate(() => !(window as any).__createRealSpeechInput.isActive()), { timeout: 10000 }).toBe(true);
  const temporary = join(dirname(activeFile), `.next-${randomUUID()}.wav`);
  await writeFile(temporary, bytes, { flag: 'wx' }); await rename(temporary, activeFile);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expect(createHash('sha256').update(await readFile(activeFile)).digest('hex')).toBe(sha256);
  await frame.locator('body').evaluate(() => (window as any).__createRealSpeechInput.prepare());
  return { file: clip.file, activeFile, spokenText: clip.spokenText, sha256, duration, sampleRate: 16000, channels: 1 };
}

export async function realSpeechEvents(frame: FrameLocator) {
  return frame.locator('body').evaluate(() => (window as any).__createRealSpeechInput.events as Array<{
    kind: string; sequence: number; ms: number; trusted?: boolean; error?: string; language?: string; continuous?: boolean; nativeStartUnchanged?: boolean;
    results?: Array<{ final: boolean; alternatives: Array<{ transcript: string; confidence: number }> }>;
  }>);
}
