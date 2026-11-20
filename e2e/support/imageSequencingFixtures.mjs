import { decodeHTML } from 'entities';
import { readFile } from 'node:fs/promises';
import { imageSequencingOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imageSequencingOwnedFixture.js';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK } from '../../scripts/e2e-image-sequencing-model.mjs';
import { agamottoOwnedFixture as geometricImages } from './agamottoFixtures.mjs';

export const imageSequencingSha = memoryFileSha;

export function imageSequencingOwnedFixture(options = {}) {
  const { variant = 'alpha', ...nativeOptions } = options;
  if (!['alpha', 'beta'].includes(variant)) throw new Error('Choose a known synthetic teacher image variant.');
  const { source, files } = backendFixture(nativeOptions), params = structuredClone(source.parameters);
  const metadata = structuredClone(source.metadata);
  if (variant === 'beta') {
    const alternate = geometricImages('beta', 3);
    params.sequenceImages.forEach((item, index) => {
      const image = alternate.params.items[index % 3].image.params.file, filename = item.image.path;
      item.image = { ...structuredClone(image), path: filename };
      files.set(filename, Buffer.from(alternate.images.get(image.path)));
    });
    metadata.title = metadata.extraTitle = 'Teacher beta image ordering activity';
  }
  params.taskDescription = IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK;
  return { variant, library: source.library, nativeVersion: '1.1.0',
    title: metadata.title, metadata, params,
    files: new Map(files), images: new Map(files), childLibraries: [],
    cards: params.sequenceImages.map((item, sourceIndex) => ({ sourceIndex, imagePath: item.image.path,
      width: item.image.width, height: item.image.height, nativeDescription: item.imageDescription,
      captionText: decodeHTML(item.imageDescription), imageSHA: memoryFileSha(files.get(item.image.path)) })),
    sequenceItems: params.sequenceImages.map((item, index) => ({ index, imagePath: item.image.path,
      imageDescription: item.imageDescription, audioPaths: (item.audio || []).map(file => file.path) })),
    readingText: params.taskDescription,
    media: [...files].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    qualification: 'Real teacher-created PNGs and deterministic legal PCM tone bytes; no vision, speech recognition or human listening claim.' };
}
export const createOwnedImageSequencingPackage = createOwnedImagePackage;
export const imageSequencingPlainBody = value => decodeHTML(value);
export const imageSequencingNativeTaskText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Actual raw SDK/Text preservation is independently measured in the native
// whole-form foundation. Only the deliberate task edit changes these params.
export function imageSequencingLumiSaveFixture(fixture) {
  return { ...fixture, params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) };
}

export async function imageSequencingSpeechAudioFixture(options = {}) {
  const fixture = imageSequencingOwnedFixture(options);
  const bytes = await readFile('output/h5p-ai-batch15/speech-audio-first/teacher-1.wav');
  for (const item of fixture.params.sequenceImages) for (const file of item.audio || []) {
    fixture.files.set(file.path, Buffer.from(bytes)); fixture.images.set(file.path, Buffer.from(bytes));
  }
  fixture.media = [...fixture.files].map(([filename, value]) => ({ filename, sha256: memoryFileSha(value) }));
  fixture.qualification = 'Teacher fixture reuses frozen locally synthesized B15 TTS bytes read-only; actual browser playback, source alignment and human listening remain separate.';
  return fixture;
}
