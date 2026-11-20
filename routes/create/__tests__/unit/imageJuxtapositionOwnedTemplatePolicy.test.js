import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from '@jest/globals';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { normalizeImageJuxtapositionDraft, imageJuxtapositionRequestChangesProtectedFields } from '../../services/imageJuxtapositionActivityContracts.js';
import { IMAGE_JUXTAPOSITION_LIBRARY, IMAGE_JUXTAPOSITION_OWNED_TEXT_LIMITS, ImageJuxtapositionOwnedTemplatePolicy,
  validateImageJuxtapositionSource, collectImageJuxtapositionKinds, extractImageJuxtapositionSlots, mergeImageJuxtapositionExactPatches,
  stripImageJuxtapositionProtectedComparison, normalizeImageJuxtapositionSlotText } from '../../services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { imageJuxtapositionOwnedFixture } from '../fixtures/imageJuxtapositionOwnedFixture.js';

const libraries = getStudioCatalog().libraries, clone = value => structuredClone(value);
const document = () => imageJuxtapositionOwnedFixture().source;
const slots = parameters => extractImageJuxtapositionSlots(parameters, { idFactory: () => 'opaque-comparison-reading-slot' });
const unchanged = inventory => inventory.map(slot => ({ slotId: slot.id, text: slot.text }));
const failure = operation => expect(operation).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

