import { afterEach, describe, expect, jest, test } from '@jest/globals';
import sse from '../../services/sseService.js';

const session = 'synthetic-audio-delivery-privacy';
afterEach(() => { sse.removeClient(session); jest.restoreAllMocks(); });
describe('failed SSE delivery does not log private course or narration data', () => {
  test.each(['text-chunk', 'question-complete'])('%s drops the failed connection without logging its body or exception text', eventType => {
    const marker = 'PRIVATE_AUDIO_NARRATION_BODY_9182';
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    sse.clients.set(session, { write: () => { throw new Error('Disconnected while sending ' + marker); } });
    const sent = eventType === 'text-chunk'
      ? sse.streamTextChunk(session, 'question-1', marker)
      : sse.notifyQuestionComplete(session, 'question-1', { content: { narrationText: marker } });
    expect(sent).toBe(false); expect(sse.clients.has(session)).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.any(String), { eventType, reason: 'delivery-failed' });
    expect(JSON.stringify([...log.mock.calls, ...warn.mock.calls, ...error.mock.calls])).not.toContain(marker);
  });
  test('successful delivery retains the exact requested narration without logging it', () => {
    const marker = 'PRIVATE_AUDIO_NARRATION_BODY_9182';
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const write = jest.fn(); sse.clients.set(session, { write });
    expect(sse.streamTextChunk(session, 'question-1', marker)).toBe(true);
    expect(write.mock.calls[0][0]).toContain(marker);
    expect(JSON.stringify([...log.mock.calls, ...error.mock.calls])).not.toContain(marker);
  });
});
