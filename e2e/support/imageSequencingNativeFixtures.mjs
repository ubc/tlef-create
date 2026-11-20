// Offline real-media fixture only; the application fixture is separately owned.
import { createHash } from 'node:crypto';
import { decodeHTML } from 'entities';
import { imageSequencingOwnedFixture as sourceFixture } from '../../routes/create/__tests__/fixtures/imageSequencingOwnedFixture.js';

export const imageSequencingSha = bytes => createHash('sha256').update(bytes).digest('hex');
export const imageSequencingCaptionText = value => decodeHTML(value);
function tone() {
  const rate = 16000, frames = rate * 3.2, bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVE', 8);
  bytes.write('fmt ', 12); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) bytes.writeInt16LE(Math.round(4800 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + i * 2);
  return bytes;
}
export function imageSequencingNativeFixture({ audio = 'absent', imageCount = 3, retry = true, resume = true, solution = true } = {}) {
  const fixture = sourceFixture({ audio: false, imageCount, retry, resume, solution });
  if (audio === 'empty') fixture.source.parameters.sequenceImages[0].audio = [];
  else if (audio === 'real') {
    const filename = 'audios/teacher-sequence-tone.wav', bytes = tone();
    fixture.files.set(filename, bytes);
    fixture.source.parameters.sequenceImages[0].audio = [{ path: filename, mime: 'audio/wav', copyright: {
      title: 'Synthetic teacher 440Hz tone', author: 'Synthetic QA teacher', license: 'CC BY', version: '4.0'
    } }];
  }
  const media = [...fixture.files].map(([filename, bytes]) => ({ filename, bytes: bytes.length, sha256: imageSequencingSha(bytes),
    kind: filename.endsWith('.wav') ? 'audio' : 'image' }));
  return { library: fixture.source.library, patch: 0, params: fixture.source.parameters, metadata: fixture.source.metadata,
    files: fixture.files, media, audioMode: audio,
    cards: fixture.source.parameters.sequenceImages.map((card, index) => ({ sourceIndex: index,
      nativeDescription: card.imageDescription, captionText: imageSequencingCaptionText(card.imageDescription),
      imagePath: card.image.path, imageSHA: imageSequencingSha(fixture.files.get(card.image.path)),
      width: card.image.width, height: card.image.height })),
    qualification: 'Teacher-defined geometric PNG source order and local3.2s PCM16 440Hz tone; no visual-key certification, speech/ASR, microphone or human-listening claim.' };
}
