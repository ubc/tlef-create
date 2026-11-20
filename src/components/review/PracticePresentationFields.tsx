import { Question } from '../../services/api';

type Content = Question['content'];
export const isPracticePresentationActivity = (type: string) => ['arithmetic-quiz', 'course-presentation'].includes(type);
export const isRuntimeGeneratedActivity = (type: string) => type === 'arithmetic-quiz';
const operations = { addition: 'Addition', subtraction: 'Subtraction', multiplication: 'Multiplication', division: 'Division' };
const levels = { basic: 'Basic (3x = 12)', intermediate: 'Intermediate (4x − 3 = 13)', advanced: 'Advanced (5x + 3 = 3x + 15)' };
const plain = (value: unknown, maximum: number, optional = false) => typeof value === 'string' && value.length <= maximum
  && (optional || !!value.trim()) && !/[\uD800-\uDFFF]/u.test(value)
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value);

export function practicePresentationError(type: string, content: Content, task?: string, explanation?: string): string | null {
  if (task !== undefined && !plain(task, 2000)) return 'Enter a plain-text task up to 2,000 characters, without HTML or links.';
  if (explanation !== undefined && !plain(explanation, 5000, true)) return 'Use a plain-text explanation up to 5,000 characters, without HTML, links or incomplete Unicode characters. You may leave it empty.';
  if (type === 'arithmetic-quiz') {
    if (!plain(content.intro, 100, true)) return 'Use a plain-text introduction up to 100 characters, or leave it empty.';
    if (!['arithmetic', 'linearEquation'].includes(content.quizType) || !Object.prototype.hasOwnProperty.call(operations, content.arithmeticType)
      || !Object.prototype.hasOwnProperty.call(levels, content.equationType)) return 'Choose a supported quiz mode, arithmetic operation and equation level.';
    if (typeof content.useFractions !== 'boolean' || content.quizType === 'arithmetic' && content.useFractions) return 'Fractions are available only for linear equations. Turn them off for arithmetic operations.';
    if (!Number.isInteger(content.maxQuestions) || content.maxQuestions < 2 || content.maxQuestions > 100) return 'Set a maximum of 2–100 problems, using a whole number.';
  } else {
    if (!Array.isArray(content.slides) || !content.slides.length || content.slides.length > 8
      || content.slides.some(slide => !plain(slide.title, 120) || !plain(slide.text, 4000))) return 'Use 1–8 text slides with a title up to 120 characters and text up to 4,000 characters on each slide.';
    if (new Set(content.slides.map(slide => slide.title.trim().normalize('NFC').toLowerCase())).size !== content.slides.length) return 'Use a distinct title for each slide.';
  }
  return null;
}
export const practicePresentationDefault = (type: string): Content => type === 'arithmetic-quiz'
  ? { intro: '', quizType: 'arithmetic', arithmeticType: 'addition', equationType: 'intermediate', useFractions: false, maxQuestions: 20 }
  : { slides: [{ title: '', text: '' }] };

