import { createHash } from 'node:crypto';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

// Licensed synthetic teacher diagram; the teacher, never the model, supplies
// the region associations, shapes, completion threshold and written target.
export function imageMultipleHotspotQuestionOwnedFixture({ regionCount = 3, numberHotspots = 2 } = {}) {
  const teacher = agamottoOwnedFixture('alpha', 2), original = teacher.params.items[0].image.params.file;
  const backgroundImage = { ...structuredClone(original), path: 'images/teacher-multiple-hotspots.png' };
  const files = new Map([[backgroundImage.path, Buffer.from(teacher.images.get(original.path))]]);
  const hotspot = Array.from({ length: regionCount }, (_, index) => ({
    userSettings: { correct: index !== 0, feedbackText: index === 0 ? 'Teacher incorrect region "original" &amp; 中文' : 'Teacher correct region "original" &amp; 中文' },
    computedSettings: regionCount === 3
      ? [{ x: 60, y: 60, width: 20, height: 20, figure: 'rectangle' }, { x: 0, y: 0, width: 25, height: 25, figure: 'circle' }, { x: 35, y: 5, width: 25, height: 25, figure: 'rectangle' }][index]
      : { x: index % 10 * 10, y: Math.floor(index / 10) * 10, width: 8, height: 8, figure: index % 2 ? 'circle' : 'rectangle' }
  }));
  const hotspotSettings = { taskDescription: 'Find the two teacher-defined hazard regions in this safety diagram.', hotspotName: 'teacher-defined hazard regions', hotspot,
    noneSelectedFeedback: 'Teacher no-region feedback', alreadySelectedFeedback: 'Teacher already-found feedback' };
  if (numberHotspots !== undefined) hotspotSettings.numberHotspots = numberHotspots;
  const source = { library: 'H5P.ImageMultipleHotspotQuestion 1.0', metadata: {
    title: 'Teacher multiple-region identification', extraTitle: 'Teacher multiple-region identification', license: 'CC BY', licenseVersion: '4.0',
    authors: [{ name: 'Synthetic QA teacher', role: 'Author' }], licenseExtras: 'Retain the teacher diagram, region key and attribution',
    changes: [{ date: '16-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Teacher background, original correct regions and completion rule' }]
  }, parameters: { imageMultipleHotspotQuestion: { backgroundImageSettings: { questionTitle: 'Teacher safety diagram question', backgroundImage }, hotspotSettings } } };
  return { source, files, media: [...files].map(([filename, bytes]) => ({ filename, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })),
    qualification: 'Real licensed geometric PNG transport; teacher-defined visual key is not certified by AI or this fixture.' };
}
