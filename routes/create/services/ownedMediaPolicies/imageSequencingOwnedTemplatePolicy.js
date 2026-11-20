import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { normalizeImageSequencingSlotText, buildImageSequencingTeacherTaskReviewContext } from '../imageSequencingActivityContracts.js';

export const IMAGE_SEQUENCING_LIBRARY = 'H5P.ImageSequencing 1.1';
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const Enforcer = EnforcerModule.default || EnforcerModule, textEnforcer = new Enforcer({});
const wellFormed = value => Buffer.from(value, 'utf8').toString('utf8') === value;
function jsonOnly(value, seen = new Set()) {
  if (typeof value === 'string') { if (!wellFormed(value)) fail('The saved Image Sequencing contains incomplete Unicode.'); return value; }
  if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value;
  if (!object(value) && !Array.isArray(value) || seen.has(value)) fail('Unsupported saved Image Sequencing non-JSON or cyclic data.');
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && !(value instanceof ContentMetadata) && prototype !== null
    && !(Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
      && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }'))
    fail('Unsupported saved Image Sequencing object.');
  if (Object.getOwnPropertySymbols(value).length) fail('Unsupported saved symbolic data.');
  seen.add(value);
  let result;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => key !== 'length' && !/^(0|[1-9]\d*)$/.test(key))) fail('Unsupported saved array fields.');
    result = Array.from({ length: value.length }, (_, index) => jsonOnly(value[index], seen));
  } else result = Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined).map(([key, child]) => {
    if (['__proto__','prototype','constructor'].includes(key)) fail('Unsafe saved Image Sequencing field.');
    return [key, jsonOnly(child, seen)];
  }));
  seen.delete(value); return result;
}
function plain(value, max, label) {
  if (typeof value !== 'string' || !wellFormed(value) || parseDocument(value).children.some(node => node.name || node.type !== 'text'))
    fail(`${label} must be saved as native plain text, without authored HTML.`);
  const visible = decodeHTML(value);
  if (!visible.trim() || visible !== visible.trim() || !wellFormed(visible)
    || /[\r\n\u2028\u2029\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value + visible)
    || visible.length > max || visible.normalize('NFC').length > max)
    fail(`${label} must preserve one line of native text within ${max} visible characters before and after NFC.`);
  return visible;
}
export function imageSequencingPlainInstructions(value) {
  return plain(value, 2000, 'Existing teacher image-ordering task');
}
function nativeText(field, value, location) {
  const task = location === 'params.taskDescription';
  let visible;
  if (task) visible = plain(value,2000,'Existing teacher task');
  else {
    // Upstream declares no max for captions/alternate task/l10n. Preserve
    // historic long strings within the existing application serialized cap;
    // the editor's default255 is not an AI source-admission limit.
    if (typeof value !== 'string' || !wellFormed(value) || value.length > Math.min(field.maxLength ?? 50000,50000)
      || parseDocument(value).children.some(node=>node.name || node.type!=='text')
      || /[\r\n\u2028\u2029\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value+decodeHTML(value))
      || decodeHTML(value)!==decodeHTML(value).trim()
      || !field.optional && !decodeHTML(value).trim())
      fail('Protected Image Sequencing text must remain well-formed native plain text within its existing serialized application limit.');
    visible = decodeHTML(value);
  }
  // Independently enforce visible bounds, then ask the real pinned SDK whether
  // the stored spelling survives a private save. Serialized entities are not
  // typed character counts; literal quotes are not categorically forbidden.
  const { maxLength: _serializedLimit, ...nativeField } = field, parent = { [field.name]: value };
  textEnforcer.enforceTextSemantics(nativeField, value, parent, location.split('.'));
  if (parent[field.name] !== value)
    fail('Saved Image Sequencing text must roundtrip unchanged through its native save. Save in the official editor, reload it, then pin a new copy.');
  return visible;
}
function projection(field, value, location, texts, root = false) {
  if (value === undefined) return undefined;
  if (field.type === 'text') { nativeText(field, value, location.join('.')); texts.set(JSON.stringify(location), value); return 'Validated native text'; }
  if (value === null) fail('Save absent optional Image Sequencing fields without null placeholders.');
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return projection(field.fields[0], value, location, texts);
    if (!object(value)) return value;
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    return Object.fromEntries(Object.entries(value).map(([key, child]) => {
      if (!known.has(key)) fail('The saved Image Sequencing contains an unknown native field.');
      return [key, projection(known.get(key), child, [...location, key], texts)];
    }));
  }
  if (field.type === 'list' && Array.isArray(value)) return value.map((child, index) => projection(field.field, child, [...location, index], texts));
  return clone(value);
}
function restoreText(value, texts, location = ['params']) {
  if (texts.has(JSON.stringify(location))) return texts.get(JSON.stringify(location));
  if (Array.isArray(value)) return value.map((child, index) => restoreText(child, texts, [...location, index]));
  if (object(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, restoreText(child, texts, [...location, key])]));
  return value;
}
function preserved(original, normalized) {
  if (Array.isArray(original)) {
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('A teacher image/audio array cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved native structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) { if (!own(normalized, key)) fail('A saved native field cannot be preserved.'); preserved(value, normalized[key]); }
  } else if (original !== normalized) fail('The saved Image Sequencing text or settings cannot be preserved.');
}
function validateMetadata(metadata) {
  if (!object(metadata) || typeof metadata.title !== 'string') fail('Save the teacher Image Sequencing activity title before pinning.');
  const visible = plain(metadata.title, 255, 'Teacher activity title');
  // Exact ImageSequencing whole-form Save proof uses the shared MetadataForm
  // linked title fields: decode entities, then escape brackets/quotes only.
  const saved = visible.replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('"','&quot;');
  if (metadata.title.length > 255 || saved!==metadata.title || own(metadata, 'extraTitle') && metadata.extraTitle !== metadata.title || !visible)
    fail('The Image Sequencing title and existing alias must roundtrip unchanged in the official metadata editor and package. Save, reload and pin a new copy.');
}
export function collectImageSequencingKinds(parameters) {
  if (!object(parameters) || !Array.isArray(parameters.sequenceImages) || parameters.sequenceImages.length < 3 || parameters.sequenceImages.length > 100)
    fail('Use 3–100 real teacher images;100 is the current application list limit, not an upstream maximum.');
  if (!object(parameters.behaviour) || ['enableSolution','enableRetry','enableResume'].some(key => typeof parameters.behaviour[key] !== 'boolean'))
    fail('Save all three native Image Sequencing behaviour booleans.');
  const kinds = new Map(), files = new Map(), imageMimes = new Set(['image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp']);
  const audioMimes = new Set(['audio/mpeg','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/mp4','audio/x-m4a','audio/flac']);
  const add = (file, kind) => {
    const allowed = kind === 'image' ? ['path','mime','width','height','copyright'] : ['path','mime','copyright','codecs'];
    if (!object(file) || Object.keys(file).some(key => !allowed.includes(key)) || !localPath(file.path)
      || !(kind === 'image' ? imageMimes : audioMimes).has(file.mime)
      || kind === 'image' && (!Number.isFinite(file.width) || !Number.isFinite(file.height) || file.width <= 0 || file.height <= 0)
      || kind === 'audio' && file.codecs !== undefined && typeof file.codecs !== 'string')
      fail('Use existing local supported image/audio files with exact native dimensions, codecs and copyright.');
    if (files.has(file.path) && (!isDeepStrictEqual(files.get(file.path), file) || kinds.get(file.path) !== kind))
      fail('A teacher media path has conflicting kinds or metadata.');
    kinds.set(file.path, kind); files.set(file.path, file);
  };
  for (const item of parameters.sequenceImages) {
    if (!object(item) || Object.keys(item).some(key => !['image','imageDescription','audio'].includes(key))) fail('Use the exact flat native image item shape.');
    add(item.image, 'image');
    if (own(item,'audio')) { if (!Array.isArray(item.audio)) fail('Preserve the existing optional native audio array.'); item.audio.forEach(file => add(file,'audio')); }
  }
  return kinds;
}
export function extractImageSequencingSlots(parameters, { idFactory = randomUUID } = {}) {
  collectImageSequencingKinds(parameters); const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Use one trusted opaque Image Sequencing instruction identity.');
  return [{ id, kind: 'description', path: ['taskDescription'], text: imageSequencingPlainInstructions(parameters.taskDescription),
    maxLength: 2000, label: 'Image-ordering task instructions' }];
}
export function imageSequencingNativeReviewContext({ library, parameters } = {}) {
  if (library !== IMAGE_SEQUENCING_LIBRARY) return {};
  return { trustedBaselineTaskInstructions: buildImageSequencingTeacherTaskReviewContext(imageSequencingPlainInstructions(parameters.taskDescription)) };
}
export function imageSequencingValidationLibraries(_parameters, libraries) {
  // Exact installed1.1.0 declares no maxLength here. The common normalizer's
  // existing50000 serialized ceiling already admits2000 visible task chars;
  // do not manufacture a schema override without a concrete boundary defect.
  return libraries;
}
export function validateImageSequencingSource(document, libraries) {
  const entry = libraries?.get(IMAGE_SEQUENCING_LIBRARY);
  if (document?.library !== IMAGE_SEQUENCING_LIBRARY || entry?.descriptor.patchVersion !== 0 || libraryProblems(IMAGE_SEQUENCING_LIBRARY,libraries).length)
    fail('Choose a saved activity using healthy installed Image Sequencing1.1.0.');
  const source = jsonOnly(document), original = clone(source.parameters); validateMetadata(source.metadata);
  const kinds = collectImageSequencingKinds(original), discovered = collectTemplateMedia(IMAGE_SEQUENCING_LIBRARY,original,libraries,'source');
  if (discovered.size !== kinds.size) fail('The saved Image Sequencing media closure changed.');
  const media = new Map([...discovered].map(([filename,file]) => {
    if (!kinds.has(filename) || !localPath(filename)) fail('Use only the existing local teacher media closure.');
    return [filename,{...clone(file),path:filename}];
  }));
  const texts = new Map(), input = projection({type:'group',fields:entry.semantics},original,['params'],texts,true);
  // Only the temporary generic validation copy omits unused optional audio.
  // The returned teacher data and eventual materialization preserve []/absence.
  input.sequenceImages.forEach(item => { if (Array.isArray(item.audio) && !item.audio.length) delete item.audio; });
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_SEQUENCING_LIBRARY,input,imageSequencingValidationLibraries(original,libraries),media); }
  catch { fail('The saved Image Sequencing does not satisfy its installed native semantics.'); }
  original.sequenceImages.forEach((item,index) => { if (Array.isArray(item.audio) && !item.audio.length) normalized.sequenceImages[index].audio=[]; });
  normalized = restoreText(normalized,texts); preserved(original,normalized); extractImageSequencingSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}
