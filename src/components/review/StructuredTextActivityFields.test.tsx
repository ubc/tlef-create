import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Question } from '../../services/api';
import { TextActivityFields, textActivityAnswer, textActivityError } from './TextActivityFields';
import { StructuredTextActivityContent, structuredActivityDefault, qrTextError } from './StructuredTextActivityFields';

const fixtures: Record<string, Question['content']> = {
  'structure-strip': { sections: [{ title: 'Claim', description: 'State your argument.', weight: 1 }] },
  'cornell-notes': { readingText: 'Read about energy.', cuePrompt: 'Identify the main idea.', notesPrompt: 'Record evidence.', summaryPrompt: 'Summarize the reading.' },
  'information-wall': { properties: ['Definition', 'Example'], panels: [{ title: 'Energy', entries: ['Capacity to do work.', 'A moving object.'] }] },
  'personality-quiz': { personalities: [{ name: 'Planner', description: 'You prefer preparation.' }, { name: 'Explorer', description: 'You prefer discovery.' }],
    personalityQuestions: [{ question: 'How do you start?', answers: [{ text: 'Write a plan.', personalities: ['Planner'] }, { text: 'Try an idea.', personalities: ['Explorer'] }] }] },
  'advent-calendar': { doors: Array.from({ length: 24 }, (_, index) => ({ title: `Day ${index + 1}`, text: `Reflection prompt ${index + 1}.` })) },
  'game-map': { stages: [{ title: 'Energy', question: 'What supplies energy?', explanation: 'The Sun provides energy.', options: [{ text: 'Sunlight', isCorrect: true }, { text: 'Sound', isCorrect: false }] },
    { title: 'Sugar', question: 'Which is a sugar?', explanation: 'Glucose is a sugar.', options: [{ text: 'Glucose', isCorrect: true }, { text: 'Water', isCorrect: false }] }] },
  'impressive-presentation': { slides: [{ title: 'Energy', text: 'Energy enables change.' }, { title: 'Transfer', text: 'Energy can be transferred.' }] },
  'kewar-code': { encodedText: 'Reflect on the energy transfer in your example.' }
};
function Editor({ type, initial }: { type: string; initial: Question['content'] }) {
  const [content, setContent] = useState(initial);
  const [saved, setSaved] = useState('');
  return <><TextActivityFields type={type} content={content} onChange={setContent} />
    <button disabled={!!textActivityError(type, content)} onClick={() => setSaved(JSON.stringify(content))}>Save activity</button>
    <button disabled={!saved} onClick={() => setContent(JSON.parse(saved))}>Reload saved activity</button>
    <output data-testid="content">{JSON.stringify(content)}</output><output data-testid="key">{JSON.stringify(textActivityAnswer(type, content))}</output></>;
}
const content = () => JSON.parse(screen.getByTestId('content').textContent || '{}') as Question['content'];

