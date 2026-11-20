import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS, normalizeImageHotspotQuestionSlotText,
  buildImageHotspotQuestionTeacherTaskReviewContext } from '../imageHotspotQuestionActivityContracts.js';

export const IMAGE_HOTSPOT_QUESTION_LIBRARY = 'H5P.ImageHotspotQuestion 1.8';
export const IMAGE_HOTSPOT_QUESTION_OWNED_TEXT_LIMITS = IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS;
export { normalizeImageHotspotQuestionSlotText };
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
// Matches supported image families in the private media store. This policy
// checks references; a future store integration must still sniff actual bytes.
const supportedImageMime = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp']);
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainObject = value => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
    && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }';
};

function jsonOnly(value) {
  if (typeof value === 'string') {
    if (Buffer.from(value, 'utf8').toString('utf8') !== value) fail('The saved Find the Hotspot contains incomplete Unicode text.');
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)))
      fail('The saved Find the Hotspot contains unsupported array fields.');
    return Array.from({ length: value.length }, (_, index) => jsonOnly(value[index]));
  }
  if (!object(value) || !plainObject(value) && !(value instanceof ContentMetadata))
    fail('The saved Find the Hotspot contains unsupported non-JSON fields.');
  if (Object.getOwnPropertySymbols(value).length) fail('The saved Find the Hotspot contains unsupported symbolic fields.');
  const fields = [];
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('The saved Find the Hotspot contains unsafe fields.');
    // Actual Lumi ContentMetadata declares absent optional object fields as
    // undefined. Preserve its populated values, matching saved JSON absence.
    if (child !== undefined) fields.push([key, jsonOnly(child)]);
  }
  return Object.fromEntries(fields);
}

function nativeFields(field, value, root = false) {
  // The official single-line Text input drops line breaks and trims its saved
  // value. Narrow template admission instead of silently changing protected
  // teacher feedback/localization during a later ordinary editor save.
  if (field.type === 'text' && field.widget !== 'html' && field.widget !== 'textarea' && value !== undefined) {
    if (typeof value !== 'string') fail('Save plain single-line text in the official Find the Hotspot editor before pinning this template.');
    const plain = decodeHTML(sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }));
    if (!plain.trim() || plain !== plain.trim() || /[\r\n]/.test(value) || /[\r\n]/.test(plain)
      || plain.length > (field.maxLength ?? 255) || plain.normalize('NFC').length > (field.maxLength ?? 255)) {
      fail('Find the Hotspot requires saved single-line task, feedback and localization text within the official editor limit. Correct the text in the official editor, save, then reload and pin a new template.');
    }
  }
  if (value === undefined || value === null) return;
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return nativeFields(field.fields[0], value);
    if (!object(value)) return;
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    for (const [key, child] of Object.entries(value)) {
      if (!known.has(key)) fail('The saved Find the Hotspot has an unknown native field that cannot be preserved.');
      nativeFields(known.get(key), child);
    }
  } else if (field.type === 'list' && Array.isArray(value)) value.forEach(item => nativeFields(field.field, item));
  else if (field.type === 'image' && object(value)) {
    if (Object.keys(value).some(key => !['path', 'mime', 'width', 'height', 'copyright'].includes(key)))
      fail('The saved Find the Hotspot has an unsupported image file field.');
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
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved Find the Hotspot list cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved Find the Hotspot structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) {
      if (!own(normalized, key)) fail('The saved Find the Hotspot has a field that cannot be preserved.');
      preserved(value, normalized[key]);
    }
  } else if (original !== normalized && !(typeof original === 'string' && typeof normalized === 'string'
    && isDeepStrictEqual(markup(original), markup(normalized)))) fail('The saved Find the Hotspot text or setting cannot be preserved safely.');
}

function settings(parameters) {
  const root = parameters?.imageHotspotQuestion, settings = root?.hotspotSettings;
  if (!object(root) || !object(root.backgroundImageSettings) || !object(settings) || !Array.isArray(settings.hotspot)
    || settings.hotspot.length < 1 || settings.hotspot.length > 20)
    fail('Choose Find the Hotspot with an existing local background and 1–20 teacher-defined hotspots.');
  for (const hotspot of settings.hotspot) {
    if (!object(hotspot) || !object(hotspot.userSettings) || typeof hotspot.userSettings.correct !== 'boolean' || !object(hotspot.computedSettings))
      fail('Preserve each teacher hotspot correct flag and geometry.');
    const shape = hotspot.computedSettings;
    if (!['circle','rectangle'].includes(shape.figure) || !['x','y','width','height'].every(key => typeof shape[key] === 'number' && Number.isFinite(shape[key]))
      || shape.x < 0 || shape.y < 0 || shape.width <= 0 || shape.height <= 0 || shape.x + shape.width > 100 || shape.y + shape.height > 100)
      fail('Use existing valid circle/rectangle hotspots entirely inside the teacher background.');
  }
  if (!settings.hotspot.some(hotspot => hotspot.userSettings.correct)) fail('The fixed teacher task needs at least one existing correct region.');
  // Native hit testing follows DOM order. A later incorrect region can cover
  // a correct target completely. Conservatively admit disjoint bounding boxes
  // across different answer flags; never move/reorder teacher geometry.
  for (let i = 0; i < settings.hotspot.length; i++) {
    const first = settings.hotspot[i];
    for (const second of settings.hotspot.slice(i + 1)) {
      if (first.userSettings.correct === second.userSettings.correct) continue;
      const a = first.computedSettings, b = second.computedSettings;
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        fail('Correct and incorrect hotspot bounding boxes must not overlap in this AI template path. Correct the teacher regions in the official editor, save, then reload and pin a new template.');
      }
    }
  }
  return settings;
}

