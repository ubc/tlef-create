import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

// Actual licensed synthetic PNGs and instructor-owned visual answer bindings.
// No model is permitted to inspect these files or create image alternatives.
export function multimediaChoiceOwnedFixture({ retry = true, header = false, mode = 'multi', singlePoint = false,
  rootTitle = 'Teacher visual choice question', rootExtraTitle } = {}) {
  const teacher = agamottoOwnedFixture('alpha', 3), clone = value => structuredClone(value);
  const metadata = title => ({ ...clone(teacher.metadata), title, licenseExtras: 'Retain complete teacher choice attribution',
    changes: [{ date: '14-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Teacher visual question and answer bindings' }] });
  const options = teacher.params.items.slice(0, 3).map((item, index) => ({ media: { ...clone(item.image),
    subContentId: `${String(index + 1).padStart(8, '0')}-aaaa-4bbb-8ccc-123456789abc`, metadata: metadata(`Teacher image choice ${index + 1}`) },
    correct: mode === 'single' ? index === 0 : index !== 1 }));
  const source = { library: 'H5P.MultiMediaChoice 0.3', metadata: metadata(rootTitle), parameters: {
    media: { disableImageZooming: false, ...(header ? { type: { ...clone(options[0].media),
      subContentId: 'eeeeeeee-aaaa-4bbb-8ccc-123456789abc', metadata: metadata('Teacher header image') } } : {}) },
    question: '<p>Use the teacher-defined visual task &amp; source context.<br/>Preserve the original correct image choices.</p>',
    options, overallFeedback: [{ from: 0, to: 100, feedback: 'Teacher preserved visual-choice feedback' }],
    behaviour: { enableRetry: retry, enableSolutionsButton: true, confirmCheckDialog: false, confirmRetryDialog: false,
      singlePoint, showSolutionsRequiresInput: true, questionType: mode, aspectRatio: '1to1', maxAlternativesPerRow: '3', passPercentage: 100 },
    l10n: { checkAnswerButtonText: 'Teacher Check', submitAnswerButtonText: 'Teacher Submit', checkAnswer: 'Teacher check image choices',
      showSolutionButtonText: 'Teacher Show solution', showSolution: 'Teacher show preserved image choices', correctAnswer: 'Teacher correct', wrongAnswer: 'Teacher wrong',
      shouldCheck: 'Teacher should check', shouldNotCheck: 'Teacher should not check', noAnswer: 'Teacher please answer',
      retryText: 'Teacher Retry', retry: 'Teacher retry image choices', result: 'Teacher :num out of :total',
      confirmCheck: { header: 'Teacher finish?', body: '<p>Teacher confirm check</p>', cancelLabel: 'Teacher cancel', confirmLabel: 'Teacher finish' },
      confirmRetry: { header: 'Teacher retry?', body: '<p>Teacher confirm retry</p>', cancelLabel: 'Teacher cancel', confirmLabel: 'Teacher retry' },
      missingAltText: 'Teacher missing alternative', closeModalText: 'Teacher close image' }
  } };
  if (rootExtraTitle !== undefined) source.metadata.extraTitle = rootExtraTitle;
  return { source, teacher, files: new Map([...teacher.images].map(([name, bytes]) => [name, Buffer.from(bytes)])) };
}
