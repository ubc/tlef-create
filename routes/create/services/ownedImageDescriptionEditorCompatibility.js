import { OWNED_IMAGE_DESCRIPTION_CODEC_READY } from './ownedImageDescriptionNativeCodec.js';
// Output-only application candidate. Importing allocates no service or browser.
export const imageTextCompatibilityURL = '/api/create/h5p-editor/support/b20-owned-image-text.js';
export const imageTextCompatibilityVersions = Object.freeze({
  'H5P.Collage': [0, 3, 25], 'H5PEditor.Collage': [0, 3, 22],
  'H5P.ImageSlider': [1, 1, 9], 'H5P.ImageSlide': [1, 1, 4], 'H5P.Image': [1, 1, 33]
});

// This is the callback encoding, not a claim that raw SDK storage equals it.
// S is the unchanged installed SemanticsEnforcer's sanitize-html operation.
export function escapeImageText(value) {
  if (typeof value !== 'string') throw new TypeError('IMAGE_TEXT_STRING_REQUIRED');
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
export const collageTextCallback = plain => escapeImageText(plain);
export const sliderTextCallback = plain => escapeImageText(escapeImageText(plain));

export function imageTextCompatibilitySupportScript(descriptors) {
  for (const [machineName, version] of Object.entries(imageTextCompatibilityVersions)) {
    const descriptor = descriptors?.[machineName];
    if (descriptor?.machineName !== machineName || descriptor.majorVersion !== version[0]
      || descriptor.minorVersion !== version[1] || descriptor.patchVersion !== version[2]) {
      throw new Error('UNQUALIFIED_IMAGE_TEXT_EDITOR_DESCRIPTOR');
    }
  }
  return `(${installOwnedImageTextCompatibility.toString()})(${escapeImageText.toString()});\n`;
}

function installOwnedImageTextCompatibility(escapeText) {
  var ns = window.H5PEditor;
  if (!ns || !ns.Text || !ns.widgets || !ns.processSemanticsChunk) return;
  if (ns.processSemanticsChunk.createOwnedImageTextCompatibility) return;
  var OriginalText = ns.Text;
  var own = function (value, name) { return Object.prototype.hasOwnProperty.call(value, name); };
  var decodeCollage = function (raw) {
    if (raw === undefined) return '';
    var textarea = document.createElement('textarea');
    textarea.innerHTML = raw;
    return textarea.textContent;
  };
  var decodeImage = function (raw) {
    if (raw === undefined) return '';
    var parsed = new DOMParser().parseFromString(raw, 'text/html');
    var div = document.createElement('div');
    div.innerHTML = parsed.documentElement.textContent;
    return div.textContent || div.innerText || '';
  };
  var sliderImageParent = function (parent) {
    if (!ns.Library || !(parent instanceof ns.Library) || parent.currentLibrary !== 'H5P.Image 1.1') return false;
    var chain = [], node = parent, seen = [];
    while (node && seen.indexOf(node) === -1 && chain.length < 3) {
      seen.push(node);
      if ((node instanceof ns.Library || ns.Form && node instanceof ns.Form) && node.currentLibrary) chain.push(node.currentLibrary);
      node = node.parent;
    }
    return chain[0] === 'H5P.Image 1.1' && chain[1] === 'H5P.ImageSlide 1.1' && chain[2] === 'H5P.ImageSlider 1.1';
  };
  var SliderImageText = function (parent, field, params, setValue) {
    if (!sliderImageParent(parent) || params !== undefined && typeof params !== 'string') {
      return new OriginalText(parent, field, params, setValue);
    }
    var instance = this, originalRaw = params, originalPlain = decodeImage(params);
    this.createOwnedPlainForMarkup = originalPlain;
    OriginalText.call(this, parent, field, params, function (changedField, value) {
      // The real Text change handler has already validated and set value to
      // its actual plain input (or deleted it for an empty optional field).
      var plain = value === undefined ? '' : instance.value;
      instance.createOwnedPlainForMarkup = plain;
      if (plain === originalPlain) setValue(changedField, originalRaw);
      else if (value === undefined) setValue(changedField);
      else setValue(changedField, escapeText(escapeText(plain)));
    });
  };
  SliderImageText.prototype = Object.create(OriginalText.prototype);
  SliderImageText.prototype.constructor = SliderImageText;
  SliderImageText.prototype.createHtml = function () {
    // Use the exact native HTML builder with a safe attribute argument, while
    // leaving this.value and the teacher's raw parameter untouched on load.
    return OriginalText.prototype.createHtml.call({ field: this.field,
      value: escapeText(this.createOwnedPlainForMarkup) });
  };
  ns.widgets.createOwnedSliderImageText = SliderImageText;

  var installCollageClip = function () {
    var CollageEditor = ns.Collage, OriginalClip = CollageEditor && CollageEditor.Clip;
    if (!OriginalClip) throw new Error('QUALIFIED_COLLAGE_CLIP_NOT_READY');
    if (OriginalClip.createOwnedImageTextCompatibility) return;
    var WrappedClip = function () {
      var clip = this, baseline = {};
      ['alt', 'title'].forEach(function (name) {
        baseline[name] = { own: own(clip.content, name), raw: clip.content[name], plain: decodeCollage(clip.content[name]) };
      });
      var result = OriginalClip.apply(this, arguments);
      clip.on('show-dialog', function (event) {
        var dialog = event.data;
        ['alt', 'title'].forEach(function (name) {
          var input = dialog.find('.field-name-' + name + ' input');
          if (input.length !== 1) throw new Error('QUALIFIED_COLLAGE_TEXT_INPUT_CHANGED');
          input.val(decodeCollage(clip.content[name]));
          // Our direct handler follows the existing native direct handler.
          // Remove only our namespace; metadata and native handlers stay intact.
          input.off('change.createOwnedImageText').on('change.createOwnedImageText', function () {
            var plain = input.val(), original = baseline[name];
            if (plain === original.plain) {
              if (original.own) clip.content[name] = original.raw;
              else delete clip.content[name];
            }
            else clip.content[name] = escapeText(plain);
          });
        });
      });
      return result;
    };
    WrappedClip.prototype = OriginalClip.prototype;
    Object.setPrototypeOf(WrappedClip, OriginalClip);
    WrappedClip.createOwnedImageTextCompatibility = true;
    // Native CollageEditor closes over this original function object and reads
    // its static Clip later, including newly added/layout-created real clips.
    CollageEditor.Clip = WrappedClip;
  };
  var specializeImage = function (field) {
    if (['alt', 'title'].indexOf(field.name) === -1 || field.type !== 'text'
      || field.maxLength !== undefined || field.widget !== undefined && field.widget !== 'showWhen') return field;
    var next = Object.assign({}, field);
    if (field.widget === 'showWhen') {
      if (!field.showWhen || field.showWhen.widget !== undefined) return field;
      next.showWhen = Object.assign({}, field.showWhen, { widget: 'createOwnedSliderImageText' });
    }
    else next.widget = 'createOwnedSliderImageText';
    return next;
  };
  var originalProcess = ns.processSemanticsChunk;
  var scoped = function (fields, params, wrapper, parent, machineName) {
    if (Array.isArray(fields) && sliderImageParent(parent)) fields = fields.map(specializeImage);
    if (Array.isArray(fields) && ns.getParentLibrary(parent) === 'H5P.Collage 0.3'
      && fields.some(function (field) { return field.name === 'collage' && field.type === 'group' && field.widget === 'collage'; })) installCollageClip();
    return originalProcess.call(this, fields, params, wrapper, parent, machineName);
  };
  scoped.createOwnedImageTextCompatibility = true;
  ns.processSemanticsChunk = scoped;
}

export const OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL=imageTextCompatibilityURL;
export function ownedImageDescriptionEditorDescriptors(libraries) {
  return Object.fromEntries(Object.entries(imageTextCompatibilityVersions).map(([name,v])=>[name,libraries?.get(`${name} ${v[0]}.${v[1]}`)?.descriptor]));
}
export function qualifiedOwnedImageDescriptionEditorDescriptors(descriptors) {
  return Object.entries(imageTextCompatibilityVersions).every(([name,v])=>{
    const d=descriptors?.[name];return d?.machineName===name&&d.majorVersion===v[0]&&d.minorVersion===v[1]&&d.patchVersion===v[2];
  });
}
export function ownedImageDescriptionEditorSupportURLs(libraries,{enabled=OWNED_IMAGE_DESCRIPTION_CODEC_READY}={}) {
  return enabled&&qualifiedOwnedImageDescriptionEditorDescriptors(ownedImageDescriptionEditorDescriptors(libraries))?[OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL]:[];
}
export function ownedImageDescriptionEditorSupportScript(descriptors,{enabled=OWNED_IMAGE_DESCRIPTION_CODEC_READY}={}) {
  // Missing/newer libraries or inactive feature must never break unrelated
  // editor models through a failed script request. HTTP route still returns200.
  if(!enabled||!qualifiedOwnedImageDescriptionEditorDescriptors(descriptors))return '/* Owned image-description compatibility inactive. */\n';
  return imageTextCompatibilitySupportScript(descriptors);
}
