import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

// Existing fixture PNGs, not generated media or an assertion about image content.
// Real geometry and full native metadata make protected-field checks meaningful.
export function imageHotspotsOwnedFixture(count = 2, textsPerHotspot = 1) {
  const teacher = agamottoOwnedFixture('alpha', 2), clone = value => structuredClone(value);
  const metadata = title => ({ ...clone(teacher.metadata), title, licenseExtras: 'Retain complete teacher attribution',
    changes: [{ date: '2026-10-14', author: 'Synthetic QA teacher', log: 'Teacher-owned reading resource' }] });
  const source = { library: 'H5P.ImageHotspots 1.10', metadata: metadata('Teacher hotspot reading'), parameters: {
    image: clone(teacher.params.items[0].image.params.file), backgroundImageAltText: 'Teacher background alternative — 保留原文 & symbols',
    iconType: 'icon', icon: 'info', color: '#123456',
    hotspots: Array.from({ length: count }, (_, index) => ({
      position: { x: index === 1 ? 0 : 75 - index, y: index === 1 ? 0 : 80 - index, legacyPositioning: index === 0 },
      alwaysFullscreen: index === 0, header: `Teacher reading ${index + 1}`,
      content: [
        ...Array.from({ length: textsPerHotspot }, (_, childIndex) => ({ library: 'H5P.Text 1.1',
          subContentId: `${String(index * 100 + childIndex + 1).padStart(8, '0')}-aaaa-4bbb-8ccc-123456789abc`,
          metadata: metadata(`Teacher text ${index + 1}.${childIndex + 1}`),
          params: { text: `<p>Original source reading ${index + 1}.${childIndex + 1} &amp; notes.<br/>Second line.</p>` } })),
        ...(index === 0 ? [{ ...clone(teacher.params.items[1].image),
          metadata: metadata('Teacher popup image'), subContentId: 'eeeeeeee-aaaa-4bbb-8ccc-123456789abc' }] : [])
      ]
    })),
    hotspotNumberLabel: 'Teacher hotspot #num', closeButtonLabel: 'Teacher close', containsAudioVideoLabel: 'Teacher media notice'
  } };
  return { source, teacher, files: new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)])) };
}
