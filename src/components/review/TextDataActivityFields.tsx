import { useId } from 'react';
import { Question } from '../../services/api';

type Content = Question['content'];
export const isTextDataActivity = (type: string) => ['h5p-summary', 'questionnaire', 'timeline', 'chart'].includes(type);
export const isNonGradedTextDataActivity = (type: string) => ['questionnaire', 'timeline', 'chart'].includes(type);
const normalized = (value: string) => value.trim().normalize('NFC');
const plain = (value: string, maximum: number, optional = false) => typeof value === 'string'
  && (optional || !!normalized(value)) && value.length <= maximum && !/[\uD800-\uDFFF]/u.test(value)
  && !/<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value);
const unique = (values: string[]) => new Set(values.map(value => normalized(value).toLowerCase())).size === values.length;

export function timelineDateOrder(value: string): number | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/);
  if (!match) return null;
  const year = Number(match[1]); const month = Number(match[2] || 1); const day = Number(match[3] || 1);
  if (year < 1 || year > 9999) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (day > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]) return null;
  return year * 10000 + month * 100 + day;
}

export function textDataActivityError(type: string, content: Content, task?: string): string | null {
  if (task !== undefined && !plain(task, 2000)) return 'Enter a plain-text task up to 2,000 characters, without HTML or links.';
  if (type === 'h5p-summary') {
    const groups = content.statementGroups || [];
    if (!plain(content.intro || '', 2000, true)) return 'Use a plain-text summary introduction up to 2,000 characters.';
    if (!groups.length || groups.length > 8) return 'Use 1–8 statement groups.';
    for (const [index, group] of groups.entries()) {
      if (group.statements.length < 2 || group.statements.length > 6 || group.statements.some(statement => !plain(statement, 1000))) return `Group ${index + 1} needs 2–6 plain-text statements, up to 1,000 characters each.`;
      if (!unique(group.statements)) return `Use distinct statements in group ${index + 1}.`;
      if (!plain(group.tip || '', 1000, true)) return `Group ${index + 1} hint must use plain text up to 1,000 characters.`;
    }
  }
  if (type === 'questionnaire') {
    const items = content.questionnaireItems || [];
    if (!items.length || items.length > 8) return 'Use 1–8 questionnaire items.';
    for (const [index, item] of items.entries()) {
      if (!['open-ended', 'single-choice', 'multiple-choice'].includes(item.kind) || !plain(item.question, 2000) || typeof item.required !== 'boolean') return `Survey item ${index + 1} needs a supported type, plain-text question and required-field setting.`;
      if (item.kind === 'open-ended') {
        if (item.choices.length) return `Open-ended item ${index + 1} must not contain answer choices.`;
      } else if (item.choices.length < 2 || item.choices.length > 6 || item.choices.some(choice => !plain(choice, 500)) || !unique(item.choices)) return `Survey item ${index + 1} needs 2–6 distinct plain-text choices, up to 500 characters each.`;
    }
  }
  if (type === 'timeline') {
    const events = content.events || [];
    if (!plain(content.title || '', 120) || !plain(content.introduction || '', 4000, true)) return 'Add a timeline title up to 120 characters and optional plain-text introduction up to 4,000 characters.';
    if (!events.length || events.length > 12) return 'Use 1–12 timeline events.';
    let previous = 0;
    for (const [index, event] of events.entries()) {
      const start = timelineDateOrder(event.startDate); const end = event.endDate ? timelineDateOrder(event.endDate) : null;
      if (start === null || (event.endDate && (end === null || end < start))) return `Event ${index + 1} needs a valid start date and an optional end date on or after it. Use YYYY, YYYY-MM or YYYY-MM-DD (years 0001–9999).`;
      if (start < previous) return 'Put timeline events in ascending order by their start date.';
      previous = start;
      if (!plain(event.title, 120) || !plain(event.description, 2000)) return `Event ${index + 1} needs a title up to 120 characters and plain-text description up to 2,000 characters.`;
    }
  }
  if (type === 'chart') {
    const data = content.data || [];
    if (!['bar', 'pie'].includes(content.chartType || '') || !plain(content.description || '', 2000, true)) return 'Choose a bar or pie chart and use a plain-text description up to 2,000 characters.';
    if (!data.length || data.length > 12 || data.some(item => !plain(item.label, 120)) || !unique(data.map(item => item.label))) return 'Use 1–12 data items with distinct plain-text labels up to 120 characters.';
    if (data.some(item => !Number.isFinite(item.value) || item.value < 0.0001 || item.value > 1_000_000_000 || Math.round(item.value * 10000) / 10000 !== item.value)) return 'Each chart value must be between 0.0001 and 1,000,000,000, with at most four decimal places.';
  }
  return null;
}

