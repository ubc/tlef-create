import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { MULTIMEDIA_CHOICE_TEXT_LIMITS,
  normalizeMultimediaChoiceSlotText, buildMultimediaChoiceTeacherTaskReviewContext } from '../multimediaChoiceActivityContracts.js';

export const MULTIMEDIA_CHOICE_LIBRARY = 'H5P.MultiMediaChoice 0.3';
export const MULTIMEDIA_CHOICE_OWNED_TEXT_LIMITS = MULTIMEDIA_CHOICE_TEXT_LIMITS;
export const MULTIMEDIA_CHOICE_OWNED_LIMITS = Object.freeze({ options: 20 });
export { normalizeMultimediaChoiceSlotText };
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainObject = value => {
  const prototype = Object.getPrototypeOf(value);
  // structuredClone/VM/host boundaries may supply another realm's Object
  // prototype. Accept its intrinsic Object, not arbitrary class instances.
  return prototype === null || Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
    && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }';
};

// Keep actual Lumi metadata's optional undefined properties absent, just as
// saved JSON does. Never invoke toJSON or discard unsupported array entries.
function jsonOnly(value) {
  if (typeof value === 'string') {
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Multimedia Choice contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)))
      fail('The saved Multimedia Choice contains unsupported array fields.');
    return Array.from({ length: value.length }, (_, index) => jsonOnly(value[index]));
  }
  if (!object(value) || !plainObject(value) && !(value instanceof ContentMetadata))
    fail('The saved Multimedia Choice contains unsupported non-JSON fields.');
  if (Object.getOwnPropertySymbols(value).length) fail('The saved Multimedia Choice contains unsupported symbolic fields.');
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Multimedia Choice contains unsafe fields.');
    if (child !== undefined) fields.push([key, jsonOnly(child)]);
  }
  return Object.fromEntries(fields);
}

function rootMetadata(metadata) {
  const message = 'The saved Multimedia Choice title must roundtrip unchanged in its official metadata editor. Review and correct its title in the official editor, save, reload and pin a new template.';
  if (!object(metadata) || typeof metadata.title !== 'string') fail(message);
  const title = metadata.title;
  // MetadataForm.linkFields decodes the first title into a detached div, then
  // calls the actual Text change handler on both title aliases. That handler
  // trims and escapes < > apostrophe and quote, but does not escape ampersands.
  // Match that stable representation; do not repair a protected teacher title.
  const visible = decodeHTML(sanitizeHtml(title, { allowedTags: [], allowedAttributes: {} }));
  const saved = visible.replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/'/g, '&#039;').replace(/"/g, '&quot;');
  // Unlike parameter Text, actual save-metadata/h5p package schemas constrain
  // the serialized root title too. Canonical entities may exceed that bound
  // while the visible editor input is short; never admit a non-exportable root.
  if (title.length > 255 || !visible.trim() || visible !== visible.trim() || /[\u0000-\u001f\u007f]/.test(title + visible)
    || visible.length > 255 || visible.normalize('NFC').length > 255 || saved !== title
    || own(metadata, 'extraTitle') && metadata.extraTitle !== title) fail(message);
}

