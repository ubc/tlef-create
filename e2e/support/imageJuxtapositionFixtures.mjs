import { decodeHTML } from 'entities';
import { imageJuxtapositionOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imageJuxtapositionOwnedFixture.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';

export function imageJuxtapositionOwnedFixture({ variant = 'alpha', orientation = 'vertical', startingPosition = 0 } = {}) {
  if (!['alpha', 'beta'].includes(variant) || !['horizontal', 'vertical'].includes(orientation) || startingPosition < 0 || startingPosition > 100) throw new Error('Choose valid teacher comparison settings.');
  const { source } = backendFixture(), params = structuredClone(source.parameters), teacher = agamottoOwnedFixture(variant, 2);
  const metadata = structuredClone(source.metadata);
  for (const entry of [metadata, params.imageBefore.imageBefore.metadata, params.imageAfter.imageAfter.metadata]) {
    for (const change of entry.changes || []) change.date = '14-10-26 12:00:00';
  }
  params.behavior.sliderOrientation = orientation; params.behavior.startingPosition = startingPosition;
  const images = new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  const sides = ['Before', 'After'].map((side, index) => {
    const child = params[`image${side}`][`image${side}`];
    child.params.alt = child.params.alt.replace('alpha', variant); child.params.title = child.params.title.replace('alpha', variant);
    return { side: side.toLowerCase(), child: structuredClone(child), filename: child.params.file.path, sha256: memoryFileSha(images.get(child.params.file.path)),
      label: params[`image${side}`][`label${side}`], alt: child.params.alt, title: child.params.title, centerPixel: teacher.slots[index].centerPixel };
  });
  return { variant, library: source.library, nativeVersion: '1.5.4', title: `Teacher ${variant} image comparison`, metadata, params, images,
    childLibraries: ['H5P.Image 1.1'], sides,
    readingText: decodeHTML(params.taskDescription.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, '')).trim(),
    media: [...images].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    source: 'Predefined teacher geometric PNGs and protected before/after associations; no image inspection or model calls.' };
}
export const createOwnedImageJuxtapositionPackage = createOwnedImagePackage;

// Match only the actual Lumi save-time representation changes observed in this
// licensed fixture. The original visible labels and alt text remain the learner
// expectation; normal/private exports keep their original parameter strings.
export function imageJuxtapositionLumiSaveFixture(fixture) {
  const params = structuredClone(fixture.params);
  for (const side of ['Before', 'After']) params[`image${side}`][`label${side}`] = params[`image${side}`][`label${side}`].replaceAll('&', '&amp;');
  if (typeof params.taskDescription === 'string') params.taskDescription = params.taskDescription.replaceAll('<br/>', '<br />');
  return { ...fixture, params };
}
