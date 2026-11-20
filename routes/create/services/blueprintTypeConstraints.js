import { getH5PTypesForContainer, getH5PTypeAdapter } from '../config/h5pTypeAdapterRegistry.js';
import { TEXT_LESSON_DEFINITIONS } from './textLessonContracts.js';
import { SPEECH_ACTIVITY_TYPES } from './speechActivityContracts.js';
import { DATA_ACTIVITY_DEFINITIONS } from './dataActivityContracts.js';
import { PRACTICE_PRESENTATION_DEFINITIONS } from './practicePresentationContracts.js';
import { AUDIO_RECORDER_TYPE } from './audioRecorderContracts.js';
import { TEXT_DRAG_DROP_TYPE } from './textDragDropContracts.js';
import { AUDIO_NARRATION_TYPE } from './audioNarrationContracts.js';

const formats = new Set(['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity']);
const additions = { support: ['flashcards', AUDIO_RECORDER_TYPE, AUDIO_NARRATION_TYPE, 'iframe-embed'], assess: ['advanced-blanks', ...SPEECH_ACTIVITY_TYPES], gamify: ['find-the-words', TEXT_DRAG_DROP_TYPE] };
for (const [type, definition] of Object.entries(TEXT_LESSON_DEFINITIONS)) additions[definition.purpose].push(type);
for (const [type, definition] of Object.entries(DATA_ACTIVITY_DEFINITIONS)) additions[definition.purpose].push(type);
for (const [type, definition] of Object.entries(PRACTICE_PRESENTATION_DEFINITIONS)) additions[definition.purpose].push(type);

// Resolve at request time so existing system templates gain new adapters
// without overwriting saved instructor/course prompt overrides.
export function blueprintTypeConstraints({ targetFormat, approach, allowedTypes, customRules = false, selectedTypes = [] }) {
  if (targetFormat === undefined) return null;
  if (!formats.has(targetFormat)) throw Object.assign(new Error('Choose a supported delivery format.'), { code: 'VALIDATION_ERROR', status: 400 });
  // Media-template rows require an explicit owned binding; automatic planning cannot invent one.
  const compatible = getH5PTypesForContainer(targetFormat).filter(type => !getH5PTypeAdapter(type)?.requiresNativeTemplate);
  const preferred = selectedTypes.length
    ? selectedTypes
    : Array.isArray(allowedTypes) ? [...allowedTypes] : [...compatible];
  if (!customRules && !selectedTypes.length) preferred.push(...(additions[approach] || []));
  const types = [...new Set(preferred)].filter(type => compatible.includes(type));
  if (selectedTypes.length && (types.length !== selectedTypes.length
    || (customRules && Array.isArray(allowedTypes) && types.some(type => !allowedTypes.includes(type))))) {
    throw Object.assign(new Error('Some selected question types are unavailable for this layout or the saved type rules. Change the selection and try again.'), { code: 'VALIDATION_ERROR', status: 400 });
  }
  if (!types.length) throw Object.assign(new Error('The teaching-purpose type rules have no compatible activity for this layout. Choose another layout or update the type rules.'), { code: 'VALIDATION_ERROR', status: 400 });
  return { types, instruction: `AUTHORITATIVE DELIVERY FORMAT: ${targetFormat}\nOnly use these question types: ${types.join(', ')}. This list supersedes type lists and mix percentages in the teaching-purpose template. Keep all other teaching requirements. Generate text only; do not invent images or media. ${types.includes(AUDIO_NARRATION_TYPE) ? 'For Audio, plan a complete ungraded narration. The application synthesizes its saved voice after text review; text-only model output does not mean Audio requires a media template. Never invent audio files, URLs or recording identifiers. ' : ''}${types.includes('iframe-embed') ? 'For IFrame Embed, plan one complete ungraded plain-text reading of up to 6000 characters. The application creates its local TXT document; do not invent HTML, source URLs, file paths or media templates. Literal angle brackets and URL text in the reading remain inert text. ' : ''}${targetFormat === 'standalone' ? 'Create exactly one plan row with count 1; that one activity may contain several cards, blanks, or words.' : ''}` };
}
