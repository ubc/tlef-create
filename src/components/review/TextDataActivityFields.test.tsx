import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Question } from '../../services/api';
import { TextActivityFields, TextActivityContent, defaultTextActivityContent, textActivityAnswer, textActivityError, isNonGradedActivity } from './TextActivityFields';
import { timelineDateOrder } from './TextDataActivityFields';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { ExtendedQuestion } from './reviewTypes';

type Content = Question['content'];
const summary: Content = { intro: 'Choose a source statement.', statementGroups: [
  { statements: ['Plants use sunlight.', 'Plants use sound.'], tip: 'Review the source energy input.' },
  { statements: ['Plants store glucose.', 'Plants store sound.'], tip: 'Review the stored sugar.' }
] };
const survey: Content = { questionnaireItems: [
  { kind: 'single-choice', question: 'Which topic would you review?', choices: ['Energy', 'Storage'], required: true },
  { kind: 'open-ended', question: 'What remains unclear?', choices: [], required: false }
] };
const timeline: Content = { title: 'Source observations', introduction: 'Read the dated records.', events: [
  { startDate: '1840', endDate: '', title: 'First observation', description: 'Only the year is known.' },
  { startDate: '1850-03', endDate: '1850-05', title: 'Second observation', description: 'The source gives months.' }
] };
const chart: Content = { chartType: 'bar', description: 'Compare the observed values.', data: [{ label: 'First sample', value: 1.2345 }, { label: 'Second sample', value: 2 }] };

function Editor({ type, initial }: { type: string; initial: Content }) {
  const [content, setContent] = useState(initial); const [saved, setSaved] = useState('');
  return <><TextActivityFields type={type} content={content} onChange={setContent} />
    <button disabled={!!textActivityError(type, content)} onClick={() => setSaved(JSON.stringify(content))}>Save activity</button>
    <button disabled={!saved} onClick={() => setContent(JSON.parse(saved))}>Reload activity</button>
    <output data-testid="content">{JSON.stringify(content)}</output><output data-testid="answer">{JSON.stringify(textActivityAnswer(type, content))}</output></>;
}
const current = () => JSON.parse(screen.getByTestId('content').textContent || '{}') as Content;

