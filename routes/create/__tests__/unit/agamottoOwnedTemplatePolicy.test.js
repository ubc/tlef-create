import { describe, expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { AGAMOTTO_LIBRARY, AGAMOTTO_OWNED_TEXT_LIMITS, AgamottoOwnedTemplatePolicy,
  validateAgamottoSource, collectAgamottoKinds, extractAgamottoSlots, mergeAgamottoExactPatches,
  stripAgamottoProtectedComparison } from '../../services/ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';

const libraries = getStudioCatalog().libraries;
const clone = value => structuredClone(value);
function document(count = 2) {
  return { library: AGAMOTTO_LIBRARY,
    metadata: { title: 'Teacher resource', license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Teacher', role: 'Author' }],
      changes: [{ date: '2026-10-14', author: 'Teacher', log: 'Original resource' }] },
    parameters: { title: 'Energy & motion', items: Array.from({ length: count }, (_, index) => ({
      image: { library: 'H5P.Image 1.1', subContentId: `${String(index + 1).padStart(8, '0')}-aaaa-bbbb-cccc-123456789abc`,
        metadata: { title: `Teacher image ${index + 1}`, license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Teacher', role: 'Author' }],
          licenseExtras: 'Retain this exact child attribution' },
        params: { file: { path: `images/teacher-${index + 1}.png`, mime: 'image/png', width: 24, height: 24,
          copyright: { license: 'CC BY', version: '4.0', author: 'Teacher', source: 'https://example.edu/rights' } },
          alt: `Unverified teacher alt ${index + 1} & exact words`, title: `Preserved hover ${index + 1}`, decorative: false } },
      labelText: `Teacher ${index + 1}`, description: `<p>Original reading ${index + 1} &amp; notes.<br>Second line.</p>`,
      ...(index === 0 && { audio: [{ path: 'audios/teacher.ogg', mime: 'audio/ogg', copyright: { license: 'CC BY', author: 'Teacher' } }] }) })),
      behaviour: { startImage: 2, snap: false, ticks: true, labels: true, transparencyReplacementColor: '#123456', imagesDescriptionsRatio: 80 },
      a11y: { image: 'Teacher picture', imageSlider: 'Teacher slider', mute: 'Keep mute', unmute: 'Keep unmute',
        buttonFullscreenEnter: 'Teacher full screen', buttonFullscreenExit: 'Teacher exit' } } };
}
function slots(parameters) { let id = 0; return extractAgamottoSlots(parameters, { idFactory: () => `opaque-slot-${++id}` }); }
const unchanged = inventory => inventory.map(slot => ({ slotId: slot.id, text: slot.text }));

describe('typed Agamotto owned-template reading policy', () => {
  test('actual Lumi ContentMetadata optional fields serialize as absent while teacher licenses and populated nested metadata remain exact', () => {
    const source = document();
    source.metadata = new ContentMetadata(source.metadata);
    source.parameters.items[0].image.metadata = new ContentMetadata(source.parameters.items[0].image.metadata);
    source.parameters.items[0].audio = undefined;
    expect(Object.values(source.metadata).some(value => value === undefined)).toBe(true);
    const expected = JSON.parse(JSON.stringify(source));
    const result = validateAgamottoSource(source, libraries);
    expect(result.parameters).toEqual(expected.parameters);
    expect(result.metadata).toEqual(expected.metadata);
    expect(result.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Teacher', role: 'Author' }] });
  });
  test('undefined array entries and executable fields still fail instead of being discarded from the source', () => {
    const source = document(); source.metadata.authors.push(undefined);
    expect(() => validateAgamottoSource(source, libraries)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT' }));
    source.metadata.authors.pop(); source.metadata.toJSON = () => ({});
    expect(() => validateAgamottoSource(source, libraries)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT' }));
  });
  test('validates installed semantics while preserving every native source field, image UUID and full metadata exactly', () => {
    const source = document(), before = clone(source), result = validateAgamottoSource(source, libraries);
    expect(result.parameters).toEqual(source.parameters); expect(result.metadata).toEqual(source.metadata); expect(source).toEqual(before);
    expect(result.parameters.items[0].image.subContentId).toBe(source.parameters.items[0].image.subContentId);
    expect(result.parameters.items[0].image.metadata).toEqual(source.parameters.items[0].image.metadata);
    const ordinary = normalizeStudioParameters(AGAMOTTO_LIBRARY, source.parameters, libraries, result.media);
    expect(ordinary.items[0].image.subContentId).not.toBe(source.parameters.items[0].image.subContentId);
    expect(ordinary.items[0].image.metadata.license).toBe('U');
    expect(result.media.get('images/teacher-1.png')).toEqual(source.parameters.items[0].image.params.file);
    expect(result.kinds).toEqual(new Map([['images/teacher-1.png', 'image'], ['audios/teacher.ogg', 'audio'], ['images/teacher-2.png', 'image']]));
  });
  test('extracts title plus two bounded slots per item, with no alt, hover text, media path, UUID or copyright in the prompt inventory', () => {
    const source = document(), inventory = slots(source.parameters);
    expect(inventory).toHaveLength(5); expect(inventory[0]).toEqual({ id: 'opaque-slot-1', kind: 'title', path: ['title'], text: 'Energy & motion', maxLength: 120, label: 'Heading' });
    expect(inventory[2]).toEqual({ id: 'opaque-slot-3', kind: 'description', path: ['items', 0, 'description'],
      text: 'Original reading 1 & notes.\nSecond line.', maxLength: 2000, label: 'Item 1 reading description' });
    const input = JSON.stringify(inventory);
    expect(input).not.toContain('images/'); expect(input).not.toContain('Unverified teacher alt'); expect(input).not.toContain('Teacher image');
    expect(input).not.toContain('Preserved hover'); expect(input).not.toContain('CC BY'); expect(input).not.toContain(source.parameters.items[0].image.subContentId);
  });
  test('unchanged projected text preserves original HTML, entity spellings and optional-field absence instead of rewriting them', () => {
    const source = document(); delete source.parameters.title; delete source.parameters.items[0].labelText; delete source.parameters.items[1].description;
    source.parameters.items[0].audio = []; source.parameters.items[1].audio = null;
    const validated = validateAgamottoSource(source, libraries);
    const result = mergeAgamottoExactPatches(validated.parameters, slots(validated.parameters), unchanged(slots(validated.parameters)));
    expect(result).toEqual(source.parameters); expect(result.items[0].audio).toEqual([]); expect(result.items[1].audio).toBeNull();
    expect(result).not.toHaveProperty('title'); expect(result.items[0]).not.toHaveProperty('labelText');
  });
  test('only the trusted text paths change; Unicode and ampersands are escaped for native HTML without changing their plaintext', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory);
    patches[0].text = '材料与能量 & source notes'; patches[1].text = 'Text A & B'; patches[2].text = '来源说明：能量推动运动。\n第二行 & notes.';
    const result = mergeAgamottoExactPatches(source.parameters, inventory, patches);
    expect(result.title).toBe('材料与能量 &amp; source notes'); expect(result.items[0].labelText).toBe('Text A &amp; B');
    expect(result.items[0].description).toBe('<p>来源说明：能量推动运动。<br>第二行 &amp; notes.</p>');
    expect(extractAgamottoSlots(result, { idFactory: (() => { let id = 0; return () => `opaque-slot-${++id}`; })() }).map(slot => slot.text)).toEqual(patches.map(patch => patch.text));
    expect(stripAgamottoProtectedComparison(result)).toEqual(stripAgamottoProtectedComparison(source.parameters));
    expect(result.items[0].image).toEqual(source.parameters.items[0].image); expect(result.items[0].audio).toEqual(source.parameters.items[0].audio);
  });
  test('clearing optional text removes just that field and keeps the exact protected source', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory); patches[0].text = ''; patches[2].text = '';
    const result = mergeAgamottoExactPatches(source.parameters, inventory, patches);
    expect(result).not.toHaveProperty('title'); expect(result.items[0]).not.toHaveProperty('description');
    expect(stripAgamottoProtectedComparison(result)).toEqual(stripAgamottoProtectedComparison(source.parameters));
  });
  test('patch order cannot reorder images because only trusted slot paths select their targets', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory).reverse();
    expect(mergeAgamottoExactPatches(source.parameters, inventory, patches)).toEqual(source.parameters);
  });
  test.each(['root', 'item', 'image params', 'library wrapper', 'foreign l10n'])('unknown %s fields fail before normalization can silently strip them', kind => {
    const source = document();
    if (kind === 'root') source.parameters.invented = 'unsupported';
    if (kind === 'item') source.parameters.items[0].invented = { path: 'images/extra.png' };
    if (kind === 'image params') source.parameters.items[0].image.params.invented = 'unsupported';
    if (kind === 'library wrapper') source.parameters.items[0].image.invented = true;
    if (kind === 'foreign l10n') source.parameters.l10n = { start: 'Not an Agamotto semantic field' };
    expect(() => validateAgamottoSource(source, libraries)).toThrow();
  });
  test.each(['count one', 'count 51', 'wrong child', 'missing image', 'unsafe HTML', 'unsafe setting', 'bad UUID'])('invalid source %s is refused rather than repaired', kind => {
    const source = document();
    if (kind === 'count one') source.parameters.items.pop();
    if (kind === 'count 51') source.parameters.items = Array.from({ length: 51 }, () => clone(source.parameters.items[0]));
    if (kind === 'wrong child') source.parameters.items[0].image.library = 'H5P.AdvancedText 1.1';
    if (kind === 'missing image') delete source.parameters.items[0].image.params.file;
    if (kind === 'unsafe HTML') source.parameters.items[0].description = '<p onclick="unsafe()">Reading</p>';
    if (kind === 'unsafe setting') source.parameters.behaviour.imagesDescriptionsRatio = 101;
    if (kind === 'bad UUID') source.parameters.items[0].image.subContentId = 'model-executable-id';
    expect(() => validateAgamottoSource(source, libraries)).toThrow();
  });
  test.each(['https://example.test/image.png', '../images/1.png', '/images/1.png', 'images/../1.png', 'images//1.png'])('nonlocal/unsafe media path %s is rejected', path => {
    const source = document(); source.parameters.items[0].image.params.file.path = path;
    expect(() => validateAgamottoSource(source, libraries)).toThrow();
  });
  test('file kinds cannot be spoofed or mixed and media references are independently complete', () => {
    const source = document(); source.parameters.items[0].audio[0].path = source.parameters.items[0].image.params.file.path;
    expect(() => collectAgamottoKinds(source.parameters)).toThrow('cannot share');
    const mismatch = document(); mismatch.parameters.items[0].image.params.file.mime = 'audio/ogg';
    expect(() => validateAgamottoSource(mismatch, libraries)).toThrow('matching media types');
  });
  test.each(['unknown ID', 'duplicate ID', 'missing', 'extra', 'model path', 'model image', 'foreign slot path', 'foreign slot kind'])('invalid %s patch/inventory cannot affect native structure', kind => {
    const source = document(), before = clone(source.parameters), inventory = slots(source.parameters), patches = unchanged(inventory);
    if (kind === 'unknown ID') patches[0].slotId = 'other';
    if (kind === 'duplicate ID') patches[1].slotId = patches[0].slotId;
    if (kind === 'missing') patches.pop();
    if (kind === 'extra') patches.push({ slotId: 'extra', text: 'Injected' });
    if (kind === 'model path') patches[0].path = ['items', 0, 'image', 'params', 'alt'];
    if (kind === 'model image') patches[0].image = { path: 'images/invented.png' };
    if (kind === 'foreign slot path') inventory[0].path = ['items', 0, 'image', 'params', 'alt'];
    if (kind === 'foreign slot kind') inventory[0].kind = 'description';
    expect(() => mergeAgamottoExactPatches(source.parameters, inventory, patches)).toThrow(); expect(source.parameters).toEqual(before);
  });
  test.each(['<b>Invented HTML</b>', 'https://example.test', 'javascript:bad()', '\uD800', '\uDC00', 'nul\u0000'])('unsupported model text %j is rejected', text => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory); patches[2].text = text;
    expect(() => mergeAgamottoExactPatches(source.parameters, inventory, patches)).toThrow();
  });
  test.each([['title', 0], ['label', 1], ['description', 2]])('%s exact maximum is accepted and one extra character is rejected', (kind, index) => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory);
    patches[index].text = '字'.repeat(AGAMOTTO_OWNED_TEXT_LIMITS[kind]);
    expect(() => mergeAgamottoExactPatches(source.parameters, inventory, patches)).not.toThrow();
    patches[index].text += '字'; expect(() => mergeAgamottoExactPatches(source.parameters, inventory, patches)).toThrow();
  });
  test('source text beyond supported bounds is refused without truncating teacher content', () => {
    const source = document(); source.parameters.title = 'T'.repeat(121); const before = clone(source);
    expect(() => validateAgamottoSource(source, libraries)).toThrow('120'); expect(source).toEqual(before);
  });
  test.each(['unsafe source heading', 'incomplete protected Unicode', 'non-JSON field'])('%s is refused instead of restoring removed/invalid content', kind => {
    const source = document();
    if (kind === 'unsafe source heading') source.parameters.title = '<img src=x onerror=unsafe()>';
    if (kind === 'incomplete protected Unicode') source.parameters.items[0].image.params.alt = '\uD800';
    if (kind === 'non-JSON field') source.metadata.extra = () => 'Not a native JSON value';
    expect(() => validateAgamottoSource(source, libraries)).toThrow();
  });
  test('equivalent harmless native br/entity serialization is preserved exactly, without adopting the sanitizer output', () => {
    const source = document(); source.parameters.items[0].description = '<p>Energy & motion<br/>Second line.</p>';
    expect(validateAgamottoSource(source, libraries).parameters.items[0].description).toBe(source.parameters.items[0].description);
  });
  test('slot extraction rejects malformed source shapes and repeated opaque IDs with the policy error', () => {
    expect(() => extractAgamottoSlots(null)).toThrow('2–50');
    const source = document(); source.parameters.title = 123;
    expect(() => extractAgamottoSlots(source.parameters)).toThrow('strings');
    expect(() => extractAgamottoSlots(document().parameters, { idFactory: () => 'same-id' })).toThrow('unique opaque IDs');
  });
  test('the normal contract and store policy share literal math/Unicode/URL bounds without a post-review mismatch', () => {
    const source = document(), inventory = slots(source.parameters), patches = unchanged(inventory);
    patches[2].text = '2 < 3, and 5 > 4 — 数字比较';
    const result = mergeAgamottoExactPatches(source.parameters, inventory, patches);
    expect(result.items[0].description).toBe('<p>2 &lt; 3, and 5 &gt; 4 — 数字比较</p>');
    expect(slots(result)[2].text).toBe(patches[2].text);
    for (const text of ['ftp://example.test', 'mailto:teacher@example.test', 'blob:resource', 'delete\u007f']) {
      patches[2].text = text; expect(() => mergeAgamottoExactPatches(source.parameters, inventory, patches)).toThrow();
    }
    expect(AgamottoOwnedTemplatePolicy.label).toBe('Agamotto'); expect(AgamottoOwnedTemplatePolicy.graded).toBe(false);
  });
  test('50 items produce 101 exact slots and unchanged merges retain their complete ordering', () => {
    const source = document(50), validated = validateAgamottoSource(source, libraries), inventory = slots(validated.parameters);
    expect(inventory).toHaveLength(101); expect(mergeAgamottoExactPatches(validated.parameters, inventory, unchanged(inventory))).toEqual(source.parameters);
  });
  test('whole-document comparison protects authors/license and child metadata; only an explicitly allowed root metadata title is omitted', () => {
    const source = document(), changed = clone(source); changed.parameters.title = 'Allowed heading'; changed.parameters.items[0].description = '<p>Changed note.</p>';
    expect(stripAgamottoProtectedComparison(changed)).toEqual(stripAgamottoProtectedComparison(source));
    changed.metadata.title = 'Application-owned title';
    expect(stripAgamottoProtectedComparison(changed)).not.toEqual(stripAgamottoProtectedComparison(source));
    expect(stripAgamottoProtectedComparison(changed, { allowMetadataTitle: true })).toEqual(stripAgamottoProtectedComparison(source, { allowMetadataTitle: true }));
    changed.parameters.items[0].image.metadata.license = 'U';
    expect(stripAgamottoProtectedComparison(changed, { allowMetadataTitle: true })).not.toEqual(stripAgamottoProtectedComparison(source, { allowMetadataTitle: true }));
  });
  test('policy binds the reviewed installed patch/assets; older or missing dependency selections fail closed', () => {
    const newer = new Map(libraries); const current = libraries.get(AGAMOTTO_LIBRARY);
    newer.set(AGAMOTTO_LIBRARY, { ...current, descriptor: { ...current.descriptor, patchVersion: 9 } });
    expect(() => validateAgamottoSource(document(), newer)).toThrow('1.6.8');
    const missing = new Map(libraries); missing.delete('H5P.Image 1.1');
    expect(() => validateAgamottoSource(document(), missing)).toThrow();
    expect(AgamottoOwnedTemplatePolicy.validateSource).toBe(validateAgamottoSource);
  });
});