function nativeFields(field, value, libraries, root = false) {
  if (field.type === 'text' && field.widget !== 'html' && field.widget !== 'textarea' && value !== undefined) {
    // The official Text editor is single-line, trims its value and defaults
    // to 255 characters. Its scoped editor helper handles ordinary quotes;
    // source admission must not silently repair protected teacher strings.
    if (typeof value !== 'string') fail('Save plain single-line labels, feedback and localization before fixing this Multimedia Choice template.');
    const plain = decodeHTML(sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }));
    const maximum = field.maxLength ?? 255;
    if ((!field.optional && !plain.trim()) || plain !== plain.trim() || /[\r\n]/.test(value) || /[\r\n]/.test(plain)
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value + plain)
      || plain.length > maximum || plain.normalize('NFC').length > maximum)
      fail('Multimedia Choice requires saved single-line labels, feedback and localization within the official editor limit, with stable whitespace. Correct the protected text in the official editor, save, reload and pin a new template.');
  }
  if (field.type === 'text' && field.widget === 'html' && typeof value === 'string' && Array.isArray(field.tags)) {
    // Match the installed Lumi Text enforcer's tag relationships. The common
    // safe-HTML normalizer permits lists/tables that this particular native
    // field does not; admitting them would lose structure on ordinary Save.
    const allowed = new Set(['div', 'span', 'p', 'br', ...field.tags]);
    if (allowed.has('strong') || allowed.has('b')) { allowed.add('strong'); allowed.add('b'); }
    if (allowed.has('em') || allowed.has('i')) { allowed.add('em'); allowed.add('i'); }
    if (allowed.has('ul') || allowed.has('ol')) allowed.add('li');
    if (allowed.has('del') || allowed.has('strike')) allowed.add('s');
    if (allowed.has('table')) for (const tag of ['tr', 'td', 'th', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'caption', 'figure', 'figcaption']) allowed.add(tag);
    for (const tag of ['script', 'style', 'textarea', 'option']) allowed.delete(tag);
    const check = nodes => nodes.forEach(node => {
      if (node.name && !allowed.has(node.name)) fail('The saved Multimedia Choice HTML structure cannot be preserved by its official editor. Save supported question formatting, reload and pin a new template.');
      if (node.children) check(node.children);
    });
    check(parseDocument(value, { decodeEntities: true }).children);
  }
  if (value === undefined || value === null) return;
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return nativeFields(field.fields[0], value, libraries);
    if (!object(value)) return; // The installed normalizer reports shape errors.
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    for (const [key, child] of Object.entries(value)) {
      if (!known.has(key)) fail('The saved Multimedia Choice has an unknown native field that cannot be preserved.');
      nativeFields(known.get(key), child, libraries);
    }
  } else if (field.type === 'list' && Array.isArray(value)) value.forEach(child => nativeFields(field.field, child, libraries));
  else if (field.type === 'library' && object(value)) {
    if (Object.keys(value).some(key => !['library', 'params', 'subContentId', 'metadata'].includes(key)))
      fail('The saved Multimedia Choice has unknown native child fields.');
    if (value.subContentId !== undefined && (typeof value.subContentId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.subContentId)))
      fail('A saved Multimedia Choice child has an invalid native identity.');
    const entry = libraries.get(value.library);
    if (entry) nativeFields({ type: 'group', fields: entry.semantics }, value.params, libraries, true);
  } else if (field.type === 'image' && object(value) && Object.keys(value).some(key => !['path','mime','width','height','copyright'].includes(key)))
    fail('The saved Multimedia Choice has unknown native image file fields.');
}

