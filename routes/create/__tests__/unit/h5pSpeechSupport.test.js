import vm from 'node:vm';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { installSpeechRecognitionRecovery, isSpeechH5PLibrary, speechRecognitionSupportScript } from '../../services/h5pSpeechSupport.js';

let callbacks, windowEvents, documentEvents, notices, root, child, context, abort, timer;
beforeEach(() => {
  callbacks = {}; windowEvents = {}; documentEvents = {}; notices = {};
  root = { score: 0, stop: jest.fn() }; child = { score: 1, stop: jest.fn() };
  abort = jest.fn(() => callbacks.end?.());
  const document = { hidden: false, getElementById: id => notices[id],
    createElement: () => ({ setAttribute: jest.fn(), style: {}, dataset: {} }),
    body: { appendChild: element => { notices[element.id] = element; } },
    addEventListener: (event, callback) => { documentEvents[event] = callback; } };
  const window = { annyang: { abort, addCallback: (event, callback) => { callbacks[event] = callback; } },
    H5P: { instances: [root, { questionInstances: [child] }] },
    setTimeout: (callback, delay) => { if (delay === 30000) timer = callback; else callback(); return delay; },
    addEventListener: (event, callback) => { windowEvents[event] = callback; } };
  context = { window, document, H5P: window.H5P, clearTimeout: jest.fn() };
  vm.runInNewContext(`(${installSpeechRecognitionRecovery.toString()})();`, context);
});

test.each(['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'no-speech', 'language-not-supported'])('%s stops native listening without grading and preserves the specific recovery message', reason => {
  callbacks.start(); callbacks.error({ error: reason }); callbacks.end();
  expect(root.stop).toHaveBeenCalledTimes(1); expect(child.stop).toHaveBeenCalledTimes(1);
  expect(root.score).toBe(0); expect(child.score).toBe(1);
  expect(notices['create-h5p-speech-status']).toMatchObject({ hidden: false, dataset: { speechError: reason } });
  expect(notices['create-h5p-speech-status'].textContent).toContain(reason === 'network' ? 'connection' : reason === 'not-allowed' ? 'denied' : reason === 'audio-capture' ? 'No microphone' : reason === 'no-speech' ? 'No speech' : 'unavailable');
});

test('a successful result is left to native grading and its end does not turn into a microphone error', () => {
  callbacks.start(); callbacks.result(['SOURCE ANSWER']); root.score = 1; callbacks.end();
  expect(root.stop).not.toHaveBeenCalled(); expect(abort).not.toHaveBeenCalled();
  expect(root.score).toBe(1); expect(notices['create-h5p-speech-status']).toBeUndefined();
});

test('a new listening session clears the failure and accepts a later genuine native result', () => {
  callbacks.error({ error: 'not-allowed' }); callbacks.start();
  expect(notices['create-h5p-speech-status'].hidden).toBe(true);
  callbacks.result(['answer']); callbacks.end();
  expect(root.stop).toHaveBeenCalledTimes(1);
});

test('empty endings and recognition timeouts recover instead of restarting indefinitely', () => {
  callbacks.start(); callbacks.end();
  expect(abort).toHaveBeenCalledTimes(1);
  callbacks.start(); timer();
  expect(abort).toHaveBeenCalledTimes(2);
  expect(notices['create-h5p-speech-status'].dataset.speechError).toBe('timeout');
});

test('intentional native stop and Set navigation do not report a false recognition failure', () => {
  callbacks.start(); context.window.annyang.abort(); callbacks.end();
  expect(notices['create-h5p-speech-status']).toBeUndefined();
  expect(root.score).toBe(0); expect(child.score).toBe(1);
});

test('leaving the player or hiding the page stops active capture without altering scores', () => {
  callbacks.start(); context.document.hidden = true; documentEvents.visibilitychange();
  expect(notices['create-h5p-speech-status']).toBeUndefined();
  windowEvents.pagehide();
  expect(root.score).toBe(0); expect(child.score).toBe(1);
});

test('a restored browser page can recover later microphone errors after capture was stopped on pagehide', () => {
  callbacks.start(); windowEvents.pagehide(); windowEvents.pageshow();
  callbacks.start(); callbacks.error({ error: 'network' });
  expect(notices['create-h5p-speech-status'].dataset.speechError).toBe('network');
  expect(root.score).toBe(0); expect(child.score).toBe(1);
});

test.each(['pagehide', 'visibilitychange'])('a delayed intentional abort end after %s and restoration stays silent until the next recognition start', event => {
  abort.mockImplementation(() => {});
  callbacks.start();
  if (event === 'pagehide') windowEvents.pagehide();
  else { context.document.hidden = true; documentEvents.visibilitychange(); }
  windowEvents.pageshow(); callbacks.end();
  expect(notices['create-h5p-speech-status']).toBeUndefined();
  callbacks.start(); callbacks.end();
  expect(notices['create-h5p-speech-status'].dataset.speechError).toBe('no-speech');
  expect(root.score).toBe(0); expect(child.score).toBe(1);
});

test('support installs once and is emitted only for the two exact speech libraries', () => {
  const callbackCount = Object.keys(callbacks).length;
  vm.runInNewContext(`(${installSpeechRecognitionRecovery.toString()})();`, context);
  expect(Object.keys(callbacks)).toHaveLength(callbackCount);
  for (const library of ['H5P.SpeakTheWords 1.5', 'H5P.SpeakTheWordsSet 1.3', 'H5P.SpeakTheWords']) expect(isSpeechH5PLibrary(library)).toBe(true);
  for (const library of ['H5P.Column 1.18', 'H5P.SpeakTheWordsBad 1.5', 'unknown']) expect(speechRecognitionSupportScript(library)).toBe('');
});
