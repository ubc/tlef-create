import { describe, expect, test } from '@jest/globals';
import { detectOwnedMediaFileType } from '../../services/ownedMediaFileTypes.js';
import { syntheticOwnedMp4, syntheticOwnedWebm, syntheticOwnedVTT } from '../fixtures/ownedMediaVideoFixture.js';
import { syntheticMemoryPng } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';

describe('owned immutable local file containers', () => {
  const png = syntheticMemoryPng('alpha', 0);
  const wav = [...audioDictationOwnedFixture().files.values()][0];
  test.each([
    ['image', png, 'image/png'], ['audio', wav, 'audio/wav'],
    ['video', syntheticOwnedMp4(), 'video/mp4'], ['video', syntheticOwnedWebm(), 'video/webm'],
    ['text-track', syntheticOwnedVTT(), 'text/vtt']
  ])('recognizes actual %s bytes with the corresponding kind', async (kind, bytes, mime) => {
    await expect(detectOwnedMediaFileType(bytes, kind)).resolves.toBe(mime);
  });
  test.each([
    ['image', syntheticOwnedMp4()], ['audio', syntheticOwnedMp4()], ['video', png], ['video', wav],
    ['image', syntheticOwnedVTT()], ['text-track', png], ['text-track', syntheticOwnedMp4()],
    ['file', syntheticOwnedVTT()], ['__proto__', png], [undefined, png], ['video', Buffer.alloc(0)],
    ['video', new Uint8Array(syntheticOwnedMp4())], ['image', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['video', Buffer.from('<html><video src="https://example.test/external"></video></html>')],
    ['text-track', Buffer.from('<html>WEBVTT</html>')], ['text-track', Buffer.from('WEBVTTx\n\n')],
    ['text-track', Buffer.from('WEBVTT --> invalid header\n\n')], ['text-track', Buffer.from('WEBVTT\n\n\u0000')],
    ['text-track', Buffer.from([0x57, 0x45, 0x42, 0x56, 0x54, 0x54, 0x0a, 0xc3, 0x28])]
  ])('rejects mismatched, executable or malformed input for %s', async (kind, bytes) => {
    await expect(detectOwnedMediaFileType(bytes, kind)).rejects.toMatchObject({ code: 'H5P_MEDIA_FILE_TYPE', status: 422 });
  });
  test.each([
    'WEBVTT', '\uFEFFWEBVTT\r\n\r\n', 'WEBVTT teacher track\n\nNOTE keep teacher metadata\nComment\n',
    'WEBVTT\n\nSTYLE\n::cue { color: lime; }\n\n00:00.000 --> 00:01.500\n<v Teacher><b>Owned</b> cue.\n',
    'WEBVTT\n\nREGION\nid:teacher\nwidth:40%\n\ncue-id\n00:00.000 --> 00:01.500 region:teacher\n中文 & teacher caption.\n'
  ])('preserves valid UTF-8 WebVTT transport bytes without generating cue HTML: %s', async value => {
    const bytes = Buffer.from(value), before = Buffer.from(bytes);
    await expect(detectOwnedMediaFileType(bytes, 'text-track')).resolves.toBe('text/vtt');
    expect(bytes).toEqual(before);
  });
  test('binary MIME sniffing does not mutate source bytes', async () => {
    const bytes = syntheticOwnedMp4(), before = Buffer.from(bytes);
    await detectOwnedMediaFileType(bytes, 'video');
    expect(bytes).toEqual(before);
  });
});
