import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Question } from '../../services/api';
import { TextActivityFields, textActivityAnswer, textActivityError } from './TextActivityFields';

function Editor({ type, initial }: { type: string; initial: Question['content'] }) {
  const [content, setContent] = useState(initial);
  return <><TextActivityFields type={type} content={content} onChange={setContent} />
    <button disabled={!!textActivityError(type, content)}>Save activity</button>
    <output data-testid="answer-key">{JSON.stringify(textActivityAnswer(type, content))}</output></>;
}

describe('text activity editing', () => {
  it('requires a usable word list and preserves its answer key', () => {
    render(<Editor type="find-the-words" initial={{ wordList: ['force', 'motion'] }} />);
    const input = screen.getByLabelText('Word list (one per line)');
    fireEvent.change(input, { target: { value: 'force\nForce' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'force\nenergy' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    expect(screen.getByTestId('answer-key')).toHaveTextContent('["force","energy"]');
  });
  it('edits card answers and validates newly added cards', () => {
    render(<Editor type="flashcards" initial={{ cards: [{ question: 'Closest star?', answer: 'Sun' }] }} />);
    fireEvent.change(screen.getByLabelText('Card 1 answer'), { target: { value: 'Sol' } });
    expect(screen.getByTestId('answer-key')).toHaveTextContent('["Sol"]');
    fireEvent.click(screen.getByRole('button', { name: 'Add card' }));
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Card 2 question'), { target: { value: 'Planet we live on?' } });
    fireEvent.change(screen.getByLabelText('Card 2 answer'), { target: { value: 'Earth' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    expect(screen.getByTestId('answer-key')).toHaveTextContent('["Sol","Earth"]');
  });
  it('keeps a changed blank answer among its alternatives and catches mismatched blanks', () => {
    render(<Editor type="advanced-blanks" initial={{ textWithBlanks: 'Water freezes at ___ degrees.', correctAnswers: ['zero'], blankOptions: [['zero', 'hundred']] }} />);
    fireEvent.change(screen.getByLabelText('Blank 1 correct answer'), { target: { value: '0' } });
    expect(screen.getByLabelText('Blank 1 alternatives (one per line)')).toHaveValue('0\nhundred');
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Text with blanks (use ___)'), { target: { value: '___ and ___' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Add answer row' }));
    fireEvent.change(screen.getByLabelText('Blank 2 correct answer'), { target: { value: 'ice' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
  });

  it('can restore and edit a valid typing-only blank without option rows', () => {
    render(<Editor type="advanced-blanks" initial={{ textWithBlanks: 'Water freezes at ___ degrees.', correctAnswers: ['zero'], blankOptions: [] }} />);
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    expect(screen.getByLabelText('Blank 1 alternatives (one per line)')).toHaveValue('zero');
    fireEvent.change(screen.getByLabelText('Blank 1 alternatives (one per line)'), { target: { value: 'zero\nhundred' } });
    fireEvent.change(screen.getByLabelText('Blank 1 correct answer'), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    expect(screen.getByLabelText('Blank 1 alternatives (one per line)')).toHaveValue('0\nhundred');
  });
});
