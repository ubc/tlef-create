import type { AuthoringAudioNarration } from '../../../services/api';
import { AudioNarrationFields } from '../../review/AudioNarrationFields';

/** Receives only the authenticated version projection, never a guessed
 * transcript or a private asset reference. Playback stays in StudioPreview. */
export default function NativeAudioNarration({ narration }: { narration?: AuthoringAudioNarration }) {
  if (!narration?.available) return <section aria-label="This version's Audio narration">
    <p role="status">The narration for this version is unavailable. Refresh the activity before reviewing its text. Imported, changed or restored audio may have no verified narration mapping.</p>
  </section>;
  return <section aria-label="This version's Audio narration">
    <p className="input-hint">AI-generated voice · {narration.disclosure}</p>
    <section aria-label="Listening task"><h4>Listening task</h4>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{narration.questionText}</p>
    </section>
    <AudioNarrationFields content={{ narrationText: narration.narrationText }} savedAudioVerified />
    <section aria-label="Activity notes"><h4>Activity notes</h4>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{narration.explanation}</p>
    </section>
  </section>;
}
