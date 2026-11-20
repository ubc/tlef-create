import { describe, expect, it } from 'vitest';
import { isOwnedMediaActivityType, isUngradedOwnedMediaActivityType, ownedMediaActivityTextError, ownedMediaItemCount, ownedMediaTemplatePlanError, ownedMediaTypeForLibrary } from './ownedMediaActivityTypes';

describe('owned media activity contracts', () => {
  it('requires a bound AR template and treats its scoring as source-native, never inferring ungraded from a null key', () => {
    expect(isOwnedMediaActivityType('ar-scavenger')).toBe(true);
    expect(isUngradedOwnedMediaActivityType('ar-scavenger')).toBe(false);
    expect(ownedMediaTypeForLibrary('H5P.ARScavenger')).toBe('ar-scavenger');
    expect(ownedMediaTypeForLibrary('H5P.ARScavenger 1.4')).toBe('ar-scavenger');
    for (const library of ['H5P.ARScavenger 1.3', 'H5P.ARScavenger 1.4.1', 'H5P.ARScavenger 2.0']) expect(ownedMediaTypeForLibrary(library)).toBeNull();
    expect(ownedMediaTemplatePlanError([{ type: 'ar-scavenger' }])).toContain('saved AR Scavenger media template');
    expect(ownedMediaActivityTextError('ar-scavenger', 'Read the retained marker activity.', '', 'a'.repeat(24))).toBeNull();
    expect(ownedMediaItemCount('ar-scavenger', { cardCount: 0, markerCount: 3, slotCount: 4, modelCount: 1 })).toBe('3 markers · 4 reading slots · 1 model · source-native scoring');
  });
  it('keeps the healthy Dictation minor distinct from legacy records and counts sentences and unique audio files', () => {
    expect(ownedMediaTypeForLibrary('H5P.Dictation 1.3')).toBe('audio-dictation');
    expect(ownedMediaTypeForLibrary('H5P.Dictation 1.4')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.Dictation 1.3.9')).toBeNull();
    expect(isOwnedMediaActivityType('dictation')).toBe(false);
    expect(isUngradedOwnedMediaActivityType('audio-dictation')).toBe(false);
    expect(ownedMediaItemCount('audio-dictation', { cardCount: 0, sentenceCount: 2, audioCount: 4 })).toBe('2 sentences · 4 audio files');
  });
  it('recognizes only the supported Multimedia Choice version and counts options separately from deduplicated images', () => {
    expect(ownedMediaTypeForLibrary('H5P.MultiMediaChoice')).toBe('multimedia-choice');
    expect(ownedMediaTypeForLibrary('H5P.MultiMediaChoice 0.3')).toBe('multimedia-choice');
    for (const library of ['H5P.MultiMediaChoice 0.2', 'H5P.MultiMediaChoice 0.3.44', 'H5P.Image 1.1']) expect(ownedMediaTypeForLibrary(library)).toBeNull();
    expect(isUngradedOwnedMediaActivityType('multimedia-choice')).toBe(false);
    expect(ownedMediaItemCount('multimedia-choice', { cardCount: 0, optionCount: 3, imageCount: 3 })).toBe('3 image options · 3 image files');
  });
  it('distinguishes scored Find the Hotspot from the ungraded popup resource and refuses other minors', () => {
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspotQuestion')).toBe('find-the-hotspot');
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspotQuestion 1.8')).toBe('find-the-hotspot');
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspotQuestion 1.7')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspotQuestion 1.8.22')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspots 1.10')).toBe('image-hotspots');
    expect(isUngradedOwnedMediaActivityType('find-the-hotspot')).toBe(false);
    expect(ownedMediaItemCount('find-the-hotspot', { cardCount: 0, hotspotCount: 2, imageCount: 1 })).toBe('2 hotspots · 1 image file');
  });
  it('recognizes the exact native Image Pair minor and its runtime-graded public pairCount', () => {
    expect(ownedMediaTypeForLibrary('H5P.ImagePair')).toBe('image-pair');
    expect(ownedMediaTypeForLibrary('H5P.ImagePair 1.4')).toBe('image-pair');
    expect(ownedMediaTypeForLibrary('H5P.ImagePair 1.3')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.ImagePair 1.5')).toBeNull();
    expect(isUngradedOwnedMediaActivityType('image-pair')).toBe(false);
    expect(ownedMediaItemCount('image-pair', { cardCount: 0, pairCount: 2, imageCount: 4 })).toBe('2 image pairs · 4 image files');
  });
  it.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation'] as const)('requires a fixed %s version and bounded plain task text', type => {
    const id = 'a'.repeat(24);
    expect(isOwnedMediaActivityType(type)).toBe(true);
    expect(ownedMediaTemplatePlanError([{ type, nativeTemplateVersionId: id }])).toBeNull();
    expect(ownedMediaTemplatePlanError([{ type }])).toMatch(/saved .* media template/);
    expect(ownedMediaActivityTextError(type, '阅读图片。', '', id)).toBeNull();
    expect(ownedMediaActivityTextError(type, 'A > B', 'x'.repeat(5000), id)).toBeNull();
    for (const value of ['', 'x'.repeat(2001), '<img>', 'https://example.com', 'blob:fake', '\ud800']) {
      expect(ownedMediaActivityTextError(type, value, '', id)).toMatch(/plain text task/);
    }
    expect(ownedMediaActivityTextError(type, 'Read.', 'x'.repeat(5001), id)).toMatch(/optional explanation/);
    expect(ownedMediaActivityTextError(type, 'Read.', '', 'source-id')).toMatch(/saved .* media template/);
  });
  it('keeps Hotspots teacher geometry/media out of the UI payload and requires its exact installed native minor', () => {
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspots')).toBe('image-hotspots');
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspots 1.10')).toBe('image-hotspots');
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspots 1.9')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.ImageJuxtaposition 1.4')).toBeNull();
    expect(ownedMediaItemCount('image-hotspots', { cardCount: 0, hotspotCount: 2, imageCount: 3 })).toBe('2 hotspots · 3 image files');
    expect(ownedMediaActivityTextError('image-hotspots', '\u0344'.repeat(2000), '', 'a'.repeat(24))).toMatch(/plain text task/);
  });
  it('recognizes only the installed comparison minor and reports images rather than graded pairs', () => {
    expect(ownedMediaTypeForLibrary('H5P.ImageJuxtaposition')).toBe('image-juxtaposition');
    expect(ownedMediaTypeForLibrary('H5P.ImageJuxtaposition 1.5')).toBe('image-juxtaposition');
    expect(ownedMediaTypeForLibrary('H5P.ImageJuxtaposition 1.6')).toBeNull();
    expect(ownedMediaItemCount('image-juxtaposition', { cardCount: 0, imageCount: 2 })).toBe('2 comparison images');
    expect(ownedMediaActivityTextError('image-juxtaposition', '\u0344'.repeat(2000), '', 'a'.repeat(24))).toMatch(/plain text task/);
  });
  it('matches Agamotto NFC/control/URI bounds without changing the existing Memory text contract', () => {
    const id = 'a'.repeat(24);
    for (const value of ['mailto:a@b', 'ftp:example', '\u0001', '\u0344'.repeat(2000)]) {
      expect(ownedMediaActivityTextError('agamotto', value, '', id)).toMatch(/plain text task/);
      expect(ownedMediaActivityTextError('memory-game', value, '', id)).toBeNull();
    }
    expect(ownedMediaActivityTextError('agamotto', 'Read.', '\u0344'.repeat(5000), id)).toMatch(/optional explanation/);
    expect(ownedMediaActivityTextError('agamotto', '\u0344'.repeat(1000), '', id)).toBeNull();
  });
  it('recognizes only the supported saved Agamotto minor and keeps Memory defaults', () => {
    expect(ownedMediaTypeForLibrary('H5P.Agamotto')).toBe('agamotto');
    expect(ownedMediaTypeForLibrary('H5P.Agamotto 1.6')).toBe('agamotto');
    expect(ownedMediaTypeForLibrary('H5P.Agamotto 1.7')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.MemoryGame 1.3')).toBe('memory-game');
    expect(ownedMediaTypeForLibrary('H5P.Image 1.1')).toBeNull();
    expect(isOwnedMediaActivityType('image')).toBe(false);
    expect(ownedMediaItemCount('agamotto', { cardCount: 0, imageCount: 3 })).toBe('3 image items');
    expect(ownedMediaItemCount('memory-game', { cardCount: 2 })).toBe('2 card pairs');
  });
});
