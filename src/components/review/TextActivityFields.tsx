import { Question } from '../../services/api';
import { isUngradedOwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';
import { isStructuredTextActivity, isNonGradedTextActivity, structuredActivityDefault, structuredActivityError, StructuredTextActivityFields, StructuredTextActivityContent } from './StructuredTextActivityFields';
import { isSpeechActivity, speechActivityDefault, speechActivityError, speechActivityAnswer, SpeechActivityFields, SpeechActivityContent } from './SpeechActivityFields';
import { isTextDataActivity, isNonGradedTextDataActivity, textDataActivityDefault, textDataActivityError, textDataActivityAnswer, TextDataActivityFields, TextDataActivityContent } from './TextDataActivityFields';
import { isPracticePresentationActivity, practicePresentationDefault, practicePresentationError, PracticePresentationFields, PracticePresentationContent } from './PracticePresentationFields';
import { isAudioRecordingActivity, audioRecordingDefault, audioRecordingError, AudioRecordingFields, AudioRecordingContent } from './AudioRecordingFields';
import { isTextDragDropActivity, textDragDropDefault, textDragDropError, textDragDropAnswer, TextDragDropFields, TextDragDropContentView } from './TextDragDropFields';
import { isAudioNarrationActivity } from './audioNarrationReview';
import { isIFrameReadingActivity, iframeReadingDefault, iframeReadingError, IFrameReadingFields, IFrameReadingContent } from './IFrameReadingFields';

type Content = Question['content'];
export const isTextActivity = (type: string) => isIFrameReadingActivity(type) || ['find-the-words', 'advanced-blanks', 'flashcards'].includes(type) || isStructuredTextActivity(type) || isSpeechActivity(type) || isTextDataActivity(type) || isPracticePresentationActivity(type) || isAudioRecordingActivity(type) || isTextDragDropActivity(type);
export const isNonGradedActivity = (type: string) => isIFrameReadingActivity(type) || isAudioNarrationActivity(type) || isNonGradedTextActivity(type) || isNonGradedTextDataActivity(type) || type === 'course-presentation' || isAudioRecordingActivity(type) || isUngradedOwnedMediaActivityType(type);

export function textActivityAnswer(type: string, content: Content): string[] | string[][] | null {
  if (isIFrameReadingActivity(type)) return null;
  if (isTextDragDropActivity(type)) return textDragDropAnswer({ dropPairs: content.dropPairs || [] });
  if (isAudioRecordingActivity(type)) return null;
  if (isPracticePresentationActivity(type)) return null;
  if (isTextDataActivity(type)) return textDataActivityAnswer(type, content);
  if (isSpeechActivity(type)) return speechActivityAnswer(type, content);
  if (isStructuredTextActivity(type)) return type === 'game-map' ? (content.stages || []).map(stage => stage.options.find(option => option.isCorrect)?.text || '') : null;
  if (type === 'find-the-words') return content.wordList || [];
  if (type === 'flashcards') return (content.cards || []).map(card => card.answer);
  return content.correctAnswers || [];
}

export function textActivityError(type: string, content: Content, task?: string, explanation?: string): string | null {
  if (isIFrameReadingActivity(type)) return iframeReadingError(content, task, explanation);
  if (isTextDragDropActivity(type)) return textDragDropError({ dropPairs: content.dropPairs }, task, explanation);
  if (isAudioRecordingActivity(type)) return audioRecordingError(content, task, explanation);
  if (isPracticePresentationActivity(type)) return practicePresentationError(type, content, task, explanation);
  if (isTextDataActivity(type)) return textDataActivityError(type, content, task);
  if (isSpeechActivity(type)) return speechActivityError(type, content, task);
  if (isStructuredTextActivity(type)) return structuredActivityError(type, content);
  const plain = (value: string) => !/<\/?[a-z!][^>]*>/i.test(value);
  if (type === 'find-the-words') {
    const words = content.wordList || [];
    if (!words.length || words.length > 30 || words.some(word => !/^\p{L}{1,30}$/u.test(word))) {
      return 'Enter 1–30 words of up to 30 letters each, without spaces, numbers, or punctuation.';
    }
    if (new Set(words.map(word => word.toLocaleLowerCase())).size !== words.length) return 'Use each word only once.';
  }
  if (type === 'flashcards') {
    const cards = content.cards || [];
    if (!cards.length || cards.length > 30 || cards.some(card => !card.question.trim() || !card.answer.trim()
      || card.question.length > 2000 || card.answer.length > 500 || (card.tip?.length || 0) > 2000
      || !plain(card.question) || !plain(card.answer) || !plain(card.tip || ''))) return 'Use 1–30 plain-text cards with a question and an answer (up to 500 characters).';
  }
  if (type === 'advanced-blanks') {
    const count = (content.textWithBlanks?.match(/_{3,}/g) || []).length;
    const answers = content.correctAnswers || [];
    const options = content.blankOptions || [];
    if (!plain(content.textWithBlanks || '') || content.textWithBlanks?.includes('!!') || answers.some(answer => answer.includes('/') || !plain(answer)) || options.some(row => row.some(option => option.includes('/') || !plain(option)))) return 'Use plain text without HTML, / answer syntax, or !! highlights.';
    if (!count || count > 30 || (content.textWithBlanks?.length || 0) > 16000 || count !== answers.length || (options.length > 0 && count !== options.length)) return 'Use ___ for 1–30 blanks and add exactly one answer row per blank.';
    if (answers.some((answer, index) => !answer.trim() || answer.length > 500 || (options.length > 0 && !options[index]?.includes(answer)))) return 'Each blank needs a correct answer included in its alternatives.';
    if (options.some(row => !row.length || row.length > 10 || row.some(option => !option.trim() || option.length > 500) || new Set(row.map(option => option.toLocaleLowerCase())).size !== row.length)) return 'Use 1–10 nonempty, unique alternatives within each blank.';
  }
  return null;
}

export function defaultTextActivityContent(type: string): Content {
  if (isIFrameReadingActivity(type)) return iframeReadingDefault();
  if (isTextDragDropActivity(type)) return textDragDropDefault();
  if (isAudioRecordingActivity(type)) return audioRecordingDefault();
  if (isPracticePresentationActivity(type)) return practicePresentationDefault(type);
  if (isTextDataActivity(type)) return textDataActivityDefault(type);
  if (isSpeechActivity(type)) return speechActivityDefault(type);
  if (isStructuredTextActivity(type)) return structuredActivityDefault(type);
  if (type === 'find-the-words') return { wordList: [] };
  if (type === 'flashcards') return { cards: [{ question: '', answer: '', tip: '' }] };
  return { textWithBlanks: '', blankOptions: [['']], correctAnswers: [''] };
}

export function TextActivityFields({ type, content, onChange }: { type: string; content: Content; onChange: (content: Content) => void }) {
  if (isIFrameReadingActivity(type)) return <IFrameReadingFields content={content} onChange={onChange} />;
  if (isTextDragDropActivity(type)) return <TextDragDropFields content={{ dropPairs: content.dropPairs || [] }} onChange={next => onChange({ ...content, ...next })} />;
  if (isAudioRecordingActivity(type)) return <AudioRecordingFields content={content} onChange={onChange} />;
  if (isPracticePresentationActivity(type)) return <PracticePresentationFields type={type} content={content} onChange={onChange} />;
  if (isTextDataActivity(type)) return <TextDataActivityFields type={type} content={content} onChange={onChange} />;
  if (isSpeechActivity(type)) return <SpeechActivityFields type={type} content={content} onChange={onChange} />;
  if (isStructuredTextActivity(type)) return <StructuredTextActivityFields type={type} content={content} onChange={onChange} />;
  const error = textActivityError(type, content);
  const blankRows = content.blankOptions?.length ? content.blankOptions : (content.correctAnswers || []).map(answer => [answer]);
  return <div className="text-activity-fields">
    <p className="input-hint">Text-only activity. Use Standalone H5P or Canvas Mixed Activity.</p>
    {type === 'find-the-words' && <label className="edit-field">Word list (one per line)
      <textarea className="textarea" rows={5} value={(content.wordList || []).join('\n')}
        onChange={event => onChange({ ...content, wordList: event.target.value.split('\n') })} />
    </label>}
    {type === 'flashcards' && <>
      {(content.cards || []).map((card, index) => <fieldset key={index} className="edit-field">
        <legend>Card {index + 1}</legend>
        <label>Card {index + 1} question<textarea className="textarea" rows={2} value={card.question}
          onChange={event => onChange({ ...content, cards: content.cards?.map((item, position) => position === index ? { ...item, question: event.target.value } : item) })} /></label>
        <label>Card {index + 1} answer<input className="input" value={card.answer}
          onChange={event => onChange({ ...content, cards: content.cards?.map((item, position) => position === index ? { ...item, answer: event.target.value } : item) })} /></label>
        <label>Card {index + 1} hint (optional)<input className="input" value={card.tip || ''}
          onChange={event => onChange({ ...content, cards: content.cards?.map((item, position) => position === index ? { ...item, tip: event.target.value } : item) })} /></label>
        <button type="button" className="btn btn-outline btn-sm" disabled={(content.cards?.length || 0) <= 1}
          onClick={() => onChange({ ...content, cards: content.cards?.filter((_, position) => position !== index) })}>Remove card {index + 1}</button>
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange({ ...content, cards: [...(content.cards || []), { question: '', answer: '', tip: '' }] })}>Add card</button>
    </>}
    {type === 'advanced-blanks' && <>
      <label className="edit-field">Text with blanks (use ___)<textarea className="textarea" rows={4} value={content.textWithBlanks || ''}
        onChange={event => onChange({ ...content, textWithBlanks: event.target.value })} /></label>
      {(content.correctAnswers || []).map((answer, index) => <fieldset key={index} className="edit-field">
        <legend>Blank {index + 1}</legend>
        <label>Blank {index + 1} correct answer<input className="input" value={answer} onChange={event => {
          const value = event.target.value;
          const old = content.correctAnswers?.[index];
          const row = blankRows[index] || [];
          onChange({ ...content, correctAnswers: content.correctAnswers?.map((item, position) => position === index ? value : item),
            blankOptions: blankRows.map((items, position) => position === index ? (row.includes(old || '') ? items.map(item => item === old ? value : item) : [...items, value]) : items) });
        }} /></label>
        <label>Blank {index + 1} alternatives (one per line)<textarea className="textarea" rows={3} value={(blankRows[index] || []).join('\n')}
          onChange={event => onChange({ ...content, blankOptions: blankRows.map((items, position) => position === index ? event.target.value.split('\n') : items) })} /></label>
        <button type="button" className="btn btn-outline btn-sm" disabled={(content.correctAnswers?.length || 0) <= 1}
          onClick={() => onChange({ ...content, correctAnswers: content.correctAnswers?.filter((_, position) => position !== index), blankOptions: blankRows.filter((_, position) => position !== index) })}>Remove blank {index + 1}</button>
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange({ ...content, correctAnswers: [...(content.correctAnswers || []), ''], blankOptions: [...blankRows, ['']] })}>Add answer row</button>
      <p className="input-hint">Learners type answers. Add alternatives for each blank, including its correct answer.</p>
    </>}
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}

export function TextActivityContent({ type, content }: { type: string; content: Content }) {
  if (isIFrameReadingActivity(type)) return <IFrameReadingContent content={content} />;
  if (isTextDragDropActivity(type)) return <TextDragDropContentView content={{ dropPairs: content.dropPairs || [] }} />;
  if (isAudioRecordingActivity(type)) return <AudioRecordingContent content={content} />;
  if (isPracticePresentationActivity(type)) return <PracticePresentationContent type={type} content={content} />;
  if (isTextDataActivity(type)) return <TextDataActivityContent type={type} content={content} />;
  if (isSpeechActivity(type)) return <SpeechActivityContent type={type} content={content} />;
  if (isStructuredTextActivity(type)) return <StructuredTextActivityContent type={type} content={content} />;
  if (type === 'find-the-words') return <div><strong>Words to find:</strong><ul>{content.wordList?.map((word, index) => <li key={index}>{word}</li>)}</ul></div>;
  if (type === 'flashcards') return <ol>{content.cards?.map((card, index) => <li key={index}><strong>{card.question}</strong><p>Answer: {card.answer}</p>{card.tip && <p>Hint: {card.tip}</p>}</li>)}</ol>;
  return <div><p>{content.textWithBlanks}</p><ol>{content.correctAnswers?.map((answer, index) => <li key={index}>Answer: {answer}<p>Alternatives: {content.blankOptions?.[index]?.join(', ')}</p></li>)}</ol></div>;
}