describe('native summary, survey, timeline and chart editors', () => {
  it('changes the Summary correct statement explicitly and keeps grouped keys with moved groups through reload', () => {
    render(<Editor type="h5p-summary" initial={summary} />);
    expect(screen.getByRole('button', { name: 'Remove group 1 statement 1' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Group 1 correct statement 2'));
    expect(screen.getByLabelText('Group 1 statement 1')).toHaveValue('Plants use sound.');
    fireEvent.change(screen.getByLabelText('Group 1 statement 1'), { target: { value: 'Source correction: plants use sunlight.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move statement group 2 up' }));
    expect(current().statementGroups![0].tip).toBe('Review the stored sugar.');
    expect(screen.getByTestId('answer')).toHaveTextContent('[["Plants store glucose."],["Source correction: plants use sunlight."]]');
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Group 1 hint (optional)'), { target: { value: 'Temporary edit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current().statementGroups![0].tip).toBe('Review the stored sugar.');
  });

  it('changes survey kinds without creating correct answers and preserves choices/required settings with rows', () => {
    render(<Editor type="questionnaire" initial={survey} />);
    fireEvent.change(screen.getByLabelText('Survey item 1 type'), { target: { value: 'multiple-choice' } });
    expect(current().questionnaireItems![0]).toMatchObject({ kind: 'multiple-choice', choices: ['Energy', 'Storage'], required: true });
    fireEvent.click(screen.getByRole('button', { name: 'Move survey item 1 down' }));
    expect(current().questionnaireItems![1].choices).toEqual(['Energy', 'Storage']);
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Survey item 2 type'), { target: { value: 'open-ended' } });
    expect(current().questionnaireItems![1].choices).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current().questionnaireItems![1]).toMatchObject({ kind: 'multiple-choice', choices: ['Energy', 'Storage'], required: true });
    expect(screen.getByTestId('answer')).toHaveTextContent('null');
    expect(screen.queryByLabelText(/correct/i)).not.toBeInTheDocument();
  });

  it('retains source date precision and blocks an out-of-order timeline until restored', () => {
    render(<Editor type="timeline" initial={timeline} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move event 2 up' }));
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move event 1 down' }));
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.change(screen.getByLabelText('Event 1 start date'), { target: { value: '1840-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current().events).toEqual(timeline.events);
    expect(screen.getByTestId('answer')).toHaveTextContent('null');
  });

  it('validates Gregorian dates, bounded years, ranges and chronology without timezone-dependent parsing', () => {
    expect(timelineDateOrder('0001')).toBe(10101); expect(timelineDateOrder('9999-12-31')).toBe(99991231);
    expect(timelineDateOrder('2000-02-29')).not.toBeNull(); expect(timelineDateOrder('2024-02-29')).not.toBeNull();
    for (const value of ['0000', '10000', '-0044', '1900-02-29', '2023-02-29', '2024-04-31', '2024-13', '2024-1', '2024,01,02']) expect(timelineDateOrder(value)).toBeNull();
    expect(textActivityError('timeline', { ...timeline, events: [{ ...timeline.events![0], startDate: '2001', endDate: '2000' }] })).toContain('on or after');
    expect(textActivityError('timeline', { ...timeline, events: [...timeline.events!].reverse() })).toContain('ascending');
  });

  it('keeps chart labels and numeric values paired through mode changes, moves and save/reload', () => {
    render(<Editor type="chart" initial={chart} />);
    fireEvent.change(screen.getByLabelText('Chart type'), { target: { value: 'pie' } });
    fireEvent.change(screen.getByLabelText('Data item 1 value'), { target: { value: '12.3456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move data item 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove data item 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload activity' }));
    expect(current()).toEqual({ ...chart, chartType: 'pie', data: [{ label: 'Second sample', value: 2 }, { label: 'First sample', value: 12.3456 }] });
    expect(screen.getByTestId('answer')).toHaveTextContent('null');
  });

  it('validates counts, unique normalized strings, Unicode and numeric precision at their actual boundaries', () => {
    expect(textActivityError('h5p-summary', { ...summary, statementGroups: Array(8).fill(summary.statementGroups![0]) })).toBeNull();
    expect(textActivityError('h5p-summary', { ...summary, statementGroups: Array(9).fill(summary.statementGroups![0]) })).toContain('1–8');
    expect(textActivityError('h5p-summary', { ...summary, statementGroups: [{ statements: ['cafe\u0301', 'CAFÉ'], tip: '' }] })).toContain('distinct');
    expect(textActivityError('questionnaire', { questionnaireItems: [{ ...survey.questionnaireItems![0], choices: ['One', ' one '] }] })).toContain('distinct');
    expect(textActivityError('questionnaire', { questionnaireItems: [{ ...survey.questionnaireItems![1], choices: ['Hidden choice'] }] })).toContain('must not');
    for (const type of ['timeline', 'chart']) expect(textActivityAnswer(type, defaultTextActivityContent(type))).toBeNull();
    for (const value of [0.0001, 1_000_000_000, 1.2345]) expect(textActivityError('chart', { ...chart, data: [{ label: 'Source', value }] })).toBeNull();
    for (const value of [0, -1, 1_000_000_001, 0.00001, 1.23456, Infinity, NaN]) expect(textActivityError('chart', { ...chart, data: [{ label: 'Source', value }] })).toContain('four decimal');
    expect(textActivityError('chart', { ...chart, data: [{ label: 'First', value: 1 }, { label: 'first', value: 2 }] })).toContain('distinct');
    expect(textActivityError('chart', { ...chart, data: [{ label: '\uD800', value: 1 }] })).not.toBeNull();
    expect(textActivityError('chart', { ...chart, description: '<img src="x">' })).not.toBeNull();
    expect(textActivityError('chart', chart, 'https://example.com')).not.toBeNull();
  });

  it('derives updated grouped keys in the actual review edit hook', () => {
    const result = renderHook(() => {
      const [questions, setQuestions] = useState([{ _id: 'q', type: 'h5p-summary', content: summary, correctAnswer: [['Old']] } as ExtendedQuestion]);
      return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) };
    });
    act(() => result.result.current.handlers.updateQuestion('q', 'content', { ...summary, statementGroups: [...summary.statementGroups!].reverse() }));
    expect(result.result.current.questions[0].correctAnswer).toEqual([['Plants store glucose.'], ['Plants use sunlight.']]);
  });

  it.each([['questionnaire', survey], ['timeline', timeline], ['chart', chart]])('clears a stale key when %s content changes in the actual review edit hook', (type, content) => {
    const result = renderHook(() => {
      const [questions, setQuestions] = useState([{ _id: 'q', type, content, correctAnswer: 'Stale scored answer' } as ExtendedQuestion]);
      return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) };
    });
    act(() => result.result.current.handlers.updateQuestion('q', 'content', content));
    expect(result.result.current.questions[0].correctAnswer).toBeNull();
  });

  it.each([['h5p-summary', summary], ['questionnaire', survey], ['timeline', timeline], ['chart', chart]])('%s read view is substantive without a fake learner response control', (type, content) => {
    render(<TextActivityContent type={type as string} content={content as Content} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(isNonGradedActivity(type as string)).toBe(type !== 'h5p-summary');
    if (type !== 'h5p-summary') expect(screen.getByText('No right/wrong answer key. Review the activity content.')).toBeInTheDocument();
    if (type === 'chart') expect(screen.getByRole('table')).toHaveTextContent('1.2345');
  });
});