describe('batch-two complete text activity editors', () => {
  it.each(Object.keys(fixtures))('restores every %s field and derives only genuine game answer keys', type => {
    render(<Editor type={type} initial={structuredClone(fixtures[type])} />);
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved activity' }));
    expect(content()).toEqual(fixtures[type]);
    expect(screen.getByTestId('key').textContent).toBe(type === 'game-map' ? '["Sunlight","Glucose"]' : 'null');
  });
  it('edits writing guidance and weights without inventing a correct answer', () => {
    render(<Editor type="structure-strip" initial={fixtures['structure-strip']} />);
    fireEvent.change(screen.getByLabelText('Section 1 guidance'), { target: { value: 'Use a claim and supporting evidence.' } });
    fireEvent.change(screen.getByLabelText('Section 1 weight'), { target: { value: '3' } });
    expect(content().sections?.[0]).toMatchObject({ description: 'Use a claim and supporting evidence.', weight: 3 });
    expect(screen.getByTestId('key')).toHaveTextContent('null');
  });
  it('accepts native-compatible fractional section weights and cleared optional Cornell prompts', () => {
    expect(textActivityError('structure-strip', { sections: [{ title: 'Claim', description: 'Explain the evidence.', weight: 1.5 }] })).toBeNull();
    expect(textActivityError('cornell-notes', { readingText: 'Read this source.', cuePrompt: '', notesPrompt: '  ', summaryPrompt: '' })).toBeNull();
  });
  it('rejects duplicate personality answers, unreachable outcomes, and QR action payloads', () => {
    const duplicate = structuredClone(fixtures['personality-quiz']);
    duplicate.personalityQuestions![0].answers[1].text = duplicate.personalityQuestions![0].answers[0].text;
    expect(textActivityError('personality-quiz', duplicate)).not.toBeNull();
    const unreachable = structuredClone(fixtures['personality-quiz']);
    unreachable.personalityQuestions![0].answers[1].personalities = ['Planner'];
    expect(textActivityError('personality-quiz', unreachable)).toContain('every outcome');
    for (const encodedText of ['WIFI:T:WPA;S:test;', 'MECARD:N:Tester;', 'intent:open', 'javascript:alert(1)', 'www.example.com']) {
      expect(textActivityError('kewar-code', { encodedText })).not.toBeNull();
    }
  });
  it.each([['Chinese', '学', 400], ['emoji', '🧠', 300], ['ASCII', 'A', 1200]])('validates the actual UTF-8 byte boundary for %s QR text', (_label, character, limit) => {
    expect(qrTextError(character.repeat(limit))).toBeNull();
    expect(textActivityError('kewar-code', { encodedText: character.repeat(limit) })).toBeNull();
    expect(qrTextError(character.repeat(limit + 1))).toContain('1,200 UTF-8 bytes');
  });
  it('checks normalized QR bytes and rejects incomplete surrogate characters', () => {
    expect(qrTextError('e\u0301'.repeat(600))).toBeNull();
    expect(qrTextError(`  ${'学'.repeat(400)}  `)).toBeNull();
    expect(qrTextError(` ${'A'.repeat(1200)} `)).not.toBeNull();
    expect(qrTextError('学习能量转化 🧠 & matter.')).toBeNull();
    for (const text of ['\uD800', '\uDC00', 'Source \uD83D recap']) {
      expect(qrTextError(text)).toContain('incomplete Unicode character');
    }
  });
  it('blocks saving an oversized QR payload and recovers after shortening it', () => {
    render(<Editor type="kewar-code" initial={fixtures['kewar-code']} />);
    fireEvent.change(screen.getByLabelText('Encoded text'), { target: { value: '学'.repeat(401) } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    expect(screen.getByText(/Shorten the text before saving\./)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Encoded text'), { target: { value: '学'.repeat(400) } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
  });
  it('keeps Information Wall values aligned when properties are added and removed', () => {
    render(<Editor type="information-wall" initial={fixtures['information-wall']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add property' }));
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Property 3 label'), { target: { value: 'Applications' } });
    fireEvent.change(screen.getByLabelText('Panel 1: Applications'), { target: { value: 'Heating buildings.' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove property 2' }));
    expect(content().properties).toEqual(['Definition', 'Applications']);
    expect(content().panels?.[0].entries).toEqual(['Capacity to do work.', 'Heating buildings.']);
  });
  it('renames outcome associations and prevents deleting an outcome still used by an answer', () => {
    render(<Editor type="personality-quiz" initial={fixtures['personality-quiz']} />);
    fireEvent.change(screen.getByLabelText('Outcome 1 name'), { target: { value: 'Analyst' } });
    expect(content().personalityQuestions?.[0].answers[0].personalities).toEqual(['Analyst']);
    expect(screen.getByRole('button', { name: 'Remove outcome 1' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Add outcome' }));
    fireEvent.change(screen.getByLabelText('Outcome 3 name'), { target: { value: 'Collaborator' } });
    fireEvent.change(screen.getByLabelText('Outcome 3 description'), { target: { value: 'You prefer teamwork.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove outcome 3' }));
    expect(content().personalities).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
  });
  it('retains 24 calendar doors and edits their actual text', () => {
    render(<Editor type="advent-calendar" initial={fixtures['advent-calendar']} />);
    expect(screen.getAllByText(/^Door \d+: Day \d+$/)).toHaveLength(24);
    fireEvent.change(screen.getByLabelText('Door 1 text'), { target: { value: 'Explain the evidence you collected.' } });
    expect(content().doors?.[0].text).toBe('Explain the evidence you collected.');
    expect(content().doors).toHaveLength(24);
  });
  it('updates the game answer key when a stage is reordered or its correct choice changes', () => {
    render(<Editor type="game-map" initial={fixtures['game-map']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move stage 2 up' }));
    expect(screen.getByTestId('key')).toHaveTextContent('["Glucose","Sunlight"]');
    fireEvent.click(screen.getByLabelText('Stage 1 correct option 2'));
    expect(screen.getByTestId('key')).toHaveTextContent('["Water","Sunlight"]');
    expect(content().stages?.[0].options.filter(option => option.isCorrect)).toHaveLength(1);
  });
  it('edits presentation text and rejects QR action payloads', () => {
    const { unmount } = render(<Editor type="impressive-presentation" initial={fixtures['impressive-presentation']} />);
    fireEvent.change(screen.getByLabelText('Slide 2 text'), { target: { value: 'Energy moves between systems.' } });
    expect(content().slides?.[1].text).toBe('Energy moves between systems.');
    unmount();
    render(<Editor type="kewar-code" initial={fixtures['kewar-code']} />);
    fireEvent.change(screen.getByLabelText('Encoded text'), { target: { value: 'https://example.com' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Encoded text'), { target: { value: 'Discuss the evidence with a partner.' } });
    expect(screen.getByRole('button', { name: 'Save activity' })).toBeEnabled();
  });
  it.each(Object.keys(fixtures).filter(type => type !== 'game-map'))('%s read view explicitly describes its non-graded boundary', type => {
    render(<StructuredTextActivityContent type={type} content={fixtures[type]} />);
    expect(screen.getByText('No right/wrong answer key. Review the activity content and guidance.')).toBeInTheDocument();
    expect(screen.queryByText('Correct Answer:')).not.toBeInTheDocument();
  });
});
