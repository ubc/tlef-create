import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Question } from '../../services/api';
import { defaultTextActivityContent, isNonGradedActivity, TextActivityContent, TextActivityFields, textActivityAnswer, textActivityError } from './TextActivityFields';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { ExtendedQuestion } from './reviewTypes';
import InteractiveQuestionView from './InteractiveQuestionView';
import QuestionCard from './QuestionCard';

type Content = Question['content'];
const arithmetic = defaultTextActivityContent('arithmetic-quiz');
const presentation: Content = { slides: [{ title: 'Energy input', text: 'Plants use sunlight.' }, { title: 'Energy storage', text: 'Plants store glucose.' }] };
function Editor({ type, initial }: { type: string; initial: Content }) {
  const [content, setContent] = useState(initial); const [saved, setSaved] = useState('');
  return <><TextActivityFields type={type} content={content} onChange={setContent} />
    <button disabled={!!textActivityError(type, content)} onClick={() => setSaved(JSON.stringify(content))}>Save activity</button>
    <button disabled={!saved} onClick={() => setContent(JSON.parse(saved))}>Reload activity</button>
    <output data-testid="content">{JSON.stringify(content)}</output><output data-testid="answer">{JSON.stringify(textActivityAnswer(type, content))}</output></>;
}
const current = () => JSON.parse(screen.getByTestId('content').textContent!) as Content;

