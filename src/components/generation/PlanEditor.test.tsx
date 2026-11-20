import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PlanEditor from './PlanEditor';

describe('PlanEditor list keys', () => {
  it('explains the scope of Find the Words next to the learning objective', () => {
    render(<PlanEditor planItems={[{ id: 'word-search', type: 'find-the-words', count: 1, learningObjectiveId: 'lo' }]}
      learningObjectives={[{ _id: 'lo', text: 'Compare intrinsic value and market price', order: 0 }]}
      onPlanItemsChange={vi.fn()} targetFormat="standalone" />);
    expect(screen.getByText(/Find the Words practices recognizing key terms/)).toHaveTextContent('Choose a vocabulary objective');
  });

  it('shows the dated evidence requirement for Timeline before generation', () => {
    render(<PlanEditor planItems={[{ id: 'timeline-row', type: 'timeline', count: 1, learningObjectiveId: 'lo' }]}
      learningObjectives={[{ _id: 'lo', text: 'Read the case history', order: 0 }]}
      onPlanItemsChange={vi.fn()} targetFormat="column" />);
    expect(screen.getByText(/Timeline needs source material/)).toHaveTextContent('Use Focus Area to point to a dated case');
  });
  it('clears an extracted image when changing away from Multiple Choice', () => {
    const onPlanItemsChange = vi.fn();
    const { container } = render(<PlanEditor planItems={[{ id: 'image-row', type: 'multiple-choice', selectionMode: 'single', count: 1, learningObjectiveId: 'lo',
      materialImage: { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) } }]}
      learningObjectives={[{ _id: 'lo', text: 'Read the diagram', order: 0 }]} onPlanItemsChange={onPlanItemsChange} targetFormat="column" />);
    fireEvent.change(container.querySelector('.plan-col-type select')!, { target: { value: 'true-false' } });
    expect(onPlanItemsChange).toHaveBeenCalledWith([expect.objectContaining({ type: 'true-false', materialImage: undefined })]);
  });
  it('clears an extracted image when choosing multiple answers', () => {
    const onPlanItemsChange = vi.fn();
    render(<PlanEditor planItems={[{ id: 'image-row', type: 'multiple-choice', selectionMode: 'single', count: 1, learningObjectiveId: 'lo',
      materialImage: { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) } }]}
      learningObjectives={[{ _id: 'lo', text: 'Read the diagram', order: 0 }]} onPlanItemsChange={onPlanItemsChange} targetFormat="column" />);
    fireEvent.change(screen.getByRole('option', { name: 'Multiple answers' }).closest('select')!, { target: { value: 'multiple' } });
    expect(onPlanItemsChange).toHaveBeenCalledWith([expect.objectContaining({ selectionMode: 'multiple', materialImage: undefined })]);
  });
  it.each(['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'] as const)('offers Text Drag and Drop in %s plans with honest pair counts and no image requirement', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'drag', type: 'drag-and-drop', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Match source terms to their roles', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'Text Drag and Drop' })).toBeInTheDocument();
    expect(screen.getByText(/one text drag activity with 2–6 pairs/)).toHaveTextContent('no image is required');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers Audio Recorder in %s with truthful one-activity authoring instructions', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'recorder', type: 'audio-recorder', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Explain the source', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'Audio Recorder' })).toBeInTheDocument();
    expect(screen.getByText(/AI writes the recording prompt/)).toHaveTextContent('no automatic transcription or grading');
  });
  it('does not offer Audio Recorder for a Question Set plan', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Review the source', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="question-set" />);
    expect(screen.queryByRole('option', { name: 'Audio Recorder' })).not.toBeInTheDocument();
  });

  it('renders objective options without React key warnings while data is reconciling', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <PlanEditor
        planItems={[{
          id: 'plan-row-1',
          type: 'multiple-choice',
          learningObjectiveId: 'objective-1',
          count: 1,
          difficulty: 'moderate'
        }]}
        learningObjectives={[
          { _id: 'objective-1', text: 'First objective payload', order: 0 },
          { _id: 'objective-1', text: 'Reconciled objective payload', order: 0 }
        ]}
        onPlanItemsChange={vi.fn()}
        targetFormat="column"
      />
    );

    const keyWarnings = consoleError.mock.calls.filter(call =>
      String(call[0]).includes('Each child in a list should have a unique "key" prop')
    );
    expect(keyWarnings).toHaveLength(0);
  });

  it('gives documentation prompts an expanded editor and labels count controls', () => {
    const { container } = render(
      <PlanEditor
        planItems={[{
          id: 'documentation-row',
          type: 'documentation-tool',
          learningObjectiveId: 'objective-1',
          count: 1,
          difficulty: 'moderate',
          customPrompt: 'Document a lab reflection.'
        }]}
        learningObjectives={[{ _id: 'objective-1', text: 'Reflect on lab evidence', order: 0 }]}
        onPlanItemsChange={vi.fn()}
        targetFormat="standalone"
      />
    );

    expect(container.querySelector('.plan-custom-prompt-documentation')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Describe the documentation tool topic and purpose/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase count' })).toHaveAttribute('title', 'Increase count');
  });
  it('labels remaining objectives by the current list position after deletions', () => {
    render(<PlanEditor
      planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo-b', count: 1 }]}
      learningObjectives={[
        { _id: 'lo-b', text: 'Condensation', order: 1 },
        { _id: 'lo-c', text: 'Evaporation', order: 2 }
      ]}
      onPlanItemsChange={vi.fn()} targetFormat="column" />);
    expect(screen.getByRole('option', { name: 'LO 1: Condensation' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'LO 2: Evaporation' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /LO 3/ })).not.toBeInTheDocument();
  });

  it('lets one Branching Scenario cover additional objectives without adding another activity', () => {
    const onPlanItemsChange = vi.fn();
    render(<PlanEditor
      planItems={[{ id: 'branch', type: 'branching-scenario', learningObjectiveId: 'lo-a', count: 1 }]}
      learningObjectives={[
        { _id: 'lo-a', text: 'Agree on AI use', order: 0 },
        { _id: 'lo-b', text: 'Address integrity concerns', order: 1 }
      ]}
      onPlanItemsChange={onPlanItemsChange} targetFormat="standalone" />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'LO 2: Address integrity concerns' }));
    expect(onPlanItemsChange).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'branch', count: 1, supportingLearningObjectiveIds: ['lo-b'] })
    ]);
  });

  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers all four new native text/data types in %s plans', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'h5p-summary', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Interpret the course evidence', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    for (const label of ['H5P Summary', 'Questionnaire', 'Timeline', 'Chart']) expect(screen.getByRole('option', { name: label, exact: true })).toBeInTheDocument();
    if (targetFormat === 'column') expect(screen.getByRole('option', { name: 'Summary', exact: true })).toBeInTheDocument();
  });
  it('excludes all four types from Question Set plans rather than silently changing their type', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Interpret the course evidence', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="question-set" />);
    for (const label of ['H5P Summary', 'Questionnaire', 'Timeline', 'Chart']) expect(screen.queryByRole('option', { name: label, exact: true })).not.toBeInTheDocument();
  });

  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers Course Presentation in %s and Arithmetic only when the target supports it', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'course-presentation', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Read the course source', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'Course Presentation', exact: true })).toBeInTheDocument();
    expect(screen.getByText(/reading presentation with 1–8 text slides/)).toBeInTheDocument();
    const arithmetic = screen.queryByRole('option', { name: 'Arithmetic Quiz', exact: true });
    if (targetFormat === 'standalone' || targetFormat === 'mixed-activity') expect(arithmetic).toBeInTheDocument(); else expect(arithmetic).not.toBeInTheDocument();
  });
  it('explains Arithmetic Blueprint quantities as activities rather than fixed problems', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'arithmetic-quiz', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Practice arithmetic', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="standalone" />);
    expect(screen.getByText(/Each item is one random practice quiz/)).toBeInTheDocument();
  });
  it('excludes both new types from Question Set plans', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo', count: 1 }]}
      learningObjectives={[{ _id: 'lo', text: 'Compare concepts', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="question-set" />);
    for (const name of ['Arithmetic Quiz', 'Course Presentation']) expect(screen.queryByRole('option', { name, exact: true })).not.toBeInTheDocument();
  });

});
