import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { IMAGE_PAIR_TEXT_LIMITS, normalizeImagePairSlotText } from '../imagePairActivityContracts.js';

export const IMAGE_PAIR_LIBRARY = 'H5P.ImagePair 1.4';
export const IMAGE_PAIR_OWNED_TEXT_LIMITS = IMAGE_PAIR_TEXT_LIMITS;
export { normalizeImagePairSlotText };
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainObject = value => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
    && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }';
};

function jsonOnly(value) {
  if (typeof value === 'string') {
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Image Pair contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)))
      fail('The saved Image Pair contains unsupported array fields.');
    return Array.from({ length: value.length }, (_, index) => jsonOnly(value[index]));
  }
  if (!object(value) || !plainObject(value) && !(value instanceof ContentMetadata))
    fail('The saved Image Pair contains unsupported non-JSON fields.');
  if (Object.getOwnPropertySymbols(value).length) fail('The saved Image Pair contains unsupported symbolic fields.');
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Image Pair contains unsafe fields.');
    // Actual Lumi ContentMetadata declares absent optional object fields as
    // undefined. Preserve its populated values, matching saved JSON absence.
    if (child !== undefined) fields.push([key, jsonOnly(child)]);
  }
  return Object.fromEntries(fields);
}

function nativeFields(field, value, root = false) {
  if (value === undefined || value === null) return;
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return nativeFields(field.fields[0], value);
    if (!object(value)) return;
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    for (const [key, child] of Object.entries(value)) {
      if (!known.has(key)) fail('The saved Image Pair has an unknown native field that cannot be preserved.');
      nativeFields(known.get(key), child);
    }
  } else if (field.type === 'list' && Array.isArray(value)) value.forEach(item => nativeFields(field.field, item));
  else if (field.type === 'image' && object(value)) {
    if (Object.keys(value).some(key => !['path', 'mime', 'width', 'height', 'copyright'].includes(key)))
      fail('The saved Image Pair has an unsupported image file field.');
  }
}

const markup = value => {
  const describe = node => ({ type: node.type, ...(node.name !== undefined && { name: node.name }),
    ...(node.data !== undefined && { data: node.data }), ...(node.attribs && { attributes: Object.fromEntries(Object.entries(node.attribs).sort()) }),
    ...(node.children && { children: node.children.map(describe) }) });
  return parseDocument(value, { decodeEntities: true }).children.map(describe);
};
function preserved(original, normalized) {
  if (Array.isArray(original)) {
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Image Pair list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Image Pair structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Image Pair has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Image Pair text or setting cannot be preserved safely.');
}

function cards(parameters) {
  if (!object(parameters) || !Array.isArray(parameters.cards) || parameters.cards.length < 2 || parameters.cards.length > 100
    || parameters.cards.some(card => !object(card) || !object(card.image) || typeof card.imageAlt !== 'string' || !card.imageAlt.trim()
      || own(card, 'match') && !object(card.match) || own(card, 'match') && (typeof card.matchAlt !== 'string' || !card.matchAlt.trim())))
    fail('Choose Image Pair with 2–100 valid teacher cards and alternative text for every existing image.');
  // The official one-child Group is flattened to a boolean. A legacy object
  // {allowRetry:false} is truthy in the runtime and is not legal saved semantics.
  // Explicit false is legal and suppresses Retry; missing settings remain outside
  // this first candidate lane until a saved-editor/default-presence proof exists.
  if (typeof parameters.behaviour !== 'boolean') fail('Save an explicit native Image Pair retry boolean in the official editor.');
  if (!object(parameters.l10n) || ['checkAnswer', 'tryAgain', 'showSolution', 'score'].some(key =>
    typeof parameters.l10n[key] !== 'string' || !parameters.l10n[key].trim()))
    fail('Preserve complete saved Image Pair localization text.');
  return parameters.cards;
}

function plainDescription(value) {
  if (typeof value !== 'string') fail('The saved pairing task instructions are required.');
  const plain = decodeHTML(sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })).trim().normalize('NFC');
  if (/[\r\n]/.test(value) || /[\r\n]/.test(plain)) fail('Save Image Pair task instructions on one line in the official editor before using this template.');
  return plain;
}

