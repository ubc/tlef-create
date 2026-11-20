import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { isTextDragDropActivity, TextDragDropContentView, TextDragDropFields, textDragDropAnswer, textDragDropDefault, textDragDropError, type TextDragDropContent } from './TextDragDropFields';
import { defaultTextActivityContent, isNonGradedActivity, TextActivityFields, textActivityAnswer, textActivityError } from './TextActivityFields';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { ExtendedQuestion } from './reviewTypes';
import QuestionCard from './QuestionCard';

const content: TextDragDropContent = { dropPairs: [
  { draggableText: 'Talva', dropZoneLabel: 'Measures wind direction', explanation: 'The source names Talva as the wind-direction instrument.', tip: 'Recall the wind observation.' },
  { draggableText: 'Merin', dropZoneLabel: 'Measures temperature', explanation: 'The source names Merin as the temperature instrument.', tip: '' }
] };
const current = () => JSON.parse(screen.getByTestId('content').textContent!) as TextDragDropContent;
function Editor({ initial = content }: { initial?: TextDragDropContent }) {
  const [draft, setDraft] = useState(initial), [saved, setSaved] = useState('');
  return <><TextDragDropFields content={draft} onChange={setDraft} />
    <button disabled={!!textDragDropError(draft, 'Match each source term to its role.')} onClick={() => setSaved(JSON.stringify(draft))}>Save activity</button>
    <button disabled={!saved} onClick={() => setDraft(JSON.parse(saved))}>Reload activity</button>
    <output data-testid="content">{JSON.stringify(draft)}</output>
    <output data-testid="answer">{JSON.stringify(textDragDropAnswer(draft))}</output></>;
}

