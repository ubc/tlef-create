const MACHINE = 'H5P.MultiMediaChoice';
const LIBRARY = `${MACHINE} 0.3`;
const WIDGET = 'createMultimediaChoicePlainText';
const MAX_LENGTH = 255;
const L10N = ['checkAnswerButtonText', 'submitAnswerButtonText', 'checkAnswer', 'showSolutionButtonText', 'showSolution',
  'correctAnswer', 'wrongAnswer', 'shouldCheck', 'shouldNotCheck', 'noAnswer', 'retryText', 'retry', 'result',
  'missingAltText', 'closeModalText'];
const TEXT_PATHS = [
  ...L10N.map(name => ['l10n', name]),
  ...['confirmCheck', 'confirmRetry'].flatMap(name => ['header', 'cancelLabel', 'confirmLabel'].map(field => ['l10n', name, field]))
];
const semanticPaths = new Set([...TEXT_PATHS, ['overallFeedback', 'overallFeedback', '*', 'feedback']].map(path => path.join('.')));
const IMAGE_TEXT_FIELDS = ['alt', 'title', 'contentName', 'expandImage', 'minimizeImage'];
const installed = descriptor => descriptor?.machineName === MACHINE && descriptor.majorVersion === 0
  && descriptor.minorVersion === 3 && descriptor.patchVersion === 44;

// Only client library-data responses use this helper. Raw server semantics
// have no serialized-entity maximum, and rich HTML fields remain unchanged.
export function multimediaChoiceEditorSemantics(library, semantics, descriptor) {
  if (library?.machineName !== MACHINE || library.majorVersion !== 0 || library.minorVersion !== 3
    || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  const field = (entry, path) => {
    if (semanticPaths.has(path.join('.')) && entry.type === 'text' && entry.widget === undefined && entry.maxLength === undefined)
      return { ...entry, widget: WIDGET, maxLength: MAX_LENGTH };
    if (entry.type === 'group' && Array.isArray(entry.fields)) {
      const children = entry.fields.map(child => field(child, [...path, child.name]));
      const independent = path[0] === 'l10n' && entry.common === true;
      return independent || children.some((child, index) => child !== entry.fields[index])
        ? { ...entry, ...(independent && { common: false }), fields: children } : entry;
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

export const MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/multimedia-choice-plain-text.js';

// Use the real Text validator/change callback and the real ShowWhen delegate.
// Image common fields must stay per native child: upstream's common-field
// deduplication otherwise overwrites later children's teacher values on open.
export function multimediaChoiceEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets || !ns.processSemanticsChunk) return;
    if (!ns.widgets.${WIDGET}) {
      var escapeText = function (value) {
        return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
      };
      var ChoicePlainText = function (parent, field, params, setValue) {
        var instance = this;
        ns.Text.call(this, parent, field, params, function (changedField, value) {
          setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
        });
      };
      ChoicePlainText.prototype = Object.create(ns.Text.prototype);
      ChoicePlainText.prototype.constructor = ChoicePlainText;
      ns.widgets.${WIDGET} = ChoicePlainText;
    }
    if (ns.processSemanticsChunk.createMultimediaChoiceScoped) return;
    var original = ns.processSemanticsChunk;
    var ownedImageParent = function (parent) {
      if (!ns.Library || !(parent instanceof ns.Library) || parent.currentLibrary !== 'H5P.Image 1.1') return false;
      var node = parent.parent, seen = [];
      while (node && seen.indexOf(node) === -1) {
        seen.push(node);
        if ((node instanceof ns.Library || ns.Form && node instanceof ns.Form)
          && node.currentLibrary === '${LIBRARY}') return true;
        node = node.parent;
      }
      return false;
    };
    var specializeImage = function (field) {
      if (${JSON.stringify(IMAGE_TEXT_FIELDS)}.indexOf(field.name) === -1 || field.type !== 'text'
        || field.maxLength !== undefined || field.widget !== undefined && field.widget !== 'showWhen') return field;
      var next = Object.assign({}, field, { maxLength: ${MAX_LENGTH} });
      if (field.widget === 'showWhen') {
        if (!field.showWhen || field.showWhen.widget !== undefined) return field;
        next.showWhen = Object.assign({}, field.showWhen, { widget: '${WIDGET}' });
      }
      else next.widget = '${WIDGET}';
      if (field.common === true) next.common = false;
      return next;
    };
    var scoped = function (fields, params, wrapper, parent, machineName) {
      if (Array.isArray(fields) && ownedImageParent(parent)) fields = fields.map(specializeImage);
      return original.call(this, fields, params, wrapper, parent, machineName);
    };
    scoped.createMultimediaChoiceScoped = true;
    ns.processSemanticsChunk = scoped;
  })();`;
}

export function installMultimediaChoiceEditorSemantics(editor, descriptor) {
  const original = editor.getLibraryData.bind(editor);
  editor.getLibraryData = async (...args) => {
    const data = await original(...args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const semantics = multimediaChoiceEditorSemantics(library, data.semantics,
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

// Text.createHtml interpolates into a double-quoted attribute. Encode literal
// quotes only in this response clone, retaining entity representations and
// absence. Library child paths are trusted native structure, never model data.
export function prepareMultimediaChoiceEditorParameters(library, parameters, descriptor) {
  if (!installed(descriptor)) return parameters;
  const quote = value => typeof value === 'string' && value.includes('"') ? value.replaceAll('"', '&quot;') : value;
  const prepareActivity = value => {
    let result = [...TEXT_PATHS, ['overallFeedback', '*', 'feedback']]
      .reduce((current, path) => transformAt(current, path, quote), value);
    const image = child => child?.library !== 'H5P.Image 1.1' ? child
      : IMAGE_TEXT_FIELDS.reduce((current, name) => transformAt(current, ['params', name], quote), child);
    result = transformAt(result, ['options', '*', 'media'], image);
    return transformAt(result, ['media', 'type'], image);
  };
  // The controller supplies the whole root document once. Container children
  // retain native {library,params} identity; only exact MMC children receive
  // quote preparation. Metadata/copyright are never editable parameter trees.
  const visit = value => {
    if (Array.isArray(value)) {
      const result = value.map(visit);
      return result.some((child, index) => child !== value[index]) ? result : value;
    }
    if (!value || typeof value !== 'object') return value;
    let result = value;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'metadata' || key === 'copyright') continue;
      const next = visit(key === 'params' && value.library === LIBRARY ? prepareActivity(child) : child);
      if (next !== child) {
        if (result === value) result = { ...value };
        result[key] = next;
      }
    }
    return result;
  };
  return visit(library === LIBRARY ? prepareActivity(parameters) : parameters);
}
