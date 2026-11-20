import { expect, jest, test } from '@jest/globals';
import { describeModelFailure, isTransientModelError, withTransientModelRetry } from '../../services/authoring/authoringModelRetry.js';

const error = (message, fields = {}) => Object.assign(new Error(message), fields);

test.each([
  [error('Bad gateway', { status: 502 }), true],
  [error('fetch failed', { cause: { code: 'ECONNRESET' } }), true],
  [error('x', { name: 'APIConnectionTimeoutError' }), true],
  [error('Model m completed without returning output text'), true],
  [error('Unauthorized', { status: 401 }), false],
  [error('limit', { code: 'MODEL_SERVICE_LIMIT_REACHED', status: 429 }), false],
  [error('cut', { code: 'OPENAI_MAX_OUTPUT_TOKENS' }), false],
  [error('aborted', { name: 'AbortError' }), false]
])('classifies transient model failures: %s', (value, expected) => {
  expect(isTransientModelError(value)).toBe(expected);
});

test('describes failures without echoing provider messages', () => {
  expect(describeModelFailure(error('secret sk-123 in body', { status: 503 }))).toBe('The model service returned HTTP 503.');
  expect(describeModelFailure(error('fetch failed', { cause: { code: 'ECONNREFUSED' } }))).toContain('could not reach the model service (ECONNREFUSED)');
  expect(describeModelFailure(error('cut', { code: 'OPENAI_MAX_OUTPUT_TOKENS' }))).toContain('output budget');
  expect(describeModelFailure(error('something odd'))).toBe('');
});

test('retries a bounded number of times and rechecks the guard between attempts', async () => {
  const guard = jest.fn(async () => {});
  const call = jest.fn().mockRejectedValue(error('Bad gateway', { status: 502 }));
  await expect(withTransientModelRetry(call, { guard, delaysMs: [0, 0] })).rejects.toMatchObject({ status: 502 });
  expect(call).toHaveBeenCalledTimes(3);
  expect(guard).toHaveBeenCalledTimes(2);
  const stopped = jest.fn(async () => { throw error('stopped', { code: 'STOPPED' }); });
  const once = jest.fn().mockRejectedValue(error('Bad gateway', { status: 502 }));
  await expect(withTransientModelRetry(once, { guard: stopped, delaysMs: [0, 0] })).rejects.toMatchObject({ code: 'STOPPED' });
  expect(once).toHaveBeenCalledTimes(1);
});
