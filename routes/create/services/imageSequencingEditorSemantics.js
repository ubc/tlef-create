const MACHINE = 'H5P.ImageSequencing';
const LIBRARY = `${MACHINE} 1.1`;
const TEXT_WIDGET = 'createImageSequencingPlainText';
const AUDIO_WIDGET = 'createImageSequencingAudio';
const TEXT_PATHS = [['taskDescription'], ['altTaskDescription'], ['sequenceImages', '*', 'imageDescription'],
  ...['totalMoves', 'timeSpent', 'score', 'checkAnswer', 'tryAgain', 'showSolution', 'resume', 'audioNotSupported',
    'ariaPlay', 'ariaMoveDescription', 'ariaCardDesc'].map(name => ['l10n', name])];
const plainPaths = new Set(TEXT_PATHS.map(path => path.join('.')));
const installed = descriptor => descriptor?.machineName === MACHINE && descriptor.majorVersion === 1
  && descriptor.minorVersion === 1 && descriptor.patchVersion === 0;
const matches = library => library?.machineName === MACHINE && library.majorVersion === 1 && library.minorVersion === 1;

// Client response only. Installed server semantics has no serialized text cap;
// do not install a server/import guard or alter unrelated native libraries.
export function imageSequencingEditorSemantics(library, semantics, descriptor) {
  if (!matches(library) || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  const visit = (field, path) => {
    const location = path.join('.');
    let result = field;
    if (field.common === true && (location === 'l10n' || location.startsWith('l10n.'))) result = { ...result, common: false };
    if (plainPaths.has(location) && field.type === 'text' && field.widget === undefined) {
      result = { ...result, widget: TEXT_WIDGET, maxLength: location === 'taskDescription' ? 2000 : 255 };
    }
    if (location === 'sequenceImages.*.audio' && field.type === 'audio' && field.widget === undefined) {
      result = { ...result, widget: AUDIO_WIDGET };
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

export function prepareImageSequencingEditorParameters(library, parameters, descriptor) {
  if (!installed(descriptor)) return parameters;
  const quote = value => typeof value === 'string' && value.includes('"') ? value.replaceAll('"', '&quot;') : value;
  return visitNative(library, parameters,
    value => TEXT_PATHS.reduce((result, path) => at(result, path, quote), value));
}

export const IMAGE_SEQUENCING_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/image-sequencing-plain-text.js';

export function imageSequencingEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets) return;
    var escapeText = function (value) {
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };
    if (!ns.widgets.${TEXT_WIDGET}) {
      var SequencingText = function (parent, field, params, setValue) {
        var instance = this;
        // Native semantics has no hard cap. Keep longer existing manual text
        // editable in this instance without widening blank/new field bounds.
        var visible = document.createElement('div');
        visible.innerHTML = typeof params === 'string' ? params : '';
        var original = visible.textContent;
        var maximum = Math.max(field.maxLength, original.length, original.normalize('NFC').length);
        var ownField = maximum === field.maxLength ? field : Object.assign({}, field, { maxLength: maximum });
        ns.Text.call(this, parent, ownField, params, function (changedField, value) {
          setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
        });
      };
      SequencingText.prototype = Object.create(ns.Text.prototype);
      SequencingText.prototype.constructor = SequencingText;
      SequencingText.prototype.validate = function () {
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
      ns.widgets.${TEXT_WIDGET} = SequencingText;
    }
    if (ns.AV && !ns.widgets.${AUDIO_WIDGET}) {
      var SequencingAudio = function (parent, field, params, setValue) {
        // Preserve each encoding during construction only. Later deliberate
        // native copyright changes still use the original synchronization.
        this.setCopyright = function (value) { this.copyright = value; };
        try { ns.AV.call(this, parent, field, params, setValue); }
        finally { delete this.setCopyright; }
      };
      SequencingAudio.prototype = Object.create(ns.AV.prototype);
      SequencingAudio.prototype.constructor = SequencingAudio;
      ns.widgets.${AUDIO_WIDGET} = SequencingAudio;
    }
  })();`;
}

const installedEditors = new WeakSet();
export function installImageSequencingEditorSemantics(editor, descriptor) {
  if (installedEditors.has(editor)) return;
  const original = editor.getLibraryData;
  editor.getLibraryData = async function (...args) {
    const data = await original.apply(this, args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const fields = imageSequencingEditorSemantics(library, data.semantics,
      typeof descriptor === 'function' ? descriptor() : descriptor);
    return fields === data.semantics ? data : { ...data, semantics: fields };
  };
  installedEditors.add(editor);
}
