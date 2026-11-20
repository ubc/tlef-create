import type { AuthoringIFrameText } from '../../../services/api';

/** Displays only the authenticated projection verified for this selected
 * version's native TXT document. Playback remains in StudioPreview. */
export default function NativeIFrameReading({ reading }: { reading?: AuthoringIFrameText }) {
  if (!reading?.available) return <section aria-label="This version's IFrame reading">
    <p role="status">The reading for this version is unavailable. Refresh the activity before reviewing its text. Imported or changed documents may have no verified reading mapping.</p>
  </section>;
  return <section aria-label="This version's IFrame reading">
    <p className="input-hint">Verified text for this version's saved document. This embedded reading is ungraded.</p>
    <section aria-label="Reading task"><h4>Reading task</h4>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reading.questionText}</p>
    </section>
    <section aria-label="Reading text"><h4>Reading text (read only)</h4>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reading.readingText}</p>
    </section>
    <section aria-label="Activity notes"><h4>Activity notes</h4>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reading.explanation}</p>
    </section>
    <p className="input-hint">To change this native reading, start a new task and generate a new complete reading proposal. Revising an existing native document is not supported yet. In native Preview, scroll inside the reading frame to reach the last paragraph.</p>
  </section>;
}
