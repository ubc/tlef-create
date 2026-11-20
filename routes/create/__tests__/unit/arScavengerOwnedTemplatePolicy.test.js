import { expect, test, jest } from '@jest/globals';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { readStudioLibraries, getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { ArScavengerOwnedTemplatePolicy as policy, validateArScavengerSource, admitArScavengerOwnedTemplate } from '../../services/ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { extractArScavengerSlots, mergeArScavengerExactPatches, normalizeArScavengerPlain,
  normalizeArScavengerSlotText, normalizeArScavengerContent, arScavengerWrittenContext,
  normalizeArScavengerDraft, buildArScavengerGenerationPrompt, arScavengerDraftSchema } from '../../services/arScavengerActivityContracts.js';
import { validateArMarkerPattern, readArModelDocument, resolveArModelResource, collectArModelResourceClosure } from '../../services/arScavengerAssetClosure.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
const libraries = readStudioLibraries(), fixture = arScavengerOwnedFixture, clone = value => structuredClone(value);
const inventory = parameters => { let index = 0; return extractArScavengerSlots(parameters, { idFactory: () => 'slot-' + index++ }); };
const patches = slots => slots.map(slot => ({ slotId: slot.id, text: slot.text }));
const admit = f => admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset: async name => f.files.get(name) });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('AR registration requires a saved template and retains source-native scoring', () => {
  expect(getH5PTypeAdapter('ar-scavenger')).toMatchObject({ requiresNativeTemplate: true, scoringMode: 'source-native' });
  expect(getStudioCatalog().types.find(type => type.library === 'H5P.ARScavenger 1.4').mode).toBe('template');
  expect(policy).toMatchObject({ registered: true, scoringMode: 'source-native' });
});
test('complete source and bytes admitted without changes, including model and protected written keys', async () => {
  const f = fixture(), before = clone(f.source), hashes = [...f.files].map(([name, bytes]) => [name, hash(bytes)]);
  const result = await admit(f);
  expect(result.parameters).toEqual(before.parameters); expect(result.metadata).toEqual(before.metadata);
  expect(result.assetValidationRequired).toBe(false); expect(result.assets).toHaveLength(9);
  expect(new Set(result.kinds.values())).toEqual(new Set(['image', 'marker-pattern', 'model']));
  expect(f.source).toEqual(before); expect([...result.files].map(([name, bytes]) => [name, hash(bytes)])).toEqual(hashes);
  expect(result.nativeModelRenderingCertified).toBe(false);
});
test('only useful existing enabled intro/outro and direct marker AdvancedText are writable', () => {
  const f = fixture(), p = f.source.parameters;
  expect(inventory(p).map(slot => slot.kind)).toEqual(['introduction', 'body', 'outro']);
  p.showTitleScreen = p.showEndScreen = false;
  p.markers[3].interaction = clone(p.markers[0].interaction);
  expect(inventory(p).map(slot => slot.path)).toEqual([['markers', 0, 'interaction', 'interaction', 'params', 'text']]);
});
test('no-op preserves raw HTML, all metadata aliases and every optional presence', () => {
  const f = fixture(), p = f.source.parameters;
  p.titleScreen.titleScreenIntroduction = '<p>Teacher <strong>exact</strong> &amp; 中文.</p>';
  const slots = inventory(p);
  expect(mergeArScavengerExactPatches(p, slots, patches(slots))).toEqual(p);
});
test('changed multiline text is safely encoded without changing keys, media, geometry or metadata', () => {
  const f = fixture(), p = f.source.parameters, before = clone(p), slots = inventory(p);
  const result = mergeArScavengerExactPatches(p, slots, patches(slots).map(patch => ({ ...patch, text: 'Evidence 2 < 3 & 中文\nRead carefully.' })));
  expect(result.markers.slice(1)).toEqual(before.markers.slice(1));
  expect(result.markers[0].markerPattern).toEqual(before.markers[0].markerPattern);
  expect(result.markers[0].interaction.interaction.metadata).toEqual(before.markers[0].interaction.interaction.metadata);
  expect(result.markers[0].interaction.interaction.params.text).toBe('<p>Evidence 2 &lt; 3 &amp; 中文<br />Read carefully.</p>');
  expect(p).toEqual(before);
});
test.each(['H5P.Agamotto 1.5', 'H5P.CoursePresentation 1.25', 'H5P.Table 1.1', 'H5P.InteractiveVideo 1.26'])('selected unavailable exact minor %s rejects before file reads', async library => {
  const f = fixture(); f.source.parameters.markers[1].interaction.interaction.library = library;
  const readAsset = jest.fn();
  await expect(admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset })).rejects.toMatchObject({ code: 'H5P_MEDIA_CHILD_UNAVAILABLE', status: 422 });
  expect(readAsset).not.toHaveBeenCalled();
});
test.each([
  ['unknown native field', p => { p.markers[0].invented = true; }],
  ['changed native boolean type', p => { p.showTitleScreen = 'true'; }],
  ['invalid model transform', p => { p.markers[3].model.geometry.position.x = Infinity; }],
  ['remote owned file', p => { p.markers[0].markerImage.path = 'https://example.test/image.png'; }],
  ['missing marker pattern', p => { delete p.markers[0].markerPattern; }],
  ['unknown child library', p => { p.markers[1].interaction.interaction.library = 'H5P.Unknown 9.9'; }],
  ['invalid child UUID', p => { p.markers[1].interaction.interaction.subContentId = 'invented'; }],
  ['duplicate child UUID', p => { p.markers[2].interaction.interaction.subContentId = p.markers[1].interaction.interaction.subContentId; }],
  ['unstable HTML', p => { p.markers[0].interaction.interaction.params.text = '<p>Teacher<script>unsafe()</script></p>'; }],
  ['unstable protected text', p => { p.l10n.start = '<script>unsafe()</script>'; }],
  ['empty native markers', p => { p.markers = []; }],
  ['no useful writable reading', p => { p.showTitleScreen = p.showEndScreen = false; p.markers[0].interaction.interaction.params.text = '<p> </p>'; }]
])('source admission refuses %s without modifying teacher data', (_label, change) => {
  const f = fixture(); change(f.source.parameters); const before = clone(f.source);
  expect(() => validateArScavengerSource(f.source, libraries)).toThrow(); expect(f.source).toEqual(before);
});
test('protected root/child metadata and copyright paths stay opaque and unmodified', async () => {
  const f = fixture(), filename = 'images/marker-0.png';
  f.source.metadata.extraTitle = f.source.metadata.title;
  f.source.metadata.path = filename; f.source.metadata.copyright = { path: filename, notes: [{ path: filename }] };
  f.source.parameters.markers[0].markerImage.copyright.path = filename;
  f.source.parameters.markers[0].interaction.interaction.metadata.path = filename;
  expect((await admit(f)).metadata).toEqual(f.source.metadata);
  expect((await admit(f)).parameters).toEqual(f.source.parameters);
});
test('reused marker bytes preserve distinct per-marker copyright and dimensions', async () => {
  const f = fixture(), markers = f.source.parameters.markers;
  markers[1].markerImage = { ...clone(markers[0].markerImage), width: 2, copyright: { license: 'PD', version: 'CC0 1.0', title: 'Second marker attribution' } };
  const before = clone(f.source.parameters), result = await admit(f);
  expect(result.parameters).toEqual(before);
  expect(result.assets.filter(asset => asset.path === markers[0].markerImage.path)).toHaveLength(1);
});
test('invalid SDK metadata refuses before any owned file read', async () => {
  const f = fixture(); f.source.metadata.license = 'CC0'; const readAsset = jest.fn();
  await expect(admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset })).rejects.toThrow(/installed native SDK schema/);
  expect(readAsset).not.toHaveBeenCalled();
});
test('all inherited question/answer/feedback text and independent native title reach trusted review, no paths', () => {
  const f = fixture(), text = JSON.stringify(arScavengerWrittenContext(f.source.parameters, f.source.metadata));
  expect(text).toContain('Ignoring hazards.'); expect(text).toContain('Teacher feedback'); expect(text).toContain('Teacher AR reading');
  expect(text).not.toMatch(/placeholder-|triangle\.glb|images\/marker/u);
});
test('inherited written context and complete review envelope refuse excess instead of truncating', () => {
  const f = fixture(); f.source.parameters.markers[1].interaction.interaction.params.choices[0].question = '<p>' + 'x'.repeat(13000) + '</p>';
  expect(() => validateArScavengerSource(f.source, libraries)).toThrow();
  const other = fixture(); other.source.parameters.markers[3].model.file.copyright = { notes: 'x'.repeat(100000) };
  expect(() => validateArScavengerSource(other.source, libraries)).toThrow();
});
test.each([
  ['missing', p => p.pop()], ['duplicate', p => { p[1] = p[0]; }], ['foreign', p => { p[0].slotId = 'foreign'; }],
  ['reordered', p => p.reverse()], ['smuggled params', p => { p[0].params = {}; }]
])('exact patch inventory rejects %s patches', (_label, change) => {
  const p = fixture().source.parameters, slots = inventory(p), values = patches(slots); change(values);
  expect(() => mergeArScavengerExactPatches(p, slots, values)).toThrow();
});
test('forged server slot paths are rejected', () => {
  const p = fixture().source.parameters, slots = inventory(p); slots[0].path = ['behaviour', 'enableRetry'];
  expect(() => mergeArScavengerExactPatches(p, slots, patches(slots))).toThrow();
});
test('new UTF16 text is bounded before and after NFC, native exact long no-op remains valid', () => {
  expect(normalizeArScavengerPlain('😀'.repeat(1000))).toHaveLength(2000);
  for (const value of ['😀'.repeat(1001), 'e\u0301'.repeat(1001), '\ud800', 'bad\u0000text', '<b>authored</b>', 'https://example.test']) expect(() => normalizeArScavengerPlain(value)).toThrow();
  expect(normalizeArScavengerSlotText('x'.repeat(3000), { originalText: 'x'.repeat(3000) })).toHaveLength(3000);
  expect(() => normalizeArScavengerSlotText('y'.repeat(3000), { originalText: 'x'.repeat(3000) })).toThrow();
});
test('compact draft/schema carries exact server slots and null key only', () => {
  const f = fixture(), p = f.source.parameters, slots = inventory(p), draft = { questionText: 'Outer CREATE task', explanation: '', correctAnswer: null, content: { textPatches: patches(slots) } };
  expect(normalizeArScavengerDraft(draft, { parameters: p, metadata: f.source.metadata, slots })).toEqual(draft);
  expect(() => normalizeArScavengerDraft({ ...draft, correctAnswer: 'invented' }, { parameters: p, metadata: f.source.metadata, slots })).toThrow();
  expect(arScavengerDraftSchema({ slots }).properties.content.properties.textPatches).toMatchObject({ minItems: 3, maxItems: 3 });
  expect(normalizeArScavengerContent({ nativeActivityVersionId: 'ABCDEFABCDEFABCDEFABCDEF' })).toEqual({ nativeActivityVersionId: 'abcdefabcdefabcdefabcdef' });
  expect(() => normalizeArScavengerContent({ nativeActivityVersionId: new String('abcdefabcdefabcdefabcdef') })).toThrow();
  expect(buildArScavengerGenerationPrompt({ template: { parameters: p, metadata: f.source.metadata, slots }, contentText: 'Selected course evidence.' })).toContain('Selected course evidence.');
});
test.each([Buffer.from('120 '.repeat(3071)), Buffer.from('256 '.repeat(3072)), Buffer.from('a '.repeat(3072)), Buffer.from([255, 254])])('invalid native marker pattern %# is refused', bytes => expect(() => validateArMarkerPattern(bytes)).toThrow());
test('valid3072 pattern preserves exact owned bytes and hash', () => { const bytes = fixture().files.get('patterns/placeholder-0.txt'); expect(validateArMarkerPattern(bytes)).toMatchObject({ mime: 'text/plain', sha256: hash(bytes) }); });
test('missing or MIME-mismatched media fail complete admission', async () => {
  const f = fixture(); f.files.delete('images/marker-0.png'); await expect(admit(f)).rejects.toThrow();
  const other = fixture(); other.source.parameters.markers[0].markerImage.mime = 'image/jpeg'; await expect(admit(other)).rejects.toThrow();
});
test('GLB truncation and invalid glTF arrays fail with the typed closure error', () => {
  const f = fixture(), bytes = Buffer.from(f.files.get('models/triangle.glb')); bytes.writeUInt32LE(0, 8);
  expect(() => readArModelDocument('models/triangle.glb', bytes)).toThrow();
  expect(() => readArModelDocument('models/a.gltf', Buffer.from('{"asset":{"version":"2.0"},"buffers":{}}'))).toThrow();
});
test.each([
  ['oversized array', { images: Array(10001).fill({ uri: 'a.png' }) }],
  ['non-array views', { bufferViews: {} }],
  ['non-array extensions', { extensionsRequired: {} }],
  ['non-finite JSON number', { invented: Infinity }],
  ['unsafe JSON key', JSON.parse('{"constructor":{}}')],
  ['too many nodes', { extras: Array(20001).fill(null) }]
])('bounded model admission refuses %s', (_label, extra) => {
  // Infinity must reach JSON as an exponent, rather than stringify's null.
  const bytes = _label === 'non-finite JSON number' ? Buffer.from('{"asset":{"version":"2.0"},"invented":1e400}')
    : Buffer.from(JSON.stringify({ asset: { version: '2.0' }, ...extra }));
  expect(() => readArModelDocument('models/a.gltf', bytes)).toThrow();
});
test('model depth beyond the separate AI budget fails with the typed closure error', () => {
  let deep = {}; for (let i = 0; i < 65; i++) deep = { child: deep };
  expect(() => readArModelDocument('models/a.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' }, extras: deep })))).toThrow();
});
test.each([
  { bufferViews: [{ buffer: 0, byteOffset: 2, byteLength: 3 }] },
  { bufferViews: [{ buffer: 1, byteLength: 1 }] },
  { bufferViews: [{ buffer: 0, byteLength: 4 }], images: [{ bufferView: 1, mimeType: 'image/png' }] },
  { bufferViews: [{ buffer: 0, byteLength: 4 }], images: [{ bufferView: 0, mimeType: 'text/html' }] },
  { images: [{}] }
])('truncated or untyped bufferView resources fail %#', extra => {
  const bytes = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], ...extra }));
  expect(() => collectArModelResourceClosure('models/a.gltf', new Map([['models/a.gltf', bytes]]))).toThrow();
});
test('bounded complete bufferView resource closure retains original model bytes', () => {
  const bytes = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], bufferViews: [{ buffer: 0, byteLength: 4 }] }));
  expect(collectArModelResourceClosure('models/a.gltf', new Map([['models/a.gltf', bytes]]))).toMatchObject({ noFetchOrByteRewritePerformed: true, model: { sha256: hash(bytes) } });
});
test.each(['../../outside.bin', 'https://example.test/a.bin', '//example.test/a.bin', '%252e%252e/a.bin', 'file:///tmp/a.bin', 'a.bin?secret=x'])('unsafe model URI %s is refused without fetch', uri => expect(() => resolveArModelResource('models/a.gltf', uri)).toThrow());
test('external .bin fails clearly before that resource is read; teacher model bytes remain unchanged', async () => {
  const f = fixture(), marker = f.source.parameters.markers[3]; marker.model.file = { path: 'models/a.gltf', mime: 'model/gltf+json' };
  const bytes = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'a.bin', byteLength: 4 }] }));
  f.files.set('models/a.gltf', bytes); const calls = [];
  await expect(admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset: async name => { calls.push(name); return f.files.get(name); } })).rejects.toThrow(/External model buffer sidecars/);
  expect(calls).not.toContain('models/a.bin'); expect(f.files.get('models/a.gltf')).toBe(bytes);
});
test('embedded-buffer glTF with owned PNG texture preserves every original URI and byte', async () => {
  const f = fixture(); f.source.parameters.markers[3].model.file = { path: 'models/a.gltf', mime: 'model/gltf+json' };
  const doc = { asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], images: [{ uri: '../textures/a.png' }] };
  const bytes = Buffer.from(JSON.stringify(doc)); f.files.set('models/a.gltf', bytes); f.files.set('textures/a.png', f.files.get('images/marker-0.png'));
  const result = await admit(f); expect(result.files.get('models/a.gltf')).toBe(bytes); expect(JSON.parse(bytes)).toEqual(doc);
  expect(result.assets.find(a => a.path === 'textures/a.png')).toMatchObject({ kind: 'image', mime: 'image/png' });
  expect(result.embeddedResources).toHaveLength(1);
});
test('mismatched embedded buffer byteLength is refused', () => {
  const bytes = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 5 }] }));
  expect(() => collectArModelResourceClosure('models/a.gltf', new Map([['models/a.gltf', bytes]]))).toThrow();
});
test('actual local SDK import and Save preserve full admitted source, metadata and owned marker/model bytes', async () => {
  const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server'), f = fixture();
  f.source.metadata.extraTitle = f.source.metadata.title;
  f.source.metadata.path = 'images/marker-0.png';
  f.source.metadata.copyright = { path: 'images/marker-0.png', notes: [{ path: 'models/triangle.glb' }] };
  f.source.parameters.markers[0].interaction.interaction.metadata.path = 'images/marker-0.png';
  f.source.parameters.markers[0].markerImage.copyright.path = 'images/marker-0.png';
  const metadata = { ...clone(f.source.metadata), mainLibrary: 'H5P.ARScavenger', language: 'en', embedTypes: ['iframe'],
    preloadedDependencies: [{ machineName: 'H5P.ARScavenger', majorVersion: 1, minorVersion: 4 }, { machineName: 'H5P.AdvancedText', majorVersion: 1, minorVersion: 1 }, { machineName: 'H5P.SingleChoiceSet', majorVersion: 1, minorVersion: 11 }] };
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-owned-policy-unit-')), user = { id: 'synthetic-ar-policy-owner', name: 'Synthetic teacher', type: 'local' };
  try {
    const storage = new H5P.fsImplementations.FileContentStorage(path.join(temp, 'content')), config = new H5P.H5PConfig(); config.sendUsageStatistics = false;
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
      new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../../h5p-libs/', import.meta.url))), storage,
      new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(temp, 'temp')), undefined, undefined,
      { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
    const zip = new AdmZip(); zip.addFile('h5p.json', Buffer.from(JSON.stringify(metadata))); zip.addFile('content/content.json', Buffer.from(JSON.stringify(f.source.parameters)));
    for (const [name, bytes] of f.files) zip.addFile('content/' + name, bytes);
    const archive = path.join(temp, 'source.h5p'); await fs.writeFile(archive, zip.toBuffer());
    const imported = await editor.packageImporter.addPackageLibrariesAndContent(archive, user);
    expect(await storage.getParameters(imported.id, user)).toEqual(f.source.parameters);
    const saved = await editor.saveOrUpdateContentReturnMetaData(imported.id, clone(f.source.parameters), metadata, f.source.library, user);
    expect(await storage.getParameters(saved.id, user)).toEqual(f.source.parameters);
    const savedMetadata = await storage.getMetadata(saved.id, user);
    for (const [key, value] of Object.entries(f.source.metadata)) expect(savedMetadata[key]).toEqual(value);
    for (const [name, bytes] of f.files) {
      const stream = await storage.getFileStream(saved.id, name, user), chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      expect(Buffer.concat(chunks)).toEqual(bytes);
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
