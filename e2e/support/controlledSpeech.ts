import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';

// This replaces only the Web Speech transport. The installed H5P/annyang
// recognition callbacks, answer matching, UI, scoring and xAPI stay real.
// It does not exercise a microphone or establish recognition accuracy.
export async function installControlledSpeech(page: Page, supported = true) {
  await page.addInitScript(({ supported }) => {
    const state = { instances: [] as any[], events: [] as any[], deferEnds: false, pendingEnds: [] as Array<() => void> };
    const finish = (instance: any) => {
      if (!instance.running) return;
      instance.running = false;
      const dispatchEnd = () => instance.onend?.({ type: 'end' });
      if (state.deferEnds) state.pendingEnds.push(dispatchEnd);
      else queueMicrotask(dispatchEnd);
    };
    class ControlledSpeechRecognition {
      running = false;
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart?: (event: any) => void;
      onend?: (event: any) => void;
      onresult?: (event: any) => void;
      onerror?: (event: any) => void;
      constructor() { state.instances.push(this); }
      start() {
        if (this.running) throw new DOMException('Already listening', 'InvalidStateError');
        this.running = true;
        state.events.push({ type: 'start', lang: this.lang, maxAlternatives: this.maxAlternatives });
        queueMicrotask(() => this.onstart?.({ type: 'start' }));
      }
      abort() { state.events.push({ type: 'abort' }); finish(this); }
      stop() { state.events.push({ type: 'stop' }); finish(this); }
    }
    const active = () => {
      const instance = state.instances.findLast(instance => instance.running);
      if (!instance) throw new Error('Controlled speech is not listening.');
      return instance;
    };
    Object.assign(window, { __createSpeechQA: {
      state,
      deferEnds() { state.deferEnds = true; },
      flushEnds() {
        state.deferEnds = false;
        state.pendingEnds.splice(0).forEach(dispatch => dispatch());
      },
      result(transcripts: string[]) {
        const instance = active();
        const alternatives = Object.assign(transcripts.map((transcript, index) => ({ transcript, confidence: 1 - index / 10 })), { isFinal: true });
        state.events.push({ type: 'result', transcripts });
        instance.onresult?.({ resultIndex: 0, results: [alternatives] });
      },
      error(code: string) {
        const instance = active();
        state.events.push({ type: 'error', code });
        instance.onerror?.({ error: code, message: `Controlled ${code}` });
        finish(instance);
      },
      end() { finish(active()); }
    } });
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition', 'mozSpeechRecognition', 'msSpeechRecognition', 'oSpeechRecognition']) {
      Object.defineProperty(window, name, { configurable: true, writable: true, value: supported ? ControlledSpeechRecognition : undefined });
    }
  }, { supported });
}

export async function speechResult(frame: FrameLocator, transcripts: string[]) {
  await frame.locator('body').evaluate((_body, transcripts) => (window as any).__createSpeechQA.result(transcripts), transcripts);
}
export async function speechError(frame: FrameLocator, code: string) {
  await frame.locator('body').evaluate((_body, code) => (window as any).__createSpeechQA.error(code), code);
}
export async function speechEvents(frame: FrameLocator) {
  return frame.locator('body').evaluate(() => (window as any).__createSpeechQA.state.events as Array<{ type: string; lang?: string; maxAlternatives?: number; code?: string }>);
}
export async function assertMicrophoneFrame(frameElement: Locator, frame: FrameLocator, runtime: 'generated' | 'studio' = 'generated') {
  await expect(frameElement).toHaveAttribute('allow', /microphone\s+\*/);
  const sandbox = await frameElement.getAttribute('sandbox');
  const policy = await frame.locator('body').evaluate(() => {
    const documentWithPolicy = document as any;
    const policy = documentWithPolicy.permissionsPolicy || documentWithPolicy.featurePolicy;
    return { supported: !!policy, microphone: policy?.allowsFeature('microphone'), origin: window.origin };
  });
  if (runtime === 'generated') {
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-same-origin');
    expect(policy.origin).toBe('null');
  } else {
    // The existing authenticated Lumi Studio preview is an ordinary iframe.
    // Generated Review/Mixed players have a separate opaque-sandbox contract.
    expect(sandbox).toBeNull();
    expect(policy.origin).toMatch(/^https?:\/\//);
  }
  expect(policy).toMatchObject({ supported: true, microphone: true });
}