// Parse inert markup only. Entity/br serialization differences are harmless;
// sanitizer removal of source tags/attributes/text must block source admission.
const markup = value => {
  const describe = node => ({ type: node.type, ...(node.name !== undefined && { name: node.name }),
    ...(node.data !== undefined && { data: node.data }), ...(node.attribs && { attributes: Object.fromEntries(Object.entries(node.attribs).sort()) }),
    ...(node.children && { children: node.children.map(describe) }) });
  return parseDocument(value, { decodeEntities: true }).children.map(describe);
};
function preserved(original, normalized) {
  if (Array.isArray(original)) {
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Multimedia Choice list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Multimedia Choice structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Multimedia Choice has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Multimedia Choice text or setting cannot be preserved safely.');
}

function imageChildren(parameters) {
  if (!object(parameters) || !Array.isArray(parameters.options) || parameters.options.length < 2 || parameters.options.length > 20)
    fail('Choose Multimedia Choice with 2–20 existing teacher image options.');
  const children = [];
  parameters.options.forEach((option, index) => {
    if (!object(option) || typeof option.correct !== 'boolean' || option.media?.library !== 'H5P.Image 1.1' || option.poster !== undefined)
      fail('Preserve existing Image 1.1 options and boolean correct flags; audio/video/posters are unsupported in this image-only lane.');
    children.push({ child: option.media, path: ['options', index, 'media'] });
  });
  if (!parameters.options.some(option => option.correct))
    fail('This initial Multimedia Choice text lane requires at least one existing correct teacher image option.');
  if (!object(parameters.behaviour) || !Number.isFinite(parameters.behaviour.passPercentage) || parameters.behaviour.passPercentage <= 0
    || parameters.behaviour.passPercentage > 100)
    fail('Save a positive teacher pass percentage before using the bounded Multimedia Choice text lane.');
  if (parameters.behaviour.questionType === 'single' && parameters.options.filter(option => option.correct).length !== 1)
    fail('This bounded radio-question lane requires exactly one existing correct teacher image option.');
  if (parameters.media !== undefined && !object(parameters.media)) fail('Preserve the native optional media group.');
  if (parameters.media?.type !== undefined) {
    if (parameters.media.type?.library !== 'H5P.Image 1.1') fail('An existing optional header must also be Image 1.1; audio/video are unsupported.');
    children.push({ child: parameters.media.type, path: ['media', 'type'] });
  }
  // The native Check handler passes this directly to determineOverallFeedback,
  // which expects an array. Do not invent teacher feedback to repair an absent
  // optional list; admit the canonical editor-authored range list only.
  if (!Array.isArray(parameters.overallFeedback) || !parameters.overallFeedback.length || parameters.overallFeedback.some(range => !object(range)
    || !Number.isFinite(range.from) || !Number.isFinite(range.to) || range.from < 0 || range.to > 100 || range.from > range.to))
    fail('Save an existing native overall-feedback range before using this bounded Multimedia Choice text lane.');
  return children;
}

function plainBody(value) {
  if (typeof value !== 'string') fail('The saved Multimedia Choice needs its existing question body.');
  const block = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li',
    'pre', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'dl', 'dt', 'dd', 'section', 'article', 'aside',
    'header', 'footer', 'main', 'address', 'figure', 'figcaption', 'hr']);
  const containers = new Set(['ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'dl']);
  let text = '';
  const boundary = () => { if (text && !text.endsWith('\n')) text += '\n'; };
  const structural = node => node?.name && block.has(node.name);
  const children = (nodes, parent) => nodes.forEach((node, index) => {
    if (node.type === 'text') {
      // Ignore indentation between blocks, but preserve real inline spaces
      // and adjacent inline fragments such as Photo<strong>synthesis</strong>.
      if (!node.data.trim() && (containers.has(parent) || structural(nodes[index - 1]) || structural(nodes[index + 1]))) return;
      text += node.data; return;
    }
    if (!node.name) return;
    if (node.name === 'br') { text += '\n'; return; }
    if (node.name === 'tr') {
      boundary(); let first = true;
      for (const cell of node.children || []) {
        if (['td', 'th'].includes(cell.name)) {
          if (!first) text += '\t'; first = false; children(cell.children || [], cell.name);
        } else if (cell.type !== 'text' || cell.data.trim()) children([cell], node.name);
      }
      boundary(); return;
    }
    if (block.has(node.name)) boundary();
    children(node.children || [], node.name);
    if (block.has(node.name)) boundary();
  });
  children(parseDocument(value, { decodeEntities: true }).children, null);
  return text.trim().normalize('NFC');
}

export function collectMultimediaChoiceKinds(parameters) {
  const kinds = new Map(), supported = new Set(['image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp']);
  for (const { child } of imageChildren(parameters)) {
    // The actual Image ShowWhen ready handler deletes a supplied hidden alt,
    // even null/empty markers. Only absence roundtrips without changing the
    // teacher source. Have the instructor save and repin instead of silently
    // canonicalizing a protected value inside this AI template path.
    if (child.params?.decorative === true && own(child.params, 'alt'))
      fail('Save and reload the decorative Image option before pinning: its hidden alternative text would be removed by the official editor.');
    const file = child.params?.file;
    if (!object(file) || !localPath(file.path) || !supported.has(file.mime)
      || !Number.isFinite(file.width) || !Number.isFinite(file.height) || file.width <= 0 || file.height <= 0)
      fail('Use existing local supported teacher images with their real positive native dimensions.');
    kinds.set(file.path, 'image');
  }
  return kinds;
}

export function extractMultimediaChoiceSlots(parameters, { idFactory = randomUUID } = {}) {
  imageChildren(parameters);
  const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Multimedia Choice needs one unique opaque text-slot ID.');
  return [{ id, kind: 'body', path: ['question'], text: normalizeMultimediaChoiceSlotText(plainBody(parameters.question), 'body'),
    maxLength: MULTIMEDIA_CHOICE_OWNED_TEXT_LIMITS.body, label: 'Question body' }];
}

export function multimediaChoiceNativeReviewContext({ library, parameters } = {}) {
  if (library !== MULTIMEDIA_CHOICE_LIBRARY) return {};
  const [slot] = extractMultimediaChoiceSlots(parameters, { idFactory: () => 'teacher-question-baseline' });
  return { trustedBaselineTaskInstructions: buildMultimediaChoiceTeacherTaskReviewContext(slot.text) };
}

export function validateMultimediaChoiceSource(document, libraries) {
  const entry = libraries?.get(MULTIMEDIA_CHOICE_LIBRARY);
  if (document?.library !== MULTIMEDIA_CHOICE_LIBRARY || entry?.descriptor.patchVersion !== 44 || libraryProblems(MULTIMEDIA_CHOICE_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Multimedia Choice 0.3.44.');
  const source = jsonOnly(document), original = clone(source.parameters);
  rootMetadata(source.metadata);
  nativeFields({ type: 'group', fields: entry.semantics }, original, libraries, true);
  const children = imageChildren(original), kinds = collectMultimediaChoiceKinds(original), discovered = collectTemplateMedia(MULTIMEDIA_CHOICE_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size > 21) fail('The saved Multimedia Choice media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only the existing local Multimedia Choice images.');
    return [filename, { ...clone(file), path: filename }];
  }));
  let normalized;
  try { normalized = normalizeStudioParameters(MULTIMEDIA_CHOICE_LIBRARY, clone(original), libraries, media); }
  catch { fail('The saved Multimedia Choice does not satisfy its installed native semantics.'); }
  for (const { child, path } of children) {
    let output = normalized; path.forEach(key => { output = output[key]; });
    for (const key of ['subContentId', 'metadata']) { if (own(child, key)) output[key] = clone(child[key]); else delete output[key]; }
  }
  preserved(original, normalized); extractMultimediaChoiceSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

export function mergeMultimediaChoiceExactPatches(parameters, slots, patches) {
  const expected = extractMultimediaChoiceSlots(parameters, { idFactory: () => slots?.[0]?.id });
  if (!Array.isArray(slots) || slots.length !== 1 || !isDeepStrictEqual(slots[0], expected[0]))
    fail('Multimedia Choice patches require the exact server-owned question-body slot.');
  if (!Array.isArray(patches) || patches.length !== 1 || !object(patches[0]) || Object.keys(patches[0]).length !== 2
    || !own(patches[0], 'slotId') || !own(patches[0], 'text') || patches[0].slotId !== expected[0].id)
    fail('Revise the exact Multimedia Choice body once using slotId and plain text only.');
  const text = normalizeMultimediaChoiceSlotText(patches[0].text, 'body'), result = clone(parameters);
  if (text !== expected[0].text) result.question = `<p>${escape(text).replace(/\n/g, '<br>')}</p>`;
  if (!isDeepStrictEqual(stripMultimediaChoiceProtectedComparison(parameters), stripMultimediaChoiceProtectedComparison(result)))
    fail('The Multimedia Choice patch changed protected native media, keys or settings.');
  return result;
}

export function stripMultimediaChoiceProtectedComparison(value) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  delete parameters.question;
  return result;
}

export const MultimediaChoiceOwnedTemplatePolicy = Object.freeze({ library: MULTIMEDIA_CHOICE_LIBRARY, label: 'Multimedia Choice', graded: true,
  version: 'multimedia-choice-owned-question-v2', validateSource: validateMultimediaChoiceSource, collectKinds: collectMultimediaChoiceKinds,
  extractSlots: extractMultimediaChoiceSlots, mergeExactPatches: mergeMultimediaChoiceExactPatches, stripProtected: stripMultimediaChoiceProtectedComparison });

