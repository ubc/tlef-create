import { Question } from '../../services/api';
import { useId } from 'react';

type Content = Question['content'];
export const STRUCTURED_TEXT_TYPES = ['structure-strip', 'cornell-notes', 'information-wall', 'personality-quiz',
  'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code'];
export const isStructuredTextActivity = (type: string) => STRUCTURED_TEXT_TYPES.includes(type);
export const isNonGradedTextActivity = (type: string) => isStructuredTextActivity(type) && type !== 'game-map';
const plain = (value: string, max: number) => typeof value === 'string' && !!value.trim() && value.trim().length <= max
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value);
const optional = (value: string | undefined, max: number) => value === undefined || !value.trim() || plain(value, max);
const count = (values: unknown[] | undefined, min: number, max: number) => !!values && values.length >= min && values.length <= max;
const unique = (values: string[]) => new Set(values.map(value => value.trim().normalize('NFC').toLowerCase())).size === values.length;

export function qrTextError(value: string | undefined): string | null {
  const raw = typeof value === 'string' ? value : '';
  const text = raw.trim().normalize('NFC');
  if (raw.length > 1200 || !plain(raw, 1200) || /^(?:mailto|tel|sms|geo|wifi|begin|mecard|matmsg|intent|ftp|ssh|javascript|data):/i.test(text)) {
    return 'Enter plain text within 1,200 UTF-8 bytes (about 400 Chinese characters). Links, contact/action payloads, HTML and media are not supported in this QR activity.';
  }
  const bytes = new TextEncoder().encode(text);
  if (new TextDecoder().decode(bytes) !== text) return 'QR text contains an incomplete Unicode character. Replace it with valid text before saving.';
  if (bytes.length > 1200) return 'Keep QR text within 1,200 UTF-8 bytes (about 400 Chinese characters or 300 emoji). Shorten the text before saving.';
  return null;
}

export function structuredActivityError(type: string, content: Content): string | null {
  if (type === 'structure-strip' && (!count(content.sections, 1, 8) || content.sections?.some(section => !plain(section.title, 120)
    || !plain(section.description, 2000) || !Number.isFinite(section.weight) || section.weight < 1 || section.weight > 10))) return 'Use 1–8 writing sections with a title, guidance and a weight from 1 to 10.';
  if (type === 'cornell-notes' && (!plain(content.readingText || '', 16000) || !optional(content.cuePrompt, 2000)
    || !optional(content.notesPrompt, 2000) || !optional(content.summaryPrompt, 2000))) return 'Add reading text (up to 16,000 characters). Optional cue, notes and summary prompts allow 2,000 characters each.';
  if (type === 'information-wall' && (!count(content.properties, 1, 8) || content.properties?.some(property => !plain(property, 120))
    || !unique(content.properties || []) || !count(content.panels, 1, 12) || content.panels?.some(panel => !plain(panel.title, 120)
      || panel.entries.length !== content.properties?.length || panel.entries.some(entry => !plain(entry, 2000))))) return 'Use 1–8 unique property labels and 1–12 panels. Every panel needs one text entry for each property.';
  if (type === 'personality-quiz') {
    const outcomes = content.personalities || [];
    if (!count(outcomes, 2, 6) || outcomes.some(outcome => !plain(outcome.name, 80) || outcome.name.includes(',') || !plain(outcome.description, 450))
      || !unique(outcomes.map(outcome => outcome.name))) return 'Use 2–6 unique outcome names without commas and a description for each. Outcomes are associations, not correct answers.';
    if (!count(content.personalityQuestions, 1, 8) || content.personalityQuestions?.some(question => !plain(question.question, 2000)
      || !count(question.answers, 2, 6) || !unique(question.answers.map(answer => answer.text)) || question.answers.some(answer => !plain(answer.text, 500) || !count(answer.personalities, 1, 6)
        || !unique(answer.personalities) || answer.personalities.some(name => !outcomes.some(outcome => outcome.name === name))))) return 'Use 1–8 questions with 2–6 answers each. Link every answer to at least one listed outcome.';
    if (outcomes.some(outcome => !content.personalityQuestions?.some(question => question.answers.some(answer => answer.personalities.includes(outcome.name))))) return 'Link every outcome to at least one answer before saving.';
  }
  if (type === 'advent-calendar' && (content.doors?.length !== 24 || content.doors.some(door => !plain(door.title, 120) || !plain(door.text, 2000)))) return 'Complete all 24 text doors. Each door needs a title and text.';
  if (type === 'game-map' && (!count(content.stages, 1, 8) || content.stages?.some(stage => !plain(stage.title, 120) || !plain(stage.question, 2000)
    || !plain(stage.explanation, 2000) || !count(stage.options, 2, 6) || stage.options.some(option => !plain(option.text, 500))
    || !unique(stage.options.map(option => option.text)) || stage.options.filter(option => option.isCorrect).length !== 1))) return 'Use 1–8 stages with 2–6 unique options, exactly one correct answer, and an explanation per stage.';
  if (type === 'impressive-presentation' && (!count(content.slides, 1, 8) || content.slides?.some(slide => !plain(slide.title, 120) || !plain(slide.text, 4000)))) return 'Use 1–8 text slides with a title and text on every slide.';
  if (type === 'kewar-code') return qrTextError(content.encodedText);
  return null;
}