export function collectImagePairKinds(parameters) {
  const kinds = new Map();
  for (const card of cards(parameters)) for (const file of [card.image, ...(own(card, 'match') ? [card.match] : [])]) {
    if (!localPath(file.path) || typeof file.mime !== 'string' || !file.mime.startsWith('image/')
      || !Number.isFinite(file.width) || !Number.isFinite(file.height) || file.width <= 0 || file.height <= 0)
      fail('Image Pair uses existing local image files with finite positive dimensions and image MIME types.');
    kinds.set(file.path, 'image');
  }
  return kinds;
}

export function extractImagePairSlots(parameters, { idFactory = randomUUID } = {}) {
  cards(parameters);
  const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Image Pair needs one unique opaque text-slot ID.');
  return [{ id, kind: 'description', path: ['taskDescription'],
    text: normalizeImagePairSlotText(plainDescription(parameters.taskDescription), 'description'), maxLength: 2000,
    label: 'Image-pairing task instructions' }];
}

export function validateImagePairSource(document, libraries) {
  const entry = libraries?.get(IMAGE_PAIR_LIBRARY);
  if (document?.library !== IMAGE_PAIR_LIBRARY || entry?.descriptor.patchVersion !== 0 || libraryProblems(IMAGE_PAIR_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Image Pair 1.4.0.');
  const source = jsonOnly(document), original = clone(source.parameters);
  nativeFields({ type: 'group', fields: entry.semantics }, original, true);
  const kinds = collectImagePairKinds(original), discovered = collectTemplateMedia(IMAGE_PAIR_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size > 200) fail('The saved Image Pair media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only existing local pairing images.');
    return [filename, { ...clone(file), path: filename }];
  }));
  const input = clone(original);
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_PAIR_LIBRARY, input, libraries, media); }
  catch { fail('The saved Image Pair does not satisfy its installed native semantics.'); }
  preserved(input, normalized); extractImagePairSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

export function mergeImagePairExactPatches(parameters, slots, patches) {
  const expected = extractImagePairSlots(parameters, { idFactory: () => slots?.[0]?.id });
  if (!Array.isArray(slots) || slots.length !== 1 || !isDeepStrictEqual(slots[0], expected[0]))
    fail('Image Pair patches require the exact server-owned single text slot.');
  if (!Array.isArray(patches) || patches.length !== 1 || !object(patches[0]) || Object.keys(patches[0]).length !== 2
    || !own(patches[0], 'slotId') || !own(patches[0], 'text') || patches[0].slotId !== expected[0].id)
    fail('Revise the exact existing Image Pair slot once using slotId and plain text only.');
  const text = normalizeImagePairSlotText(patches[0].text, 'description'), result = clone(parameters);
  if (text !== expected[0].text) {
    // taskDescription is native plain text, without the html widget. Escape
    // literal characters for its runtime .html() sink; do not invent p/br tags.
    result.taskDescription = escape(text);
  }
  if (!isDeepStrictEqual(stripImagePairProtectedComparison(parameters), stripImagePairProtectedComparison(result)))
    fail('The Image Pair patch changed protected media or native settings.');
  return result;
}

export function stripImagePairProtectedComparison(value, { allowMetadataTitle = false } = {}) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  cards(parameters); delete parameters.taskDescription;
  if (allowMetadataTitle && own(result, 'parameters') && object(result.metadata)) delete result.metadata.title;
  return result;
}

export const ImagePairOwnedTemplatePolicy = Object.freeze({ library: IMAGE_PAIR_LIBRARY, label: 'Image Pair', graded: true,
  version: 'image-pair-owned-task-v1', validateSource: validateImagePairSource, collectKinds: collectImagePairKinds,
  extractSlots: extractImagePairSlots, mergeExactPatches: mergeImagePairExactPatches, stripProtected: stripImagePairProtectedComparison });
