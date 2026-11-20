import { decodeHTML } from 'entities';

const MACHINE = 'H5P.Dictation';
const LIBRARY = `${MACHINE} 1.3`;
const PLAIN_WIDGET = 'createAudioDictationPlainText';
const SEPARATOR_WIDGET = 'createAudioDictationWordSeparator';
const AUDIO_WIDGET = 'createAudioDictationAudio';
const FEEDBACK_WIDGET = 'createAudioDictationFeedbackList';
const TRANSCRIPT_PATH = 'sentences.*.text';
const L10N = ['generalFeedback', 'generalFeedbackZeroMistakesMode', 'checkAnswer', 'submitAnswer', 'tryAgain',
  'showSolution', 'audioNotSupported'];
const A11Y = ['check', 'showSolution', 'retry', 'play', 'playSlowly', 'continuePlaying', 'continuePlayingSlowly',
  'triesLeft', 'infinite', 'enterText', 'yourResult', 'solution', 'sentence', 'item', 'correct', 'wrong', 'typo',
  'missing', 'added', 'shouldHaveBeen', 'or', 'point', 'points', 'period', 'exclamationPoint', 'questionMark',
  'comma', 'singleQuote', 'doubleQuote', 'colon', 'semicolon', 'plus', 'minus', 'asterisk', 'forwardSlash'];
const TEXT_PATHS = [['sentences', '*', 'text'], ['sentences', '*', 'description'], ['overallFeedback', '*', 'feedback'],
  ['behaviour', 'textual', 'wordSeparator'], ...L10N.map(name => ['l10n', name]), ...A11Y.map(name => ['a11y', name])];
const semanticPaths = new Set(TEXT_PATHS.map(path => path.join('.')));
semanticPaths.add('overallFeedback.overallFeedback.*.feedback');
const installed = descriptor => descriptor?.machineName === MACHINE && descriptor.majorVersion === 1
  && descriptor.minorVersion === 3 && descriptor.patchVersion === 9;
const matches = library => library?.machineName === MACHINE && library.majorVersion === 1 && library.minorVersion === 3;

function mapFields(semantics, transform) {
  const visit = (entry, path) => {
    const changed = transform(entry, path.join('.'));
    if (changed.type === 'group' && Array.isArray(changed.fields)) {
      const fields = changed.fields.map(child => visit(child, [...path, child.name]));
      return fields.some((child, index) => child !== changed.fields[index]) ? { ...changed, fields } : changed;
    }
    if (changed.type === 'list' && changed.field) {
      const field = visit(changed.field, [...path, '*']);
      return field === changed.field ? changed : { ...changed, field };
    }
    return changed;
  };
  const result = semantics.map(field => visit(field, [field.name]));
  return result.some((field, index) => field !== semantics[index]) ? result : semantics;
}

