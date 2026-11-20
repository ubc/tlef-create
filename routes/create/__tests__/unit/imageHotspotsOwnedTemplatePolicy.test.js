import { createHash } from 'node:crypto';
import { describe, expect, test } from '@jest/globals';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { IMAGE_HOTSPOTS_LIBRARY, IMAGE_HOTSPOTS_OWNED_TEXT_LIMITS, IMAGE_HOTSPOTS_OWNED_LIMITS, ImageHotspotsOwnedTemplatePolicy,
  validateImageHotspotsSource, collectImageHotspotsKinds, extractImageHotspotsSlots, mergeImageHotspotsExactPatches,
  stripImageHotspotsProtectedComparison, normalizeImageHotspotsSlotText } from '../../services/ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { imageHotspotsOwnedFixture } from '../fixtures/imageHotspotsOwnedFixture.js';

const libraries = getStudioCatalog().libraries, clone = value => structuredClone(value);
const document = (...args) => imageHotspotsOwnedFixture(...args).source;
function slots(parameters) { let id = 0; return extractImageHotspotsSlots(parameters, { idFactory: () => `opaque-hotspot-slot-${++id}` }); }
const unchanged = inventory => inventory.map(slot => ({ slotId: slot.id, text: slot.text }));
const failure = operation => expect(operation).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

