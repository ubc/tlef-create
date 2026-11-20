// Text-only authoring fields; native placement and element IDs belong to the converter.
export interface TextDragDropPair {
  draggableText: string;
  dropZoneLabel: string;
  explanation: string;
  tip?: string;
}
export interface TextDragDropContent { dropPairs: TextDragDropPair[] }
export const isTextDragDropActivity = (type: string) => type === 'drag-and-drop';
const normalized = (value: string) => value.trim().normalize('NFC');
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const plain = (value: unknown, maximum: number, optional = false): value is string => typeof value === 'string' && (optional || !!value.trim()) && value.length <= maximum
  && !/[\uD800-\uDFFF]/u.test(value)
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|file:\/\/)/i.test(value);

export function textDragDropError(content: unknown, task?: string, explanation?: string): string | null {
  if (task !== undefined && !plain(task, 2000)) return 'Enter plain-text task instructions up to 2,000 characters, without HTML, links or incomplete Unicode characters.';
  if (explanation !== undefined && !plain(explanation, 5000, true)) return 'Use a plain-text explanation up to 5,000 characters, without HTML, links or incomplete Unicode characters. You may leave it empty.';
  if (!object(content) || Object.keys(content).some(key => key !== 'dropPairs') || !Array.isArray(content.dropPairs)
    || content.dropPairs.length < 2 || content.dropPairs.length > 6) return 'Use 2–6 complete text pairs. Images, media and other activity settings are not supported here.';
  for (const [index, pair] of content.dropPairs.entries()) {
    if (!object(pair) || Object.keys(pair).some(key => !['draggableText', 'dropZoneLabel', 'explanation', 'tip'].includes(key))) return `Pair ${index + 1} supports only draggable text, a drop-zone label, an explanation and an optional hint.`;
    if (!plain(pair.draggableText, 120)) return `Pair ${index + 1} needs draggable plain text up to 120 characters.`;
    if (!plain(pair.dropZoneLabel, 160)) return `Pair ${index + 1} needs a plain-text drop-zone label up to 160 characters.`;
    if (!plain(pair.explanation, 1000)) return `Pair ${index + 1} needs a plain-text explanation up to 1,000 characters.`;
    if (pair.tip !== undefined && !plain(pair.tip, 500, true)) return `Pair ${index + 1} hint must use plain text up to 500 characters, or be left empty.`;
  }
  for (const key of ['draggableText', 'dropZoneLabel']) {
    const values = content.dropPairs.map(pair => normalized(pair[key]).toLowerCase());
    if (new Set(values).size !== values.length) return key === 'draggableText' ? 'Use a distinct draggable text for each pair.' : 'Use a distinct drop-zone label for each pair.';
  }
  return null;
}

const blankPair = (): TextDragDropPair => ({ draggableText: '', dropZoneLabel: '', explanation: '', tip: '' });
export const textDragDropDefault = (): TextDragDropContent => ({ dropPairs: [blankPair(), blankPair()] });
export const textDragDropAnswer = (content: TextDragDropContent): string[][] => content.dropPairs.map(pair => [normalized(pair.draggableText), normalized(pair.dropZoneLabel)]);

export function TextDragDropFields({ content, onChange }: { content: TextDragDropContent; onChange: (content: TextDragDropContent) => void }) {
  const pairs = content.dropPairs || [];
  const error = textDragDropError(content);
  const updatePair = (index: number, field: keyof TextDragDropPair, value: string) => onChange({ ...content, dropPairs: pairs.map((pair, position) => position === index ? { ...pair, [field]: value } : pair) });
  const movePair = (index: number, delta: number) => {
    const next = [...pairs]; [next[index], next[index + delta]] = [next[index + delta], next[index]];
    onChange({ ...content, dropPairs: next });
  };
  return <div className="text-activity-fields">
    <p className="input-hint">Text Drag and Drop uses 2–6 one-to-one text pairs. Each draggable belongs to its labelled drop zone; keep the texts and labels distinct. No image, audio or generated media is required.</p>
    <p className="input-hint">Choose GAMIFY. Column, Interactive Book, Question Set, Standalone H5P and Canvas Mixed Activity support this text-only activity. Play it in the native Preview to check drag, answer feedback and Retry.</p>
    {pairs.map((pair, index) => <fieldset className="edit-field" key={index}><legend>Pair {index + 1}</legend>
      <label className="edit-field">Pair {index + 1} draggable text<textarea className="textarea" rows={2} maxLength={120} value={pair.draggableText} onChange={event => updatePair(index, 'draggableText', event.target.value)} /></label>
      <label className="edit-field">Pair {index + 1} drop-zone label<textarea className="textarea" rows={2} maxLength={160} value={pair.dropZoneLabel} onChange={event => updatePair(index, 'dropZoneLabel', event.target.value)} /></label>
      <label className="edit-field">Pair {index + 1} explanation<textarea className="textarea" rows={3} maxLength={1000} value={pair.explanation} onChange={event => updatePair(index, 'explanation', event.target.value)} /></label>
      <label className="edit-field">Pair {index + 1} hint (optional)<textarea className="textarea" rows={2} maxLength={500} value={pair.tip || ''} onChange={event => updatePair(index, 'tip', event.target.value)} /></label>
      <div className="edit-actions">
        <button type="button" className="btn btn-outline btn-sm" disabled={!index} onClick={() => movePair(index, -1)}>Move pair {index + 1} up</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={index === pairs.length - 1} onClick={() => movePair(index, 1)}>Move pair {index + 1} down</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={pairs.length <= 2} onClick={() => onChange({ ...content, dropPairs: pairs.filter((_, position) => position !== index) })}>Remove pair {index + 1}</button>
      </div>
    </fieldset>)}
    <button type="button" className="btn btn-outline btn-sm" disabled={pairs.length >= 6} onClick={() => onChange({ ...content, dropPairs: [...pairs, blankPair()] })}>Add text pair</button>
    <p className="input-hint">The pair mappings determine the correct answers. Edit both sides together and keep each explanation grounded in the source; learner choices are scored in the native activity.</p>
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}

export function TextDragDropContentView({ content }: { content: TextDragDropContent }) {
  return <div><p>Review the text pairs and explanations, then play the drag interaction in the native H5P Preview. No image is required.</p>
    <ol>{content.dropPairs?.map((pair, index) => <li key={index}><p><strong>{pair.draggableText}</strong> → {pair.dropZoneLabel}</p><p style={{ whiteSpace: 'pre-wrap' }}>{pair.explanation}</p>{pair.tip && <p>Hint: {pair.tip}</p>}</li>)}</ol>
  </div>;
}
