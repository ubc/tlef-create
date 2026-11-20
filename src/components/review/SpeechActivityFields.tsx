import { Question } from '../../services/api';
import { DEFAULT_SPEECH_LANGUAGE, SPEECH_LANGUAGES, speechLanguageLabel } from '../../constants/speechLanguages';

type Content = Question['content'];
export const isSpeechActivity = (type: string) => type === 'speak-the-words' || type === 'speak-the-words-set';
export const SPEECH_REQUIREMENTS = 'Learners need a microphone and speech recognition in a compatible browser such as Chrome. Allow microphone access before using Push to speak. If recognition is unavailable, try Chrome. Use Show solution when available to review the expected answer.';
const plain = (value: string, max: number) => typeof value === 'string' && !!value.trim() && value.length <= max
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value);
const answerIdentity = (value: string) => value.normalize('NFC').replace(/\./g, '').trim().toLowerCase();
function answerError(answers: string[] | undefined) {
  if (!answers?.length || answers.length > 6 || answers.some(answer => !plain(answer, 160) || /[\r\n]/.test(answer) || !/[\p{L}\p{N}]/u.test(answerIdentity(answer)))) return 'Use 1–6 single-line plain-text accepted answers, up to 160 characters each. Include words or numbers, not punctuation alone.';
  if (new Set(answers.map(answerIdentity)).size !== answers.length) return 'Accepted answers must be distinct after ignoring case, full stops and surrounding spaces.';
  return null;
}
const validLanguage = (value: string | undefined) => SPEECH_LANGUAGES.some(language => language.value === value);
export function speechActivityError(type: string, content: Content, task?: string): string | null {
  if (task !== undefined && !plain(task, 2000)) return 'Enter a plain-text speech task up to 2,000 characters, without HTML or links.';
  if (type === 'speak-the-words') return answerError(content.acceptedAnswers) || (!validLanguage(content.inputLanguage) ? 'Choose a supported speech recognition language.' : null);
  const questions = content.speechQuestions || [];
  if (!questions.length || questions.length > 8) return 'Use 1–8 speech questions in the set.';
  for (const [index, question] of questions.entries()) {
    if (!plain(question.question, 2000)) return `Speech question ${index + 1} needs plain text up to 2,000 characters.`;
    const error = answerError(question.acceptedAnswers);
    if (error) return `Speech question ${index + 1}: ${error}`;
    if (!validLanguage(question.inputLanguage)) return `Choose a supported language for speech question ${index + 1}.`;
  }
  return null;
}
export function speechActivityDefault(type: string): Content {
  return type === 'speak-the-words' ? { acceptedAnswers: [''], inputLanguage: DEFAULT_SPEECH_LANGUAGE }
    : { speechQuestions: [{ question: '', acceptedAnswers: [''], inputLanguage: DEFAULT_SPEECH_LANGUAGE }] };
}
export function speechActivityAnswer(type: string, content: Content): string[] | string[][] {
  return type === 'speak-the-words' ? content.acceptedAnswers || [] : (content.speechQuestions || []).map(question => question.acceptedAnswers);
}
function LanguageField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="edit-field">{label}<select className="select-input" value={value} onChange={event => onChange(event.target.value)}>
    {!validLanguage(value) && <option value={value}>Choose a supported language</option>}
    {SPEECH_LANGUAGES.map(language => <option key={language.value} value={language.value}>{language.label}</option>)}
  </select></label>;
}
function AnswersField({ label, answers, onChange }: { label: string; answers: string[]; onChange: (answers: string[]) => void }) {
  return <label className="edit-field">{label}<textarea className="textarea" rows={3} value={answers.join('\n')}
    onChange={event => onChange(event.target.value.split('\n'))} /></label>;
}
export function SpeechActivityFields({ type, content, onChange }: { type: string; content: Content; onChange: (content: Content) => void }) {
  const questions = content.speechQuestions || [];
  const update = (index: number, fields: Partial<NonNullable<Content['speechQuestions']>[number]>) => onChange({ ...content,
    speechQuestions: questions.map((question, position) => position === index ? { ...question, ...fields } : question) });
  const move = (index: number, delta: number) => {
    const moved = [...questions]; [moved[index], moved[index + delta]] = [moved[index + delta], moved[index]];
    onChange({ ...content, speechQuestions: moved });
  };
  const error = speechActivityError(type, content);
  return <div className="text-activity-fields">
    <p className="input-hint">AI creates text tasks and accepted answers. It does not generate audio or images. Use Standalone H5P or Canvas Mixed Activity.</p>
    <p className="input-hint">For Speak the Words, the task is the question learners answer aloud. For a set, the task introduces the sequence and each row has its own question.</p>
    <p className="input-hint">{SPEECH_REQUIREMENTS}</p>
    {type === 'speak-the-words' ? <>
      <AnswersField label="Accepted answers (one per line)" answers={content.acceptedAnswers || []} onChange={acceptedAnswers => onChange({ ...content, acceptedAnswers })} />
      <LanguageField label="Speech recognition language" value={content.inputLanguage || ''} onChange={inputLanguage => onChange({ ...content, inputLanguage })} />
    </> : <>
      {questions.map((question, index) => <fieldset className="edit-field" key={index}><legend>Speech question {index + 1}</legend>
        <label className="edit-field">Speech question {index + 1}<textarea className="textarea" rows={2} maxLength={2000} value={question.question}
          onChange={event => update(index, { question: event.target.value })} /></label>
        <AnswersField label={`Speech question ${index + 1} accepted answers (one per line)`} answers={question.acceptedAnswers} onChange={acceptedAnswers => update(index, { acceptedAnswers })} />
        <LanguageField label={`Speech question ${index + 1} language`} value={question.inputLanguage} onChange={inputLanguage => update(index, { inputLanguage })} />
        <div className="edit-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={index === 0} onClick={() => move(index, -1)}>Move speech question {index + 1} up</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={index === questions.length - 1} onClick={() => move(index, 1)}>Move speech question {index + 1} down</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={questions.length <= 1} onClick={() => onChange({ ...content, speechQuestions: questions.filter((_, position) => position !== index) })}>Remove speech question {index + 1}</button>
        </div>
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={questions.length >= 8} onClick={() => onChange({ ...content,
        speechQuestions: [...questions, { question: '', acceptedAnswers: [''], inputLanguage: questions.at(-1)?.inputLanguage || DEFAULT_SPEECH_LANGUAGE }] })}>Add speech question</button>
    </>}
    <p className="input-hint">Accepted answers are alternatives for the same question. Matching ignores case, full stops and surrounding spaces. Each question earns one point for a recognized accepted answer.</p>
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}
export function SpeechActivityContent({ type, content }: { type: string; content: Content }) {
  return <div><p>{SPEECH_REQUIREMENTS}</p>{type === 'speak-the-words' ? <>
    <p>Speech recognition language: {speechLanguageLabel(content.inputLanguage || '')}</p>
    <strong>Accepted spoken answers:</strong><ul>{content.acceptedAnswers?.map((answer, index) => <li key={index}>{answer}</li>)}</ul>
  </> : <ol>{content.speechQuestions?.map((question, index) => <li key={index}><strong>{question.question}</strong>
    <p>Language: {speechLanguageLabel(question.inputLanguage)}</p><p>Accepted spoken answers: {question.acceptedAnswers.join('; ')}</p>
  </li>)}</ol>}</div>;
}
