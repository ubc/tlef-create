import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import QuestionCard from './QuestionCard';
import InteractiveQuestionView from './InteractiveQuestionView';
import QuestionCheckSummary from '../h5p/authoring/QuestionCheckSummary';
import NativeActivityPlan from '../h5p/authoring/NativeActivityPlan';
import type { ExtendedQuestion } from './reviewTypes';
import type { QuestionReviewSummary, AuthoringSession } from '../../services/api';

const ref = { materialId: 'a'.repeat(24), imageId: `mi_${'b'.repeat(32)}`, sha256: 'c'.repeat(64) };
const question = { _id: 'd'.repeat(24), quiz: 'e'.repeat(24), type: 'multiple-choice', difficulty: 'moderate', order: 0,
  questionText: 'Which bar is taller?', content: { selectionMode: 'single', options: [{ text: 'Green', isCorrect: true }, { text: 'Blue', isCorrect: false }],
    materialImage: { ...ref, version: 'material-image-single-choice-v1', generationReceiptId: 'f'.repeat(32), mime: 'image/png', width: 800, height: 600, alt: 'A green bar and a blue bar' } },
  correctAnswer: 'Green', explanation: 'Compare the visible bar heights.', isEditing: true } as ExtendedQuestion;
const summary = { kind: 'semantic', policyVersion: 'material-image-vision-review-v1', arithmeticChecks: 0,
  mediaInspection: 'vision-performed', checks: { answerIsCorrect: true },
  visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true } } as QuestionReviewSummary;

describe('material image question review', () => {
  it('shows the owned immutable question image and keeps edit and regeneration disabled', () => {
    render(<MemoryRouter><QuestionCard question={question} index={0} handlers={{} as never}
      onToggleEdit={vi.fn()} onSave={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
      evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('img', { name: question.content.materialImage!.alt })).toHaveAttribute('src', `/api/create/questions/${question._id}/material-image`);
    expect(screen.getByRole('button', { name: /Generate a new visual question from the Blueprint to change the image and answer together/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Visual questions keep their reviewed image and answer together/i })).toBeDisabled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete question' })).toBeEnabled();
  });
  it('interactive review uses the same persisted picture and actual text options', () => {
    render(<MemoryRouter><InteractiveQuestionView question={question} index={0} expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(screen.getByRole('img', { name: question.content.materialImage!.alt })).toHaveAttribute('src', `/api/create/questions/${question._id}/material-image`);
    expect(screen.getByRole('button', { name: /Green/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Blue/ })).toBeEnabled();
  });
  it('native plan shows the actual chosen PDF page before approval', () => {
    const plan = { title: 'Multiple Choice', brief: 'Read the course diagram', materialIds: [ref.materialId], objectiveIds: [],
      materialImage: { ...ref, materialName: 'Course PDF', sourceKind: 'pdf-page-render', pageNumber: 2 } } as NonNullable<AuthoringSession['nativePlan']>;
    render(<NativeActivityPlan plan={plan} />);
    expect(screen.getByText('Course PDF · PDF page 2')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', `/api/create/materials/${ref.materialId}/images/${ref.imageId}`);
    expect(screen.getByText(/full PDF page image/)).toHaveTextContent('Approval generates one image-based Multiple Choice');
  });
  it('visual review summary describes actual pixel review with remaining model uncertainty', () => {
    render(<QuestionCheckSummary summary={summary} />);
    expect(screen.getByText('AI image and question check completed')).toBeInTheDocument();
    expect(screen.getByText(/same saved image/)).toHaveTextContent('visual models can make mistakes');
    expect(screen.queryByText(/does not inspect images/)).not.toBeInTheDocument();
    expect(screen.getByText('Unambiguous answer: passed')).toBeInTheDocument();
  });
  it('ordinary text checks keep their original media limitation', () => {
    render(<QuestionCheckSummary summary={{ ...summary, mediaInspection: 'not-performed' }} />);
    expect(screen.getByText('AI text check completed')).toBeInTheDocument();
    expect(screen.getByText(/does not inspect images, audio or video/)).toBeInTheDocument();
  });
});
