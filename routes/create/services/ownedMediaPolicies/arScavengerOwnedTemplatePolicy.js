import fs from 'node:fs';
import { createRequire } from 'node:module';
import { isIP } from 'node:net';
import { decodeHTML } from 'entities';
import { parseDocument } from 'htmlparser2';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { normalizeStudioParameters } from '../h5pStudioSemantics.js';
import { libraryProblems } from '../h5pStudioCatalog.js';
import { AR_SCAVENGER_LIBRARY, AR_SCAVENGER_LIMITS, extractArScavengerSlots,
  mergeArScavengerExactPatches, stripArScavengerWritableFields,
  assertArScavengerOutputBudget, arScavengerWrittenContext } from '../arScavengerActivityContracts.js';
import { safeArContentPath, admitArScavengerOwnedAssets } from '../arScavengerAssetClosure.js';
import { deriveArScavengerScoringPolicy } from '../arScavengerScoringPolicy.js';

export { AR_SCAVENGER_LIBRARY } from '../arScavengerActivityContracts.js';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const copy = value => structuredClone(value);
const wellFormed = value => Buffer.from(value, 'utf8').toString('utf8') === value;
const fail = (message, code = 'H5P_MEDIA_CONTENT', status = 400) => {
  throw Object.assign(new Error(message), { code, status });
};
const Enforcer = EnforcerModule.default || EnforcerModule, enforcer = new Enforcer({});
const require = createRequire(import.meta.url), sdkRequire = createRequire(require.resolve('@lumieducation/h5p-server/build/src/PackageValidator.js'));
const Ajv = sdkRequire('ajv'), metadataValidator = new Ajv();
sdkRequire('ajv-keywords')(metadataValidator, 'regexp');
metadataValidator.addSchema(JSON.parse(fs.readFileSync(sdkRequire.resolve('./schemas/library-name-schema.json'), 'utf8')));
const validMetadata = metadataValidator.compile(JSON.parse(fs.readFileSync(sdkRequire.resolve('./schemas/save-metadata.json'), 'utf8')));
const copyrightSemantics = sdkRequire('../assets/defaultCopyrightSemantics.json');
const copyrightLicenseField = copyrightSemantics.fields.find(field => field.name === 'license');
const copyrightLicenses = new Map(copyrightLicenseField.options.map(option => [option.value, option]));
const uuid = value => typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(value);

function assertMediaCopyright(file) {
  if (!own(file, 'copyright')) return;
  const copyright = file.copyright;
  const reject = () => fail('A saved AR media copyright license or version is unsupported by the installed official editor. Correct the copyright in the official editor, Save/reload, then pin a new copy before using AI.', 'H5P_MEDIA_COPYRIGHT', 422);
  if (!object(copyright)) reject();
  // Missing license uses the native default for validation only. Preserve the
  // original descriptor and its absent fields; never repair teacher metadata.
  const license = own(copyright, 'license') ? copyright.license : copyrightLicenseField.default;
  const option = copyrightLicenses.get(license);
  if (!option) reject();
  if (own(copyright, 'version')) {
    const version = copyright.version;
    if (typeof version !== 'string' || version !== '' && version !== '-'
      && !(option.versions || []).some(candidate => candidate.value === version)) reject();
  }
}

function jsonOnly(value, seen = new Set()) {
  if (typeof value === 'string') { if (!wellFormed(value)) fail('Keep complete Unicode in the saved AR template.'); return value; }
  if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value;
  if ((!object(value) && !Array.isArray(value)) || seen.has(value)) fail('Use saved native JSON without cycles or functions.');
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && !(value instanceof ContentMetadata) && prototype !== null
    && !(Object.getPrototypeOf(prototype) === null && typeof prototype.constructor === 'function'
      && Function.prototype.toString.call(prototype.constructor) === 'function Object() { [native code] }')) fail('Unsupported saved AR data object.');
  if (Object.getOwnPropertySymbols(value).length) fail('Native JSON does not include symbolic fields.');
  seen.add(value);
  let result;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => key !== 'length' && !/^(0|[1-9]\d*)$/u.test(key))) fail('Unsupported native array fields.');
    result = Array.from({ length: value.length }, (_, index) => jsonOnly(value[index], seen));
  } else result = Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) fail('Unsafe native field name.');
    return [key, jsonOnly(item, seen)];
  }));
  seen.delete(value);
  return result;
}

