import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import QuestionCard from './QuestionCard';
import type { ExtendedQuestion } from './reviewTypes';

const question = (generationMetadata: Record<string, unknown>) => ({
  _id: 'q1', quiz: 'quiz1', type: 'multiple-choice', difficulty: 'easy', order: 0, questionText: 'Which forces form the action-reaction pair?',
  content: { options: [{ text: 'Person on wall and wall on person', isCorrect: true }, { text: 'Floor on person', isCorrect: false }] },
  correctAnswer: 'Person on wall and wall on person', reviewStatus: 'pending', generationMetadata
}) as unknown as ExtendedQuestion;

const renderCard = (q: ExtendedQuestion) => render(<QuestionCard question={q} index={0}
  handlers={{} as never} onToggleEdit={vi.fn()} onSave={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
  evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />);

describe('QuestionCard advisory review flag', () => {
  it('labels a kept draft and shows the AI notes on demand', () => {
    renderCard(question({ qualityReview: 'ai-review-flagged', reviewFlags: { reason: 'EVIDENCE_INSUFFICIENT', issues: ['A distractor mentions the floor.'] } }));
    expect(screen.getByText('Needs your review')).toBeInTheDocument();
    fireEvent.click(screen.getByText(/The AI check had doubts/));
    expect(screen.getByText('A distractor mentions the floor.')).toBeVisible();
  });

  it('shows no flag for a reviewed question', () => {
    renderCard(question({ qualityReview: 'ai-semantic-reviewed' }));
    expect(screen.queryByText('Needs your review')).toBeNull();
  });
});