describe('text Drag and Drop authoring', () => {
  it('edits complete pairs and optional hints, retaining their association through move, save and reload', () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText('Pair 2 draggable text'), { target: { value: '温度计' } });
    fireEvent.change(screen.getByLabelText('Pair 2 drop-zone label'), { target: { value: '测量温度' } });
    fireEvent.change(screen.getByLabelText('Pair 2 explanation'), { target: { value: '材料说明温度计测量温度。' } });
    fireEvent.change(screen.getByLabelText('Pair 2 hint (optional)'), { target: { value: 'Recall the temperature record.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move pair 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Pair 1 draggable text'), { target: { value: 'Unsaved edit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current().dropPairs).toEqual([
      { draggableText: '温度计', dropZoneLabel: '测量温度', explanation: '材料说明温度计测量温度。', tip: 'Recall the temperature record.' }, content.dropPairs[0]
    ]);
    expect(JSON.parse(screen.getByTestId('answer').textContent!)).toEqual([['温度计', '测量温度'], ['Talva', 'Measures wind direction']]);
    expect(screen.queryByLabelText(/image|audio|coordinate|score|correct answer/i)).not.toBeInTheDocument();
    expect(screen.getByText(/No image, audio or generated media is required/)).toBeInTheDocument();
  });

  it('keeps at least two pairs, adds only complete schema fields and refuses an incomplete new pair until repaired', () => {
    render(<Editor />);
    expect(screen.getByRole('button', { name: 'Remove pair 1' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Add text pair' }));
    expect(current().dropPairs[2]).toEqual({ draggableText: '', dropZoneLabel: '', explanation: '', tip: '' });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    for (const [label, value] of [['Pair 3 draggable text', 'Sorin'], ['Pair 3 drop-zone label', 'Records rainfall'], ['Pair 3 explanation', 'The source names Sorin as the rainfall instrument.']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove pair 2' }));
    expect(current().dropPairs.map(pair => pair.draggableText)).toEqual(['Talva', 'Sorin']);
    expect(screen.getByRole('button', { name: 'Remove pair 2' })).toBeDisabled();
  });

  it('caps the human repeater at six pairs without dropping their explanations or hints', () => {
    const six = { dropPairs: Array.from({ length: 6 }, (_, index) => ({ draggableText: `Term ${index}`, dropZoneLabel: `Role ${index}`, explanation: `Source explanation ${index}`, tip: `Hint ${index}` })) };
    render(<Editor initial={six} />);
    expect(screen.getByRole('button', { name: 'Add text pair' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move pair 1 up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move pair 6 down' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move pair 1 down' }));
    expect(current().dropPairs[1]).toEqual(six.dropPairs[0]);
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
  });

  it('enforces native text bounds, required explanations and optional hint limits', () => {
    expect(textDragDropError({ dropPairs: [{ draggableText: 'x'.repeat(120), dropZoneLabel: 'y'.repeat(160), explanation: 'z'.repeat(1000), tip: 'h'.repeat(500) }, content.dropPairs[1]] })).toBeNull();
    for (const [field, value] of [['draggableText', 'x'.repeat(121)], ['dropZoneLabel', 'x'.repeat(161)], ['explanation', 'x'.repeat(1001)], ['explanation', ''], ['tip', 'x'.repeat(501)]]) {
      expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], [field]: value }, content.dropPairs[1]] })).not.toBeNull();
    }
    for (const tip of [undefined, '', '   ', '合法提示🧠']) expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], tip }, content.dropPairs[1]] })).toBeNull();
    for (const dropPairs of [[], [content.dropPairs[0]], Array.from({ length: 7 }, (_, index) => ({ ...content.dropPairs[0], draggableText: `${index}`, dropZoneLabel: `${index}` }))]) expect(textDragDropError({ dropPairs })).not.toBeNull();
  });

  it('rejects HTML, URLs, incomplete Unicode and invented media/settings in every authored field', () => {
    for (const field of ['draggableText', 'dropZoneLabel', 'explanation', 'tip']) for (const value of ['<img src="fake.png">', 'https://example.test', 'data:audio/wav;base64,fake', '\uD800', '\uDFFF']) {
      expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], [field]: value }, content.dropPairs[1]] })).not.toBeNull();
    }
    expect(textDragDropError({ ...content, image: { path: 'fake.png' } })).not.toBeNull();
    expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], audio: 'fake.wav' }, content.dropPairs[1]] })).not.toBeNull();
    expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], points: 5 }, content.dropPairs[1]] })).not.toBeNull();
    expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], draggableText: '解释🧠' }, content.dropPairs[1]] })).toBeNull();
  });

  it('checks each side for trimmed NFC/casefold duplicates and derives grouped normalized pair keys', () => {
    for (const key of ['draggableText', 'dropZoneLabel']) expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], [key]: 'cafe\u0301' }, { ...content.dropPairs[1], [key]: ' CAFÉ ' }] })).toContain('distinct');
    const normalized = { dropPairs: [{ ...content.dropPairs[0], draggableText: ' cafe\u0301 ', dropZoneLabel: ' rôle ' }, content.dropPairs[1]] };
    expect(textDragDropError(normalized)).toBeNull();
    expect(textDragDropAnswer(normalized)).toEqual([['café', 'rôle'], ['Merin', 'Measures temperature']]);
    expect(textDragDropError({ dropPairs: [{ ...content.dropPairs[0], draggableText: 'Shared', dropZoneLabel: 'Shared' }, content.dropPairs[1]] })).toBeNull();
  });

  it('guards the real task and optional outer explanation without introducing authored media', () => {
    expect(textDragDropError(content, 'x'.repeat(2000), 'x'.repeat(5000))).toBeNull();
    for (const task of ['', ' ', 'x'.repeat(2001), '<b>Match</b>', 'https://example.test', '\uD800']) expect(textDragDropError(content, task)).toContain('task instructions');
    for (const explanation of [undefined, '', '  ', '合法解释🧠']) expect(textDragDropError(content, 'Task', explanation)).toBeNull();
    for (const explanation of ['x'.repeat(5001), '<audio>', 'file:///invented.wav', '\uDFFF']) expect(textDragDropError(content, 'Task', explanation)).toContain('plain-text explanation');
  });

  it('provides two fresh independent blank pairs and a read view that does not simulate native scoring', () => {
    const first = textDragDropDefault(); first.dropPairs[0].draggableText = 'Changed';
    expect(first.dropPairs[1].draggableText).toBe(''); expect(textDragDropDefault().dropPairs[0].draggableText).toBe('');
    expect(isTextDragDropActivity('drag-and-drop')).toBe(true); expect(isTextDragDropActivity('H5P.DragQuestion 1.15')).toBe(false);
    render(<TextDragDropContentView content={content} />);
    expect(screen.getByText('Talva')).toBeInTheDocument(); expect(screen.getByText(content.dropPairs[1].explanation)).toBeInTheDocument();
    expect(screen.getByText('Hint: Recall the wind observation.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument(); expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(/native H5P Preview/)).toBeInTheDocument();
  });
});