function metadataValid(metadata, root = false) {
  if (!object(metadata) || typeof metadata.title !== 'string' || !metadata.title.trim()
    || !wellFormed(metadata.title) || metadata.title.length > 255 || !validMetadata(metadata)) fail('Save complete activity metadata that satisfies the installed native SDK schema.');
  if (!root) return;
  const visible = decodeHTML(metadata.title), canonical = visible.replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll("'", '&#039;').replaceAll('"', '&quot;');
  if (visible !== visible.trim() || /[\r\n\u2028\u2029\u0000-\u001f\u007f]/u.test(visible)
    || visible.length > 255 || visible.normalize('NFC').length > 255 || canonical !== metadata.title
    || own(metadata, 'extraTitle') && metadata.extraTitle !== metadata.title) fail('The native title and its existing alias must survive the official metadata editor unchanged. Save/reload and pin a new copy.');
}

// Link 1.3 interpolates its URL into a quoted HTML attribute. Native text
// semantics alone do not reject quote-bearing plain strings at that boundary.
// Validate both stored and HTML-decoded values without changing teacher data.
function assertSafeLink(parameters) {
  const unsafe = () => fail('A saved Link action needs a plain text title and an absolute HTTP(S) URL without unsafe attributes. Correct the Link in the official editor, Save/reload, then pin a new copy.', 'H5P_MEDIA_LINK_UNSAFE', 422);
  if (!object(parameters) || typeof parameters.title !== 'string' || !parameters.title.trim()
    || !wellFormed(parameters.title) || /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(parameters.title)
    || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(decodeHTML(parameters.title))) unsafe();
  const link = parameters.linkWidget;
  if (!object(link) || !['http://', 'https://', 'other'].includes(link.protocol)
    || typeof link.url !== 'string' || !wellFormed(link.url)) unsafe();
  const composed = (link.protocol === 'other' ? '' : link.protocol) + link.url;
  for (const value of new Set([composed, decodeHTML(composed)])) {
    if (/[\s"'<>`\\\u0000-\u001f\u007f-\u009f]/u.test(value) || /%(?![a-f\d]{2})/iu.test(value)
      || !/^https?:\/\/[^/]/iu.test(value)) unsafe();
    let parsed;
    try { parsed = new URL(value); } catch { unsafe(); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname) unsafe();
    const host = parsed.hostname;
    if (host.startsWith('[')) {
      if (isIP(host.slice(1, -1)) !== 6) unsafe();
    } else if (!isIP(host)) {
      const dns = host.endsWith('.') ? host.slice(0, -1) : host;
      if (dns.length > 253 || dns.split('.').some(label => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/iu.test(label))) unsafe();
    }
  }
}

const hasMarkup = value => parseDocument(value, { decodeEntities: true }).children.some(node => node.type !== 'text');
const labelControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;
const unsafeDecodedLabel = () => fail('A saved native label would be decoded as HTML or control characters. Use plain label text in the official editor, Save/reload, then pin a new copy.', 'H5P_MEDIA_DECODE_UNSAFE', 422);
function assertPlainNativeText(value) {
  const decoded = decodeHTML(value);
  if (labelControls.test(decoded) || hasMarkup(decoded)) unsafeDecodedLabel();
}
function firstParseText(value) {
  const text = node => node.type === 'text' ? node.data : (node.children || []).map(text).join('');
  return parseDocument(value, { decodeEntities: true }).children.map(text).join('');
}
function assertDragQuestionDecodedLabels(parameters) {
  const check = value => {
    if (value === undefined) return;
    if (typeof value !== 'string') unsafeDecodedLabel();
    const decoded = firstParseText(value);
    if (labelControls.test(decoded) || hasMarkup(decoded)) unsafeDecodedLabel();
  };
  // These HTML-widget fields are first stripped to text and then interpolated
  // into native suffix/explanation HTML. Preserve safe formatting, not encoded
  // markup that would become active only on the second parse.
  for (const zone of parameters?.question?.task?.dropZones || []) check(zone.label);
  for (const element of parameters?.question?.task?.elements || []) {
    if (element.type?.library === 'H5P.AdvancedText 1.1') check(element.type.params?.text);
  }
}

function inspectSource(parameters, libraries) {
  const media = new Map(), kinds = new Map(), ids = new Set();
  let nodes = 0;
  const add = (file, kind) => {
    if (!object(file) || !safeArContentPath(file.path) || typeof file.mime !== 'string'
      || kind === 'image' && !/^image\//u.test(file.mime)) fail('Keep real local saved AR file descriptors and MIME types.');
    for (const key of ['width', 'height']) if (own(file, key) && (!Number.isFinite(file[key]) || file[key] <= 0)) fail('Keep positive saved image dimensions.');
    assertMediaCopyright(file);
    if (media.has(file.path) && (media.get(file.path).mime !== file.mime || kinds.get(file.path) !== kind)) fail('A saved AR path has conflicting file roles or MIME types.');
    // Multiple markers may intentionally reuse the same bytes with different
    // copyright or dimensions. Their complete descriptors stay in parameters.
    if (!media.has(file.path)) media.set(file.path, copy(file));
    kinds.set(file.path, kind);
  };
  const visit = (field, value, path = [], root = false, library = AR_SCAVENGER_LIBRARY) => {
    if (++nodes > 12000 || path.length > 32) fail('The saved AR source exceeds this separate AI structure budget.');
    if (value === undefined) return;
    if (field.type === 'text') {
      if (typeof value !== 'string' || !wellFormed(value) || value.length > 100000
        || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) fail('Keep native text with complete Unicode and valid control characters.');
      const parent = { [field.name]: value };
      enforcer.enforceTextSemantics(field, value, parent, path.map(String));
      if (parent[field.name] !== value) fail('Saved AR text would change in the installed native SDK Save. Review it in the official editor, Save/reload, then pin a new copy.');
      // Link title is inserted as text HTML once; assertSafeLink already
      // excludes actual markup. Its entity-escaped literal text stays inert.
      if (field.widget !== 'html' && !field.tags && !(library === 'H5P.Link 1.3' && field.name === 'title')) assertPlainNativeText(value);
      return;
    }
    if (field.type === 'group') {
      if (!root && field.fields?.length === 1 && !field.isSubContent) return visit(field.fields[0], value, path, false, library);
      if (value === null && field.optional) return;
      if (!object(value)) fail('Keep the installed native AR group shape.');
      const known = new Map((field.fields || []).map(item => [item.name, item]));
      for (const [key, child] of Object.entries(value)) {
        if (!known.has(key)) fail('Unknown saved native AR field: ' + [...path, key].join('.'));
        visit(known.get(key), child, [...path, key], false, library);
      }
      return;
    }
    if (field.type === 'list') {
      if (!Array.isArray(value)) fail('Keep native flattened list values.');
      value.forEach((child, index) => visit(field.field, child, [...path, index], false, library)); return;
    }
    if (field.type === 'library') {
      if (!object(value) || Object.keys(value).some(key => !['library', 'params', 'subContentId', 'metadata'].includes(key))
        || !field.options?.includes(value.library)) fail('Keep the exact selected child library and native fields.');
      const entry = libraries.get(value.library);
      if (!entry || libraryProblems(value.library, libraries).length) fail('The selected exact native child is unavailable: ' + value.library + '. Save a compatible activity before using AI.', 'H5P_MEDIA_CHILD_UNAVAILABLE', 422);
      if (!uuid(value.subContentId) || ids.has(value.subContentId)) fail('Keep unique saved native child UUIDs.');
      ids.add(value.subContentId);
      if (own(value, 'metadata')) metadataValid(value.metadata);
      if (value.library === 'H5P.Link 1.3') assertSafeLink(value.params);
      visit({ type: 'group', fields: entry.semantics }, value.params, [...path, 'params'], true, value.library);
      if (value.library === 'H5P.DragQuestion 1.14') assertDragQuestionDecodedLabels(value.params);
      return;
    }
    if (['image', 'audio', 'video', 'file'].includes(field.type)) {
      if (value === null && field.optional) return;
      const kind = path.length === 3 && path[0] === 'markers' && path[2] === 'markerPattern' ? 'marker-pattern'
        : path.length === 4 && path[0] === 'markers' && path[2] === 'model' && path[3] === 'file' ? 'model' : field.type;
      const files = ['audio', 'video'].includes(field.type) ? value : [value];
      if (!Array.isArray(files)) fail('Keep native media encoding arrays.');
      files.forEach(file => add(file, kind)); return;
    }
  };
  visit({ type: 'group', fields: libraries.get(AR_SCAVENGER_LIBRARY).semantics }, parameters, [], true);
  // Generic validation checks required/default/select/number structure only.
  // Its generated IDs/default additions are discarded; source bytes win.
  try { normalizeStudioParameters(AR_SCAVENGER_LIBRARY, parameters, libraries, media); }
  catch (error) { fail('The saved AR source does not satisfy installed native structure: ' + error.message); }
  return { media, kinds };
}

export function validateArScavengerSource(document, libraries) {
  const entry = libraries?.get(AR_SCAVENGER_LIBRARY);
  if (document?.library !== AR_SCAVENGER_LIBRARY || entry?.descriptor.patchVersion !== 1
    || libraryProblems(AR_SCAVENGER_LIBRARY, libraries).length) fail('Choose the exact healthy installed AR Scavenger 1.4.1 template.');
  const source = jsonOnly(document), parameters = source.parameters;
  metadataValid(source.metadata, true);
  if (!object(parameters) || !Array.isArray(parameters.markers) || !parameters.markers.length
    || parameters.markers.length > AR_SCAVENGER_LIMITS.markers) fail('Save 1–100 existing AR markers in this AI lane; manual native capacity is unchanged.');
  for (const marker of parameters.markers) {
    if (!object(marker) || !marker.markerImage || !marker.markerPattern || !['h5p', 'model'].includes(marker.actionType)) fail('Every saved marker needs its original image, pattern and action.');
    if (marker.actionType === 'model') {
      const geometry = marker.model?.geometry;
      if (!Number.isFinite(geometry?.scale?.scale) || ['position', 'rotation'].some(key => ['x', 'y', 'z'].some(axis => !Number.isFinite(geometry?.[key]?.[axis])))) fail('Keep all original finite native model transforms.');
    }
  }
  const { media, kinds } = inspectSource(parameters, libraries);
  const slots = extractArScavengerSlots(parameters);
  assertArScavengerOutputBudget(parameters, source.metadata, slots);
  return { parameters: copy(parameters), metadata: copy(source.metadata), media, kinds,
    scoringPolicy: deriveArScavengerScoringPolicy(source), assetValidationRequired: true };
}

/** The caller resolves ownership first; complete admission precedes paid work. */
export async function admitArScavengerOwnedTemplate({ document, libraries, readAsset } = {}) {
  const source = validateArScavengerSource(document, libraries);
  const assets = await admitArScavengerOwnedAssets({ ...source, readAsset });
  return { ...source, ...assets, assetValidationRequired: false };
}
export const ArScavengerOwnedTemplatePolicy = Object.freeze({
  library: AR_SCAVENGER_LIBRARY, label: 'AR Scavenger', version: 'ar-scavenger-owned-reading-v1',
  scoringMode: 'source-native', registered: true, validateSource: validateArScavengerSource,
  admitOwnedTemplate: admitArScavengerOwnedTemplate,
  collectKinds: (parameters, libraries) => inspectSource(parameters, libraries).kinds,
  extractSlots: extractArScavengerSlots, mergeExactPatches: mergeArScavengerExactPatches,
  stripProtected: stripArScavengerWritableFields,
  nativeReviewContext: ({ library, parameters, metadata } = {}) => library === AR_SCAVENGER_LIBRARY
    ? { trustedBaselineTaskInstructions: arScavengerWrittenContext(parameters, metadata) } : {}
});
