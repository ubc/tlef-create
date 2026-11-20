import type { OwnedImageDescriptionSlot } from '../../services/api';

interface Props {
  slots?: ReadonlyArray<OwnedImageDescriptionSlot>;
  label?: string;
  unavailableMessage?: string;
  emptyMessage?: string;
}

/** The server supplies plain display text from the actual selected version. */
export default function OwnedImageDescriptions({ slots, label = 'Saved image descriptions', unavailableMessage,
  emptyMessage = 'This version has no existing alternative or hover text to revise.' }: Props) {
  if (!Array.isArray(slots) || !slots.every(slot => slot !== null && typeof slot === 'object'
    && (slot.kind === 'alt' || slot.kind === 'title') && typeof slot.label === 'string' && typeof slot.text === 'string')) return unavailableMessage ? <p role="status">{unavailableMessage}</p> : null;
  if (!slots.length) return <p role="status">{emptyMessage}</p>;
  return <section aria-label={label}>
    <p>Existing image descriptions · read only</p>
    <dl>{slots.map((slot, index) => <div key={`${slot.kind}:${index}`}>
      <dt>{slot.label} · {slot.kind === 'alt' ? 'Alternative text' : 'Hover text'}</dt>
      <dd style={{ whiteSpace: 'pre-wrap' }}>{slot.text}</dd>
    </div>)}</dl>
  </section>;
}
