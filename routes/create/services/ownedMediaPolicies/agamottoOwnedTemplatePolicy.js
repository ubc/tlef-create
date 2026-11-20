import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { AGAMOTTO_TEXT_LIMITS, normalizeAgamottoText } from '../agamottoActivityContracts.js';

export const AGAMOTTO_LIBRARY = 'H5P.Agamotto 1.6';
export const AGAMOTTO_OWNED_TEXT_LIMITS = AGAMOTTO_TEXT_LIMITS;
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function jsonOnly(value) {
  if (typeof value === 'string') {
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Agamotto contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!object(value) && !Array.isArray(value)) fail('The saved Agamotto contains unsupported non-JSON fields.');
  if (Array.isArray(value)) return Array.from(value, child => jsonOnly(child));
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Agamotto contains unsafe fields.');
    // Lumi ContentMetadata declares optional enumerable fields as undefined.
    // They are absent from its saved JSON; retain every populated field while
    // refusing unsupported values in arrays or executable/non-JSON fields.
    if (child !== undefined) fields.push([key, jsonOnly(child)]);
  }
  return Object.fromEntries(fields);
}

function nativeFields(field, value, libraries, root = false) {
  if (value === undefined || value === null) return;
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return nativeFields(field.fields[0], value, libraries);
    if (!object(value)) return; // The installed normalizer reports shape errors.
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    for (const [key, child] of Object.entries(value)) {
      if (!known.has(key)) fail('The saved Agamotto has a native field that cannot be preserved.');
      nativeFields(known.get(key), child, libraries);
    }
  } else if (field.type === 'list' && Array.isArray(value)) value.forEach(child => nativeFields(field.field, child, libraries));
  else if (field.type === 'library' && object(value)) {
    if (Object.keys(value).some(key => !['library', 'params', 'subContentId', 'metadata'].includes(key)))
      fail('The saved Agamotto has unsupported nested library fields.');
    if (value.subContentId !== undefined && (typeof value.subContentId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.subContentId)))
      fail('A saved Agamotto child has an invalid native identity.');
    const entry = libraries.get(value.library);
    if (entry) nativeFields({ type: 'group', fields: entry.semantics }, value.params, libraries, true);
  }
}

