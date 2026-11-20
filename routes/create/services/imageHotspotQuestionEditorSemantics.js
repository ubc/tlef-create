const MACHINE = 'H5P.ImageHotspotQuestion';
const LIBRARY = `${MACHINE} 1.8`;
const WIDGET = 'createImageHotspotQuestionPlainText';
const MAX_LENGTH = 255;

// These are the installed 1.8.22 plain Text fields that instructors can edit.
// The computed figure field is geometry, not a text-editing surface.
const TEXT_PATHS = [
  ['imageHotspotQuestion', 'hotspotSettings', 'taskDescription'],
  ['imageHotspotQuestion', 'hotspotSettings', 'hotspot', '*', 'userSettings', 'feedbackText'],
  ['imageHotspotQuestion', 'hotspotSettings', 'noneSelectedFeedback'],
  ['imageHotspotQuestion', 'hotspotSettings', 'l10n', 'retryText'],
  ['imageHotspotQuestion', 'hotspotSettings', 'l10n', 'closeText'],
  ['scoreBarLabel'],
  ['a11yRetry']
];
const paths = new Set(TEXT_PATHS.map(path => path.join('.')));
const installed = descriptor => descriptor?.machineName === MACHINE && descriptor.majorVersion === 1
  && descriptor.minorVersion === 8 && descriptor.patchVersion === 22;

// Lumi explicitly installs this response-only hook for the pinned library.
// Server semantics retain the original absence of maxLength; the real Lumi
// Text enforcer measures serialized entities rather than visible characters.
export function imageHotspotQuestionEditorSemantics(library, semantics, descriptor) {
  if (library?.machineName !== MACHINE || library.majorVersion !== 1 || library.minorVersion !== 8
    || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  const field = (entry, path) => {
    if (paths.has(path.join('.')) && entry.type === 'text' && entry.widget === undefined
      && entry.maxLength === undefined) return { ...entry, widget: WIDGET, maxLength: MAX_LENGTH };
    if (entry.type === 'group' && Array.isArray(entry.fields)) {
      const children = entry.fields.map(child => field(child, [...path, child.name]));
      return children.some((child, index) => child !== entry.fields[index]) ? { ...entry, fields: children } : entry;
    }
    if (entry.type === 'list' && entry.field) {
      const child = field(entry.field, [...path, '*']);
      return child === entry.field ? entry : { ...entry, field: child };
    }
    return entry;
  };
  const result = semantics.map(entry => field(entry, [entry.name]));
  return result.some((entry, index) => entry !== semantics[index]) ? result : semantics;
}

export const IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/find-hotspot-plain-text.js';

// Preserve the actual Text constructor, input, change handler and validator.
// Its callback already escapes angle brackets/quotes but leaves '&' raw; use
// the validated raw value so literal entity-looking words survive one save.
export function imageHotspotQuestionEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets || ns.widgets.${WIDGET}) return;
    var escapeText = function (value) {
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };
    var HotspotPlainText = function (parent, field, params, setValue) {
      var instance = this;
      ns.Text.call(this, parent, field, params, function (changedField, value) {
        setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
      });
    };
    HotspotPlainText.prototype = Object.create(ns.Text.prototype);
    HotspotPlainText.prototype.constructor = HotspotPlainText;
    ns.widgets.${WIDGET} = HotspotPlainText;
  })();`;
}

export function installImageHotspotQuestionEditorSemantics(editor, descriptor) {
  const original = editor.getLibraryData.bind(editor);
  editor.getLibraryData = async (...args) => {
    const data = await original(...args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const semantics = imageHotspotQuestionEditorSemantics(library, data.semantics,
      typeof descriptor === 'function' ? descriptor() : descriptor);
    return semantics === data.semantics ? data : { ...data, semantics };
  };
}

function transformAt(value, path, transform) {
  if (!path.length) return transform(value);
  if (path[0] === '*') {
    if (!Array.isArray(value)) return value;
    const result = value.map(child => transformAt(child, path.slice(1), transform));
    return result.some((child, index) => child !== value[index]) ? result : value;
  }
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, path[0])) return value;
  const next = transformAt(value[path[0]], path.slice(1), transform);
  return next === value[path[0]] ? value : { ...value, [path[0]]: next };
}

// Initial Text markup interpolates its value in a double-quoted attribute.
// Clone only known Text branches and encode literal quotes in that response.
// Do not decode entities, normalize text or modify stored/native parameters.
export function prepareImageHotspotQuestionEditorParameters(library, parameters, descriptor) {
  if (library !== LIBRARY || !installed(descriptor)) return parameters;
  return TEXT_PATHS.reduce((result, path) => transformAt(result, path, value =>
    typeof value === 'string' && value.includes('"') ? value.replaceAll('"', '&quot;') : value), parameters);
}