const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function mergeImageSequencingExactPatches(parameters, slots, patches) {
  const expected = extractImageSequencingSlots(parameters,{idFactory:()=>slots?.[0]?.id});
  if (!isDeepStrictEqual(slots,expected) || !Array.isArray(patches) || patches.length !== 1 || !object(patches[0])
    || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || patches[0].slotId !== expected[0].id)
    fail('Revise exactly the server-owned Image Sequencing task slot.');
  const text = normalizeImageSequencingSlotText(patches[0].text,'description'), result = clone(parameters);
  if (text !== expected[0].text.normalize('NFC')) result.taskDescription = escape(text);
  if (!isDeepStrictEqual(stripImageSequencingProtectedComparison(parameters),stripImageSequencingProtectedComparison(result)))
    fail('The Image Sequencing patch changed protected teacher data.');
  return result;
}
export function stripImageSequencingProtectedComparison(value) {
  const result = clone(value); delete (own(result,'parameters') ? result.parameters : result).taskDescription; return result;
}
export const ImageSequencingOwnedTemplatePolicy = Object.freeze({ library: IMAGE_SEQUENCING_LIBRARY, label: 'Image Sequencing', graded: true,
  version: 'image-sequencing-owned-task-v1', validateSource: validateImageSequencingSource, collectKinds: collectImageSequencingKinds,
  extractSlots: extractImageSequencingSlots, mergeExactPatches: mergeImageSequencingExactPatches, stripProtected: stripImageSequencingProtectedComparison });
