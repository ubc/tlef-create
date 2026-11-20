import vm from 'node:vm';
import { expect, jest, test } from '@jest/globals';
import { installSummaryRetrySupport, summaryRetrySupportScript } from '../../services/h5pSummarySupport.js';

function setup({ library = 'H5P.Summary 1.10', attached = true } = {}) {
  const buttonEvents = {}, children = [];
  const radio = { focus: jest.fn() };
  const element = { children, appendChild: child => children.push(child), querySelector: selector => selector.includes('radiogroup') ? radio : children.find(child => child.className === 'create-h5p-summary-retry') };
  const instance = { score: 1, attach: jest.fn(), resetTask: jest.fn(function() { this.score = 0; children.length = 0; }), trigger: jest.fn() };
  const nativeFactory = jest.fn(() => instance);
  const runtime = { newRunnable: nativeFactory };
  const document = { createElement: () => ({ style: {}, addEventListener: (event, callback) => { buttonEvents[event] = callback; } }) };
  const context = { window: { H5P: runtime }, document };
  vm.runInNewContext(`(${installSummaryRetrySupport.toString()})();`, context);
  const runnable = { library }, target = attached ? [element] : undefined;
  const result = runtime.newRunnable(runnable, 'content', target, false);
  return { context, runtime, nativeFactory, runnable, target, instance, result, element, children, buttonEvents, radio };
}
test('Standalone Retry invokes native reset without emitting fabricated score and restores keyboard focus', () => {
  const state = setup();
  expect(state.result).toBe(state.instance);
  expect(state.nativeFactory).toHaveBeenCalledWith(state.runnable, 'content', state.target, false);
  expect(state.nativeFactory.mock.contexts[0]).toBe(state.runtime);
  expect(state.children.map(button => button.textContent)).toEqual(['Retry summary']);
  state.buttonEvents.click();
  expect(state.instance.resetTask).toEqual(expect.any(Function));
  expect(state.instance.score).toBe(0);
  expect(state.children).toHaveLength(1);
  expect(state.instance.trigger).toHaveBeenCalledWith('resize');
  expect(state.instance.trigger).not.toHaveBeenCalledWith('xAPI');
  expect(state.radio.focus).toHaveBeenCalledTimes(1);
});
test('nested Summary receives one Retry when its public attach runs later and retains it after host reset', () => {
  const state = setup({ attached: false });
  expect(state.children).toHaveLength(0);
  state.instance.attach([state.element]); state.instance.attach([state.element]);
  expect(state.children).toHaveLength(1);
  state.instance.resetTask();
  expect(state.children).toHaveLength(1);
});
test.each(['H5P.Accordion 1.0', 'H5P.MultiChoice 1.16', 'H5P.Summary 1.9'])('public factory preserves unrelated %s without controls or method changes', library => {
  const state = setup({ library });
  expect(state.children).toHaveLength(0);
  expect(jest.isMockFunction(state.instance.resetTask)).toBe(true);
  expect(jest.isMockFunction(state.instance.attach)).toBe(true);
});
test('installation is idempotent and leaves native class constructors untouched', () => {
  const state = setup();
  const factory = state.runtime.newRunnable;
  vm.runInNewContext(`(${installSummaryRetrySupport.toString()})();`, state.context);
  expect(state.runtime.newRunnable).toBe(factory);
  expect(state.children).toHaveLength(1);
  expect(summaryRetrySupportScript()).toContain('installSummaryRetrySupport');
});
