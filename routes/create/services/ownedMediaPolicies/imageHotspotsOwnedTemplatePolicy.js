import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { IMAGE_HOTSPOTS_TEXT_LIMITS, IMAGE_HOTSPOTS_TEMPLATE_LIMITS,
  normalizeImageHotspotsSlotText } from '../imageHotspotsActivityContracts.js';

export const IMAGE_HOTSPOTS_LIBRARY = 'H5P.ImageHotspots 1.10';
export const IMAGE_HOTSPOTS_OWNED_TEXT_LIMITS = IMAGE_HOTSPOTS_TEXT_LIMITS;
export const IMAGE_HOTSPOTS_OWNED_LIMITS = IMAGE_HOTSPOTS_TEMPLATE_LIMITS;
export { normalizeImageHotspotsSlotText };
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
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Image Hotspots contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)))
      fail('The saved Image Hotspots contains unsupported array fields.');
    return Array.from({ length: value.length }, (_, index) => jsonOnly(value[index]));
  }
  if (!object(value) || !plainObject(value) && !(value instanceof ContentMetadata))
    fail('The saved Image Hotspots contains unsupported non-JSON fields.');
  if (Object.getOwnPropertySymbols(value).length) fail('The saved Image Hotspots contains unsupported symbolic fields.');
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Image Hotspots contains unsafe fields.');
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
      if (!known.has(key)) fail('The saved Image Hotspots has an unknown native field that cannot be preserved.');
      nativeFields(known.get(key), child, libraries);
    }
  } else if (field.type === 'list' && Array.isArray(value)) value.forEach(child => nativeFields(field.field, child, libraries));
  else if (field.type === 'library' && object(value)) {
    if (Object.keys(value).some(key => !['library', 'params', 'subContentId', 'metadata'].includes(key)))
      fail('The saved Image Hotspots has unknown native child fields.');
    if (value.subContentId !== undefined && (typeof value.subContentId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.subContentId)))
      fail('A saved Image Hotspots child has an invalid native identity.');
    const entry = libraries.get(value.library);
    if (entry) nativeFields({ type: 'group', fields: entry.semantics }, value.params, libraries, true);
  }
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
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Image Hotspots list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Image Hotspots structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Image Hotspots has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Image Hotspots text or setting cannot be preserved safely.');
}

function hotspots(parameters) {
  if (!object(parameters) || !Array.isArray(parameters.hotspots) || parameters.hotspots.length < 1
    || parameters.hotspots.length > IMAGE_HOTSPOTS_OWNED_LIMITS.hotspots)
    fail('Choose an Image Hotspots template with 1–20 existing hotspots.');
  if ((parameters.iconType ?? 'icon') !== 'icon' || parameters.iconImage !== undefined)
    fail('This Image Hotspots text lane accepts predefined icons only, without uploaded icon fields.');
  let textCount = 0;
  for (const hotspot of parameters.hotspots) {
    if (!object(hotspot) || !Array.isArray(hotspot.content) || !hotspot.content.length)
      fail('Every saved hotspot needs existing popup content.');
    if (!object(hotspot.position) || ['x', 'y'].some(key => typeof hotspot.position[key] !== 'number'
      || !Number.isFinite(hotspot.position[key]) || hotspot.position[key] < 0 || hotspot.position[key] > 100))
      fail('Keep real saved hotspot coordinates within the background image.');
    let ownText = 0;
    for (const child of hotspot.content) {
      if (!object(child) || !['H5P.Text 1.1', 'H5P.Image 1.1'].includes(child.library))
        fail('Image Hotspots text templates accept existing Text 1.1 and optional Image 1.1 children only; audio/video/external content is unsupported.');
      if (child.library === 'H5P.Text 1.1') { ownText++; textCount++; }
    }
    if (!ownText) fail('Every saved hotspot needs at least one existing Text 1.1 reading child.');
  }
  if (textCount > IMAGE_HOTSPOTS_OWNED_LIMITS.textChildren) fail('Choose an Image Hotspots template with at most 40 existing Text children.');
  return parameters.hotspots;
}

function plainBody(value) {
  if (typeof value !== 'string') fail('Every saved Text child needs its actual reading text.');
  return decodeHTML(sanitizeHtml(value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n'),
    { allowedTags: [], allowedAttributes: {} })).trim().normalize('NFC');
}

export function collectImageHotspotsKinds(parameters) {
  const kinds = new Map();
  const add = file => {
    if (!object(file) || !localPath(file.path) || file.mime !== undefined && (typeof file.mime !== 'string' || !file.mime.startsWith('image/')))
      fail('Image Hotspots uses only existing local image files with matching media types.');
    kinds.set(file.path, 'image');
  };
  const items = hotspots(parameters); add(parameters.image);
  if (['width', 'height'].some(key => typeof parameters.image[key] !== 'number' || !Number.isFinite(parameters.image[key]) || parameters.image[key] <= 0))
    fail('The saved background image needs its real positive native dimensions.');
  items.forEach(hotspot => hotspot.content.forEach(child => { if (child.library === 'H5P.Image 1.1') add(child.params?.file); }));
  return kinds;
}

