export interface AudioNarrationContent {
  narrationText?: string;
  audioSynthesisReceiptId?: string;
}

export interface AudioNarrationFieldsProps {
  content: AudioNarrationContent;
  isEditing?: boolean;
  onRegenerate?: () => void;
  savedAudioVerified?: boolean;
}

const spokenDisclosure = 'This audio uses an AI-generated voice.\n\n';

/** Displays the saved script without changing its binding to generated audio.
 * Playback stays in the native H5P preview; a receipt is not a playback URL. */
export function AudioNarrationFields({ content, isEditing = false, onRegenerate, savedAudioVerified = false }: AudioNarrationFieldsProps) {
  const narration = content.narrationText || '';
  const hasNarration = Boolean(narration.trim());
  const hasSavedReference = savedAudioVerified || Boolean(content.audioSynthesisReceiptId?.trim());
  const hasDisclosure = narration.startsWith(spokenDisclosure) && Boolean(narration.slice(spokenDisclosure.length).trim());

  return <section className="text-activity-fields" aria-label="Audio narration">
    <p className="input-hint">This is an ungraded listening activity. It has no answer key or learner score.</p>
    <p className="input-hint" role="status">
      {savedAudioVerified
        ? 'This version’s saved audio was verified against its reviewed narration. Check playback in the native H5P preview.'
        : hasSavedReference
        ? 'A saved generated audio reference is present. Check playback in the native H5P preview.'
        : 'No saved generated audio is attached.'}
    </p>
    <section aria-label="Narration script">
      <h4>Narration script (read only)</h4>
      {hasNarration
        ? <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{narration}</p>
        : <p>No narration script is available.</p>}
    </section>
    {hasNarration && !hasDisclosure && <p className="input-hint" role="alert">
      The narration is missing its opening AI voice disclosure. Regenerate the narration and audio before using it.
    </p>}
    <p className="input-hint">
      {isEditing ? 'The narration script stays read only in this editor.' : 'The narration script is read only.'}{' '}
      To change it, regenerate the narration and audio together. The new script must be reviewed and synthesized again; the previous audio cannot be reused for changed text.
    </p>
    {hasSavedReference && <p className="input-hint">
      In the native H5P preview, use Play or Pause and the progress bar to seek or return to the beginning. This panel does not play audio.
    </p>}
    {onRegenerate && <button type="button" className="btn btn-outline btn-sm" onClick={() => onRegenerate()}>
      Regenerate narration and audio
    </button>}
  </section>;
}
