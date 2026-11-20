import type { Question } from '../../services/api';

type Content = Question['content'];
export const isIFrameReadingActivity = (type: string) => type === 'iframe-embed';
const validText = (value: unknown, maximum: number, optional = false) => {
  if (typeof value !== 'string' || /[\uD800-\uDFFF]/u.test(value)
    || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFEFF]/u.test(value)) return false;
  const normalized = value.trim().normalize('NFC');
  return value.length <= maximum && normalized.length <= maximum && (optional || !!normalized)
    && new TextEncoder().encode(value).length <= maximum * 3 && new TextEncoder().encode(normalized).length <= maximum * 3;
};

export function iframeReadingError(content: Content, task?: string, notes?: string): string | null {
  if (task !== undefined && !validText(task, 2000)) return 'Enter a task of 1–2,000 characters using complete Unicode text, without control characters.';
  if (notes !== undefined && !validText(notes, 5000, true)) return 'Use activity notes up to 5,000 characters, without control characters. You may leave them empty.';
  if (!validText(content.readingText, 6000)) return 'Enter reading text of 1–6,000 characters using complete Unicode text, without control characters.';
  return null;
}

export const iframeReadingDefault = (): Content => ({ readingText: '' });
export function IFrameReadingFields({ content, onChange }: { content: Content; onChange: (content: Content) => void }) {
  const error = iframeReadingError(content);
  return <div className="text-activity-fields">
    <p className="input-hint">IFrame Embed is an ungraded embedded reading. Enter the complete reading text; CREATE saves a local text document. No web address, image, media template or answer key is needed.</p>
    <label className="edit-field">Reading text<textarea className="textarea" rows={10} maxLength={6000}
      value={content.readingText || ''} onChange={event => onChange({ readingText: event.target.value })} /></label>
    <p className="input-hint">Text such as &lt;example&gt; is displayed literally. Use Column, Interactive Book, Standalone H5P or Canvas Mixed Activity. Question Set and Course Presentation do not support this activity.</p>
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}

export function IFrameReadingContent({ content }: { content: Content }) {
  return <div>
    <p className="input-hint">Ungraded embedded reading; no answer key or learner score.</p>
    <section aria-label="Reading text" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{content.readingText}</section>
  </div>;
}
