import { expect, test } from '@jest/globals';
import { ownedMediaFileByteLimit, ownedMediaTotalByteLimit } from '../../services/ownedMediaSizeLimits.js';

const MiB = 1024 * 1024;
test.each(['H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10',
  'H5P.ImageJuxtaposition 1.4', 'H5P.ImagePair 1.4', 'H5P.ImageHotspotQuestion 1.8',
  'H5P.MultiMediaChoice 0.3', 'H5P.Dictation 1.3', 'H5P.ImageSequencing 1.1',
  'H5P.ImageMultipleHotspotQuestion 1.0', 'H5P.ThreeImage 0.6', undefined])('%s keeps its earlier file and total limits', library => {
  for (const kind of ['image', 'audio', 'video', 'text-track', undefined])
    expect(ownedMediaFileByteLimit(library, kind)).toBe(10 * MiB);
  expect(ownedMediaTotalByteLimit(library)).toBe(45 * MiB);
});
test('only exact native tour video permits50MiB; image/audio/text-track keep10MiB and total is100MiB', () => {
  expect(ownedMediaFileByteLimit('H5P.ThreeImage 0.5', 'video')).toBe(50 * MiB);
  for (const kind of ['image', 'audio', 'text-track', undefined])
    expect(ownedMediaFileByteLimit('H5P.ThreeImage 0.5', kind)).toBe(10 * MiB);
  expect(ownedMediaTotalByteLimit('H5P.ThreeImage 0.5')).toBe(100 * MiB);
});
