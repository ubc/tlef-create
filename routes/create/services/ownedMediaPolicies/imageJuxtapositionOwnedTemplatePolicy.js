import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { IMAGE_JUXTAPOSITION_TEXT_LIMITS, normalizeImageJuxtapositionSlotText } from '../imageJuxtapositionActivityContracts.js';
import { imageJuxtapositionValidationLibraries } from '../imageJuxtapositionSemanticsCompatibility.js';

export const IMAGE_JUXTAPOSITION_LIBRARY = 'H5P.ImageJuxtaposition 1.5';
export const IMAGE_JUXTAPOSITION_OWNED_TEXT_LIMITS = IMAGE_JUXTAPOSITION_TEXT_LIMITS;
export { normalizeImageJuxtapositionSlotText };
export { imageJuxtapositionValidationLibraries };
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
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Image Juxtaposition contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)))
      fail('The saved Image Juxtaposition contains unsupported array fields.');
    return Array.from({ length: value.length }, (_, index) => jsonOnly(value[index]));
  }
  if (!object(value) || !plainObject(value) && !(value instanceof ContentMetadata))
    fail('The saved Image Juxtaposition contains unsupported non-JSON fields.');
  if (Object.getOwnPropertySymbols(value).length) fail('The saved Image Juxtaposition contains unsupported symbolic fields.');
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Image Juxtaposition contains unsafe fields.');
    // Actual Lumi ContentMetadata declares absent optional object fields as
    // undefined. Preserve its populated values, matching saved JSON absence.
    if (child !== undefined) fields.push([key, jsonOnly(child)]);
  }
  return Object.fromEntries(fields);
}

function nativeFields(field, value, libraries, root = false) {
  if (value === undefined || value === null) return;
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return nativeFields(field.fields[0], value, libraries);
    if (!object(value)) return;
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    for (const [key, child] of Object.entries(value)) {
      if (!known.has(key)) fail('The saved Image Juxtaposition has an unknown native field that cannot be preserved.');
      nativeFields(known.get(key), child, libraries);
    }
  } else if (field.type === 'library' && object(value)) {
    if (Object.keys(value).some(key => !['library', 'params', 'subContentId', 'metadata'].includes(key)))
      fail('The saved Image Juxtaposition has unknown native child fields.');
    if (value.subContentId !== undefined && (typeof value.subContentId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.subContentId)))
      fail('A saved Image Juxtaposition child has an invalid native identity.');
    const entry = libraries.get(value.library);
    if (entry) nativeFields({ type: 'group', fields: entry.semantics }, value.params, libraries, true);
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
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Image Juxtaposition list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Image Juxtaposition structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Image Juxtaposition has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Image Juxtaposition text or setting cannot be preserved safely.');
}

function images(parameters) {
  if (!object(parameters) || !object(parameters.imageBefore) || !object(parameters.imageAfter)
    || parameters.imageBefore.imageBefore?.library !== 'H5P.Image 1.1' || parameters.imageAfter.imageAfter?.library !== 'H5P.Image 1.1')
    fail('Choose an Image Juxtaposition template with both existing Image 1.1 children.');
  return [parameters.imageBefore.imageBefore, parameters.imageAfter.imageAfter];
}

function plainDescription(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail('The saved comparison instructions must be text.');
  return decodeHTML(sanitizeHtml(value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n'),
    { allowedTags: [], allowedAttributes: {} })).trim().normalize('NFC');
}

export function collectImageJuxtapositionKinds(parameters) {
  const kinds = new Map();
  images(parameters).forEach(child => {
    const file = child.params?.file;
    if (!object(file) || !localPath(file.path) || file.mime !== undefined && (typeof file.mime !== 'string' || !file.mime.startsWith('image/')))
      fail('Image Juxtaposition uses only existing local image files with matching media types.');
    kinds.set(file.path, 'image');
  });
  return kinds;
}

