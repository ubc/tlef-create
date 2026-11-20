import type { QuestionReviewSummary } from '../../../services/api';

const checkLabels: Record<keyof QuestionReviewSummary['checks'], string> = {
  contentIsValid: 'Task content', answerIsCorrect: 'Answer', rubricIsAppropriate: 'Assessment criteria',
  feedbackIsConsistent: 'Feedback', followsInstructorRequest: 'Teaching requirements', evidenceIsSufficient: 'Supporting evidence',
};

export default function QuestionCheckSummary({ summary }: { summary?: QuestionReviewSummary }) {
  if (!summary) return null;
  const checks = Object.entries(summary.checks).filter(([, passed]) => typeof passed === 'boolean');
  return <details className="authoring-question-checks">
    <summary>{summary.mediaInspection === 'vision-performed' ? 'AI image and question check completed' : 'AI text check completed'}</summary>
    <ul>{checks.map(([key, passed]) => <li key={key}>{checkLabels[key as keyof typeof checkLabels]}: {passed ? 'passed' : 'needs review'}</li>)}</ul>
    {!!summary.arithmeticChecks && <p>{summary.arithmeticChecks} declared arithmetic calculation{summary.arithmeticChecks === 1 ? '' : 's'} verified.</p>}
    {summary.mediaInspection === 'vision-performed'
      ? <><p>The draft and independent review used the same saved image. Review the image, question and answer yourself; visual models can make mistakes.</p>
          {summary.visualChecks && <ul><li>Image readable: {summary.visualChecks.imageIsReadable ? 'passed' : 'needs review'}</li><li>Image needed to answer: {summary.visualChecks.questionRequiresImage ? 'passed' : 'needs review'}</li><li>Unambiguous answer: {summary.visualChecks.answerIsUnambiguous ? 'passed' : 'needs review'}</li></ul>}</>
      : <p>Review the task and answer yourself. This text check can miss errors and does not inspect images, audio or video.</p>}
  </details>;
}