export function textDataActivityDefault(type: string): Content {
  if (type === 'h5p-summary') return { intro: 'Choose the correct statement.', statementGroups: [{ statements: ['', ''], tip: '' }] };
  if (type === 'questionnaire') return { questionnaireItems: [{ kind: 'open-ended', question: '', choices: [], required: false }] };
  if (type === 'timeline') return { title: '', introduction: '', events: [{ startDate: '', endDate: '', title: '', description: '' }] };
  return { chartType: 'bar', description: 'Chart', data: [{ label: '', value: 1 }] };
}
export const textDataActivityAnswer = (type: string, content: Content): string[][] | null => type === 'h5p-summary'
  ? (content.statementGroups || []).map(group => [group.statements[0] || '']) : null;

function Field({ label, value, maximum, onChange, rows = 2, placeholder }: { label: string; value: string; maximum: number; onChange: (value: string) => void; rows?: number; placeholder?: string }) {
  return <label className="edit-field">{label}<textarea className="textarea" rows={rows} maxLength={maximum} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)} /></label>;
}
const replace = <T,>(items: T[], index: number, value: T) => items.map((item, position) => position === index ? value : item);
const move = <T,>(items: T[], index: number, delta: number) => { const next = [...items]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; return next; };
function RowActions({ label, index, length, onMove, onRemove }: { label: string; index: number; length: number; onMove: (delta: number) => void; onRemove: () => void }) {
  return <div className="edit-actions">
    <button type="button" className="btn btn-outline btn-sm" disabled={index === 0} onClick={() => onMove(-1)}>Move {label} up</button>
    <button type="button" className="btn btn-outline btn-sm" disabled={index === length - 1} onClick={() => onMove(1)}>Move {label} down</button>
    <button type="button" className="btn btn-outline btn-sm" disabled={length <= 1} onClick={onRemove}>Remove {label}</button>
  </div>;
}