describe('inactive Image Hotspots owned-template reading policy', () => {
  test('validates actual installed semantics while retaining complete background/popup metadata, zero coordinates, serialized order and teacher HTML', () => {
    const f = imageHotspotsOwnedFixture(), before = clone(f.source), result = validateImageHotspotsSource(f.source, libraries);
    expect(result.parameters).toEqual(before.parameters); expect(result.metadata).toEqual(before.metadata); expect(f.source).toEqual(before);
    expect(result.parameters.hotspots[1].position).toEqual({ x: 0, y: 0, legacyPositioning: false });
    expect(result.parameters.hotspots.map(item => item.position)).toEqual(before.parameters.hotspots.map(item => item.position));
    expect(result.kinds).toEqual(new Map([['images/view-1.png', 'image'], ['images/view-2.png', 'image']]));
    for (const [filename, media] of result.media) {
      const original = filename === before.parameters.image.path ? before.parameters.image : before.parameters.hotspots[0].content[1].params.file;
      expect(media).toEqual(original); expect(f.files.get(filename)).toEqual(f.teacher.images.get(filename));
      expect(hash(f.files.get(filename))).toBe(hash(f.teacher.images.get(filename)));
    }
    const ordinary = normalizeStudioParameters(IMAGE_HOTSPOTS_LIBRARY, before.parameters, libraries, result.media);
    expect(ordinary.hotspots[0].content[0].subContentId).not.toBe(before.parameters.hotspots[0].content[0].subContentId);
    expect(ordinary.hotspots[0].content[0].metadata.license).toBe('U');
    expect(result.parameters.hotspots[0].content).toEqual(before.parameters.hotspots[0].content);
  });

  test('actual Lumi ContentMetadata undefined fields disappear as saved JSON while all populated license/author/change fields remain', () => {
    const source = document(); source.metadata = new ContentMetadata(source.metadata);
    source.parameters.hotspots[0].content.forEach(child => { child.metadata = new ContentMetadata(child.metadata); });
    source.parameters.iconImage = undefined; source.parameters.hotspots[1].header = undefined;
    expect(Object.values(source.metadata).some(value => value === undefined)).toBe(true);
    const expected = JSON.parse(JSON.stringify(source)), result = validateImageHotspotsSource(source, libraries);
    expect(result.parameters).toEqual(expected.parameters); expect(result.metadata).toEqual(expected.metadata);
    expect(result.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Synthetic QA teacher', role: 'Author' }] });
    expect(result.parameters.hotspots[0].content[1].metadata).toEqual(expected.parameters.hotspots[0].content[1].metadata);
  });

  test('optional native header and child metadata/identity absence are retained, not replaced with defaults or fresh IDs', () => {
    const source = document(); delete source.parameters.hotspots[0].header;
    delete source.parameters.hotspots[0].content[0].subContentId; delete source.parameters.hotspots[0].content[0].metadata;
    const result = validateImageHotspotsSource(source, libraries), inventory = slots(result.parameters);
    expect(inventory[0].text).toBe(''); expect(result.parameters).toEqual(source.parameters);
    expect(mergeImageHotspotsExactPatches(result.parameters, inventory, unchanged(inventory))).toEqual(source.parameters);
  });

  test('inventory contains exact opaque header/body slots with private native paths but no protected image alt, hover, files, UUID or license text', () => {
    const source = document(), inventory = slots(source.parameters);
    expect(inventory).toHaveLength(4); expect(inventory.map(slot => slot.kind)).toEqual(['header', 'body', 'header', 'body']);
    expect(inventory[0]).toEqual({ id: 'opaque-hotspot-slot-1', kind: 'header', path: ['hotspots', 0, 'header'], text: 'Teacher reading 1', maxLength: 120, label: 'Hotspot 1 header' });
    expect(inventory[1]).toEqual({ id: 'opaque-hotspot-slot-2', kind: 'body', path: ['hotspots', 0, 'content', 0, 'params', 'text'],
      text: 'Original source reading 1.1 & notes.\nSecond line.', maxLength: 2000, label: 'Hotspot 1 reading 1' });
    const input = JSON.stringify(inventory);
    for (const term of ['images/', 'Teacher background alternative', 'CC BY', source.parameters.hotspots[0].content[0].subContentId,
      source.parameters.hotspots[0].content[1].params.alt, source.parameters.hotspots[0].content[1].params.title]) expect(input).not.toContain(term);
    const publicPromptInventory = inventory.map(({ id, kind, text }) => ({ slotId: id, kind, text }));
    expect(JSON.stringify(publicPromptInventory)).not.toMatch(/position|legacyPositioning|params|path/);
  });

  test('unchanged projection retains HTML/entity spellings; changed header escapes plain text and body renders escaped paragraphs/line breaks', () => {
    const source = document(); source.parameters.hotspots[0].header = 'Teacher &amp; notes';
    const inventory = slots(source.parameters), patches = unchanged(inventory);
    expect(mergeImageHotspotsExactPatches(source.parameters, inventory, patches)).toEqual(source.parameters);
    patches[0].text = '2 < 3 & source notes'; patches[1].text = 'Energy drives motion & force.\n课程原文：2 < 3.';
    const result = mergeImageHotspotsExactPatches(source.parameters, inventory, patches);
    expect(result.hotspots[0].header).toBe('2 &lt; 3 &amp; source notes');
    expect(result.hotspots[0].content[0].params.text).toBe('<p>Energy drives motion &amp; force.<br>课程原文：2 &lt; 3.</p>');
    expect(result.hotspots[0].content[1]).toEqual(source.parameters.hotspots[0].content[1]);
    expect(stripImageHotspotsProtectedComparison(result)).toEqual(stripImageHotspotsProtectedComparison(source.parameters));
    expect(slots(result).map(slot => slot.text)).toEqual(patches.map(patch => patch.text));
    expect(validateImageHotspotsSource({ ...source, parameters: result }, libraries).parameters).toEqual(result);
  });

  test('all exact slot IDs can arrive reordered without changing their source coordinates, children or ordering', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory).reverse();
    const before = clone(source); expect(mergeImageHotspotsExactPatches(source.parameters, inventory, patches)).toEqual(source.parameters);
    expect(source).toEqual(before);
  });

  test('a popup Image before its Text keeps both native order and the exact Text-only slot association', () => {
    const source = document(); source.parameters.hotspots[0].content.reverse();
    const validated = validateImageHotspotsSource(source, libraries), inventory = slots(validated.parameters), patches = unchanged(inventory);
    expect(inventory[1].path).toEqual(['hotspots', 0, 'content', 1, 'params', 'text']);
    patches[1].text = 'The selected course source describes energy.';
    const result = mergeImageHotspotsExactPatches(validated.parameters, inventory, patches);
    expect(result.hotspots[0].content[0]).toEqual(source.parameters.hotspots[0].content[0]);
    expect(result.hotspots[0].content[1].params.text).toBe('<p>The selected course source describes energy.</p>');
    expect(result.hotspots[0].content.map(child => child.library)).toEqual(['H5P.Image 1.1', 'H5P.Text 1.1']);
    expect(stripImageHotspotsProtectedComparison(result)).toEqual(stripImageHotspotsProtectedComparison(source.parameters));
  });

  test('clearing an optional header removes only that field; required body cannot be cleared', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory); patches[0].text = '  ';
    const result = mergeImageHotspotsExactPatches(source.parameters, inventory, patches);
    expect(result.hotspots[0]).not.toHaveProperty('header'); expect(result.hotspots[0].content).toEqual(source.parameters.hotspots[0].content);
    expect(validateImageHotspotsSource({ ...source, parameters: result }, libraries).parameters).toEqual(result);
    patches[1].text = '  '; failure(() => mergeImageHotspotsExactPatches(source.parameters, inventory, patches));
  });

  test('20 hotspots with 40 real Text children produce 60 bounded slots and every source association remains exact', () => {
    const source = document(20, 2), validated = validateImageHotspotsSource(source, libraries), inventory = slots(validated.parameters);
    expect(IMAGE_HOTSPOTS_OWNED_LIMITS).toEqual({ hotspots: 20, textChildren: 40 }); expect(inventory).toHaveLength(60);
    expect(mergeImageHotspotsExactPatches(validated.parameters, inventory, unchanged(inventory))).toEqual(source.parameters);
    expect(validateImageHotspotsSource(document(1), libraries).parameters.hotspots).toHaveLength(1);
  });

  test.each(['none', '21 hotspots', '41 text children', 'empty popup', 'image-only hotspot', 'wrong Text minor', 'wrapped action'])('source %s is refused rather than filtered, truncated or converted', kind => {
    const source = kind === '21 hotspots' ? document(21) : kind === '41 text children' ? document(20, 2) : document();
    if (kind === 'none') source.parameters.hotspots = [];
    if (kind === '41 text children') source.parameters.hotspots[0].content.push(clone(source.parameters.hotspots[0].content[0]));
    if (kind === 'empty popup') source.parameters.hotspots[0].content = [];
    if (kind === 'image-only hotspot') source.parameters.hotspots[0].content.shift();
    if (kind === 'wrong Text minor') source.parameters.hotspots[0].content[0].library = 'H5P.Text 1.2';
    if (kind === 'wrapped action') source.parameters.hotspots[0].content[0] = { action: source.parameters.hotspots[0].content[0] };
    const before = clone(source); failure(() => validateImageHotspotsSource(source, libraries)); expect(source).toEqual(before);
  });

  test.each(['H5P.Audio 1.5', 'H5P.Video 1.6', 'H5P.IFrameEmbed 1.0', 'H5P.AdvancedText 1.1'])('unsupported %s child is refused without stripping teacher content', library => {
    const source = document(); source.parameters.hotspots[0].content.push({ library, params: { text: 'Protected source' } });
    failure(() => validateImageHotspotsSource(source, libraries)); expect(source.parameters.hotspots[0].content).toHaveLength(3);
  });

  test.each(['custom icon', 'inactive icon file', 'empty icon file'])('source %s is excluded before the uploaded-icon runtime subtype can be used', kind => {
    const source = document(); source.parameters.iconImage = kind === 'empty icon file' ? {} : clone(source.parameters.image);
    if (kind === 'custom icon') source.parameters.iconType = 'image';
    failure(() => validateImageHotspotsSource(source, libraries));
  });

  test.each(['root', 'hotspot', 'position', 'Text params', 'Image params', 'library wrapper', 'foreign l10n'])('unknown %s native fields cannot be silently dropped by semantics normalization', kind => {
    const source = document();
    if (kind === 'root') source.parameters.invented = true;
    if (kind === 'hotspot') source.parameters.hotspots[0].invented = 'Unsupported';
    if (kind === 'position') source.parameters.hotspots[0].position.z = 3;
    if (kind === 'Text params') source.parameters.hotspots[0].content[0].params.invented = 'Unsupported';
    if (kind === 'Image params') source.parameters.hotspots[0].content[1].params.invented = 'Unsupported';
    if (kind === 'library wrapper') source.parameters.hotspots[0].content[0].invented = true;
    if (kind === 'foreign l10n') source.parameters.l10n = { bogus: 'Unsupported' };
    failure(() => validateImageHotspotsSource(source, libraries));
  });

  test.each(['https://example.test/image.png', 'data:image/png;base64,x', 'blob:resource', '../images/1.png', '/images/1.png', 'images/../1.png', 'images//1.png'])('unsafe/nonlocal file %s is refused', path => {
    const source = document(); source.parameters.image.path = path; failure(() => validateImageHotspotsSource(source, libraries));
  });

  test.each(['missing background', 'missing popup image', 'spoofed MIME', 'bad dimensions', 'NaN coordinate', 'outside coordinate', 'false fullscreen type', 'invalid icon', 'bad UUID'])('invalid source %s is not repaired', kind => {
    const source = document();
    if (kind === 'missing background') delete source.parameters.image;
    if (kind === 'missing popup image') delete source.parameters.hotspots[0].content[1].params.file;
    if (kind === 'spoofed MIME') source.parameters.image.mime = 'audio/wav';
    if (kind === 'bad dimensions') source.parameters.image.width = 0;
    if (kind === 'NaN coordinate') source.parameters.hotspots[0].position.x = NaN;
    if (kind === 'outside coordinate') source.parameters.hotspots[0].position.y = 101;
    if (kind === 'false fullscreen type') source.parameters.hotspots[0].alwaysFullscreen = 'false';
    if (kind === 'invalid icon') source.parameters.icon = 'invented';
    if (kind === 'bad UUID') source.parameters.hotspots[0].content[0].subContentId = 'not-a-native-identity';
    failure(() => validateImageHotspotsSource(source, libraries));
  });

  test.each(['handler', 'link attribute', 'script', 'protected alt HTML', 'header HTML'])('sanitizer-destructive source %s is refused and the original is preserved', kind => {
    const source = document();
    if (kind === 'handler') source.parameters.hotspots[0].content[0].params.text = '<p onclick="unsafe()">Teacher text</p>';
    if (kind === 'link attribute') source.parameters.hotspots[0].content[0].params.text = '<p><a href="https://example.test">Teacher text</a></p>';
    if (kind === 'script') source.parameters.hotspots[0].content[0].params.text = '<p>Teacher text<script>unsafe()</script></p>';
    if (kind === 'protected alt HTML') source.parameters.backgroundImageAltText = '<b>Teacher alternative</b>';
    if (kind === 'header HTML') source.parameters.hotspots[0].header = '<b>Teacher header</b>';
    const before = clone(source); failure(() => validateImageHotspotsSource(source, libraries)); expect(source).toEqual(before);
  });

  test.each(['array undefined', 'array function', 'symbol', 'function', 'map', 'date', 'unsafe key', 'invalid Unicode'])('non-JSON source %s cannot disappear during copying', kind => {
    const source = document();
    if (kind === 'array undefined') source.metadata.authors.push(undefined);
    if (kind === 'array function') source.metadata.authors.toJSON = () => [];
    if (kind === 'symbol') source.metadata[Symbol('unrecognized')] = 'Unsupported hidden field';
    if (kind === 'function') source.metadata.toJSON = () => ({});
    if (kind === 'map') source.metadata.extra = new Map([['teacher', 'Unsupported']]);
    if (kind === 'date') source.metadata.extra = new Date('2026-10-14T00:00:00Z');
    if (kind === 'unsafe key') source.metadata.extra = JSON.parse('{"__proto__":{"untrusted":true}}');
    if (kind === 'invalid Unicode') source.parameters.backgroundImageAltText = '\uD800';
    failure(() => validateImageHotspotsSource(source, libraries));
  });

  test.each(['unknown ID', 'duplicate ID', 'missing', 'extra', 'model coordinates', 'model media path', 'foreign slot path', 'foreign slot kind', 'raised bound', 'changed existing text'])('invalid %s patch/inventory cannot alter native content', kind => {
    const source = document(), before = clone(source), inventory = slots(source.parameters), patches = unchanged(inventory);
    if (kind === 'unknown ID') patches[0].slotId = 'foreign';
    if (kind === 'duplicate ID') patches[1].slotId = patches[0].slotId;
    if (kind === 'missing') patches.pop();
    if (kind === 'extra') patches.push({ slotId: 'invented', text: 'New' });
    if (kind === 'model coordinates') patches[0].position = { x: 1, y: 2 };
    if (kind === 'model media path') patches[0].path = 'images/invented.png';
    if (kind === 'foreign slot path') inventory[0].path = ['backgroundImageAltText'];
    if (kind === 'foreign slot kind') inventory[0].kind = 'body';
    if (kind === 'raised bound') inventory[0].maxLength = 50000;
    if (kind === 'changed existing text') inventory[0].text = 'Forged current reading';
    failure(() => mergeImageHotspotsExactPatches(source.parameters, inventory, patches)); expect(source).toEqual(before);
  });

  test.each(['<b>HTML</b>', 'https://example.test', 'ftp://example.test', 'mailto:a@example.test', 'javascript:bad()', 'data:image/png;base64,x', '\uD800', '\uDC00', 'nul\u0000', 'delete\u007f'])('unsupported model plain text %j is rejected', text => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory); patches[1].text = text;
    failure(() => mergeImageHotspotsExactPatches(source.parameters, inventory, patches));
  });

  test.each([['header', 0], ['body', 1]])('%s exact Unicode bound passes and one additional character is refused without truncation', (kind, index) => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory);
    patches[index].text = '字'.repeat(IMAGE_HOTSPOTS_OWNED_TEXT_LIMITS[kind]);
    expect(slots(mergeImageHotspotsExactPatches(source.parameters, inventory, patches))[index].text).toBe(patches[index].text);
    patches[index].text += '字'; failure(() => mergeImageHotspotsExactPatches(source.parameters, inventory, patches));
    if (kind === 'header') source.parameters.hotspots[0].header = patches[index].text;
    else source.parameters.hotspots[0].content[0].params.text = `<p>${patches[index].text}</p>`;
    failure(() => validateImageHotspotsSource(source, libraries));
  });

  test('text normalization uses NFC and permits literal comparisons while rejecting empty body and unsupported kinds', () => {
    expect(normalizeImageHotspotsSlotText('  Cafe\u0301  ', 'header')).toBe('Café');
    expect(normalizeImageHotspotsSlotText('2 < 3 and 5 > 4', 'body')).toBe('2 < 3 and 5 > 4');
    expect(normalizeImageHotspotsSlotText('', 'header')).toBe('');
    failure(() => normalizeImageHotspotsSlotText('', 'body')); failure(() => normalizeImageHotspotsSlotText('Plain', 'imageAlt'));
  });

  test('whole-document projection protects coordinates/order/a11y/child UUID/fullmetadata/licenses; only permitted root title can be omitted', () => {
    const source = document(), changed = clone(source);
    changed.parameters.hotspots[0].header = 'Allowed heading'; changed.parameters.hotspots[0].content[0].params.text = '<p>Allowed reading.</p>';
    expect(stripImageHotspotsProtectedComparison(changed)).toEqual(stripImageHotspotsProtectedComparison(source));
    changed.metadata.title = 'Application title'; expect(stripImageHotspotsProtectedComparison(changed)).not.toEqual(stripImageHotspotsProtectedComparison(source));
    expect(stripImageHotspotsProtectedComparison(changed, { allowMetadataTitle: true })).toEqual(stripImageHotspotsProtectedComparison(source, { allowMetadataTitle: true }));
    for (const mutate of [value => { value.parameters.hotspots[1].position.x = 1; }, value => { value.parameters.hotspots.reverse(); },
      value => { value.parameters.closeButtonLabel = 'Changed'; }, value => { value.parameters.hotspots[0].content[1].params.alt = 'Invented alternative'; },
      value => { value.parameters.hotspots[0].content[0].metadata.license = 'U'; }, value => { value.parameters.hotspots[0].content[0].subContentId = 'aaaaaaaa-aaaa-4bbb-8ccc-123456789abc'; }]) {
      const value = clone(source); mutate(value);
      expect(stripImageHotspotsProtectedComparison(value)).not.toEqual(stripImageHotspotsProtectedComparison(source));
    }
  });

  test('exact selected patch, parent/runtime assets and nested Text/Image dependencies are required before accepting a template', () => {
    const wrong = new Map(libraries), current = libraries.get(IMAGE_HOTSPOTS_LIBRARY);
    wrong.set(IMAGE_HOTSPOTS_LIBRARY, { ...current, descriptor: { ...current.descriptor, patchVersion: 18 } });
    failure(() => validateImageHotspotsSource(document(), wrong));
    for (const library of ['H5P.Text 1.1', 'H5P.Image 1.1', 'H5P.Transition 1.0']) {
      const missing = new Map(libraries); missing.delete(library); failure(() => validateImageHotspotsSource(document(), missing));
    }
    const missingAsset = new Map(libraries); missingAsset.set(IMAGE_HOTSPOTS_LIBRARY, { ...current, directory: '/nonexistent-hotspot-runtime' });
    failure(() => validateImageHotspotsSource(document(), missingAsset));
    expect(ImageHotspotsOwnedTemplatePolicy).toMatchObject({ library: IMAGE_HOTSPOTS_LIBRARY, label: 'Image Hotspots', graded: false, version: 'image-hotspots-owned-reading-v1' });
    expect(ImageHotspotsOwnedTemplatePolicy.validateSource).toBe(validateImageHotspotsSource);
  });

  test('malformed or duplicate slot inventories produce policy errors without trusting a model path', () => {
    failure(() => extractImageHotspotsSlots(null)); failure(() => extractImageHotspotsSlots(document().parameters, { idFactory: () => 'duplicate' }));
    const source = document(), inventory = slots(source.parameters); inventory.push(clone(inventory[0]));
    failure(() => mergeImageHotspotsExactPatches(source.parameters, inventory, unchanged(inventory)));
  });

  test('the shared contract and policy use identical plaintext rules/limits and opaque ID boundary', () => {
    const source = document(); let id = 0;
    expect(extractImageHotspotsSlots(source.parameters, { idFactory: () => `${++id}`.padEnd(150, 'a') })).toHaveLength(4);
    failure(() => extractImageHotspotsSlots(source.parameters, { idFactory: () => 'x'.repeat(151) }));
    failure(() => extractImageHotspotsSlots(source.parameters, { idFactory: () => 'native/path' }));
    expect(IMAGE_HOTSPOTS_OWNED_TEXT_LIMITS).toEqual({ header: 120, body: 2000 });
    expect(normalizeImageHotspotsSlotText('literal & source', 'body')).toBe('literal & source');
  });
});