export function extractImageJuxtapositionSlots(parameters, { idFactory = randomUUID } = {}) {
  images(parameters);
  const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Image Juxtaposition needs one unique opaque text-slot ID.');
  return [{ id, kind: 'description', path: ['taskDescription'],
    text: normalizeImageJuxtapositionSlotText(plainDescription(parameters.taskDescription), 'description'), maxLength: 2000,
    label: 'Comparison reading instructions' }];
}

export function validateImageJuxtapositionSource(document, libraries) {
  const entry = libraries?.get(IMAGE_JUXTAPOSITION_LIBRARY);
  if (document?.library !== IMAGE_JUXTAPOSITION_LIBRARY || entry?.descriptor.patchVersion !== 4 || libraryProblems(IMAGE_JUXTAPOSITION_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Image Juxtaposition 1.5.4.');
  const source = jsonOnly(document), original = clone(source.parameters);
  nativeFields({ type: 'group', fields: entry.semantics }, original, libraries, true);
  const kinds = collectImageJuxtapositionKinds(original), discovered = collectTemplateMedia(IMAGE_JUXTAPOSITION_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size > 2) fail('The saved Image Juxtaposition media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only existing local comparison images.');
    return [filename, { ...clone(file), path: filename }];
  }));
  const input = clone(original);
  // Native optional HTML may be serialized as null. Validate absence, retain
  // the original optional value/presence in the owned source and no-op merge.
  if (input.taskDescription === null) delete input.taskDescription;
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_JUXTAPOSITION_LIBRARY, input, imageJuxtapositionValidationLibraries(input, libraries), media); }
  catch { fail('The saved Image Juxtaposition does not satisfy its installed native semantics.'); }
  images(input).forEach((child, index) => {
    const output = images(normalized)[index];
    for (const field of ['subContentId', 'metadata']) {
      if (own(child, field)) output[field] = clone(child[field]);
      else delete output[field];
    }
  });
  preserved(input, normalized); extractImageJuxtapositionSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

export function mergeImageJuxtapositionExactPatches(parameters, slots, patches) {
  const expected = extractImageJuxtapositionSlots(parameters, { idFactory: () => slots?.[0]?.id });
  if (!Array.isArray(slots) || slots.length !== 1 || !isDeepStrictEqual(slots[0], expected[0]))
    fail('Image Juxtaposition patches require the exact server-owned single text slot.');
  if (!Array.isArray(patches) || patches.length !== 1 || !object(patches[0]) || Object.keys(patches[0]).length !== 2
    || !own(patches[0], 'slotId') || !own(patches[0], 'text') || patches[0].slotId !== expected[0].id)
    fail('Revise the exact existing Image Juxtaposition slot once using slotId and plain text only.');
  const text = normalizeImageJuxtapositionSlotText(patches[0].text, 'description'), result = clone(parameters);
  if (text !== expected[0].text) {
    if (!text) delete result.taskDescription;
    else result.taskDescription = `<p>${escape(text).replace(/\r\n?|\n/g, '<br>')}</p>`;
  }
  if (!isDeepStrictEqual(stripImageJuxtapositionProtectedComparison(parameters), stripImageJuxtapositionProtectedComparison(result)))
    fail('The Image Juxtaposition patch changed protected media or native settings.');
  return result;
}

export function stripImageJuxtapositionProtectedComparison(value, { allowMetadataTitle = false } = {}) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  images(parameters); delete parameters.taskDescription;
  if (allowMetadataTitle && own(result, 'parameters') && object(result.metadata)) delete result.metadata.title;
  return result;
}

export const ImageJuxtapositionOwnedTemplatePolicy = Object.freeze({ library: IMAGE_JUXTAPOSITION_LIBRARY, label: 'Image Juxtaposition', graded: false,
  version: 'image-juxtaposition-owned-reading-v1', validateSource: validateImageJuxtapositionSource, collectKinds: collectImageJuxtapositionKinds,
  extractSlots: extractImageJuxtapositionSlots, mergeExactPatches: mergeImageJuxtapositionExactPatches, stripProtected: stripImageJuxtapositionProtectedComparison });
