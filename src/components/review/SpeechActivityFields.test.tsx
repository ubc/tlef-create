import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Question } from '../../services/api';
import { SPEECH_LANGUAGES } from '../../constants/speechLanguages';
import semantics from '../../../routes/create/h5p-libs/H5P.SpeakTheWords-1.5/semantics.json';
import { TextActivityFields, textActivityAnswer, textActivityError, defaultTextActivityContent } from './TextActivityFields';
import { SpeechActivityContent } from './SpeechActivityFields';

const single: Question['content'] = { acceptedAnswers: ['Nucleus', 'Cell nucleus'], inputLanguage: 'en-CA' };
const set: Question['content'] = { speechQuestions: [
  { question: 'Name the organelle containing DNA.', acceptedAnswers: ['Nucleus', 'Cell nucleus'], inputLanguage: 'en-CA' },
  { question: '说出细胞的能量转换结构。', acceptedAnswers: ['线粒体'], inputLanguage: 'zh-CN' }
] };
function Editor({ type, initial }: { type: string; initial: Question['content'] }) {
  const [content, setContent] = useState(initial);
  const [saved, setSaved] = useState('');
  return <><TextActivityFields type={type} content={content} onChange={setContent} />
    <button disabled={!!textActivityError(type, content)} onClick={() => setSaved(JSON.stringify(content))}>Save speech activity</button>
    <button disabled={!saved} onClick={() => setContent(JSON.parse(saved))}>Reload speech activity</button>
    <output data-testid="content">{JSON.stringify(content)}</output><output data-testid="key">{JSON.stringify(textActivityAnswer(type, content))}</output></>;
}
describe('speech activity editor contracts', () => {
  it('offers exactly the installed recognition languages with the native default', () => {
    expect(SPEECH_LANGUAGES).toEqual(semantics.find(field => field.name === 'inputLanguage')?.options);
    expect(defaultTextActivityContent('speak-the-words')).toEqual({ acceptedAnswers: [''], inputLanguage: 'en-US' });
  });
  it('preserves alternative answers and a chosen language through save/reload', () => {
    render(<Editor type="speak-the-words" initial={single} />);
    fireEvent.change(screen.getByLabelText('Accepted answers (one per line)'), { target: { value: 'Nucleus\nCell nucleus\nNuclear compartment' } });
    fireEvent.change(screen.getByLabelText('Speech recognition language'), { target: { value: 'en-GB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save speech activity' }));
    fireEvent.change(screen.getByLabelText('Accepted answers (one per line)'), { target: { value: 'Temporary draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload speech activity' }));
    expect(screen.getByLabelText('Speech recognition language')).toHaveValue('en-GB');
    expect(screen.getByTestId('key')).toHaveTextContent('["Nucleus","Cell nucleus","Nuclear compartment"]');
  });
  it('rejects native-equivalent duplicate answers, unsupported languages and empty punctuation', () => {
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: ['U.S.A.', 'usa'] })).toContain('distinct');
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: ['!!!'] })).toContain('punctuation');
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: ['...'] })).toContain('punctuation');
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: ['a'.repeat(161)] })).toContain('160');
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: Array.from({ length: 7 }, (_, i) => `Answer ${i}`) })).not.toBeNull();
    expect(textActivityError('speak-the-words', { ...single, inputLanguage: 'invented-lang' })).toContain('supported');
    expect(textActivityError('speak-the-words', single, '<img src="x">')).toContain('plain-text');
    expect(textActivityError('speak-the-words', { ...single, acceptedAnswers: ['https://example.com'] })).not.toBeNull();
  });
  it('keeps each set question, language and grouped answer key together when moved or removed', () => {
    render(<Editor type="speak-the-words-set" initial={set} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move speech question 2 up' }));
    expect(screen.getByLabelText('Speech question 1')).toHaveValue('说出细胞的能量转换结构。');
    expect(screen.getByLabelText('Speech question 1 language')).toHaveValue('zh-CN');
    expect(screen.getByTestId('key')).toHaveTextContent('[["线粒体"],["Nucleus","Cell nucleus"]]');
    fireEvent.click(screen.getByRole('button', { name: 'Save speech activity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove speech question 2' }));
    expect(screen.getByTestId('key')).toHaveTextContent('[["线粒体"]]');
    fireEvent.click(screen.getByRole('button', { name: 'Reload speech activity' }));
    expect(JSON.parse(screen.getByTestId('content').textContent || '{}').speechQuestions).toHaveLength(2);
  });
  it('adds a complete new set row and validates the eight-question boundary', () => {
    render(<Editor type="speak-the-words-set" initial={set} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add speech question' }));
    expect(screen.getByRole('button', { name: 'Save speech activity' })).toBeDisabled();
    expect(screen.getByLabelText('Speech question 3 language')).toHaveValue('zh-CN');
    fireEvent.change(screen.getByLabelText('Speech question 3'), { target: { value: '说出遗传信息的载体。' } });
    fireEvent.change(screen.getByLabelText('Speech question 3 accepted answers (one per line)'), { target: { value: 'DNA\n脱氧核糖核酸' } });
    expect(screen.getByRole('button', { name: 'Save speech activity' })).toBeEnabled();
    expect(screen.getByTestId('key')).toHaveTextContent('[["Nucleus","Cell nucleus"],["线粒体"],["DNA","脱氧核糖核酸"]]');
    expect(textActivityError('speak-the-words-set', { speechQuestions: Array(9).fill(set.speechQuestions![0]) })).toContain('1–8');
  });
  it.each(['speak-the-words', 'speak-the-words-set'])('%s read view explains microphone recovery without a fake text response control', type => {
    render(<SpeechActivityContent type={type} content={type === 'speak-the-words' ? single : set} />);
    expect(screen.getByText(/Learners need a microphone/)).toHaveTextContent('try Chrome');
    expect(screen.getByText(/Learners need a microphone/)).toHaveTextContent('Show solution when available');
    expect(screen.getByText(/Nucleus/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