export function TextDataActivityFields({ type, content, onChange }: { type: string; content: Content; onChange: (content: Content) => void }) {
  const editorId = useId(); const groups = content.statementGroups || []; const survey = content.questionnaireItems || []; const events = content.events || []; const data = content.data || [];
  const error = textDataActivityError(type, content);
  return <div className="text-activity-fields">
    <p className="input-hint">Text-only activity. Use Column, Interactive Book, Standalone H5P or Canvas Mixed Activity. Question Set does not support this type.</p>
    {isNonGradedTextDataActivity(type) && <p className="input-hint">This activity has no right/wrong answer key.</p>}
    {type === 'h5p-summary' && <>
      <p className="input-hint">H5P Summary asks learners to choose the correct statement in each group. The existing Summary type presents accordion notes.</p>
      <Field label="Summary introduction" value={content.intro || ''} maximum={2000} onChange={intro => onChange({ ...content, intro })} />
      {groups.map((group, index) => <fieldset className="edit-field" key={index}><legend>Statement group {index + 1}</legend>
        {group.statements.map((statement, statementIndex) => <div className="edit-field" key={statementIndex}>
          <Field label={`Group ${index + 1} statement ${statementIndex + 1}`} value={statement} maximum={1000} onChange={value => onChange({ ...content, statementGroups: replace(groups, index, { ...group, statements: replace(group.statements, statementIndex, value) }) })} />
          <label><input type="radio" name={`${editorId}-summary-${index}`} checked={statementIndex === 0} onChange={() => onChange({ ...content, statementGroups: replace(groups, index, { ...group, statements: [statement, ...group.statements.filter((_, position) => position !== statementIndex)] }) })} />Group {index + 1} correct statement {statementIndex + 1}</label>
          <button type="button" className="btn btn-outline btn-sm" disabled={group.statements.length <= 2 || statementIndex === 0} onClick={() => onChange({ ...content, statementGroups: replace(groups, index, { ...group, statements: group.statements.filter((_, position) => position !== statementIndex) }) })}>Remove group {index + 1} statement {statementIndex + 1}</button>
        </div>)}
        <button type="button" className="btn btn-outline btn-sm" disabled={group.statements.length >= 6} onClick={() => onChange({ ...content, statementGroups: replace(groups, index, { ...group, statements: [...group.statements, ''] }) })}>Add statement to group {index + 1}</button>
        <Field label={`Group ${index + 1} hint (optional)`} value={group.tip || ''} maximum={1000} onChange={tip => onChange({ ...content, statementGroups: replace(groups, index, { ...group, tip }) })} />
        <RowActions label={`statement group ${index + 1}`} index={index} length={groups.length} onRemove={() => onChange({ ...content, statementGroups: groups.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, statementGroups: move(groups, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={groups.length >= 8} onClick={() => onChange({ ...content, statementGroups: [...groups, { statements: ['', ''], tip: '' }] })}>Add statement group</button>
      <p className="input-hint">Selecting a correct statement moves it to the first position and updates its answer key. Choose another correct statement before removing the current one.</p>
      <p className="input-hint">The native player shuffles the choices. A group earns one point when answered correctly on the first try; correcting a mistake lets learners continue but does not restore that point. Leave the introduction blank to use “Choose the correct statement.”</p>
    </>}
    {type === 'questionnaire' && <>
      <p className="input-hint">Collect opinions or open responses. Choices describe possible responses, not correct answers.</p>
      {survey.map((item, index) => <fieldset className="edit-field" key={index}><legend>Survey item {index + 1}</legend>
        <label className="edit-field">Survey item {index + 1} type<select className="select-input" value={item.kind} onChange={event => {
          const kind = event.target.value as typeof item.kind;
          onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, kind, choices: kind === 'open-ended' ? [] : item.choices.length >= 2 ? item.choices : ['', ''] }) });
        }}><option value="open-ended">Open response</option><option value="single-choice">Choose one response</option><option value="multiple-choice">Choose several responses</option></select></label>
        <Field label={`Survey item ${index + 1} question`} value={item.question} maximum={2000} onChange={question => onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, question }) })} />
        <label><input type="checkbox" checked={item.required} onChange={event => onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, required: event.target.checked }) })} />Survey item {index + 1} required</label>
        {item.kind !== 'open-ended' && <>
          {item.choices.map((choice, choiceIndex) => <div className="edit-field" key={choiceIndex}>
            <Field label={`Survey item ${index + 1} choice ${choiceIndex + 1}`} value={choice} maximum={500} onChange={value => onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, choices: replace(item.choices, choiceIndex, value) }) })} />
            <button type="button" className="btn btn-outline btn-sm" disabled={item.choices.length <= 2} onClick={() => onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, choices: item.choices.filter((_, position) => position !== choiceIndex) }) })}>Remove survey item {index + 1} choice {choiceIndex + 1}</button>
          </div>)}
          <button type="button" className="btn btn-outline btn-sm" disabled={item.choices.length >= 6} onClick={() => onChange({ ...content, questionnaireItems: replace(survey, index, { ...item, choices: [...item.choices, ''] }) })}>Add choice to survey item {index + 1}</button>
        </>}
        <RowActions label={`survey item ${index + 1}`} index={index} length={survey.length} onRemove={() => onChange({ ...content, questionnaireItems: survey.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, questionnaireItems: move(survey, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={survey.length >= 8} onClick={() => onChange({ ...content, questionnaireItems: [...survey, { kind: 'open-ended', question: '', choices: [], required: false }] })}>Add survey item</button>
    </>}
    {type === 'timeline' && <>
      <Field label="Timeline title" value={content.title || ''} maximum={120} onChange={title => onChange({ ...content, title })} />
      <Field label="Timeline introduction (optional)" value={content.introduction || ''} maximum={4000} rows={4} onChange={introduction => onChange({ ...content, introduction })} />
      <p className="input-hint">Use YYYY, YYYY-MM or YYYY-MM-DD and keep events in ascending order. Use only the date precision known from your source.</p>
      {events.map((item, index) => <fieldset className="edit-field" key={index}><legend>Event {index + 1}</legend>
        <Field label={`Event ${index + 1} start date`} value={item.startDate} maximum={10} rows={1} placeholder="YYYY, YYYY-MM or YYYY-MM-DD" onChange={startDate => onChange({ ...content, events: replace(events, index, { ...item, startDate }) })} />
        <Field label={`Event ${index + 1} end date (optional)`} value={item.endDate} maximum={10} rows={1} placeholder="Leave empty for a single date" onChange={endDate => onChange({ ...content, events: replace(events, index, { ...item, endDate }) })} />
        <Field label={`Event ${index + 1} title`} value={item.title} maximum={120} onChange={title => onChange({ ...content, events: replace(events, index, { ...item, title }) })} />
        <Field label={`Event ${index + 1} description`} value={item.description} maximum={2000} onChange={description => onChange({ ...content, events: replace(events, index, { ...item, description }) })} />
        <RowActions label={`event ${index + 1}`} index={index} length={events.length} onRemove={() => onChange({ ...content, events: events.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, events: move(events, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={events.length >= 12} onClick={() => onChange({ ...content, events: [...events, { startDate: '', endDate: '', title: '', description: '' }] })}>Add event</button>
    </>}
    {type === 'chart' && <>
      <label className="edit-field">Chart type<select className="select-input" value={content.chartType || 'bar'} onChange={event => onChange({ ...content, chartType: event.target.value as 'bar' | 'pie' })}><option value="bar">Bar chart</option><option value="pie">Pie chart</option></select></label>
      <Field label="Chart description" value={content.description || ''} maximum={2000} onChange={description => onChange({ ...content, description })} />
      <p className="input-hint">Use positive source values, from 0.0001 to 1,000,000,000, with at most four decimal places. The chart displays data without scoring a response.</p>
      <p className="input-hint">Pie data must be comparable parts of one whole, using the same unit. Do not change zero, negative or missing source values to make them fit. Leave the description blank to use “Chart”.</p>
      {data.map((item, index) => <fieldset className="edit-field" key={index}><legend>Data item {index + 1}</legend>
        <Field label={`Data item ${index + 1} label`} value={item.label} maximum={120} onChange={label => onChange({ ...content, data: replace(data, index, { ...item, label }) })} />
        <label className="edit-field">Data item {index + 1} value<input className="input" type="number" min={0.0001} max={1_000_000_000} step={0.0001} value={item.value} onChange={event => onChange({ ...content, data: replace(data, index, { ...item, value: Number(event.target.value) }) })} /></label>
        <RowActions label={`data item ${index + 1}`} index={index} length={data.length} onRemove={() => onChange({ ...content, data: data.filter((_, position) => position !== index) })} onMove={delta => onChange({ ...content, data: move(data, index, delta) })} />
      </fieldset>)}
      <button type="button" className="btn btn-outline btn-sm" disabled={data.length >= 12} onClick={() => onChange({ ...content, data: [...data, { label: '', value: 1 }] })}>Add data item</button>
    </>}
    {error && <p className="input-hint" role="status">{error}</p>}
  </div>;
}

export function TextDataActivityContent({ type, content }: { type: string; content: Content }) {
  return <div>
    {isNonGradedTextDataActivity(type) && <p>No right/wrong answer key. Review the activity content.</p>}
    {type === 'h5p-summary' && <><p>{content.intro?.trim() || 'Choose the correct statement.'}</p><ol>{content.statementGroups?.map((group, index) => <li key={index}><strong>Statement group {index + 1}</strong><ul>{group.statements.map((statement, statementIndex) => <li key={statementIndex}>{statement}{statementIndex === 0 ? ' (Correct)' : ''}</li>)}</ul>{group.tip && <p>Hint: {group.tip}</p>}</li>)}</ol></>}
    {type === 'questionnaire' && <ol>{content.questionnaireItems?.map((item, index) => <li key={index}><strong>{item.question}</strong><p>{item.kind === 'open-ended' ? 'Open response' : item.kind === 'single-choice' ? 'Choose one response' : 'Choose several responses'}{item.required ? ' · Required' : ' · Optional'}</p>{item.choices.length > 0 && <ul>{item.choices.map((choice, choiceIndex) => <li key={choiceIndex}>{choice}</li>)}</ul>}</li>)}</ol>}
    {type === 'timeline' && <><h4>{content.title}</h4><p style={{ whiteSpace: 'pre-wrap' }}>{content.introduction}</p><ol>{content.events?.map((item, index) => <li key={index}><strong>{item.startDate}{item.endDate ? ` – ${item.endDate}` : ''}: {item.title}</strong><p>{item.description}</p></li>)}</ol></>}
    {type === 'chart' && <><p>{content.chartType === 'pie' ? 'Pie chart' : 'Bar chart'}: {content.description?.trim() || 'Chart'}</p><table><thead><tr><th>Label</th><th>Value</th></tr></thead><tbody>{content.data?.map((item, index) => <tr key={index}><th scope="row">{item.label}</th><td>{item.value}</td></tr>)}</tbody></table></>}
  </div>;
}
