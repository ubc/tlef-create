import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { collectTemplateMedia, normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { normalizeImageMultipleHotspotQuestionSlotText, imageMultipleHotspotQuestionWrittenContext } from '../imageMultipleHotspotQuestionActivityContracts.js';

export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY = 'H5P.ImageMultipleHotspotQuestion 1.0';
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const clone = value => structuredClone(value);
const localPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const Enforcer = EnforcerModule.default || EnforcerModule, textEnforcer = new Enforcer({});
const wellFormed = value => Buffer.from(value, 'utf8').toString('utf8') === value;
function jsonOnly(value, seen = new Set()) {
  if (typeof value === 'string') { if (!wellFormed(value)) fail('The saved Find Multiple Hotspots contains incomplete Unicode.'); return value; }
  if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value;
  if (!object(value) && !Array.isArray(value) || seen.has(value)) fail('Unsupported saved Find Multiple Hotspots non-JSON or cyclic data.');
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && !(value instanceof ContentMetadata) && prototype !== null
    && !(Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
      && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }'))
    fail('Unsupported saved Find Multiple Hotspots object.');
  if (Object.getOwnPropertySymbols(value).length) fail('Unsupported saved symbolic data.');
  seen.add(value);
  let result;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => key !== 'length' && !/^(0|[1-9]\d*)$/.test(key))) fail('Unsupported saved array fields.');
    result = Array.from({ length: value.length }, (_, index) => jsonOnly(value[index], seen));
  } else result = Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined).map(([key, child]) => {
    if (['__proto__','prototype','constructor'].includes(key)) fail('Unsafe saved Find Multiple Hotspots field.');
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
export function imageMultipleHotspotQuestionPlainInstructions(value) {
  return plain(value, 2000, 'Existing teacher multiple-hotspot task');
}
function nativeText(field, value, location) {
  const task = location === 'params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription';
  let visible;
  if (task) visible = plain(value,2000,'Existing teacher task');
  else {
    // Upstream declares no max for its protected title/name/feedback text. Preserve
    // historic long strings within this new AI lane's50000 serialized bound;
    // raw SDK/manual capacity is unchanged; the editor's default255 is not
    // an AI source-admission limit.
    if (typeof value !== 'string' || !wellFormed(value) || value.length > Math.min(field.maxLength ?? 50000,50000)
      || parseDocument(value).children.some(node=>node.name || node.type!=='text')
      || /[\r\n\u2028\u2029\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value+decodeHTML(value))
      || decodeHTML(value)!==decodeHTML(value).trim()
      || !field.optional && !decodeHTML(value).trim())
      fail('Protected Find Multiple Hotspots text must remain well-formed native plain text within this AI lane serialized limit; native manual capacity is unchanged.');
    visible = decodeHTML(value);
  }
  // Independently enforce visible bounds, then ask the real pinned SDK whether
  // the stored spelling survives a private save. Serialized entities are not
  // typed character counts; literal quotes are not categorically forbidden.
  const { maxLength: _serializedLimit, ...nativeField } = field, parent = { [field.name]: value };
  textEnforcer.enforceTextSemantics(nativeField, value, parent, location.split('.'));
  if (parent[field.name] !== value)
    fail('Saved Find Multiple Hotspots text must roundtrip unchanged through its native save. Save in the official editor, reload it, then pin a new copy.');
  return visible;
}
function projection(field, value, location, texts, root = false) {
  if (value === undefined) return undefined;
  if (field.type === 'text') { nativeText(field, value, location.join('.')); texts.set(JSON.stringify(location), value); return 'Validated native text'; }
  if (value === null) fail('Save absent optional Find Multiple Hotspots fields without null placeholders.');
  if (field.type === 'group') {
    if (!root && field.fields?.length === 1 && !field.isSubContent) return projection(field.fields[0], value, location, texts);
    if (!object(value)) return value;
    const known = new Map((field.fields || []).map(child => [child.name, child]));
    return Object.fromEntries(Object.entries(value).map(([key, child]) => {
      if (!known.has(key)) fail('The saved Find Multiple Hotspots contains an unknown native field.');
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
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('A teacher region array cannot be preserved.');
    original.forEach((value, index) => preserved(value, normalized[index]));
  } else if (object(original)) {
    if (!object(normalized)) fail('The saved native structure cannot be preserved.');
    for (const [key, value] of Object.entries(original)) { if (!own(normalized, key)) fail('A saved native field cannot be preserved.'); preserved(value, normalized[key]); }
  } else if (original !== normalized) fail('The saved Find Multiple Hotspots text or settings cannot be preserved.');
}
function validateMetadata(metadata) {
  if (!object(metadata) || typeof metadata.title !== 'string') fail('Save the teacher Find Multiple Hotspots activity title before pinning.');
  const visible = plain(metadata.title, 255, 'Teacher activity title');
  // Exact ImageMultipleHotspotQuestion whole-form Save proof uses the shared MetadataForm
  // linked title fields: decode entities, then escape brackets/quotes only.
  const saved = visible.replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'",'&#039;').replaceAll('"','&quot;');
  if (metadata.title.length > 255 || saved!==metadata.title || own(metadata, 'extraTitle') && metadata.extraTitle !== metadata.title || !visible)
    fail('The Find Multiple Hotspots title and existing alias must roundtrip unchanged in the official metadata editor and package. Save, reload and pin a new copy.');
}
const taskPath = ['imageMultipleHotspotQuestion','hotspotSettings','taskDescription'];
const settings = parameters => parameters?.imageMultipleHotspotQuestion?.hotspotSettings;
export function collectImageMultipleHotspotQuestionKinds(parameters) {
  const root = parameters?.imageMultipleHotspotQuestion, value = settings(parameters), image = root?.backgroundImageSettings?.backgroundImage;
  if (!object(root) || !object(root.backgroundImageSettings) || !object(value) || !Array.isArray(value.hotspot)
    || value.hotspot.length < 1 || value.hotspot.length > 100)
    fail('The AI-owned template lane requires1–100 existing teacher regions;100 is its bounded list admission, not a native editor maximum.');
  if (!object(image) || Object.keys(image).some(key => !['path','mime','width','height','copyright'].includes(key)) || !localPath(image.path)
    || !['image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp'].includes(image.mime)
    || !Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width <= 0 || image.height <= 0)
    fail('Use a real local teacher background image with native dimensions and copyright.');
  for (const hotspot of value.hotspot) {
    const box = hotspot?.computedSettings;
    if (!object(hotspot) || !object(hotspot.userSettings) || typeof hotspot.userSettings.correct !== 'boolean' || !object(box)
      || !['circle','rectangle'].includes(box.figure)
      || ['x','y','width','height'].some(key => !Number.isFinite(box[key]))
      || box.x < 0 || box.y < 0 || box.width <= 0 || box.height <= 0 || box.x + box.width > 100 || box.y + box.height > 100)
      fail('Preserve finite teacher circle/rectangle geometry inside the image and explicit correct flags.');
  }
  const correct = value.hotspot.filter(hotspot => hotspot.userSettings.correct).length;
  if (!correct) fail('Save at least one teacher-defined correct region before revising its task.');
  if (own(value,'numberHotspots') && (!Number.isSafeInteger(value.numberHotspots) || value.numberHotspots < 0))
    fail('Save the native completion threshold as an absent field or nonnegative integer; the AI cannot repair it.');
  // Native overlays select the topmost hit region. Refuse overlapping answer
  // bounding boxes rather than certify a hidden/ambiguous teacher visual key.
  for (let i = 0; i < value.hotspot.length; i++) for (let j = i + 1; j < value.hotspot.length; j++) {
    const a = value.hotspot[i], b = value.hotspot[j], x = a.computedSettings, y = b.computedSettings;
    if ((a.userSettings.correct || b.userSettings.correct) && Math.max(x.x,y.x) < Math.min(x.x+x.width,y.x+y.width)
      && Math.max(x.y,y.y) < Math.min(x.y+x.height,y.y+y.height))
      fail('The bounded AI lane requires unoccluded teacher answer regions; review overlapping regions in the official editor.');
  }
  return new Map([[image.path,'image']]);
}
export function extractImageMultipleHotspotQuestionSlots(parameters, { idFactory = randomUUID } = {}) {
  collectImageMultipleHotspotQuestionKinds(parameters); const id = idFactory();
  if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) fail('Use one trusted opaque Find Multiple Hotspots instruction identity.');
  return [{ id, kind: 'description', path: [...taskPath], text: imageMultipleHotspotQuestionPlainInstructions(settings(parameters).taskDescription),
    maxLength: 2000, label: 'Teacher multiple-hotspot task instructions' }];
}
export function imageMultipleHotspotQuestionNativeReviewContext({ library, parameters } = {}) {
  if (library !== IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY) return {};
  return { trustedBaselineTaskInstructions: imageMultipleHotspotQuestionWrittenContext(parameters) };
}
export function imageMultipleHotspotQuestionValidationLibraries(_parameters, libraries) {
  // Exact1.0.1 declares no maxLength. Its existing common50000 serialized
  // ceiling already permits2000 visible task characters without a schema edit.
  return libraries;
}
export function assertImageMultipleHotspotQuestionNativeReviewSize(parameters, title) {
  const worst = clone(parameters);
  if (!object(settings(worst))) fail('Use the original teacher multiple-hotspot structure.');
  // Match the existing native reviewer representation and100000-character
  // limit exactly. Every new plain UTF16 task character can be an ampersand,
  // whose native escaped spelling is five characters. Do not truncate source
  // copyright/parameters or choose a smaller arbitrary document ceiling.
  settings(worst).taskDescription = '&amp;'.repeat(2000);
  if (JSON.stringify({questionText:title,content:worst}).length > 100000)
    fail('The complete teacher activity plus a maximum-size task exceeds the native AI review input limit. Reduce its scope in the official editor, save/reload, then pin a new copy; manual capacity is unchanged.');
}
export function validateImageMultipleHotspotQuestionSource(document, libraries) {
  const entry = libraries?.get(IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY);
  if (document?.library !== IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY || entry?.descriptor.patchVersion !== 1 || libraryProblems(IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY,libraries).length)
    fail('Choose a saved activity using healthy installed Find Multiple Hotspots1.0.1.');
  const source = jsonOnly(document), original = clone(source.parameters); validateMetadata(source.metadata);
  assertImageMultipleHotspotQuestionNativeReviewSize(original,source.metadata.title);
  imageMultipleHotspotQuestionWrittenContext(original);
  const kinds = collectImageMultipleHotspotQuestionKinds(original), discovered = collectTemplateMedia(IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY,original,libraries,'source');
  if (discovered.size !== kinds.size) fail('The saved Find Multiple Hotspots media closure changed.');
  const media = new Map([...discovered].map(([filename,file]) => {
    if (!kinds.has(filename) || !localPath(filename)) fail('Use only the existing local teacher media closure.');
    return [filename,{...clone(file),path:filename}];
  }));
  const texts = new Map(), input = projection({type:'group',fields:entry.semantics},original,['params'],texts,true);
  let normalized;
  try { normalized = normalizeStudioParameters(IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY,input,imageMultipleHotspotQuestionValidationLibraries(original,libraries),media); }
  catch { fail('The saved Find Multiple Hotspots does not satisfy its installed native semantics.'); }
  normalized = restoreText(normalized,texts); preserved(original,normalized); extractImageMultipleHotspotQuestionSlots(original);
  return { parameters: original, metadata: clone(source.metadata), media, kinds };
}
const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function mergeImageMultipleHotspotQuestionExactPatches(parameters, slots, patches) {
  const expected = extractImageMultipleHotspotQuestionSlots(parameters,{idFactory:()=>slots?.[0]?.id});
  if (!isDeepStrictEqual(slots,expected) || !Array.isArray(patches) || patches.length !== 1 || !object(patches[0])
    || Object.keys(patches[0]).sort().join(',') !== 'slotId,text' || patches[0].slotId !== expected[0].id)
    fail('Revise exactly the server-owned Find Multiple Hotspots task slot.');
  const text = normalizeImageMultipleHotspotQuestionSlotText(patches[0].text,'description'), result = clone(parameters);
  if (text !== expected[0].text.normalize('NFC')) settings(result).taskDescription = escape(text);
  if (!isDeepStrictEqual(stripImageMultipleHotspotQuestionProtectedComparison(parameters),stripImageMultipleHotspotQuestionProtectedComparison(result)))
    fail('The Find Multiple Hotspots patch changed protected teacher data.');
  return result;
}
export function stripImageMultipleHotspotQuestionProtectedComparison(value) {
  const result = clone(value); delete settings(own(result,'parameters') ? result.parameters : result).taskDescription; return result;
}
export const ImageMultipleHotspotQuestionOwnedTemplatePolicy = Object.freeze({ library: IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY, label: 'Find Multiple Hotspots', graded: true,
  version: 'find-multiple-hotspots-owned-task-v1', validateSource: validateImageMultipleHotspotQuestionSource, collectKinds: collectImageMultipleHotspotQuestionKinds,
  extractSlots: extractImageMultipleHotspotQuestionSlots, mergeExactPatches: mergeImageMultipleHotspotQuestionExactPatches, stripProtected: stripImageMultipleHotspotQuestionProtectedComparison });