describe('runtime arithmetic settings and reading presentation editors', () => {
  it('saves complete equation settings and clears fractions when switching to arithmetic without dropping inactive enums', () => {
    render(<Editor type="arithmetic-quiz" initial={arithmetic} />);
    expect(screen.getByText(/generates random problems from these settings/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Quiz mode'), { target: { value: 'linearEquation' } });
    fireEvent.change(screen.getByLabelText('Equation level'), { target: { value: 'advanced' } });
    fireEvent.click(screen.getByLabelText('Enable fractions'));
    fireEvent.change(screen.getByLabelText('Maximum problems'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Quiz mode'), { target: { value: 'arithmetic' } });
    expect(current()).toMatchObject({ quizType: 'arithmetic', equationType: 'advanced', useFractions: false, arithmeticType: 'addition' });
    expect(screen.queryByLabelText('Enable fractions')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current()).toEqual({ ...arithmetic, quizType: 'linearEquation', equationType: 'advanced', useFractions: true, maxQuestions: 9 });
    expect(screen.getByTestId('answer')).toHaveTextContent('null');
    expect(isNonGradedActivity('arithmetic-quiz')).toBe(false);
  });

  it('preserves the multiplication maximum as a ceiling instead of inventing an operand range or reducing the saved count', () => {
    render(<Editor type="arithmetic-quiz" initial={arithmetic} />);
    fireEvent.change(screen.getByLabelText('Arithmetic operation'), { target: { value: 'multiplication' } });
    fireEvent.change(screen.getByLabelText('Maximum problems'), { target: { value: '100' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    expect(screen.getByText(/maximum above 81 still produces at most 81/)).toBeInTheDocument();
    expect(current()).toMatchObject({ arithmeticType: 'multiplication', maxQuestions: 100 });
    expect(screen.queryByLabelText(/max number|operand|correct answer/i)).not.toBeInTheDocument();
  });

  it('validates native count/enums/fraction constraints and text at actual bounds', () => {
    for (const maxQuestions of [2, 100]) expect(textActivityError('arithmetic-quiz', { ...arithmetic, maxQuestions })).toBeNull();
    for (const maxQuestions of [1, 101, 2.5, NaN, Infinity]) expect(textActivityError('arithmetic-quiz', { ...arithmetic, maxQuestions })).not.toBeNull();
    expect(textActivityError('arithmetic-quiz', { ...arithmetic, useFractions: true })).toContain('only');
    expect(textActivityError('arithmetic-quiz', { ...arithmetic, quizType: 'linearEquation', useFractions: true })).toBeNull();
    expect(textActivityError('arithmetic-quiz', { ...arithmetic, arithmeticType: 'power' } as Content)).not.toBeNull();
    expect(textActivityError('arithmetic-quiz', { ...arithmetic, intro: '字'.repeat(100) })).toBeNull();
    for (const intro of ['字'.repeat(101), '<b>Practice</b>', 'https://example.test', '\uD800']) expect(textActivityError('arithmetic-quiz', { ...arithmetic, intro })).not.toBeNull();
  });

  it('edits and reorders complete slides, retaining title/text pairs through save and reload', () => {
    render(<Editor type="course-presentation" initial={presentation} />);
    fireEvent.change(screen.getByLabelText('Slide 2 text'), { target: { value: 'The source identifies glucose as stored sugar.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move slide 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add slide' }));
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Slide 3 title'), { target: { value: 'Source recap' } });
    fireEvent.change(screen.getByLabelText('Slide 3 text'), { target: { value: 'Compare energy input and storage.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove slide 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current().slides).toEqual([{ title: 'Energy storage', text: 'The source identifies glucose as stored sugar.' }, presentation.slides![0], { title: 'Source recap', text: 'Compare energy input and storage.' }]);
    expect(screen.getByTestId('answer')).toHaveTextContent('null');
    expect(isNonGradedActivity('course-presentation')).toBe(true);
  });

  it('validates distinct NFC/casefold slide titles, 1–8 complete text slides and pure-text boundaries', () => {
    expect(textActivityError('course-presentation', { slides: Array.from({ length: 8 }, (_, index) => ({ title: `Slide ${index}`, text: '字'.repeat(4000) })) })).toBeNull();
    for (const slides of [[], Array.from({ length: 9 }, (_, index) => ({ title: `Slide ${index}`, text: 'Source' })), [{ title: 'cafe\u0301', text: 'First' }, { title: 'CAFÉ', text: 'Second' }], [{ title: 'Source', text: '' }], [{ title: 'Source', text: 'x'.repeat(4001) }], [{ title: '\uDFFF', text: 'Source' }], [{ title: 'Source', text: '<img src="invented.png">' }]]) expect(textActivityError('course-presentation', { slides })).not.toBeNull();
    expect(textActivityError('course-presentation', presentation, 'https://example.test')).not.toBeNull();
  });

  it.each([['arithmetic-quiz', arithmetic], ['course-presentation', presentation]])('clears a stale authored answer when %s content is edited in the actual review hook', (type, content) => {
    const result = renderHook(() => { const [questions, setQuestions] = useState([{ _id: 'q', type, content, correctAnswer: ['Old fixed answer'] } as ExtendedQuestion]); return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) }; });
    act(() => result.result.current.handlers.updateQuestion('q', 'content', content));
    expect(result.result.current.questions[0].correctAnswer).toBeNull();
  });

  it.each([['arithmetic-quiz', { ...arithmetic, arithmeticType: 'division', maxQuestions: 100 }], ['course-presentation', presentation]])('%s read view describes the actual activity without fake learner answers', (type, content) => {
    render(<TextActivityContent type={type as string} content={content as Content} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    if (type === 'arithmetic-quiz') { expect(screen.getByText(/scored by the native player/)).toBeInTheDocument(); expect(screen.getByText('100 (ceiling)')).toBeInTheDocument(); expect(screen.getByText(/pool contains 81/)).toBeInTheDocument(); }
    else expect(screen.getByText('Plants store glucose.')).toBeInTheDocument();
  });

  it('shows the actual interactive review settings instead of obsolete fixed arithmetic fields or fake answers', () => {
    render(<InteractiveQuestionView question={{ _id: 'q', type: 'arithmetic-quiz', questionText: 'Practice division.', content: { ...arithmetic, arithmeticType: 'division', maxQuestions: 100 }, correctAnswer: null, order: 0 } as ExtendedQuestion}
      index={0} expandedBulletPoints={{}} toggleBulletPoint={() => {}} learningObjectives={[]} />);
    expect(screen.getByText('Review activity settings')).toBeInTheDocument();
    expect(screen.queryByText(/max number:|Preview not available here/)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(/play this activity in its native H5P player/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Review activity settings'));
    expect(screen.getByText('100 (ceiling)')).toBeInTheDocument();
  });

  it.each([['arithmetic-quiz', arithmetic], ['course-presentation', presentation]])('%s explanation stays optional but rejects unsafe text at the real limit', (type, content) => {
    for (const explanation of [undefined, '', '   ', '字🧠', 'x'.repeat(5000)]) expect(textActivityError(type as string, content as Content, 'Source task.', explanation)).toBeNull();
    for (const explanation of ['x'.repeat(5001), '<b>Misleading</b>', 'https://example.test', '\uD800']) expect(textActivityError(type as string, content as Content, 'Source task.', explanation)).toContain('plain-text explanation');
    expect(textActivityError('flashcards', { cards: [{ question: 'Source?', answer: 'Fact' }] }, 'Task', '<b>Legacy explanation</b>')).toBeNull();
  });

  it.each([['arithmetic-quiz', arithmetic], ['course-presentation', presentation]])('%s actual Review card blocks invalid explanation and permits a repaired or empty one without losing content', (type, content) => {
    const saved = vi.fn();
    function Card() {
      const [questions, setQuestions] = useState([{ _id: 'q', type, content, questionText: 'Use the source learning activity.', explanation: '', correctAnswer: null, isEditing: true, order: 0 } as ExtendedQuestion]);
      const handlers = useQuestionEditHandlers(questions, setQuestions);
      return <><QuestionCard question={questions[0]} index={0} handlers={handlers} onToggleEdit={vi.fn()} onSave={saved} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />
        <output data-testid="review-content">{JSON.stringify(questions[0].content)}</output></>;
    }
    render(<Card />);
    expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'https://example.test' } });
    expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    expect(screen.getByText(/Use a plain-text explanation up to 5,000 characters/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'This source-grounded activity supports practice and reading.' } });
    expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    expect(saved).toHaveBeenCalledWith('q');
    expect(JSON.parse(screen.getByTestId('review-content').textContent!)).toEqual(content);
  });
});
