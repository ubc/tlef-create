import { IMAGE_PAIR_TEXT_LIMITS } from './imagePairActivityContracts.js';

// The installed plain Text widget defaults an omitted maxLength to 255.
// Customize Lumi's client library-data response only. Server semantics must
// retain their original absence of maxLength: its Text enforcer counts escaped
// entities, while the editor limit and our private policy count plain text.
// Applying 2000 to both would silently clip valid '&' or '<' boundary text.
export function imagePairEditorSemantics(library, semantics, installedDescriptor) {
  if (library?.machineName !== 'H5P.ImagePair' || library.majorVersion !== 1 || library.minorVersion !== 4
    || installedDescriptor?.machineName !== 'H5P.ImagePair' || installedDescriptor.majorVersion !== 1
    || installedDescriptor.minorVersion !== 4 || installedDescriptor.patchVersion !== 0 || !Array.isArray(semantics)) return semantics;
  const field = semantics.find(entry => entry.name === 'taskDescription');
  if (!field || field.type !== 'text' || field.widget !== undefined || field.optional === true
    || field.maxLength !== undefined) return semantics;
  return semantics.map(entry => entry === field ? { ...entry, maxLength: IMAGE_PAIR_TEXT_LIMITS.description,
    widget: 'createImagePairTaskText' } : entry);
}

export const IMAGE_PAIR_EDITOR_SUPPORT_URL = '/api/create/h5p-editor/support/image-pair-task-text.js';

// The official Text callback escapes angle brackets/quotes but leaves '&'
// untouched. A literal entity in the instructor's wording would be decoded
// as HTML on save. Specialize the documented widget registry for this one
// client field, retaining the real Text DOM, validation and change handler.
export function imagePairEditorTextSupportScript() {
  return `(function () {
    var ns = window.H5PEditor;
    if (!ns || !ns.Text || !ns.widgets || ns.widgets.createImagePairTaskText) return;
    var escapeText = function (value) {
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };
    var PairTaskText = function (parent, field, params, setValue) {
      var instance = this;
      ns.Text.call(this, parent, field, params, function (changedField, value) {
        setValue(changedField, value === undefined ? undefined : escapeText(instance.value));
      });
    };
    PairTaskText.prototype = Object.create(ns.Text.prototype);
    PairTaskText.prototype.constructor = PairTaskText;
    ns.widgets.createImagePairTaskText = PairTaskText;
  })();`;
}

export function installImagePairEditorSemantics(editor, installedDescriptor) {
  const original = editor.getLibraryData.bind(editor);
  editor.getLibraryData = async (...args) => {
    const data = await original(...args);
    const library = { machineName: data.name, majorVersion: data.version?.major, minorVersion: data.version?.minor };
    const semantics = imagePairEditorSemantics(library, data.semantics,
      typeof installedDescriptor === 'function' ? installedDescriptor() : installedDescriptor);
    return semantics === data.semantics ? data : { ...data, semantics };
  };
}

// The official Text widget interpolates its initial value in a double-quoted
// HTML attribute. Lumi's plain Text enforcer leaves literal quotes in stored
// text. Encode only those quotes in the editor response, retaining existing
// entity representation and every stored teacher/native field unchanged.
export function prepareImagePairEditorParameters(library, parameters, installedDescriptor) {
  if (library !== 'H5P.ImagePair 1.4' || installedDescriptor?.machineName !== 'H5P.ImagePair'
    || installedDescriptor.majorVersion !== 1 || installedDescriptor.minorVersion !== 4 || installedDescriptor.patchVersion !== 0
    || typeof parameters?.taskDescription !== 'string' || !parameters.taskDescription.includes('"')) return parameters;
  return { ...parameters, taskDescription: parameters.taskDescription.replaceAll('"', '&quot;') };
}
