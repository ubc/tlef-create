import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChapterEditorPanel from './ChapterEditorPanel';
import { ExtendedQuestion } from './reviewTypes';

const { updateQuiz } = vi.hoisted(() => ({ updateQuiz: vi.fn() }));
vi.mock('../../services/api', () => ({ quizApi: { updateQuiz } }));

const types = ['h5p-summary', 'questionnaire', 'timeline', 'chart'] as const;
const questions = types.map((type, index) => ({ _id: `q${index}`, type, questionText: `Source task ${index + 1}`, content: {} } as ExtendedQuestion));
const chapter = (containerType: 'column' | 'question-set', questionIds = questions.map(question => question._id)) => ({
  _id: 'chapter', title: 'Source activities', questionIds, containerType,
  passPercentage: 50, disableBackwardsNavigation: false, randomizeQuestions: false,
});
const setup = (containerType: 'column' | 'question-set', questionIds?: string[]) => {
  const onSaved = vi.fn(); const showNotification = vi.fn();
  render(<ChapterEditorPanel quizId="quiz" questions={questions} learningObjectives={[]}
    initialChapters={[chapter(containerType, questionIds)]} onClose={vi.fn()} onSaved={onSaved} showNotification={showNotification} />);
  return { onSaved, showNotification };
};

describe('chapter container compatibility', () => {
  it('moves a saved question to a different chapter without duplicating it', async () => {
    const [first, second] = questions;
    const saveChapters = vi.fn().mockResolvedValue(undefined);
    render(<ChapterEditorPanel quizId="quiz" questions={[first, second]} learningObjectives={[]} initialChapters={[
      { ...chapter('column', [first._id]), title: 'First chapter' },
      { ...chapter('column', [second._id]), _id: 'second', title: 'Second chapter' }
    ]} onClose={vi.fn()} saveChapters={saveChapters} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Move Source task 1 to chapter' }), { target: { value: 'second' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(saveChapters).toHaveBeenCalledWith([expect.objectContaining({
      title: 'Second chapter', questionIds: [second._id, first._id]
    })]));
  });

  it.each(['column', 'question-set'] as const)('keeps Multimedia Choice available in a %s chapter with its native score', async containerType => {
    render(<ChapterEditorPanel quizId="quiz" questions={[{ _id: 'choices', type: 'multimedia-choice', questionText: 'Read the teacher image choices.' } as ExtendedQuestion]} learningObjectives={[]}
      initialChapters={[chapter(containerType, ['choices'])]} onClose={vi.fn()} onSaved={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.getByText('Multimedia Choice')).toBeInTheDocument(); expect(screen.getByRole('option', { name: 'Question Set' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' })); await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([expect.objectContaining({ containerType, questionIds: ['choices'] })]);
  });
  it('keeps Find the Hotspot in a Column chapter and disables Question Set for the same saved question', async () => {
    render(<ChapterEditorPanel quizId="quiz" questions={[{ _id: 'target', type: 'find-the-hotspot', questionText: 'Use the teacher target.' } as ExtendedQuestion]} learningObjectives={[]}
      initialChapters={[chapter('column', ['target'])]} onClose={vi.fn()} onSaved={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.getByText('Find the Hotspot')).toBeInTheDocument(); expect(screen.getByRole('option', { name: 'Question Set' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' })); await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([expect.objectContaining({ containerType: 'column', questionIds: ['target'] })]);
  });
  it.each(['column', 'question-set'] as const)('allows Text Drag and Drop in a %s chapter', async containerType => {
    render(<ChapterEditorPanel quizId="quiz" questions={[{ _id: 'drag', type: 'drag-and-drop', questionText: 'Match the source terms.' } as ExtendedQuestion]} learningObjectives={[]} initialChapters={[chapter(containerType, ['drag'])]}
      onClose={vi.fn()} onSaved={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.getByRole('option', { name: 'Question Set' })).toBeEnabled();
    expect(screen.getByText('Text Drag and Drop')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([expect.objectContaining({ containerType, questionIds: ['drag'] })]);
  });
  beforeEach(() => { updateQuiz.mockReset(); updateQuiz.mockResolvedValue({}); });
  it('keeps Audio Recorder available in a Column chapter and excludes it from Question Set', async () => {
    render(<ChapterEditorPanel quizId="quiz" questions={[{ _id: 'recording', type: 'audio-recorder', questionText: 'Record a reflection.' } as ExtendedQuestion]} learningObjectives={[]} initialChapters={[]}
      onClose={vi.fn()} onSaved={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.queryByText(/require Standalone H5P or Canvas Mixed Activity/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'By Question Type' }));
    expect(screen.getAllByText('Audio Recorder').length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: 'Question Set' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([expect.objectContaining({ containerType: 'column', questionIds: ['recording'] })]);
  });

  it('keeps Arithmetic out of chapters while allowing Course Presentation in Column', async () => {
    const batch5Questions = [{ _id: 'arithmetic', type: 'arithmetic-quiz', questionText: 'Random practice' }, { _id: 'slides', type: 'course-presentation', questionText: 'Reading slides' }] as ExtendedQuestion[];
    render(<ChapterEditorPanel quizId="quiz" questions={batch5Questions} learningObjectives={[]} initialChapters={[]}
      onClose={vi.fn()} onSaved={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.getByText(/Arithmetic Quiz require Standalone H5P or Canvas Mixed Activity/)).toBeInTheDocument();
    expect(screen.queryByText('Random practice')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'By Question Type' }));
    expect(screen.getByRole('option', { name: 'Question Set' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([expect.objectContaining({ containerType: 'column', questionIds: ['slides'] })]);
  });

  it('keeps all four source activities in Column and disables Question Set for their chapter', async () => {
    const { onSaved } = setup('column');
    expect(screen.getByRole('option', { name: 'Question Set' })).toBeDisabled();
    for (const label of ['H5P Summary', 'Questionnaire', 'Timeline', 'Chart']) expect(screen.getByText(label)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(updateQuiz).toHaveBeenCalledWith('quiz', { chapters: [expect.objectContaining({ containerType: 'column', questionIds: ['q0', 'q1', 'q2', 'q3'] })] });
  });

  it('blocks an existing unsupported Question Set and permits saving after changing it to Column', async () => {
    const { showNotification, onSaved } = setup('question-set');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose Column before saving.');
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    expect(updateQuiz).not.toHaveBeenCalled(); expect(onSaved).not.toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith('error', 'Unsupported Chapter Content', expect.stringContaining('H5P Summary, Questionnaire, Timeline, Chart'));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'column' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  });

  it('keeps an unsupported activity unassigned until the selected chapter uses Column', async () => {
    const { showNotification } = setup('question-set', []);
    fireEvent.click(screen.getByText('Source task 1'));
    expect(showNotification).toHaveBeenCalledWith('error', 'Unsupported Question Type', expect.stringContaining('H5P Summary needs a Column chapter'));
    expect(screen.getByText('Unassigned (4)')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'column' } });
    fireEvent.click(screen.getByText('Source task 1'));
    expect(screen.getByText('Unassigned (3)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Chapters' }));
    await waitFor(() => expect(updateQuiz).toHaveBeenCalledOnce());
    expect(updateQuiz.mock.calls[0][1].chapters).toEqual([
      expect.objectContaining({ containerType: 'column', questionIds: ['q0'] }),
      expect.objectContaining({ containerType: 'column', questionIds: ['q1', 'q2', 'q3'] }),
    ]);
  });
});
