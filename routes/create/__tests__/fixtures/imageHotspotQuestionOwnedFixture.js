import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

// One existing licensed teacher PNG and explicit teacher-authored regions.
// Native ImageHotspotQuestion has a flat background file, no alt/child UUID fields.
export function imageHotspotQuestionOwnedFixture({ popup = false } = {}) {
  const teacher = agamottoOwnedFixture('alpha', 2), clone = value => structuredClone(value);
  const background = clone(teacher.params.items[0].image.params.file);
  background.path = 'images/teacher-hotspot-question.png';
  const files = new Map([[background.path, Buffer.from(teacher.images.get('images/view-1.png'))]]);
  const source = { library: 'H5P.ImageHotspotQuestion 1.8', metadata: { ...clone(teacher.metadata), title: 'Teacher region identification',
    licenseExtras: 'Retain teacher visual-answer attribution', changes: [{ date: '14-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Teacher original correct region' }] },
    parameters: { imageHotspotQuestion: { backgroundImageSettings: background, hotspotSettings: {
      taskDescription: 'Use the teacher-defined visual task & selected source guidance.',
      hotspot: [
        { userSettings: { correct: true, feedbackText: 'Teacher correct region & original feedback' }, computedSettings: { x: 0, y: 0, width: 30, height: 30, figure: 'circle' } },
        { userSettings: { correct: false, feedbackText: 'Teacher incorrect region' }, computedSettings: { x: 60, y: 60, width: 20, height: 20, figure: 'rectangle' } }
      ], noneSelectedFeedback: 'Teacher empty region feedback', showFeedbackAsPopup: popup, l10n: { retryText: 'Teacher Retry', closeText: 'Teacher Close' }
    } }, scoreBarLabel: 'Teacher :num out of :total points', a11yRetry: 'Teacher retry the task' } };
  return { source, teacher, files };
}
