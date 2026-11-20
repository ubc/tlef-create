import type { OwnedArScavengerTextSlot } from '../../services/api';

export function ArScavengerGuidance() {
  return <>
    <p>AI revises only existing enabled start/end reading and direct marker AdvancedText bodies using the selected course materials. Marker images and patterns, models and resource bytes, positions, native questions, teacher answers, feedback, settings and complete metadata stay protected. AI does not inspect images or models, recognize markers or certify visual answers.</p>
    <p>Open native Preview on a camera-capable device and allow camera access on HTTPS or localhost. A retained child may separately need a microphone. Scan the teacher's original marker to test its saved action. Check camera/device permissions if it cannot open; missing or unrecognized markers are not proof that the reading or answer is correct.</p>
    <p>Scoring follows the saved native activity. Positive automatic grades require the root Quit and show evaluation submission; a child answer or restored progress is not a new root grade. Manual grading stays pending. Zero-maximum and no-Quit-screen activities are ungraded. Check the actual questions, Retry settings, evaluation and reload behavior before sharing.</p>
  </>;
}

export default function ArScavengerReading({ slots, label = 'AR reading text' }: { slots?: ReadonlyArray<OwnedArScavengerTextSlot>; label?: string }) {
  const valid = Array.isArray(slots) && slots.length > 0 && slots.every(slot => slot && typeof slot.id === 'string' && !!slot.id
    && ['introduction', 'body', 'outro'].includes(slot.kind) && typeof slot.label === 'string' && !!slot.label.trim()
    && typeof slot.text === 'string' && !!slot.text.trim()) && new Set(slots.map(slot => slot.id)).size === slots.length;
  return <section aria-label={label}>
    <h4>{label}</h4>
    {valid ? slots.map(slot => <section key={slot.id} aria-label={slot.label}>
      <h5>{slot.label}</h5><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{slot.text}</p>
    </section>) : <p role="status">The complete reading for this saved version is unavailable. Reload the activity or review its original source in Studio; another version's text is not substituted.</p>}
  </section>;
}