export function structuredActivityDefault(type: string): Content {
  if (type === 'structure-strip') return { sections: [{ title: '', description: '', weight: 1 }] };
  if (type === 'cornell-notes') return { readingText: '', cuePrompt: '', notesPrompt: '', summaryPrompt: '' };
  if (type === 'information-wall') return { properties: ['Description'], panels: [{ title: '', entries: [''] }] };
  if (type === 'personality-quiz') return { personalities: [{ name: '', description: '' }, { name: '', description: '' }],
    personalityQuestions: [{ question: '', answers: [{ text: '', personalities: [] }, { text: '', personalities: [] }] }] };
  if (type === 'advent-calendar') return { doors: Array.from({ length: 24 }, (_, index) => ({ title: `Day ${index + 1}`, text: '' })) };
  if (type === 'game-map') return { stages: [{ title: '', question: '', explanation: '', options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }] }] };
  if (type === 'impressive-presentation') return { slides: [{ title: '', text: '' }] };
  return { encodedText: '' };
}

function Field({ label, value, onChange, max, rows = 2 }: { label: string; value: string; onChange: (value: string) => void; max: number; rows?: number }) {
  return <label className="edit-field">{label}<textarea className="textarea" rows={rows} value={value} maxLength={max} onChange={event => onChange(event.target.value)} /></label>;
}
const replace = <T,>(items: T[], index: number, item: T) => items.map((current, position) => position === index ? item : current);
const moved = <T,>(items: T[], index: number, delta: number) => { const copy = [...items]; [copy[index], copy[index + delta]] = [copy[index + delta], copy[index]]; return copy; };
function RowActions({ label, index, length, onRemove, onMove, minimum = 1 }: { label: string; index: number; length: number; minimum?: number; onRemove: () => void; onMove: (delta: number) => void }) {
  return <div className="edit-actions">
    <button type="button" className="btn btn-outline btn-sm" disabled={index === 0} onClick={() => onMove(-1)}>Move {label} up</button>
    <button type="button" className="btn btn-outline btn-sm" disabled={index === length - 1} onClick={() => onMove(1)}>Move {label} down</button>
    <button type="button" className="btn btn-outline btn-sm" disabled={length <= minimum} onClick={onRemove}>Remove {label}</button>
  </div>;
}

