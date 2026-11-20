import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

export function imageJuxtapositionOwnedFixture() {
  const teacher = agamottoOwnedFixture('alpha', 2), clone = value => structuredClone(value);
  const metadata = title => ({ ...clone(teacher.metadata), title, licenseExtras: 'Retain complete teacher attribution',
    changes: [{ date: '2026-10-14', author: 'Synthetic QA teacher', log: 'Teacher comparison resource' }] });
  const before = clone(teacher.params.items[0].image), after = clone(teacher.params.items[1].image);
  before.metadata = metadata('Teacher first image'); after.metadata = metadata('Teacher second image');
  const source = { library: 'H5P.ImageJuxtaposition 1.5', metadata: metadata('Teacher comparison reading'), parameters: {
    taskDescription: '<p>Read the selected source &amp; compare the teacher images.<br/>Keep their original associations.</p>',
    imageBefore: { imageBefore: before, labelBefore: 'Teacher first & before' },
    imageAfter: { imageAfter: after, labelAfter: 'Teacher second & after' },
    behavior: { startingPosition: 0, sliderOrientation: 'vertical', sliderColor: '#123456' },
    a11y: { imageVisibleMessage: 'Teacher image @percentage % visible' }
  } };
  return { source, teacher, files: new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)])) };
}