describe('inactive Image Juxtaposition single-slot owned-template policy', () => {
  test('offline validation retains exact first/second image identities, full metadata/licenses, labels, zero start/orientation and complete local media refs', () => {
    const f = imageJuxtapositionOwnedFixture(), before = clone(f.source), result = validateImageJuxtapositionSource(f.source, libraries);
    expect(result.parameters).toEqual(before.parameters); expect(result.metadata).toEqual(before.metadata); expect(f.source).toEqual(before);
    expect(result.parameters.behavior).toEqual({ startingPosition: 0, sliderOrientation: 'vertical', sliderColor: '#123456' });
    expect(result.parameters.imageBefore).toEqual(before.parameters.imageBefore); expect(result.parameters.imageAfter).toEqual(before.parameters.imageAfter);
    expect(result.kinds).toEqual(new Map([['images/view-1.png', 'image'], ['images/view-2.png', 'image']]));
    for (const [filename, file] of result.media) {
      const child = filename === before.parameters.imageBefore.imageBefore.params.file.path ? before.parameters.imageBefore.imageBefore : before.parameters.imageAfter.imageAfter;
      expect(file).toEqual(child.params.file); expect(f.files.get(filename)).toEqual(f.teacher.images.get(filename));
      expect(createHash('sha256').update(f.files.get(filename)).digest('hex')).toBe(createHash('sha256').update(f.teacher.images.get(filename)).digest('hex'));
    }
    expect(result.parameters.a11y).not.toHaveProperty('Dummy');
  });

  test('only absent invisible Dummy becomes optional in a validation-local semantics clone; shared normalizer/library map remain unchanged', () => {
    const source = document(), original = clone(libraries.get(IMAGE_JUXTAPOSITION_LIBRARY).semantics);
    const kinds = collectImageJuxtapositionKinds(source.parameters), media = new Map([...kinds].map(([filename]) => [filename,
      filename === source.parameters.imageBefore.imageBefore.params.file.path ? source.parameters.imageBefore.imageBefore.params.file : source.parameters.imageAfter.imageAfter.params.file]));
    expect(() => normalizeStudioParameters(IMAGE_JUXTAPOSITION_LIBRARY, source.parameters, libraries, media)).toThrow('params.a11y.Dummy');
    expect(validateImageJuxtapositionSource(source, libraries).parameters).toEqual(source.parameters);
    expect(libraries.get(IMAGE_JUXTAPOSITION_LIBRARY).semantics).toEqual(original);
    expect(() => normalizeStudioParameters(IMAGE_JUXTAPOSITION_LIBRARY, source.parameters, libraries, media)).toThrow('params.a11y.Dummy');
    expect(source.parameters.a11y).not.toHaveProperty('Dummy');
  });

  test('real official None widget accepts absent text without storing it and actual native constructor needs no Dummy or grade/completion API', () => {
    // Jest's VM CJS loader cannot load jsdom's ESM transitive dependency. A
    // bounded child uses the actual Node runtime without changing dependencies.
    const proof = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
      import fs from 'node:fs'; import { JSDOM } from 'jsdom';
      import { imageJuxtapositionOwnedFixture } from './routes/create/__tests__/fixtures/imageJuxtapositionOwnedFixture.js';
      const dom = new JSDOM('<!doctype html><body></body>', {url:'https://offline-policy.invalid/',runScripts:'outside-only'});
      try {
        const w=dom.window, evaluate=file=>w.eval(fs.readFileSync(file,'utf8'));
        w.ns={widgets:{}}; evaluate('routes/create/h5p-editor-core/scripts/h5peditor-none.js');
        let writes=0;const widget=new w.ns.None({}, {name:'Dummy',type:'text',widget:'none'},undefined,()=>writes++);
        widget.appendTo();const noneValid=widget.validate();
        evaluate('routes/create/h5p-core/js/jquery.js');evaluate('routes/create/h5p-core/js/h5p-event-dispatcher.js');
        evaluate('routes/create/h5p-libs/H5P.Question-1.5/scripts/question.js');
        const bundle=fs.readFileSync('routes/create/h5p-libs/H5P.ImageJuxtaposition-1.5/dist/h5p-image-juxtaposition.js','utf8');w.eval(bundle);
        const source=imageJuxtapositionOwnedFixture().source, instance=new w.H5P.ImageJuxtaposition(source.parameters,1,{metadata:source.metadata});
        console.log(JSON.stringify({noneValid,writes,nativeWithoutDummy:instance.params.a11y.Dummy===undefined,
          noGradeApis:['getScore','getMaxScore','resetTask'].every(key=>instance[key]===undefined),hasScoredOrCompletedCalls:/triggerXAPI|createXAPIEvent|completed/.test(bundle)}));
      } finally {dom.window.close();}
    `], { cwd: root, encoding: 'utf8', timeout: 15000 }));
    expect(proof).toEqual({ noneValid: true, writes: 0, nativeWithoutDummy: true, noGradeApis: true, hasScoredOrCompletedCalls: false });
    // No attach, resources, network, device or programmatic slider placement.
  });

  test('any populated plain Dummy stays protected exactly and is not an editable/generated text slot', () => {
    const source = document(); source.parameters.a11y.Dummy = 'Teacher stored hidden value & original symbols';
    const result = validateImageJuxtapositionSource(source, libraries), inventory = slots(result.parameters), patches = unchanged(inventory);
    patches[0].text = 'Read the selected course evidence.';
    const changed = mergeImageJuxtapositionExactPatches(result.parameters, inventory, patches);
    expect(changed.a11y.Dummy).toBe(source.parameters.a11y.Dummy); expect(inventory).toHaveLength(1);
    expect(inventory[0].text).not.toContain('Teacher stored hidden value');
    expect(validateImageJuxtapositionSource({ ...source, parameters: changed }, libraries).parameters.a11y.Dummy).toBe(source.parameters.a11y.Dummy);
  });

  test('real Lumi ContentMetadata undefined optionals become saved JSON absence while all populated root/child licenses/authors remain exact', () => {
    const source = document(); source.metadata = new ContentMetadata(source.metadata);
    source.parameters.imageBefore.imageBefore.metadata = new ContentMetadata(source.parameters.imageBefore.imageBefore.metadata);
    source.parameters.imageAfter.imageAfter.metadata = new ContentMetadata(source.parameters.imageAfter.imageAfter.metadata);
    source.parameters.a11y.Dummy = undefined;
    expect(Object.values(source.metadata).some(value => value === undefined)).toBe(true);
    const expected = JSON.parse(JSON.stringify(source)), result = validateImageJuxtapositionSource(source, libraries);
    expect(result.parameters).toEqual(expected.parameters); expect(result.metadata).toEqual(expected.metadata);
  });

  test('extracts exactly one opaque bounded description slot without exposing image alt/labels/path/child ID/metadata to text inventory', () => {
    const source = document(), inventory = slots(source.parameters);
    expect(inventory).toEqual([{ id: 'opaque-comparison-reading-slot', kind: 'description', path: ['taskDescription'],
      text: 'Read the selected source & compare the teacher images.\nKeep their original associations.', maxLength: 2000, label: 'Comparison reading instructions' }]);
    for (const term of ['images/', source.parameters.imageBefore.labelBefore, source.parameters.imageAfter.labelAfter,
      source.parameters.imageBefore.imageBefore.params.alt, source.parameters.imageBefore.imageBefore.params.title,
      source.parameters.imageBefore.imageBefore.subContentId, 'CC BY']) expect(JSON.stringify(inventory)).not.toContain(term);
  });

  test.each(['absent', 'empty', 'null'])('optional %s task-description presence survives unchanged patch and can later receive plain instructions', kind => {
    const source = document(); if (kind === 'absent') delete source.parameters.taskDescription;
    else source.parameters.taskDescription = kind === 'empty' ? '' : null;
    const validated = validateImageJuxtapositionSource(source, libraries), inventory = slots(validated.parameters);
    expect(inventory[0].text).toBe(''); expect(mergeImageJuxtapositionExactPatches(validated.parameters, inventory, unchanged(inventory))).toEqual(source.parameters);
    const result = mergeImageJuxtapositionExactPatches(validated.parameters, inventory, [{ slotId: inventory[0].id, text: 'Read the course evidence before comparing.' }]);
    expect(result.taskDescription).toBe('<p>Read the course evidence before comparing.</p>');
    expect(stripImageJuxtapositionProtectedComparison(result)).toEqual(stripImageJuxtapositionProtectedComparison(source.parameters));
  });

  test('no-op preserves teacher HTML/entity/br spelling; changed instructions are escaped p/br and revalidate without altering protected image assignments', () => {
    const source = document(), inventory = slots(source.parameters);
    expect(mergeImageJuxtapositionExactPatches(source.parameters, inventory, unchanged(inventory))).toEqual(source.parameters);
    const text = 'Energy & motion: 2 < 3 and 5 > 4.\n课程原文。', result = mergeImageJuxtapositionExactPatches(source.parameters, inventory,
      [{ slotId: inventory[0].id, text }]);
    expect(result.taskDescription).toBe('<p>Energy &amp; motion: 2 &lt; 3 and 5 &gt; 4.<br>课程原文。</p>');
    expect(slots(result)[0].text).toBe(text); expect(validateImageJuxtapositionSource({ ...source, parameters: result }, libraries).parameters).toEqual(result);
    expect(result.imageBefore).toEqual(source.parameters.imageBefore); expect(result.imageAfter).toEqual(source.parameters.imageAfter);
    expect(source.parameters.taskDescription).toContain('&amp;');
  });

  test('clear optional instructions removes only their field and never clears teacher labels or a11y', () => {
    const source = document(), inventory = slots(source.parameters), result = mergeImageJuxtapositionExactPatches(source.parameters, inventory,
      [{ slotId: inventory[0].id, text: '  ' }]);
    expect(result).not.toHaveProperty('taskDescription'); expect(result.imageBefore).toEqual(source.parameters.imageBefore);
    expect(result.imageAfter).toEqual(source.parameters.imageAfter); expect(result.a11y).toEqual(source.parameters.a11y);
    expect(validateImageJuxtapositionSource({ ...source, parameters: result }, libraries).parameters).toEqual(result);
  });

  test('explicit learner comparison instructions can pass the shared draft contract and merge only the existing task text without vision/label changes', () => {
    const source = document(), validated = validateImageJuxtapositionSource(source, libraries), inventory = slots(validated.parameters);
    expect(imageJuxtapositionRequestChangesProtectedFields('Rewrite the task instructions to ask learners to compare both images using the course notes.')).toBe(false);
    expect(imageJuxtapositionRequestChangesProtectedFields('让学生比较现有图片，只改比较说明，不改图片和标签。')).toBe(false);
    const draft = normalizeImageJuxtapositionDraft({ questionText: 'Read the source, then discuss the teacher-selected comparison.',
      explanation: 'This invites learner observation without claiming the model inspected the images.',
      content: { textPatches: [{ slotId: inventory[0].id, text: 'Use the course evidence to explain your observations when comparing the teacher images.' }] } }, { slots: inventory });
    const result = mergeImageJuxtapositionExactPatches(validated.parameters, inventory, draft.content.textPatches);
    expect(stripImageJuxtapositionProtectedComparison(result)).toEqual(stripImageJuxtapositionProtectedComparison(source.parameters));
    expect(result.imageBefore.labelBefore).toBe(source.parameters.imageBefore.labelBefore); expect(result.imageAfter.labelAfter).toBe(source.parameters.imageAfter.labelAfter);
    expect(draft.correctAnswer).toBeNull(); expect(validateImageJuxtapositionSource({ ...source, parameters: result }, libraries).parameters).toEqual(result);
  });

  test.each(['Replace the images.', 'Change the before image label.', 'Reorder both images.', 'Set the slider starting position to 75.',
    'Change the image alternative text.', 'Adjust the slider color.', 'Compare both images and identify differences.'])('protected instructor request stays rejected: %s', request => {
    const source = document(), before = clone(source);
    expect(imageJuxtapositionRequestChangesProtectedFields(request)).toBe(true); expect(source).toEqual(before);
  });

  test('optional child metadata/UUID and behavior/a11y absence are not invented in returned owned parameters', () => {
    const source = document(); delete source.parameters.behavior; delete source.parameters.a11y;
    delete source.parameters.imageBefore.imageBefore.metadata; delete source.parameters.imageBefore.imageBefore.subContentId;
    const result = validateImageJuxtapositionSource(source, libraries);
    expect(result.parameters).toEqual(source.parameters); expect(result.parameters).not.toHaveProperty('a11y'); expect(result.parameters).not.toHaveProperty('behavior');
    expect(result.parameters.imageBefore.imageBefore).not.toHaveProperty('subContentId');
  });

  test.each(['root', 'before group', 'after group', 'Image params', 'wrapper', 'behavior', 'a11y', 'foreign l10n'])('unknown native %s cannot be silently normalized away', kind => {
    const source = document();
    if (kind === 'root') source.parameters.invented = true;
    if (kind === 'before group') source.parameters.imageBefore.invented = true;
    if (kind === 'after group') source.parameters.imageAfter.invented = true;
    if (kind === 'Image params') source.parameters.imageBefore.imageBefore.params.invented = true;
    if (kind === 'wrapper') source.parameters.imageAfter.imageAfter.invented = true;
    if (kind === 'behavior') source.parameters.behavior.extraCoordinates = 3;
    if (kind === 'a11y') source.parameters.a11y.extra = 'Unknown';
    if (kind === 'foreign l10n') source.parameters.l10n = { wrong: 'Unsupported' };
    failure(() => validateImageJuxtapositionSource(source, libraries));
  });

  test.each(['missing before', 'missing after', 'missing file', 'wrong child', 'spoofed MIME', 'bad start', 'NaN start', 'bad orientation', 'invalid UUID', 'nontext Dummy'])('invalid %s source is not repaired', kind => {
    const source = document();
    if (kind === 'missing before') delete source.parameters.imageBefore;
    if (kind === 'missing after') delete source.parameters.imageAfter;
    if (kind === 'missing file') delete source.parameters.imageBefore.imageBefore.params.file;
    if (kind === 'wrong child') source.parameters.imageAfter.imageAfter.library = 'H5P.Text 1.1';
    if (kind === 'spoofed MIME') source.parameters.imageBefore.imageBefore.params.file.mime = 'audio/wav';
    if (kind === 'bad start') source.parameters.behavior.startingPosition = 101;
    if (kind === 'NaN start') source.parameters.behavior.startingPosition = NaN;
    if (kind === 'bad orientation') source.parameters.behavior.sliderOrientation = 'invented';
    if (kind === 'invalid UUID') source.parameters.imageAfter.imageAfter.subContentId = 'invalid-child';
    if (kind === 'nontext Dummy') source.parameters.a11y.Dummy = true;
    const before = clone(source); failure(() => validateImageJuxtapositionSource(source, libraries)); expect(source).toEqual(before);
  });

  test.each(['https://example.test/image.png', 'data:image/png;base64,x', '../images/a.png', '/images/a.png', 'images/../a.png', 'images//a.png', 'blob:resource'])('unsafe/nonlocal image path %s is refused', path => {
    const source = document(); source.parameters.imageAfter.imageAfter.params.file.path = path;
    failure(() => validateImageJuxtapositionSource(source, libraries));
  });

  test.each(['handler', 'link attribute', 'script', 'protected label HTML', 'protected alt HTML', 'unsafe Dummy'])('sanitizer-destructive %s fails without replacing teacher text', kind => {
    const source = document();
    if (kind === 'handler') source.parameters.taskDescription = '<p onclick="unsafe()">Reading</p>';
    if (kind === 'link attribute') source.parameters.taskDescription = '<p><a href="https://example.test">Reading</a></p>';
    if (kind === 'script') source.parameters.taskDescription = '<p>Reading<script>unsafe()</script></p>';
    if (kind === 'protected label HTML') source.parameters.imageBefore.labelBefore = '<b>Teacher label</b>';
    if (kind === 'protected alt HTML') source.parameters.imageAfter.imageAfter.params.alt = '<b>Teacher alternative</b>';
    if (kind === 'unsafe Dummy') source.parameters.a11y.Dummy = '<script>unsafe()</script>';
    const before = clone(source); failure(() => validateImageJuxtapositionSource(source, libraries)); expect(source).toEqual(before);
  });

  test.each(['array undefined', 'array function', 'symbol', 'function', 'map', 'date', 'unsafe key', 'invalid Unicode'])('non-JSON %s source data cannot be discarded during copying', kind => {
    const source = document();
    if (kind === 'array undefined') source.metadata.authors.push(undefined);
    if (kind === 'array function') source.metadata.authors.toJSON = () => [];
    if (kind === 'symbol') source.metadata[Symbol('unsafe')] = true;
    if (kind === 'function') source.metadata.extra = () => 'Unsupported';
    if (kind === 'map') source.metadata.extra = new Map([['unsupported', true]]);
    if (kind === 'date') source.metadata.extra = new Date('2026-10-14T00:00:00Z');
    if (kind === 'unsafe key') source.metadata.extra = JSON.parse('{"__proto__":{"untrusted":true}}');
    if (kind === 'invalid Unicode') source.parameters.imageBefore.imageBefore.params.alt = '\uD800';
    failure(() => validateImageJuxtapositionSource(source, libraries));
  });

  test.each(['foreign ID', 'missing patch', 'duplicate patch', 'extra coordinates', 'extra image path', 'label slot path', 'raised bound', 'changed existing text', 'wrong kind', 'extra inventory'])('invalid %s patch/inventory cannot change native structure', kind => {
    const source = document(), before = clone(source), inventory = slots(source.parameters), patches = unchanged(inventory);
    if (kind === 'foreign ID') patches[0].slotId = 'foreign';
    if (kind === 'missing patch') patches.pop();
    if (kind === 'duplicate patch') patches.push(clone(patches[0]));
    if (kind === 'extra coordinates') patches[0].startingPosition = 75;
    if (kind === 'extra image path') patches[0].path = 'images/invented.png';
    if (kind === 'label slot path') inventory[0].path = ['imageBefore', 'labelBefore'];
    if (kind === 'raised bound') inventory[0].maxLength = 50000;
    if (kind === 'changed existing text') inventory[0].text = 'Forged current instructions';
    if (kind === 'wrong kind') inventory[0].kind = 'label';
    if (kind === 'extra inventory') inventory.push(clone(inventory[0]));
    failure(() => mergeImageJuxtapositionExactPatches(source.parameters, inventory, patches)); expect(source).toEqual(before);
  });

  test.each(['<b>HTML</b>', 'https://example.test', 'ftp://example.test', 'mailto:a@example.test', 'javascript:bad()', 'data:image/png;base64,x', '\uD800', '\uDC00', 'nul\u0000', 'delete\u007f'])('unsupported model text %j is refused', text => {
    const source = document(), inventory = slots(source.parameters);
    failure(() => mergeImageJuxtapositionExactPatches(source.parameters, inventory, [{ slotId: inventory[0].id, text }]));
  });

  test('exact 2000-character plain text is accepted; overflow source/patch is refused without truncation', () => {
    const source = document(), inventory = slots(source.parameters), patches = [{ slotId: inventory[0].id, text: '字'.repeat(2000) }];
    const changed = mergeImageJuxtapositionExactPatches(source.parameters, inventory, patches);
    expect(slots(changed)[0].text).toBe(patches[0].text); expect(validateImageJuxtapositionSource({ ...source, parameters: changed }, libraries).parameters).toEqual(changed);
    patches[0].text += '字'; failure(() => mergeImageJuxtapositionExactPatches(source.parameters, inventory, patches));
    source.parameters.taskDescription = `<p>${patches[0].text}</p>`; failure(() => validateImageJuxtapositionSource(source, libraries));
    expect(IMAGE_JUXTAPOSITION_OWNED_TEXT_LIMITS).toEqual({ description: 2000 });
  });

  test('NFC/literal comparisons/empty instructions and opaque IDs use the bounded plaintext interface', () => {
    expect(normalizeImageJuxtapositionSlotText('  Cafe\u0301 — 2 < 3  ', 'description')).toBe('Café — 2 < 3');
    expect(normalizeImageJuxtapositionSlotText('', 'description')).toBe('');
    failure(() => normalizeImageJuxtapositionSlotText('Teacher label', 'label'));
    expect(extractImageJuxtapositionSlots(document().parameters, { idFactory: () => 'x'.repeat(150) })).toHaveLength(1);
    failure(() => extractImageJuxtapositionSlots(document().parameters, { idFactory: () => 'x'.repeat(151) }));
    failure(() => extractImageJuxtapositionSlots(document().parameters, { idFactory: () => 'native/path' }));
    failure(() => extractImageJuxtapositionSlots(null));
  });

  test('protected comparison strips only taskDescription and explicitly allowed outer title; image assignment/labels/a11y/metadata/settings remain', () => {
    const source = document(), changed = clone(source); changed.parameters.taskDescription = '<p>Allowed reading.</p>';
    expect(stripImageJuxtapositionProtectedComparison(changed)).toEqual(stripImageJuxtapositionProtectedComparison(source));
    changed.metadata.title = 'Application title'; expect(stripImageJuxtapositionProtectedComparison(changed)).not.toEqual(stripImageJuxtapositionProtectedComparison(source));
    expect(stripImageJuxtapositionProtectedComparison(changed, { allowMetadataTitle: true })).toEqual(stripImageJuxtapositionProtectedComparison(source, { allowMetadataTitle: true }));
    for (const mutate of [value => { [value.parameters.imageBefore.imageBefore, value.parameters.imageAfter.imageAfter] = [value.parameters.imageAfter.imageAfter, value.parameters.imageBefore.imageBefore]; },
      value => { value.parameters.imageBefore.labelBefore = 'Changed teacher label'; }, value => { value.parameters.behavior.sliderOrientation = 'horizontal'; },
      value => { value.parameters.a11y.Dummy = 'Changed hidden native value'; }, value => { value.parameters.imageAfter.imageAfter.params.alt = 'Invented alternative'; },
      value => { value.parameters.imageBefore.imageBefore.metadata.license = 'U'; }, value => { value.parameters.imageBefore.imageBefore.subContentId = 'aaaaaaaa-aaaa-4bbb-8ccc-123456789abc'; }]) {
      const value = clone(source); mutate(value); expect(stripImageJuxtapositionProtectedComparison(value)).not.toEqual(stripImageJuxtapositionProtectedComparison(source));
    }
  });

  test('exact installed patch and all declared/nested Image assets are required despite the root descriptor omitting dynamic Image dependency', () => {
    const wrong = new Map(libraries), current = libraries.get(IMAGE_JUXTAPOSITION_LIBRARY);
    wrong.set(IMAGE_JUXTAPOSITION_LIBRARY, { ...current, descriptor: { ...current.descriptor, patchVersion: 5 } });
    failure(() => validateImageJuxtapositionSource(document(), wrong));
    for (const library of ['H5P.Image 1.1', 'H5P.Question 1.5', 'H5P.JoubelUI 1.3']) {
      const missing = new Map(libraries); missing.delete(library); failure(() => validateImageJuxtapositionSource(document(), missing));
    }
    const missingAsset = new Map(libraries); missingAsset.set(IMAGE_JUXTAPOSITION_LIBRARY, { ...current, directory: '/nonexistent-juxtaposition-runtime' });
    failure(() => validateImageJuxtapositionSource(document(), missingAsset));
    expect(ImageJuxtapositionOwnedTemplatePolicy).toMatchObject({ library: IMAGE_JUXTAPOSITION_LIBRARY, label: 'Image Juxtaposition', graded: false,
      version: 'image-juxtaposition-owned-reading-v1' });
    expect(ImageJuxtapositionOwnedTemplatePolicy.validateSource).toBe(validateImageJuxtapositionSource);
  });
});