export function extractImageHotspotsSlots(parameters, { idFactory = randomUUID } = {}) {
  const items = hotspots(parameters), slots = [], known = new Set();
  const add = (kind, path, value, label) => {
    const id = idFactory();
    if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id) || known.has(id)) fail('Image Hotspots text slots need unique opaque IDs.');
    known.add(id);
    if (kind === 'header' && value !== undefined && typeof value !== 'string') fail('A saved hotspot header must be plain text.');
    const text = normalizeImageHotspotsSlotText(kind === 'body' ? plainBody(value) : decodeHTML(value ?? ''), kind);
    slots.push({ id, kind, path, text, maxLength: IMAGE_HOTSPOTS_OWNED_TEXT_LIMITS[kind], label });
  };
  items.forEach((item, index) => {
    add('header', ['hotspots', index, 'header'], item.header, `Hotspot ${index + 1} header`);
    item.content.forEach((child, childIndex) => {
      if (child.library === 'H5P.Text 1.1') add('body', ['hotspots', index, 'content', childIndex, 'params', 'text'],
        child.params?.text, `Hotspot ${index + 1} reading ${childIndex + 1}`);
    });
  });
  return slots;
}

export function validateImageHotspotsSource(document, libraries) {
  const entry = libraries?.get(IMAGE_HOTSPOTS_LIBRARY);
  if (document?.library !== IMAGE_HOTSPOTS_LIBRARY || entry?.descriptor.patchVersion !== 17 || libraryProblems(IMAGE_HOTSPOTS_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Image Hotspots 1.10.17.');
  const source = jsonOnly(document), original = clone(source.parameters);
  nativeFields({ type: 'group', fields: entry.semantics }, original, libraries, true);
  const kinds = collectImageHotspotsKinds(original);
  const discovered = collectTemplateMedia(IMAGE_HOTSPOTS_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size > 500) fail('The saved Image Hotspots media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only existing local Image Hotspots files.');
    return [filename, { ...clone(file), path: filename }];
  }));
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_HOTSPOTS_LIBRARY, clone(original), libraries, media); }
  catch { fail('The saved Image Hotspots does not satisfy its installed native semantics.'); }
  original.hotspots.forEach((item, index) => item.content.forEach((child, childIndex) => {
    const output = normalized.hotspots[index].content[childIndex];
    for (const field of ['subContentId', 'metadata']) {
      if (own(child, field)) output[field] = clone(child[field]);
      else delete output[field];
    }
  }));
  preserved(original, normalized);
  extractImageHotspotsSlots(original); // Reject unsupported source text rather than truncating it.
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

function checkedSlots(parameters, slots) {
  if (!Array.isArray(slots)) fail('The saved Image Hotspots slot inventory is missing.');
  let cursor = 0;
  const expected = extractImageHotspotsSlots(parameters, { idFactory: () => slots[cursor++]?.id });
  if (expected.length !== slots.length || slots.some((slot, index) => !isDeepStrictEqual(slot, expected[index])))
    fail('Image Hotspots patches require the exact server-owned text-slot inventory.');
  return new Map(expected.map(slot => [slot.id, slot]));
}

export function mergeImageHotspotsExactPatches(parameters, slots, patches) {
  const known = checkedSlots(parameters, slots);
  if (!Array.isArray(patches) || patches.length !== slots.length) fail('Revise every existing Image Hotspots text slot exactly once.');
  const result = clone(parameters), seen = new Set();
  for (const patch of patches) {
    if (!object(patch) || Object.keys(patch).length !== 2 || !own(patch, 'slotId') || !own(patch, 'text')
      || !known.has(patch.slotId) || seen.has(patch.slotId)) fail('Image Hotspots patches accept only the exact slotId and plain text.');
    const slot = known.get(patch.slotId), text = normalizeImageHotspotsSlotText(patch.text, slot.kind); seen.add(patch.slotId);
    if (text === slot.text) continue; // Preserve unchanged teacher HTML and optional absence exactly.
    let target = result; slot.path.slice(0, -1).forEach(key => { target = target[key]; });
    const key = slot.path.at(-1);
    if (slot.kind === 'header' && !text) delete target[key];
    else target[key] = slot.kind === 'body' ? `<p>${escape(text).replace(/\r\n?|\n/g, '<br>')}</p>` : escape(text);
  }
  if (!isDeepStrictEqual(stripImageHotspotsProtectedComparison(parameters), stripImageHotspotsProtectedComparison(result)))
    fail('The Image Hotspots patch changed protected media or native settings.');
  return result;
}

export function stripImageHotspotsProtectedComparison(value, { allowMetadataTitle = false } = {}) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  hotspots(parameters).forEach(item => {
    delete item.header;
    item.content.forEach(child => { if (child.library === 'H5P.Text 1.1') delete child.params.text; });
  });
  if (allowMetadataTitle && own(result, 'parameters') && object(result.metadata)) delete result.metadata.title;
  return result;
}

export const ImageHotspotsOwnedTemplatePolicy = Object.freeze({ library: IMAGE_HOTSPOTS_LIBRARY, label: 'Image Hotspots', graded: false,
  version: 'image-hotspots-owned-reading-v1', validateSource: validateImageHotspotsSource, collectKinds: collectImageHotspotsKinds,
  extractSlots: extractImageHotspotsSlots, mergeExactPatches: mergeImageHotspotsExactPatches, stripProtected: stripImageHotspotsProtectedComparison });