describe('shared normal Drag and Drop integration', () => {
  it('routes complete pairs through the common editor while preserving other empty schema defaults', () => {
    function SharedEditor() {
      const [draft, setDraft] = useState({ ...content, options: [], selectionMode: 'single' as const });
      return <><TextActivityFields type="drag-and-drop" content={draft} onChange={setDraft} /><output data-testid="shared-content">{JSON.stringify(draft)}</output></>;
    }
    render(<SharedEditor />);
    fireEvent.change(screen.getByLabelText('Pair 1 hint (optional)'), { target: { value: 'Revised source hint.' } });
    expect(JSON.parse(screen.getByTestId('shared-content').textContent!)).toEqual({ dropPairs: [{ ...content.dropPairs[0], tip: 'Revised source hint.' }, content.dropPairs[1]], options: [], selectionMode: 'single' });
    expect(defaultTextActivityContent('drag-and-drop').dropPairs).toHaveLength(2);
    expect(textActivityError('drag-and-drop', { ...content, options: [], selectionMode: 'single' }, 'Task')).toBeNull();
    expect(isNonGradedActivity('drag-and-drop')).toBe(false);
  });

  it('derives exact grouped pair keys in the real review hook after changing a mapping', () => {
    const hook = renderHook(() => { const [questions, setQuestions] = useState([{ _id: 'q', type: 'drag-and-drop', content, correctAnswer: ['Stale ungrouped answer'] } as ExtendedQuestion]); return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) }; });
    const changed = { dropPairs: [{ ...content.dropPairs[0], dropZoneLabel: 'Shows wind direction' }, content.dropPairs[1]] };
    act(() => hook.result.current.handlers.updateQuestion('q', 'content', changed));
    expect(hook.result.current.questions[0].correctAnswer).toEqual([['Talva', 'Shows wind direction'], ['Merin', 'Measures temperature']]);
    expect(textActivityAnswer('drag-and-drop', changed)).toEqual(hook.result.current.questions[0].correctAnswer);
  });

  it('guards actual Review Save for duplicate mappings, unsafe outer explanations and missing task text', () => {
    const saved = vi.fn();
    function Card() {
      const [questions, setQuestions] = useState([{ _id: 'q', type: 'drag-and-drop', questionText: 'Match source terms to roles.', content, explanation: '', correctAnswer: textDragDropAnswer(content), isEditing: true, order: 0 } as ExtendedQuestion]);
      return <QuestionCard question={questions[0]} index={0} handlers={useQuestionEditHandlers(questions, setQuestions)} onToggleEdit={vi.fn()} onSave={saved} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<Card />); const save = screen.getByRole('button', { name: 'Save', exact: true });
    fireEvent.change(screen.getByLabelText('Pair 2 drop-zone label'), { target: { value: ' MEASURES WIND DIRECTION ' } });
    expect(save).toBeDisabled(); fireEvent.click(save); expect(saved).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Pair 2 drop-zone label'), { target: { value: 'Measures temperature' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: '<audio src="fake.wav">' } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: '' } });
    fireEvent.change(screen.getByPlaceholderText('Enter your question...'), { target: { value: '' } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Enter your question...'), { target: { value: 'Match each term to the source role.' } });
    expect(save).toBeEnabled(); fireEvent.click(save); expect(saved).toHaveBeenCalledWith('q');
  });
});
