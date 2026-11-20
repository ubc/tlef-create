import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Question } from '../../services/api';
import { defaultTextActivityContent, isNonGradedActivity, TextActivityContent, TextActivityFields, textActivityAnswer, textActivityError } from './TextActivityFields';
import { ExtendedQuestion } from './reviewTypes';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import QuestionCard from './QuestionCard';
import InteractiveQuestionView from './InteractiveQuestionView';

const content: Question['content'] = { recordingPrompt: 'Record an explanation of the source energy process. 录音🧠' };

describe('Audio Recorder authoring and review', () => {
  it('saves and reloads an editable recording prompt with a null key and no recognition controls', () => {
    function Editor() {
      const [draft, setDraft] = useState(defaultTextActivityContent('audio-recorder')); const [saved, setSaved] = useState('');
      return <><TextActivityFields type="audio-recorder" content={draft} onChange={setDraft} />
        <button disabled={!!textActivityError('audio-recorder', draft)} onClick={() => setSaved(JSON.stringify(draft))}>Save activity</button>
        <button disabled={!saved} onClick={() => setDraft(JSON.parse(saved))}>Reload activity</button>
        <output data-testid="content">{JSON.stringify(draft)}</output></>;
    }
    render(<Editor />);
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    expect(screen.queryByLabelText(/accepted answer|language|duration|grading/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Recording prompt'), { target: { value: content.recordingPrompt } });
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Recording prompt'), { target: { value: 'Changed unsaved prompt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(JSON.parse(screen.getByTestId('content').textContent!)).toEqual(content);
    expect(textActivityAnswer('audio-recorder', content)).toBeNull();
    expect(isNonGradedActivity('audio-recorder')).toBe(true);
  });

  it('accepts well-formed Chinese and emoji, and enforces the prompt and outer task boundaries', () => {
    for (const recordingPrompt of ['x'.repeat(2000), '解释能源来源🧠', 'cafe\u0301']) expect(textActivityError('audio-recorder', { recordingPrompt }, 'Source task')).toBeNull();
    for (const recordingPrompt of ['', '   ', 'x'.repeat(2001), '<img src="fake.png">', 'https://example.test', '\uD800', '\uDFFF']) expect(textActivityError('audio-recorder', { recordingPrompt }, 'Source task')).not.toBeNull();
    expect(textActivityError('audio-recorder', content, 'x'.repeat(2000))).toBeNull();
    for (const task of ['', 'x'.repeat(2001), '<b>Record</b>', 'www.example.test', '\uDFFF']) expect(textActivityError('audio-recorder', content, task)).toContain('plain-text task');
    for (const explanation of [undefined, '', '  ', '字🧠', 'x'.repeat(5000)]) expect(textActivityError('audio-recorder', content, 'Task', explanation)).toBeNull();
    for (const explanation of ['x'.repeat(5001), '<b>Unsafe</b>', 'javascript:alert(1)', '\uD800']) expect(textActivityError('audio-recorder', content, 'Task', explanation)).toContain('plain-text explanation');
  });

  it('clears a stale answer in the real review edit hook when the recording prompt changes', () => {
    const hook = renderHook(() => { const [questions, setQuestions] = useState([{ _id: 'q', type: 'audio-recorder', content, correctAnswer: 'Old answer' } as ExtendedQuestion]); return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) }; });
    act(() => hook.result.current.handlers.updateQuestion('q', 'content', { recordingPrompt: 'Record a source-grounded reflection.' }));
    expect(hook.result.current.questions[0]).toMatchObject({ content: { recordingPrompt: 'Record a source-grounded reflection.' }, correctAnswer: null });
  });

  it('explains recording, local WAV retention and permission recovery without fake answer or grade UI', () => {
    render(<TextActivityContent type="audio-recorder" content={content} />);
    expect(screen.getByText(content.recordingPrompt!)).toBeInTheDocument();
    expect(screen.getByText(/Record, Pause or Continue, then Done/)).toHaveTextContent('Retry asks for confirmation and clears');
    expect(screen.getByText(/does not transcribe speech/)).toHaveTextContent('CREATE does not automatically save or submit it');
    expect(screen.getByText(/If the microphone is blocked/)).toHaveTextContent('browser and your device settings');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('uses the native-preview instruction and a non-graded content disclosure in Interactive Review', () => {
    render(<InteractiveQuestionView question={{ _id: 'q', type: 'audio-recorder', questionText: 'Explain the source aloud.', content, correctAnswer: null, order: 0 } as ExtendedQuestion}
      index={0} expandedBulletPoints={{}} toggleBulletPoint={() => {}} learningObjectives={[]} />);
    expect(screen.getByText('Review activity content')).toBeInTheDocument();
    expect(screen.queryByText('Review activity content and answers')).not.toBeInTheDocument();
    expect(screen.getByText(/native H5P player/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /check|answer/i })).not.toBeInTheDocument();
  });

  it('guards real Review Save across prompt, task and optional explanation, preserving repaired content', () => {
    const saved = vi.fn();
    function Card() {
      const [questions, setQuestions] = useState([{ _id: 'q', type: 'audio-recorder', questionText: 'Record the source explanation.', content, explanation: '', correctAnswer: null, isEditing: true, order: 0 } as ExtendedQuestion]);
      return <><QuestionCard question={questions[0]} index={0} handlers={useQuestionEditHandlers(questions, setQuestions)} onToggleEdit={vi.fn()} onSave={saved} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />
        <output data-testid="review-content">{JSON.stringify(questions[0].content)}</output></>;
    }
    render(<Card />);
    const save = screen.getByRole('button', { name: 'Save', exact: true });
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Recording prompt'), { target: { value: '<b>Record</b>' } });
    expect(save).toBeDisabled(); fireEvent.click(save); expect(saved).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Recording prompt'), { target: { value: 'Record a source-grounded reflection.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'https://example.test' } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: '' } });
    const task = screen.getByPlaceholderText('Enter your question...');
    fireEvent.change(task, { target: { value: '\uDFFF' } });
    expect(save).toBeDisabled();
    fireEvent.change(task, { target: { value: 'Explain the selected evidence aloud.' } });
    expect(save).toBeEnabled(); fireEvent.click(save);
    expect(saved).toHaveBeenCalledWith('q');
    expect(JSON.parse(screen.getByTestId('review-content').textContent!)).toEqual({ recordingPrompt: 'Record a source-grounded reflection.' });
  });
});
