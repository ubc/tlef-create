import { Question } from '../../services/api';

type Content = Question['content'];
export const isAudioRecordingActivity = (type: string) => type === 'audio-recorder';
const plain = (value: unknown, maximum: number, optional = false) => typeof value === 'string' && value.length <= maximum
  && (optional || !!value.trim()) && !/[\uD800-\uDFFF]/u.test(value)
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value);
export function audioRecordingError(content: Content, task?: string, explanation?: string): string | null {
  if (task !== undefined && !plain(task, 2000)) return 'Enter a plain-text task up to 2,000 characters, without HTML, links or incomplete Unicode characters.';
  if (explanation !== undefined && !plain(explanation, 5000, true)) return 'Use a plain-text explanation up to 5,000 characters, without HTML, links or incomplete Unicode characters. You may leave it empty.';
  if (!plain(content.recordingPrompt, 2000)) return 'Enter a recording prompt up to 2,000 characters, using plain text without HTML, links or incomplete Unicode characters.';
  return null;
}
export const audioRecordingDefault = (): Content => ({ recordingPrompt: '' });
export function RecordingGuidance() {
  return <>
    <p className="input-hint">Allow microphone access in a browser that supports recording. Use Record, Pause or Continue, then Done to finish. Listen to the recording and use Download to save the WAV file. Retry asks for confirmation and clears the current recording.</p>
    <p className="input-hint">This activity records audio. It does not transcribe speech, check a correct answer or award a grade. Download a recording you want to keep before retrying or leaving the page; CREATE does not automatically save or submit it.</p>
    <p className="input-hint">If the microphone is blocked, allow it in the browser and your device settings, then reopen Preview. Recording needs a supported browser and a secure page such as HTTPS or localhost.</p>
  </>;
}
export function AudioRecordingFields({ content, onChange }: { content: Content; onChange: (content: Content) => void }) {
  const error = audioRecordingError(content);
  return <div className="text-activity-fields">
    <p className="input-hint">Write the task learners should record. Use Column, Interactive Book, Standalone H5P or Canvas Mixed Activity; Question Set does not support Audio Recorder.</p>
    <label className="edit-field">Recording prompt<textarea className="textarea" maxLength={2000} rows={5} value={content.recordingPrompt || ''} onChange={event => onChange({ ...content, recordingPrompt: event.target.value })} /></label>
    <RecordingGuidance />
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}
export function AudioRecordingContent({ content }: { content: Content }) {
  return <div><p style={{ whiteSpace: 'pre-wrap' }}>{content.recordingPrompt}</p><RecordingGuidance /></div>;
}
