const MACHINE = 'H5P.ImageMultipleHotspotQuestion';
const LIBRARY = `${MACHINE} 1.0`;
const TEXT_WIDGET = 'createImageMultipleHotspotQuestionPlainText';
const ROOT = ['imageMultipleHotspotQuestion'];
const TEXT_PATHS = [
  [...ROOT, 'backgroundImageSettings', 'questionTitle'],
  ...['taskDescription', 'hotspotName', 'noneSelectedFeedback', 'alreadySelectedFeedback']
    .map(name => [...ROOT, 'hotspotSettings', name]),
  [...ROOT, 'hotspotSettings', 'hotspot', '*', 'userSettings', 'feedbackText']
];
const locations = new Set(TEXT_PATHS.map(path => path.join('.')));
const taskLocation = [...ROOT, 'hotspotSettings', 'taskDescription'].join('.');
const installed = descriptor => descriptor?.machineName === MACHINE && descriptor.majorVersion === 1
  && descriptor.minorVersion === 0 && descriptor.patchVersion === 1;
const matches = library => library?.machineName === MACHINE && library.majorVersion === 1 && library.minorVersion === 0;

// Client semantics only. The installed server Text semantics has no explicit
// limit; preserve its existing manual/import boundary without a new server cap.
export function imageMultipleHotspotQuestionEditorSemantics(library, semantics, descriptor) {
  if (!matches(library) || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  const visit = (field, path) => {
    let result = field;
    const location = path.join('.');
    if (locations.has(location) && field.type === 'text' && field.widget === undefined) {
      result = { ...field, widget: TEXT_WIDGET, maxLength: location === taskLocation ? 2000 : 255 };
    }
    if (Array.isArray(result.fields)) {
      const fields = result.fields.map(child => visit(child, [...path, child.name]));
      if (fields.some((child, index) => child !== result.fields[index])) result = { ...result, fields };
    }
    if (result.type === 'list' && result.field) {
      const child = visit(result.field, [...path, '*']);
      if (child !== result.field) result = { ...result, field: child };
    }
    return result;
  };
  const result = semantics.map(field => visit(field, [field.name]));
  return result.some((field, index) => field !== semantics[index]) ? result : semantics;
}

function at(value, path, transform) {
  if (!path.length) return transform(value);
  if (path[0] === '*') {
    if (!Array.isArray(value)) return value;
    const result = value.map(child => at(child, path.slice(1), transform));
    return result.some((child, index) => child !== value[index]) ? result : value;
  }
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, path[0])) return value;
  const child = at(value[path[0]], path.slice(1), transform);
  return child === value[path[0]] ? value : { ...value, [path[0]]: child };
}

function visitNative(library, parameters, transform) {
  const visit = value => {
    if (Array.isArray(value)) {
      const result = value.map(visit);
      return result.some((child, index) => child !== value[index]) ? result : value;
    }
    if (!value || typeof value !== 'object') return value;
    let result = value;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'metadata' || key === 'copyright') continue;
      const next = visit(key === 'params' && value.library === LIBRARY ? transform(child) : child);
      if (next !== child) result = { ...result, [key]: next };
    }
    return result;
  };
  return visit(library === LIBRARY ? transform(parameters) : parameters);
}

// Quote only response parameters used by the actual Text attribute renderer.
// Stored source parameters, metadata and copyright are never normalized here.
export function prepareImageMultipleHotspotQuestionEditorParameters(library, parameters, descriptor) {
  if (!installed(descriptor)) return parameters;
  const quote = value => typeof value === 'string' && value.includes('"') ? value.replaceAll('"', '&quot;') : value;
  return visitNative(library, parameters,
    value => TEXT_PATHS.reduce((result, path) => at(result, path, quote), value));
}

export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/image-multiple-hotspot-question-plain-text.js';

export function imageMultipleHotspotQuestionEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets || ns.widgets.${TEXT_WIDGET}) return;
    var escapeText = function (value) {
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };
    var MultipleHotspotText = function (parent, field, params, setValue) {
      var instance = this;
      var visible = document.createElement('div');
      visible.innerHTML = typeof params === 'string' ? params : '';
      var original = visible.textContent;
      // Preserve legal longer historical values in their existing field only.
      var maximum = Math.max(field.maxLength, original.length, original.normalize('NFC').length);
      var ownField = maximum === field.maxLength ? field : Object.assign({}, field, { maxLength: maximum });
      ns.Text.call(this, parent, ownField, params, function (changedField, value) {
        setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
      });
    };
    MultipleHotspotText.prototype = Object.create(ns.Text.prototype);
    MultipleHotspotText.prototype.constructor = MultipleHotspotText;
    MultipleHotspotText.prototype.validate = function () {
      var value = ns.Text.prototype.validate.call(this);
      if (value === false) return false;
      var wellFormed = !/[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(^|[^\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]/.test(value);
      if (!wellFormed || value.normalize('NFC').length > this.field.maxLength) {
        this.$errors.append(ns.createError(ns.t('core', 'tooLong', { ':max': this.field.maxLength })));
        this.$input.addClass('error');
        return false;
      }
      return value;
    };
    ns.widgets.${TEXT_WIDGET} = MultipleHotspotText;
  })();`;
}

const installedEditors = new WeakSet();
export function installImageMultipleHotspotQuestionEditorSemantics(editor, descriptor) {
  if (installedEditors.has(editor)) return;
  const original = editor.getLibraryData;
  editor.getLibraryData = async function (...args) {
    const data = await original.apply(this, args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const fields = imageMultipleHotspotQuestionEditorSemantics(library, data.semantics,
      typeof descriptor === 'function' ? descriptor() : descriptor);
    return fields === data.semantics ? data : { ...data, semantics: fields };
  };
  installedEditors.add(editor);
}
