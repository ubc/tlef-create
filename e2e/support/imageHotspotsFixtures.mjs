import { decodeHTML } from 'entities';
import { imageHotspotsOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imageHotspotsOwnedFixture.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';

export function imageHotspotsOwnedFixture({ variant = 'alpha', hotspotCount = 2, textsPerHotspot = 1, longBody = false, popupImage = true } = {}) {
  if (!['alpha', 'beta'].includes(variant) || !Number.isInteger(hotspotCount) || hotspotCount < 1 || hotspotCount > 20
    || !Number.isInteger(textsPerHotspot) || textsPerHotspot < 1 || hotspotCount * textsPerHotspot > 40) throw new Error('Choose a bounded teacher hotspot fixture.');
  const { source } = backendFixture(hotspotCount, textsPerHotspot), params = structuredClone(source.parameters);
  // H5P's package schema uses DD-MM-YY HH:mm:ss for change-log dates. Keep
  // complete attribution while making this teacher package genuinely importable.
  const metadata = structuredClone(source.metadata);
  const importedChangeDate = '14-10-26 12:00:00';
  for (const entry of [metadata, ...params.hotspots.flatMap(hotspot => hotspot.content.map(child => child.metadata))]) {
    for (const change of entry.changes || []) change.date = importedChangeDate;
  }
  // Predefined teacher locations remain protected at playback. Give the max
  // count fixture genuinely separate targets instead of 20 overlapping icons.
  params.hotspots.slice(2).forEach((hotspot, index) => { hotspot.position = { x: 15 + index % 4 * 20, y: 15 + Math.floor(index / 4) * 15, legacyPositioning: false }; });
  const teacher = agamottoOwnedFixture(variant, 2), images = new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  if (!popupImage) { params.hotspots[0].content = params.hotspots[0].content.filter(child => child.library !== 'H5P.Image 1.1'); images.delete('images/view-2.png'); }
  if (longBody) {
    const reading = Array.from({ length: 14 }, (_, index) => `Teacher reading line ${index + 1}: preserve the selected source explanation and compare its explicit course evidence. 教师阅读说明。`).join('\n');
    if (reading.length > 2000) throw new Error('The teacher reading body must fit the admitted slot.');
    params.hotspots[0].content[0].params.text = `<p>${reading.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>')}</p>`;
  }
  const plain = html => decodeHTML(html.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
  return { variant, library: source.library, nativeVersion: '1.10.17', title: `Teacher ${variant} hotspot reading`, metadata, params, images,
    childLibraries: ['H5P.Text 1.1', ...(popupImage ? ['H5P.Image 1.1'] : [])],
    hotspots: params.hotspots.map((hotspot, index) => ({ index, header: hotspot.header, position: structuredClone(hotspot.position), alwaysFullscreen: hotspot.alwaysFullscreen,
      bodies: hotspot.content.filter(child => child.library === 'H5P.Text 1.1').map(child => ({ text: plain(child.params.text), html: child.params.text, subContentId: child.subContentId, metadata: structuredClone(child.metadata) })),
      images: hotspot.content.filter(child => child.library === 'H5P.Image 1.1').map(child => ({ filename: child.params.file.path, sha256: memoryFileSha(images.get(child.params.file.path)), alt: child.params.alt, title: child.params.title, child: structuredClone(child) })) })),
    media: [...images].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    source: 'Predefined teacher geometric PNGs and popup-reading associations; no model, image generation or vision.' };
}
export const createOwnedImageHotspotsPackage = createOwnedImagePackage;

// Lumi's real save-time SemanticsEnforcer serializes text entities and <br>.
// These are the only source representation changes in this bounded fixture;
// every media/metadata/coordinate value remains exact. Runtime alt text must
// still equal the original teacher text, as checked by the player helper.
export function imageHotspotsLumiSaveFixture(fixture) {
  const params = structuredClone(fixture.params);
  params.backgroundImageAltText = params.backgroundImageAltText.replaceAll('&', '&amp;');
  for (const hotspot of params.hotspots) for (const child of hotspot.content) {
    if (child.library === 'H5P.Text 1.1') child.params.text = child.params.text.replaceAll('<br/>', '<br />');
  }
  return { ...fixture, params, displayedBackgroundAltText: fixture.params.backgroundImageAltText };
}