export function PracticePresentationFields({ type, content, onChange }: { type: string; content: Content; onChange: (content: Content) => void }) {
  const slides = content.slides || []; const error = practicePresentationError(type, content);
  const updateSlide = (index: number, field: 'title' | 'text', value: string) => onChange({ ...content, slides: slides.map((slide, position) => position === index ? { ...slide, [field]: value } : slide) });
  const moveSlide = (index: number, delta: number) => { const next = [...slides]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; onChange({ ...content, slides: next }); };
  return <div className="text-activity-fields">
    {type === 'arithmetic-quiz' ? <>
      <p className="input-hint">Use Standalone H5P or Canvas Mixed Activity. This activity generates random problems from these settings when learners play. It scores their responses in the native player; there is no fixed authored problem list or answer key.</p>
      <label className="edit-field">Arithmetic introduction (optional)<textarea className="textarea" maxLength={100} rows={2} value={content.intro || ''} onChange={event => onChange({ ...content, intro: event.target.value })} /></label>
      <label className="edit-field">Quiz mode<select className="select-input" value={content.quizType} onChange={event => onChange({ ...content, quizType: event.target.value as Content['quizType'], ...(event.target.value === 'arithmetic' ? { useFractions: false } : {}) })}><option value="arithmetic">Arithmetic operations</option><option value="linearEquation">Linear equations</option></select></label>
      {content.quizType === 'arithmetic' ? <label className="edit-field">Arithmetic operation<select className="select-input" value={content.arithmeticType} onChange={event => onChange({ ...content, arithmeticType: event.target.value as Content['arithmeticType'] })}>{Object.entries(operations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : <>
        <label className="edit-field">Equation level<select className="select-input" value={content.equationType} onChange={event => onChange({ ...content, equationType: event.target.value as Content['equationType'] })}>{Object.entries(levels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label><input type="checkbox" checked={content.useFractions} onChange={event => onChange({ ...content, useFractions: event.target.checked })} />Enable fractions</label>
      </>}
      <label className="edit-field">Maximum problems<input className="input" type="number" min={2} max={100} step={1} value={content.maxQuestions} onChange={event => onChange({ ...content, maxQuestions: Number(event.target.value) })} /></label>
      <p className="input-hint">This is a ceiling, not a guaranteed count. Multiplication and division have 81 possible native problems, so a maximum above 81 still produces at most 81. Operand ranges and fixed questions cannot be authored here.</p>
    </> : <>
      <p className="input-hint">Text-only Course Presentation. Use Column, Interactive Book, Standalone H5P or Canvas Mixed Activity. Question Set does not support it. These reading slides have no right/wrong answer key or graded questions.</p>
      {slides.map((slide, index) => <fieldset key={index} className="edit-field"><legend>Slide {index + 1}</legend>
        <label className="edit-field">Slide {index + 1} title<textarea className="textarea" maxLength={120} rows={2} value={slide.title} onChange={event => updateSlide(index, 'title', event.target.value)} /></label>
        <label className="edit-field">Slide {index + 1} text<textarea className="textarea" maxLength={4000} rows={5} value={slide.text} onChange={event => updateSlide(index, 'text', event.target.value)} /></label>
        <div className="edit-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={!index} onClick={() => moveSlide(index, -1)}>Move slide {index + 1} up</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={index === slides.length - 1} onClick={() => moveSlide(index, 1)}>Move slide {index + 1} down</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={slides.length <= 1} onClick={() => onChange({ ...content, slides: slides.filter((_, position) => position !== index) })}>Remove slide {index + 1}</button>
        </div>
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={slides.length >= 8} onClick={() => onChange({ ...content, slides: [...slides, { title: '', text: '' }] })}>Add slide</button>
    </>}
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}

export function PracticePresentationContent({ type, content }: { type: string; content: Content }) {
  return type === 'arithmetic-quiz' ? <div>
    <p>Random problems are generated from these settings during playback and scored by the native player. There is no fixed authored answer key.</p>
    {content.intro && <p>{content.intro}</p>}
    <dl><dt>Quiz mode</dt><dd>{content.quizType === 'linearEquation' ? 'Linear equations' : 'Arithmetic operations'}</dd>
      {content.quizType === 'linearEquation' ? <><dt>Equation level</dt><dd>{levels[content.equationType]}</dd><dt>Fractions</dt><dd>{content.useFractions ? 'Enabled' : 'Disabled'}</dd></> : <><dt>Arithmetic operation</dt><dd>{operations[content.arithmeticType]}</dd></>}
      <dt>Maximum problems</dt><dd>{content.maxQuestions} (ceiling)</dd></dl>
    {content.quizType === 'arithmetic' && ['multiplication', 'division'].includes(content.arithmeticType) && <p>The native problem pool contains 81 problems; this may produce fewer than the configured maximum.</p>}
  </div> : <div><p>No right/wrong answer key. Review the reading slides.</p><ol>{content.slides?.map((slide, index) => <li key={index}><h4>{slide.title}</h4><p style={{ whiteSpace: 'pre-wrap' }}>{slide.text}</p></li>)}</ol></div>;
}