function plainDescription(value) {
  if (value === undefined || value === null || typeof value === 'string' && !value.trim())
    fail('Write useful teacher task instructions in the official Find the Hotspot editor, save, then reload and pin the template before using AI.');
  if (typeof value !== 'string') fail('The saved hotspot task instructions must be text.');
  return decodeHTML(sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })).trim().normalize('NFC');
}

export function collectImageHotspotQuestionKinds(parameters) {
  settings(parameters);
  const file = parameters.imageHotspotQuestion.backgroundImageSettings;
  if (!localPath(file.path) || !supportedImageMime.has(file.mime)
    || !Number.isFinite(file.width) || !Number.isFinite(file.height) || file.width <= 0 || file.height <= 0)
    fail('Find the Hotspot uses one existing local background image with positive dimensions and an image MIME type.');
  return new Map([[file.path,'image']]);
}

export function extractImageHotspotQuestionSlots(parameters, { idFactory = randomUUID } = {}) {
  const hotspotSettings = settings(parameters);
  const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Find the Hotspot needs one unique opaque text-slot ID.');
  return [{ id, kind: 'description', path: ['imageHotspotQuestion','hotspotSettings','taskDescription'],
    text: normalizeImageHotspotQuestionSlotText(plainDescription(hotspotSettings.taskDescription), 'description'), maxLength: IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS.description,
    label: 'Teacher hotspot task instructions' }];
}

// Native candidate review needs the original teacher wording in addition to
// the merged revision. Expose only bounded task text, never pixels or key data.
export function imageHotspotQuestionNativeReviewContext({ library, parameters } = {}) {
  if (library !== IMAGE_HOTSPOT_QUESTION_LIBRARY) return {};
  const [slot] = extractImageHotspotQuestionSlots(parameters, { idFactory: () => 'teacher-task-baseline' });
  return { trustedBaselineTaskInstructions: buildImageHotspotQuestionTeacherTaskReviewContext(slot.text) };
}

export function validateImageHotspotQuestionSource(document, libraries) {
  const entry = libraries?.get(IMAGE_HOTSPOT_QUESTION_LIBRARY);
  if (document?.library !== IMAGE_HOTSPOT_QUESTION_LIBRARY || entry?.descriptor.patchVersion !== 22 || libraryProblems(IMAGE_HOTSPOT_QUESTION_LIBRARY, libraries).length)
    fail('Choose a saved activity using the installed Find the Hotspot 1.8.22.');
  const source = jsonOnly(document), original = clone(source.parameters);
  nativeFields({ type: 'group', fields: entry.semantics }, original, true);
  const kinds = collectImageHotspotQuestionKinds(original), discovered = collectTemplateMedia(IMAGE_HOTSPOT_QUESTION_LIBRARY, original, libraries, 'source');
  if (discovered.size !== kinds.size || discovered.size !== 1) fail('The saved Find the Hotspot media set cannot be preserved.');
  const media = new Map([...discovered].map(([filename, file]) => {
    if (!localPath(filename) || !kinds.has(filename)) fail('Use only the existing local teacher background.');
    return [filename, { ...clone(file), path: filename }];
  }));
  const input = clone(original);
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_HOTSPOT_QUESTION_LIBRARY, input, libraries, media); }
  catch { fail('The saved Find the Hotspot does not satisfy its installed native semantics.'); }
  preserved(input, normalized); extractImageHotspotQuestionSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}

export function mergeImageHotspotQuestionExactPatches(parameters, slots, patches) {
  const expected = extractImageHotspotQuestionSlots(parameters, { idFactory: () => slots?.[0]?.id });
  if (!Array.isArray(slots) || slots.length !== 1 || !isDeepStrictEqual(slots[0], expected[0]))
    fail('Find the Hotspot patches require the exact server-owned single text slot.');
  if (!Array.isArray(patches) || patches.length !== 1 || !object(patches[0]) || Object.keys(patches[0]).length !== 2
    || !own(patches[0], 'slotId') || !own(patches[0], 'text') || patches[0].slotId !== expected[0].id)
    fail('Revise the exact existing Find the Hotspot slot once using slotId and plain text only.');
  const text = normalizeImageHotspotQuestionSlotText(patches[0].text, 'description'), result = clone(parameters);
  if (text !== expected[0].text) {
    // taskDescription is native plain text, without the html widget. Escape
    // literal characters for its runtime .html() sink; do not invent p/br tags.
    result.imageHotspotQuestion.hotspotSettings.taskDescription = escape(text);
  }
  if (!isDeepStrictEqual(stripImageHotspotQuestionProtectedComparison(parameters), stripImageHotspotQuestionProtectedComparison(result)))
    fail('The Find the Hotspot patch changed protected media or native settings.');
  return result;
}

export function stripImageHotspotQuestionProtectedComparison(value, { allowMetadataTitle = false } = {}) {
  const result = clone(value), parameters = own(result, 'parameters') ? result.parameters : result;
  const hotspotSettings = settings(parameters); delete hotspotSettings.taskDescription;
  if (allowMetadataTitle && own(result, 'parameters') && object(result.metadata)) delete result.metadata.title;
  return result;
}

export const ImageHotspotQuestionOwnedTemplatePolicy = Object.freeze({ library: IMAGE_HOTSPOT_QUESTION_LIBRARY, label: 'Find the Hotspot', graded: true,
  version: 'find-the-hotspot-owned-task-v1', validateSource: validateImageHotspotQuestionSource, collectKinds: collectImageHotspotQuestionKinds,
  extractSlots: extractImageHotspotQuestionSlots, mergeExactPatches: mergeImageHotspotQuestionExactPatches, stripProtected: stripImageHotspotQuestionProtectedComparison });