export function StructuredTextActivityFields({ type, content, onChange }: { type: string; content: Content; onChange: (content: Content) => void }) {
  const editorId = useId();
  const sections = content.sections || [];
  const properties = content.properties || [];
  const panels = content.panels || [];
  const outcomes = content.personalities || [];
  const questions = content.personalityQuestions || [];
  const stages = content.stages || [];
  const slides = content.slides || [];
  return <div className="text-activity-fields">
    <p className="input-hint">Text-only activity. Use Standalone H5P or Canvas Mixed Activity.</p>
    {isNonGradedTextActivity(type) && <p className="input-hint">This activity has no right/wrong answer key. Review its text, guidance and learner experience.</p>}
    {type === 'structure-strip' && <>
      {sections.map((section, index) => <fieldset className="edit-field" key={index}><legend>Section {index + 1}</legend>
        <Field label={`Section ${index + 1} title`} value={section.title} max={120} onChange={title => onChange({ ...content, sections: replace(sections, index, { ...section, title }) })} />
        <Field label={`Section ${index + 1} guidance`} value={section.description} max={2000} onChange={description => onChange({ ...content, sections: replace(sections, index, { ...section, description }) })} />
        <label>Section {index + 1} weight<input className="input" type="number" min={1} max={10} step="any" value={section.weight} onChange={event => onChange({ ...content, sections: replace(sections, index, { ...section, weight: Number(event.target.value) }) })} /></label>
        <RowActions label={`section ${index + 1}`} index={index} length={sections.length} onRemove={() => onChange({ ...content, sections: sections.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, sections: moved(sections, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={sections.length >= 8} onClick={() => onChange({ ...content, sections: [...sections, { title: '', description: '', weight: 1 }] })}>Add section</button>
      <p className="input-hint">Weights control relative section lengths. Length feedback does not assess the correctness of the student's writing.</p>
    </>}
    {type === 'cornell-notes' && <>
      <Field label="Reading text" value={content.readingText || ''} max={16000} rows={6} onChange={readingText => onChange({ ...content, readingText })} />
      <Field label="Cue prompt (optional)" value={content.cuePrompt || ''} max={2000} onChange={cuePrompt => onChange({ ...content, cuePrompt })} />
      <Field label="Notes prompt (optional)" value={content.notesPrompt || ''} max={2000} onChange={notesPrompt => onChange({ ...content, notesPrompt })} />
      <Field label="Summary prompt (optional)" value={content.summaryPrompt || ''} max={2000} onChange={summaryPrompt => onChange({ ...content, summaryPrompt })} />
    </>}
    {type === 'information-wall' && <>
      <p className="input-hint">Properties label the same columns on every panel. Adding or removing a property updates all panels.</p>
      {properties.map((property, index) => <div className="edit-field" key={index}>
        <Field label={`Property ${index + 1} label`} value={property} max={120} rows={1} onChange={label => onChange({ ...content, properties: replace(properties, index, label) })} />
        <button type="button" className="btn btn-outline btn-sm" disabled={properties.length <= 1} onClick={() => onChange({ ...content,
          properties: properties.filter((_, position) => position !== index), panels: panels.map(panel => ({ ...panel, entries: panel.entries.filter((_, position) => position !== index) })) })}>Remove property {index + 1}</button>
      </div>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={properties.length >= 8} onClick={() => onChange({ ...content, properties: [...properties, ''], panels: panels.map(panel => ({ ...panel, entries: [...panel.entries, ''] })) })}>Add property</button>
      {panels.map((panel, index) => <fieldset className="edit-field" key={index}><legend>Panel {index + 1}</legend>
        <Field label={`Panel ${index + 1} title`} value={panel.title} max={120} onChange={title => onChange({ ...content, panels: replace(panels, index, { ...panel, title }) })} />
        {properties.map((property, propertyIndex) => <Field key={propertyIndex} label={`Panel ${index + 1}: ${property || `Property ${propertyIndex + 1}`}`} value={panel.entries[propertyIndex] || ''} max={2000}
          onChange={value => onChange({ ...content, panels: replace(panels, index, { ...panel, entries: properties.map((_, position) => position === propertyIndex ? value : panel.entries[position] || '') }) })} />)}
        <RowActions label={`panel ${index + 1}`} index={index} length={panels.length} onRemove={() => onChange({ ...content, panels: panels.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, panels: moved(panels, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={panels.length >= 12} onClick={() => onChange({ ...content, panels: [...panels, { title: '', entries: properties.map(() => '') }] })}>Add panel</button>
    </>}
    {type === 'personality-quiz' && <>
      {outcomes.map((outcome, index) => <fieldset className="edit-field" key={index}><legend>Outcome {index + 1}</legend>
        <Field label={`Outcome ${index + 1} name`} value={outcome.name} max={80} onChange={name => onChange({ ...content, personalities: replace(outcomes, index, { ...outcome, name }),
          personalityQuestions: questions.map(question => ({ ...question, answers: question.answers.map(answer => ({ ...answer, personalities: answer.personalities.map(value => value === outcome.name ? name : value) })) })) })} />
        <Field label={`Outcome ${index + 1} description`} value={outcome.description} max={450} onChange={description => onChange({ ...content, personalities: replace(outcomes, index, { ...outcome, description }) })} />
        <button type="button" className="btn btn-outline btn-sm" disabled={outcomes.length <= 2 || questions.some(question => question.answers.some(answer => answer.personalities.includes(outcome.name)))}
          onClick={() => onChange({ ...content, personalities: outcomes.filter((_, position) => position !== index) })}>Remove outcome {index + 1}</button>
      </fieldset>)}
      <p className="input-hint">To remove a linked outcome, change its answer associations first. Renaming an outcome updates those associations.</p>
      <button type="button" className="btn btn-outline btn-sm" disabled={outcomes.length >= 6} onClick={() => onChange({ ...content, personalities: [...outcomes, { name: '', description: '' }] })}>Add outcome</button>
      {questions.map((question, index) => <fieldset className="edit-field" key={index}><legend>Outcome question {index + 1}</legend>
        <Field label={`Outcome question ${index + 1} text`} value={question.question} max={2000} onChange={text => onChange({ ...content, personalityQuestions: replace(questions, index, { ...question, question: text }) })} />
        {question.answers.map((answer, answerIndex) => <div className="edit-field" key={answerIndex}>
          <Field label={`Question ${index + 1} answer ${answerIndex + 1} text`} value={answer.text} max={500} onChange={text => onChange({ ...content, personalityQuestions: replace(questions, index, { ...question, answers: replace(question.answers, answerIndex, { ...answer, text }) }) })} />
          <fieldset><legend>Question {index + 1} answer {answerIndex + 1} outcome associations</legend>
            {outcomes.map((outcome, outcomeIndex) => <label key={outcomeIndex}><input type="checkbox" disabled={!outcome.name.trim()} checked={answer.personalities.includes(outcome.name)} onChange={event => onChange({ ...content,
              personalityQuestions: replace(questions, index, { ...question, answers: replace(question.answers, answerIndex, { ...answer, personalities: event.target.checked ? [...answer.personalities, outcome.name] : answer.personalities.filter(name => name !== outcome.name) }) }) })} />{outcome.name || `Unnamed outcome ${outcomeIndex + 1}`}</label>)}
          </fieldset>
          <button type="button" className="btn btn-outline btn-sm" disabled={question.answers.length <= 2} onClick={() => onChange({ ...content, personalityQuestions: replace(questions, index, { ...question, answers: question.answers.filter((_, position) => position !== answerIndex) }) })}>Remove question {index + 1} answer {answerIndex + 1}</button>
        </div>)}
        <button type="button" className="btn btn-outline btn-sm" disabled={question.answers.length >= 6} onClick={() => onChange({ ...content, personalityQuestions: replace(questions, index, { ...question, answers: [...question.answers, { text: '', personalities: [] }] }) })}>Add answer to question {index + 1}</button>
        <RowActions label={`question ${index + 1}`} index={index} length={questions.length} onRemove={() => onChange({ ...content, personalityQuestions: questions.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, personalityQuestions: moved(questions, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={questions.length >= 8} onClick={() => onChange({ ...content, personalityQuestions: [...questions, { question: '', answers: [{ text: '', personalities: [] }, { text: '', personalities: [] }] }] })}>Add outcome question</button>
    </>}
    {type === 'advent-calendar' && <>
      <p className="input-hint">The native calendar requires exactly 24 doors. Their array order defines the door numbers.</p>
      {(content.doors || []).map((door, index) => <details className="edit-field" key={index} open={index === 0}><summary>Door {index + 1}: {door.title || 'Untitled'}</summary>
        <Field label={`Door ${index + 1} title`} value={door.title} max={120} onChange={title => onChange({ ...content, doors: replace(content.doors || [], index, { ...door, title }) })} />
        <Field label={`Door ${index + 1} text`} value={door.text} max={2000} onChange={text => onChange({ ...content, doors: replace(content.doors || [], index, { ...door, text }) })} />
      </details>)}
    </>}
    {type === 'game-map' && <>
      <p className="input-hint">Stages form a linear path in this order. Each stage has one scored multiple-choice question.</p>
      {stages.map((stage, index) => <fieldset className="edit-field" key={index}><legend>Stage {index + 1}</legend>
        <Field label={`Stage ${index + 1} title`} value={stage.title} max={120} onChange={title => onChange({ ...content, stages: replace(stages, index, { ...stage, title }) })} />
        <Field label={`Stage ${index + 1} question`} value={stage.question} max={2000} onChange={question => onChange({ ...content, stages: replace(stages, index, { ...stage, question }) })} />
        {stage.options.map((option, optionIndex) => <div className="edit-field" key={optionIndex}>
          <Field label={`Stage ${index + 1} option ${optionIndex + 1}`} value={option.text} max={500} onChange={text => onChange({ ...content, stages: replace(stages, index, { ...stage, options: replace(stage.options, optionIndex, { ...option, text }) }) })} />
          <label><input type="radio" name={`${editorId}-stage-${index}-correct`} checked={option.isCorrect} onChange={() => onChange({ ...content, stages: replace(stages, index, { ...stage, options: stage.options.map((item, position) => ({ ...item, isCorrect: position === optionIndex })) }) })} />Stage {index + 1} correct option {optionIndex + 1}</label>
          <button type="button" className="btn btn-outline btn-sm" disabled={stage.options.length <= 2} onClick={() => onChange({ ...content, stages: replace(stages, index, { ...stage, options: stage.options.filter((_, position) => position !== optionIndex) }) })}>Remove stage {index + 1} option {optionIndex + 1}</button>
        </div>)}
        <button type="button" className="btn btn-outline btn-sm" disabled={stage.options.length >= 6} onClick={() => onChange({ ...content, stages: replace(stages, index, { ...stage, options: [...stage.options, { text: '', isCorrect: false }] }) })}>Add option to stage {index + 1}</button>
        <Field label={`Stage ${index + 1} explanation`} value={stage.explanation} max={2000} onChange={explanation => onChange({ ...content, stages: replace(stages, index, { ...stage, explanation }) })} />
        <RowActions label={`stage ${index + 1}`} index={index} length={stages.length} onRemove={() => onChange({ ...content, stages: stages.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, stages: moved(stages, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={stages.length >= 8} onClick={() => onChange({ ...content, stages: [...stages, { title: '', question: '', explanation: '', options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }] }] })}>Add stage</button>
    </>}
    {type === 'impressive-presentation' && <>
      {slides.map((slide, index) => <fieldset className="edit-field" key={index}><legend>Slide {index + 1}</legend>
        <Field label={`Slide ${index + 1} title`} value={slide.title} max={120} onChange={title => onChange({ ...content, slides: replace(slides, index, { ...slide, title }) })} />
        <Field label={`Slide ${index + 1} text`} value={slide.text} max={4000} rows={4} onChange={text => onChange({ ...content, slides: replace(slides, index, { ...slide, text }) })} />
        <RowActions label={`slide ${index + 1}`} index={index} length={slides.length} onRemove={() => onChange({ ...content, slides: slides.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, slides: moved(slides, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={slides.length >= 8} onClick={() => onChange({ ...content, slides: [...slides, { title: '', text: '' }] })}>Add slide</button>
      <p className="input-hint">This upstream presentation runtime is experimental. Check slide navigation in the native preview.</p>
    </>}
    {type === 'kewar-code' && <><Field label="Encoded text" value={content.encodedText || ''} max={1200} rows={4} onChange={encodedText => onChange({ ...content, encodedText })} />
      <p className="input-hint">The runtime draws a QR code for this text. Use up to 1,200 UTF-8 bytes (about 400 Chinese characters or 300 emoji). Chinese text and emoji are supported; external links and action payloads are not.</p></>}
    {structuredActivityError(type, content) && <p className="input-hint" role="status">{structuredActivityError(type, content)}</p>}
  </div>;
}

export function StructuredTextActivityContent({ type, content }: { type: string; content: Content }) {
  return <div>
    {isNonGradedTextActivity(type) && <p>No right/wrong answer key. Review the activity content and guidance.</p>}
    {type === 'structure-strip' && <ol>{content.sections?.map((section, index) => <li key={index}><strong>{section.title}</strong><p>{section.description}</p><p>Relative length weight: {section.weight}</p></li>)}</ol>}
    {type === 'cornell-notes' && <><p style={{ whiteSpace: 'pre-wrap' }}>{content.readingText}</p><dl><dt>Cue prompt</dt><dd>{content.cuePrompt || 'Use the native default.'}</dd><dt>Notes prompt</dt><dd>{content.notesPrompt || 'Use the native default.'}</dd><dt>Summary prompt</dt><dd>{content.summaryPrompt || 'Use the native default.'}</dd></dl></>}
    {type === 'information-wall' && content.panels?.map((panel, index) => <article key={index}><strong>{panel.title}</strong><dl>{content.properties?.map((property, propertyIndex) => <div key={propertyIndex}><dt>{property}</dt><dd>{panel.entries[propertyIndex]}</dd></div>)}</dl></article>)}
    {type === 'personality-quiz' && <><h4>Outcomes</h4><ul>{content.personalities?.map((outcome, index) => <li key={index}><strong>{outcome.name}</strong>: {outcome.description}</li>)}</ul><ol>{content.personalityQuestions?.map((question, index) => <li key={index}><strong>{question.question}</strong><ul>{question.answers.map((answer, answerIndex) => <li key={answerIndex}>{answer.text} → {answer.personalities.join(', ')}</li>)}</ul></li>)}</ol></>}
    {type === 'advent-calendar' && <ol>{content.doors?.map((door, index) => <li key={index}><strong>{door.title}</strong><p>{door.text}</p></li>)}</ol>}
    {type === 'game-map' && <ol>{content.stages?.map((stage, index) => <li key={index}><strong>{stage.title}</strong><p>{stage.question}</p><ul>{stage.options.map((option, optionIndex) => <li key={optionIndex}>{option.text}{option.isCorrect ? ' (Correct)' : ''}</li>)}</ul><p>{stage.explanation}</p></li>)}</ol>}
    {type === 'impressive-presentation' && <ol>{content.slides?.map((slide, index) => <li key={index}><strong>{slide.title}</strong><p style={{ whiteSpace: 'pre-wrap' }}>{slide.text}</p></li>)}</ol>}
    {type === 'kewar-code' && <><strong>QR encoded text</strong><pre style={{ whiteSpace: 'pre-wrap' }}>{content.encodedText}</pre></>}
  </div>;
}
