import { decodeHTML } from 'entities';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { collageTextCallback, sliderTextCallback } from './ownedImageDescriptionEditorCompatibility.js';

export const OWNED_IMAGE_DESCRIPTION_CODEC_READY = true;
export const OWNED_IMAGE_DESCRIPTION_CODEC_VERSION = 'native-image-description-form-sdk-v1';
const Enforcer = EnforcerModule.default || EnforcerModule, enforcer = new Enforcer({});
const fail = message => { throw Object.assign(new Error(message + ' Deliberately edit the affected text in the official editor, Save/reload, then pin a new copy. A no-op save does not migrate legacy text.'), { code:'H5P_MEDIA_CONTENT', status:400 }); };
const own = (value,key) => Object.hasOwn(value || {},key);
const validType = type => type === 'collage' || type === 'image-slider';
const wellFormed = value => typeof value === 'string' && Buffer.from(value,'utf8').toString('utf8') === value;
// These limits apply only to AI-selected descriptions, not native manual data.
function plain(value) {
  if (!wellFormed(value) || value.length > 255 || value.normalize('NFC').length > 255 || value !== value.trim()
    || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value)
    || /<\/?[a-z!][^>]*>/iu.test(value) || /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value)) fail('Use a representable single-line plain description within255 UTF-16 characters.');
  return value;
}
export function finalizeOwnedImageDescriptionStorage(raw, semantics = {type:'text',name:'value'}) {
  if (!wellFormed(raw)) fail('The saved description must be a well-formed string.');
  const field = {...semantics,name:'value'}, parent = {value:raw};
  enforcer.enforceTextSemantics(field,raw,parent,['value']);return parent.value;
}
// This is a restricted DATA/entity grammar, not a general HTML parser. The
// exact native Image uses document DATA then fragment DATA decoding. By ruling
// out literal markup at both DATA stages, the entity decoder agrees with those
// measured text-only branches without pretending to emulate WHATWG tree repair.
function assertDataStage(raw) {
  if (!wellFormed(raw) || /[\u0000\u000b\u000c]/u.test(raw) || /<(?:[a-z!/?]|$)/iu.test(raw)) fail('The saved description contains an unsupported native markup stage.');
}
function project(type,raw) {
  assertDataStage(raw);
  if(type === 'collage') return decodeHTML(raw);
  const first = decodeHTML(raw.replace(/^[\t\n\f\r ]+/u,''));
  assertDataStage(first);return decodeHTML(first);
}
export function getOwnedImageDescriptionNativeCodec(type) {
  if (!validType(type)) fail('Choose an exact owned image-description type.');
  const callback = type === 'collage' ? collageTextCallback : sliderTextCallback;
  const assertSource = ({raw,present = raw !== undefined}) => {
    if (!present) return {plain:'',useful:false};
    if (!wellFormed(raw) || raw.length > 100000) fail('The original selected description exceeds the bounded native review representation.');
    if (finalizeOwnedImageDescriptionStorage(raw) !== raw) fail('The original selected description changes in an official native save.');
    const visible = plain(project(type,raw));return {plain:visible,useful:visible.length > 0};
  };
  return Object.freeze({
    version:OWNED_IMAGE_DESCRIPTION_CODEC_VERSION,
    projectExisting: assertSource,
    assertExistingPipelineStable(field, expected) {
      const projected = assertSource(field);
      if(projected.plain !== expected?.plain || projected.useful !== expected?.useful) fail('The native description projection changed.');
    },
    assertNewPlain({text}) { plain(text);if(!text.length)fail('Keep every selected useful description nonempty.'); },
    encodeChanged({text}) {
      plain(text);if(!text.length)fail('Keep every selected useful description nonempty.');
      const stored = finalizeOwnedImageDescriptionStorage(callback(text));
      if(finalizeOwnedImageDescriptionStorage(stored) !== stored || project(type,stored) !== text)fail('The revised description cannot be stored and displayed exactly.');
      return stored;
    },
    maxSerializedChangedLength({aggregatePlainUTF16,slots = []} = {}) {
      if(!Number.isSafeInteger(aggregatePlainUTF16) || aggregatePlainUTF16 < 0 || aggregatePlainUTF16 > 8000 || !Array.isArray(slots)) fail('Invalid description aggregate reserve.');
      // Proven against actual S(callback) and JSON.stringify, including all
      // legal BMP units and the maximum-expansion witnesses in codec tests.
      // Quotes become literal in Collage S(E1), while Slider E2 survives S.
      const factor = type === 'collage' ? 5 : 10;
      const exceptionalNoOp = slots.reduce((sum,slot) => {
        if(!wellFormed(slot.raw) || !wellFormed(slot.text))fail('Missing immutable description reserve evidence.');
        return sum + Math.max(0,JSON.stringify(slot.raw).length - 2 - factor * slot.text.length);
      },0);
      return factor * aggregatePlainUTF16 + exceptionalNoOp;
    }
  });
}