// This hook is for the raw Lumi LibraryManager. Its Text enforcer counts the
// encoded representation after sanitation, not visible characters. The paired
// server save guard below enforces the native 1000-visible-character bound.
export function audioDictationServerSemantics(library, semantics, descriptor) {
  if (!matches(library) || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  return mapFields(semantics, (field, path) => {
    if (path !== TRANSCRIPT_PATH || field.type !== 'text' || field.widget !== undefined || field.maxLength !== 1000) return field;
    const { maxLength: _encodedLimit, ...result } = field;
    return result;
  });
}

// Client responses reapply native visible bounds. The native Html task widget
// gains only aliases/base tags already accepted by the raw Lumi palette.
export function audioDictationEditorSemantics(library, semantics, descriptor) {
  if (!matches(library) || !installed(descriptor) || !Array.isArray(semantics)) return semantics;
  return mapFields(semantics, (field, path) => {
    if (path === 'taskDescription' && field.type === 'text' && field.widget === 'html' && Array.isArray(field.tags)) {
      const tags = [...new Set([...field.tags, 'div', 'span', 'p', 'b', 'i', 'li'])];
      return tags.length === field.tags.length ? field : { ...field, tags };
    }
    if (['l10n', 'a11y'].includes(path) && field.type === 'group' && field.common === true) return { ...field, common: false };
    if (['sentences.*.sample', 'sentences.*.sampleAlternative'].includes(path) && field.type === 'audio'
      && field.widget === undefined) return { ...field, widget: AUDIO_WIDGET };
    if (path === 'overallFeedback.overallFeedback' && field.type === 'list' && field.widget === undefined)
      return { ...field, widget: FEEDBACK_WIDGET };
    if (!semanticPaths.has(path) || field.type !== 'text' || field.widget !== undefined
      || field.maxLength !== undefined && !(path === TRANSCRIPT_PATH && field.maxLength === 1000)) return field;
    return { ...field, maxLength: path === TRANSCRIPT_PATH ? 1000 : 255,
      widget: path === 'behaviour.textual.wordSeparator' ? SEPARATOR_WIDGET : PLAIN_WIDGET };
  });
}

export const AUDIO_DICTATION_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/audio-dictation-plain-text.js';

// Retain the installed Text constructor, input, validators and callbacks. Only
// these explicitly selected widgets serialize literal text once. SPACE is an
// intentional native word separator, although ordinary Text trims it to empty.
export function audioDictationEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets) return;
    var escapeText = function (value) {
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };
    var create = function (separator) {
      var DictationText = function (parent, field, params, setValue) {
        var instance = this;
        ns.Text.call(this, parent, field, params, function (changedField, value) {
          if (separator && instance.$input && instance.$input.val() === ' ') {
            instance.value = ' ';
            setValue(changedField, ' ');
          }
          else setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
        });
      };
      DictationText.prototype = Object.create(ns.Text.prototype);
      DictationText.prototype.constructor = DictationText;
      return DictationText;
    };
    if (!ns.widgets.${PLAIN_WIDGET}) ns.widgets.${PLAIN_WIDGET} = create(false);
    if (!ns.widgets.${SEPARATOR_WIDGET}) ns.widgets.${SEPARATOR_WIDGET} = create(true);
    if (ns.AV && !ns.widgets.${AUDIO_WIDGET}) {
      var DictationAudio = function (parent, field, params, setValue) {
        // The real AV constructor otherwise synchronizes every encoding's
        // copyright to the first file. Preserve construction-time teacher
        // data; deliberate later edits retain the original native method.
        this.setCopyright = function (value) { this.copyright = value; };
        try { ns.AV.call(this, parent, field, params, setValue); }
        finally { delete this.setCopyright; }
      };
      DictationAudio.prototype = Object.create(ns.AV.prototype);
      DictationAudio.prototype.constructor = DictationAudio;
      ns.widgets.${AUDIO_WIDGET} = DictationAudio;
    }
    if (ns.List && !ns.widgets.${FEEDBACK_WIDGET}) {
      var DictationFeedback = function (parent, field, params, setValue) {
        // An explicitly saved empty range list is valid native feedback.
        // Absent/blank activities keep official default rows. The installed
        // RangeList cannot render zero rows. Use the installed ListEditor
        // for this empty instance; a subsequent nonempty reopen naturally
        // uses the original RangeList again, without restoring old params.
        var ownField = Array.isArray(params) && params.length === 0
          ? Object.assign({}, field, { min: 0, defaultNum: 0,
              widgets: [{ name: 'ListEditor', label: field.widgets && field.widgets[0] && field.widgets[0].label || 'Default' }] }) : field;
        ns.List.call(this, parent, ownField, params, setValue);
      };
      DictationFeedback.prototype = Object.create(ns.List.prototype);
      DictationFeedback.prototype.constructor = DictationFeedback;
      ns.widgets.${FEEDBACK_WIDGET} = DictationFeedback;
    }
  })();`;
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
      if (next !== child) {
        if (result === value) result = { ...value };
        result[key] = next;
      }
    }
    return result;
  };
  return visit(library === LIBRARY ? transform(parameters) : parameters);
}

// Quote only trusted plain-input paths in the response clone. Stored answers,
// HTML task text, audio arrays, copyright, native metadata and absence stay intact.
export function prepareAudioDictationEditorParameters(library, parameters, descriptor) {
  if (!installed(descriptor)) return parameters;
  const quote = value => typeof value === 'string' && value.includes('"') ? value.replaceAll('"', '&quot;') : value;
  return visitNative(library, parameters, value => TEXT_PATHS.reduce((result, path) => transformAt(result, path, quote), value));
}

function invalid() {
  return Object.assign(new Error('Dictation transcript must contain at most 1,000 visible characters before and after Unicode normalization.'),
    { code: 'H5P_MEDIA_CONTENT', status: 400 });
}
export function validateAudioDictationEditorParameters(library, parameters, descriptor) {
  if (!installed(descriptor)) return parameters;
  visitNative(library, parameters, value => {
    if (Array.isArray(value?.sentences)) for (const sentence of value.sentences) {
      if (!Object.hasOwn(sentence || {}, 'text')) continue;
      if (typeof sentence.text !== 'string') throw invalid();
      const text = decodeHTML(sentence.text);
      if (text.length > 1000 || text.normalize('NFC').length > 1000
        || Buffer.from(text, 'utf8').toString('utf8') !== text) throw invalid();
    }
    return value;
  });
  return parameters;
}

// The HTTP editor boundary also validates against the unmodified catalogue.
// Apply the same visible transcript bound before its generic text inspector,
// using a detached schema so entity serialization is not counted a second time.
// This map is validation-only; it never authorizes generated media or rewrites
// teacher parameters, the catalogue, or another library/version's semantics.
export function audioDictationValidationLibraries(library, parameters, libraries) {
  const entry = libraries?.get(LIBRARY);
  if (library !== LIBRARY || !installed(entry?.descriptor)) return libraries;
  validateAudioDictationEditorParameters(library, parameters, entry.descriptor);
  const semantics = audioDictationServerSemantics({ machineName: MACHINE, majorVersion: 1, minorVersion: 3 },
    entry.semantics, entry.descriptor);
  if (semantics === entry.semantics) return libraries;
  const local = new Map(libraries);
  local.set(LIBRARY, { ...entry, semantics });
  return local;
}

const installedEditors = new WeakSet();
const installedContentManagers = new WeakSet();
function contentLibrary(metadata) {
  const dependencies = Array.isArray(metadata?.preloadedDependencies)
    ? metadata.preloadedDependencies.filter(item => item?.machineName === metadata.mainLibrary) : [];
  const dependency = dependencies.length === 1 ? dependencies[0] : undefined;
  if (metadata?.mainLibrary === MACHINE && (!dependency
    || !Number.isInteger(dependency.majorVersion) || !Number.isInteger(dependency.minorVersion))) {
    throw Object.assign(new Error('Dictation content must identify one exact main library version.'),
      { code: 'H5P_MEDIA_CONTENT', status: 400 });
  }
  return dependency && Number.isInteger(dependency.majorVersion) && Number.isInteger(dependency.minorVersion)
    ? `${dependency.machineName} ${dependency.majorVersion}.${dependency.minorVersion}` : undefined;
}
export function installAudioDictationEditorSemantics(editor, descriptor) {
  if (installedEditors.has(editor)) return;
  const getDescriptor = () => typeof descriptor === 'function' ? descriptor() : descriptor;
  const originalData = editor.getLibraryData;
  editor.getLibraryData = async function (...args) {
    const data = await originalData.apply(this, args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const semantics = audioDictationEditorSemantics(library, data.semantics, getDescriptor());
    return semantics === data.semantics ? data : { ...data, semantics };
  };
  const originalSave = editor.saveOrUpdateContentReturnMetaData;
  editor.saveOrUpdateContentReturnMetaData = async function (...args) {
    validateAudioDictationEditorParameters(args[3], args[1], getDescriptor());
    return originalSave.apply(this, args);
  };
  const manager = editor.contentManager;
  if (typeof manager?.createOrUpdateContent === 'function' && !installedContentManagers.has(manager)) {
    const originalStore = manager.createOrUpdateContent;
    // PackageImporter writes through ContentManager without visiting the
    // editor save method or the semantics enforcer. Guard the shared boundary
    // before permissions, persistent content or asset copies can be attempted.
    manager.createOrUpdateContent = async function (...args) {
      if (installed(getDescriptor())) {
        validateAudioDictationEditorParameters(contentLibrary(args[0]), args[1], getDescriptor());
      }
      return originalStore.apply(this, args);
    };
    installedContentManagers.add(manager);
  }
  installedEditors.add(editor);
}
