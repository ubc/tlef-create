import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

// Teacher-created geometric PNGs with explicit original pair associations.
// Image Pair has flat image fields: do not invent child libraries or UUIDs.
export function imagePairOwnedFixture({ retry = true, repeatedImages = false } = {}) {
  const left = agamottoOwnedFixture('alpha', 2), right = agamottoOwnedFixture('beta', 2), clone = value => structuredClone(value);
  const files = new Map(), cards = left.params.items.map((item, index) => {
    const image = clone(item.image.params.file), match = clone(right.params.items[index].image.params.file);
    image.path = `images/pair-${index + 1}-left.png`; match.path = `images/pair-${index + 1}-right.png`;
    files.set(image.path, Buffer.from(left.images.get(item.image.params.file.path)));
    const card = { image, imageAlt: `Teacher left ${index + 1} — 保留原文 & symbols` };
    if (!repeatedImages) { card.match = match; card.matchAlt = `Teacher right ${index + 1} — 教师配对`; files.set(match.path, Buffer.from(right.images.get(right.params.items[index].image.params.file.path))); }
    return card;
  });
  const source = { library: 'H5P.ImagePair 1.4', metadata: { ...clone(left.metadata), title: 'Teacher image pairing task',
    licenseExtras: 'Retain complete teacher pair attribution', changes: [{ date: '14-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Teacher original image associations' }] },
    parameters: { taskDescription: 'Read the selected source & use the teacher-defined matching task.', cards, behaviour: retry,
      l10n: { checkAnswer: 'Teacher Check', tryAgain: 'Teacher Retry', showSolution: 'Teacher Show Solution', score: 'Teacher @score / @total points' } } };
  return { source, left, right, files };
}