// Compare parsed inert markup to distinguish harmless entity/tag serialization
// from sanitizer removal of a teacher-authored field, attribute or element.
// This parses data only; it never creates a browser, loads media or runs HTML.
const markup = value => {
  const describe = node => ({ type: node.type, ...(node.name !== undefined && { name: node.name }),
    ...(node.data !== undefined && { data: node.data }), ...(node.attribs && { attributes: Object.fromEntries(Object.entries(node.attribs).sort()) }),
    ...(node.children && { children: node.children.map(describe) }) });
  return parseDocument(value, { decodeEntities: true }).children.map(describe);
};
function preserved(original, normalized) {
  if (Array.isArray(original)) {
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Agamotto list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Agamotto content cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Agamotto has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Agamotto text or setting cannot be preserved safely.');
}

function items(parameters) {
  if (!object(parameters) || !Array.isArray(parameters.items) || parameters.items.length < 2 || parameters.items.length > 50)
    fail('Choose an Agamotto template with 2–50 existing image items.');
  return parameters.items;
}
function plainDescription(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail('Agamotto reading text must be a string.');
  return decodeHTML(sanitizeHtml(value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n'),
    { allowedTags: [], allowedAttributes: {} })).trim().normalize('NFC');
}
function boundedText(value, kind) {
  return normalizeAgamottoText(value, { label: `Agamotto ${kind}`, max: AGAMOTTO_OWNED_TEXT_LIMITS[kind], empty: true });
}

export function collectAgamottoKinds(parameters) {
  const kinds = new Map();
  const add = (file, kind) => {
    if (!object(file) || !localPath(file.path) || file.mime !== undefined && (typeof file.mime !== 'string' || !file.mime.startsWith(`${kind}/`)))
      fail('Agamotto uses only existing local image/audio files with matching media types.');
    if (kinds.has(file.path) && kinds.get(file.path) !== kind) fail('Agamotto image and audio files cannot share a path.');
    kinds.set(file.path, kind);
  };
  for (const item of items(parameters)) {
    if (!object(item) || item.image?.library !== 'H5P.Image 1.1') fail('Every Agamotto item needs its existing H5P.Image 1.1 child.');
    add(item.image.params?.file, 'image');
    if (item.audio !== undefined && item.audio !== null) {
      if (!Array.isArray(item.audio)) fail('Agamotto audio must be an existing native audio list.');
      item.audio.forEach(file => add(file, 'audio'));
    }
  }
  return kinds;
}

export function extractAgamottoSlots(parameters, { idFactory = randomUUID } = {}) {
  const sourceItems = items(parameters);
  const slots = [], known = new Set();
  const add = (kind, path, value, label) => {
    const id = idFactory();
    if (typeof id !== 'string' || !/^[\w-]{1,180}$/.test(id) || known.has(id)) fail('Agamotto text slots require unique opaque IDs.');
    known.add(id);
    if (kind !== 'description' && value != null && typeof value !== 'string') fail('Agamotto heading and label text must be strings.');
    const text = boundedText(kind === 'description' ? plainDescription(value) : decodeHTML(value ?? ''), kind);
    slots.push({ id, kind, path, text, maxLength: AGAMOTTO_OWNED_TEXT_LIMITS[kind], label });
  };
  add('title', ['title'], parameters.title, 'Heading');
  sourceItems.forEach((item, index) => {
    add('label', ['items', index, 'labelText'], item.labelText, `Item ${index + 1} label`);
    add('description', ['items', index, 'description'], item.description, `Item ${index + 1} reading description`);
  });
  return slots;
}

export function validateAgamottoSource(document, libraries) {
  const entry = libraries?.get(AGAMOTTO_LIBRARY);
  if (document?.library !== AGAMOTTO_LIBRARY || entry?.descriptor.patchVersion !== 8 || libraryProblems(AGAMOTTO_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Agamotto 1.6.8.');
  const source = jsonOnly(document);
  const original = clone(source.parameters);
  nativeFields({ type: 'group', fields: entry.semantics }, original, libraries, true);
  const kinds = collectAgamottoKinds(original);
  const discovered = collectTemplateMedia(AGAMOTTO_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size > 500) fail('The saved Agamotto media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only local files in the saved Agamotto.');
    return [filename, { ...clone(file), path: filename }];
  }));
  const input = clone(original);
  input.items.forEach(item => { if (item.audio === null || Array.isArray(item.audio) && !item.audio.length) delete item.audio; });
  let normalized;
  try { normalized = normalizeStudioParameters(AGAMOTTO_LIBRARY, input, libraries, media); }
  catch { fail('The saved Agamotto does not satisfy its installed native semantics.'); }
  // The generic normalizer intentionally creates fresh child IDs and metadata
  // for AI-authored native objects. Owned source identities/metadata are trusted
  // server data: restore them for validation and retain the exact source below.
  input.items.forEach((item, index) => {
    for (const field of ['subContentId', 'metadata']) {
      if (own(item.image, field)) normalized.items[index].image[field] = clone(item.image[field]);
      else delete normalized.items[index].image[field];
    }
  });
  preserved(input, normalized);
  // Refuse unsupported large source slots rather than truncating existing text.
  extractAgamottoSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

function checkedSlots(parameters, slots) {
  if (!Array.isArray(slots)) fail('The saved Agamotto slot inventory is missing.');
  let cursor = 0;
  const expected = extractAgamottoSlots(parameters, { idFactory: () => slots[cursor++]?.id });
  if (expected.length !== slots.length || slots.some((slot, index) => !isDeepStrictEqual(slot, expected[index])))
    fail('Agamotto text patches must use the exact server-owned slot inventory.');
  return new Map(expected.map(slot => [slot.id, slot]));
}

export function mergeAgamottoExactPatches(parameters, slots, patches) {
  const known = checkedSlots(parameters, slots);
  if (!Array.isArray(patches) || patches.length !== slots.length) fail('Revise every existing Agamotto text slot exactly once.');
  const result = clone(parameters), seen = new Set();
  for (const patch of patches) {
    if (!object(patch) || Object.keys(patch).length !== 2 || !own(patch, 'slotId') || !own(patch, 'text')
      || !known.has(patch.slotId) || seen.has(patch.slotId)) fail('Agamotto patches accept only the exact slotId and plain text.');
    const slot = known.get(patch.slotId), text = boundedText(patch.text, slot.kind); seen.add(patch.slotId);
    // Equal projected text leaves teacher HTML and optional-field presence
    // untouched; clearing a nonempty slot removes only that optional text.
    if (text === slot.text) continue;
    let target = result;
    slot.path.slice(0, -1).forEach(key => { target = target[key]; });
    const key = slot.path.at(-1);
    if (!text) delete target[key];
    else target[key] = slot.kind === 'description' ? `<p>${escape(text).replace(/\r\n?|\n/g, '<br>')}</p>` : escape(text);
  }
  if (!isDeepStrictEqual(stripAgamottoProtectedComparison(parameters), stripAgamottoProtectedComparison(result)))
    fail('The Agamotto patch changed protected media or native settings.');
  return result;
}

/** Protected comparison projection, after omitting only allowed text slots.
 * Accepts params or a whole native document; root metadata title can be omitted
 * only when the calling server policy explicitly allows that existing change.
 */
export function stripAgamottoProtectedComparison(value, { allowMetadataTitle = false } = {}) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  items(parameters); delete parameters.title;
  parameters.items.forEach(item => { delete item.labelText; delete item.description; });
  if (allowMetadataTitle && own(result, 'parameters') && object(result.metadata)) delete result.metadata.title;
  return result;
}

export const AgamottoOwnedTemplatePolicy = Object.freeze({ library: AGAMOTTO_LIBRARY, label: 'Agamotto', graded: false, version: 'agamotto-owned-reading-v1',
  validateSource: validateAgamottoSource, collectKinds: collectAgamottoKinds, extractSlots: extractAgamottoSlots,
  mergeExactPatches: mergeAgamottoExactPatches, stripProtected: stripAgamottoProtectedComparison });
