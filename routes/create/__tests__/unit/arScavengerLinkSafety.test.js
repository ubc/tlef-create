// Offline boundary tests: parse the stock Link's generated HTML string without
// executing a DOM, event handler, browser, provider or network request.
import fs from 'node:fs';
import vm from 'node:vm';
import { parseDocument } from 'htmlparser2';
import { decodeHTML } from 'entities';
import { expect, jest, test } from '@jest/globals';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { certifyArScavengerPreviewDocument, prepareArScavengerPreviewDocument } from '../../services/arScavengerPreviewPolicy.js';
import { buildTextDragDropNativeParameters } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';

const libraries = getStudioCatalog().libraries;
const nativeLinkSource = fs.readFileSync(new URL('../../h5p-libs/H5P.Link-1.3/link.js', import.meta.url), 'utf8');
function fixture({ protocol = 'https://', url = 'example.test/lesson', title = 'Teacher reading link' } = {}) {
  const f = arScavengerOwnedFixture();
  f.source.parameters.markers[1].interaction.interaction = {
    ...f.source.parameters.markers[1].interaction.interaction,
    library: 'H5P.Link 1.3', params: { title, linkWidget: { protocol, url } }
  };
  f.readAsset = jest.fn(async name => f.files.get(name));
  return f;
}
const admit = f => admitArScavengerStoreInventory({ document: f.source, libraries, readAsset: f.readAsset });
const documentFrom = (f, admitted) => ({ ...f.source, packaging: { arScavenger: { assets: admitted.typedAssets },
  arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: f.files.get(asset.path) })) } });
function nativeAnchor(parameters) {
  let html = '';
  const context = { H5P: { jQuery: { extend: (_deep, defaults, value) => ({ ...defaults, ...value }) } } };
  vm.runInNewContext(nativeLinkSource, context);
  new context.H5P.Link(parameters).attach({ addClass() { return this; },
    html(value) { html = value; return this; }, keypress() { return this; } });
  const parsed = parseDocument(html);
  return { html, anchor: parsed.children.find(node => node.name === 'a') };
}

test('the real Link interpolation exposes plain quote text as an HTML attribute, so AR rejects it before any file read or camera seal', async () => {
  const f = fixture({ url: 'example.test/" onfocus="void 0' });
  const { anchor } = nativeAnchor(f.source.parameters.markers[1].interaction.interaction.params);
  expect(anchor.attribs.onfocus).toBe('void 0');
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_LINK_UNSAFE', status: 422 });
  expect(f.readAsset).not.toHaveBeenCalled();
  const baseline = fixture(), admitted = await admit(baseline), document = documentFrom(f, admitted);
  await expect(certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries }))
    .rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
  expect(() => prepareArScavengerPreviewDocument(document)).toThrow();
});

test.each([
  { protocol: 'https://', url: 'example.test/lesson' },
  { protocol: 'http://', url: 'localhost:8092/reading' },
  { protocol: 'other', url: 'HTTPS://example.test/a%20reading/%22literal%22?q=%E4%B8%AD%E6%96%87#section' },
  { protocol: 'other', url: 'https://[::1]:8051/reading' },
  { protocol: 'other', url: 'https://example.test/reading?a=1&amp;b=2', title: 'Teacher &amp; learner &lt;reading&gt;' }
])('safe absolute HTTP(S) Link remains byte-for-byte unchanged through admission and camera certification (%j)', async input => {
  const f = fixture(input), original = JSON.stringify(f.source), admitted = await admit(f);
  expect(JSON.stringify(f.source)).toBe(original); expect(admitted.parameters).toEqual(f.source.parameters);
  const document = documentFrom(f, admitted);
  await certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries });
  expect(prepareArScavengerPreviewDocument(document)).toMatchObject({ camera: true, recording: false });
  const params = f.source.parameters.markers[1].interaction.interaction.params, { anchor } = nativeAnchor(params);
  expect(Object.keys(anchor.attribs).sort()).toEqual(['href', 'target']);
  const composed = (params.linkWidget.protocol === 'other' ? '' : params.linkWidget.protocol) + params.linkWidget.url;
  expect(anchor.attribs.href).toBe(decodeHTML(composed)); expect(anchor.attribs.target).toBe('_blank');
  expect(anchor.children.every(node => node.type === 'text')).toBe(true);
  expect(anchor.children.map(node => node.data).join('')).toBe(decodeHTML(params.title));
});

test.each([
  { url: 'example.test/" autofocus onfocus="void 0' },
  { url: "example.test/'" },
  { url: 'example.test/`' },
  { url: 'example.test/<tag>' },
  { url: 'example.test/\\path' },
  { url: 'example.test/line\nnext' },
  { url: 'example.test/raw space' },
  { url: 'example.test/&#34;onfocus=void0' },
  { url: 'example.test/&quot;onfocus=void0' },
  { url: 'example.test/&#92;path' },
  { url: 'example.test/&#10;next' },
  { url: 'example.test/%zz' },
  { url: 'example.test/%2' },
  { protocol: 'other', url: '/relative/reading' },
  { protocol: 'other', url: '//example.test/reading' },
  { protocol: 'other', url: 'https:///example.test/reading' },
  { protocol: 'other', url: 'javascript:void(0)' },
  { protocol: 'other', url: 'javascript&#58;void(0)' },
  { protocol: 'other', url: 'data:text/plain,reading' },
  { protocol: 'other', url: 'ftp://example.test/reading' },
  { protocol: 'other', url: 'https%3A%2F%2Fexample.test/reading' },
  { protocol: 'other', url: 'https://user:password@example.test/reading' },
  { protocol: 'other', url: 'https://./reading' },
  { protocol: 'other', url: 'https://a..example.test/reading' },
  { protocol: 'other', url: 'https://-example.test/reading' },
  { protocol: 'other', url: 'https://example.test:99999/reading' },
  { protocol: '/', url: 'relative/reading' },
  { title: '<strong>Teacher link</strong>' },
  { title: 'Teacher\nlink' },
  { title: 'Teacher &#10;link' }
])('unsafe or ambiguous stored Link is refused with a fixed recovery error before any resource read (%j)', async input => {
  const f = fixture(input);
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_LINK_UNSAFE', status: 422,
    message: expect.stringContaining('Correct the Link in the official editor, Save/reload, then pin a new copy.') });
  expect(f.readAsset).not.toHaveBeenCalled();
});

test('a nested Link inside a selected native container receives the same check', async () => {
  const f = fixture(), child = f.source.parameters.markers[1].interaction.interaction;
  child.library = 'H5P.QuestionSet 1.20';
  child.params = { questions: [{ library: 'H5P.Link 1.3', subContentId: '81000000-0000-4000-8000-000000000001',
    params: { title: 'Teacher link', linkWidget: { protocol: 'https://', url: 'example.test/" onfocus="void 0' } } }] };
  // QuestionSet does not admit Link directly. Its actual installed options
  // remain authoritative rather than accepting a made-up nested action.
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' });
  expect(f.readAsset).not.toHaveBeenCalled();
});

const decodedPayload = '&lt;img src=x onerror=void(0)&gt;';
function labelFixture(kind, text) {
  const f = fixture(), image = structuredClone(f.source.parameters.markers[0].markerImage);
  const child = f.source.parameters.markers[1].interaction.interaction;
  if (kind.startsWith('image-')) {
    child.library = 'H5P.Image 1.1'; child.params = { file: image, decorative: false, alt: 'Teacher image', title: 'Teacher title' };
    child.params[kind === 'image-alt' ? 'alt' : 'title'] = text;
  } else if (kind === 'chart-label') {
    child.library = 'H5P.Chart 1.2'; child.params = { graphMode: 'pieChart',
      listOfTypes: [{ text, value: 1, color: '#ffffff', fontColor: '#000000' }], figureDefinition: 'Teacher chart' };
  } else if (kind === 'dialog-card-image-alt') {
    child.library = 'H5P.Dialogcards 1.9'; child.params = { dialogs: [{ text: '<p>Teacher prompt</p>', answer: '<p>Teacher response</p>', image, imageAltText: text }] };
  } else if (kind === 'hotspot-background-alt') {
    child.library = 'H5P.ImageHotspots 1.10'; child.params = { image, backgroundImageAltText: text, iconType: 'icon', icon: 'info',
      hotspots: [{ position: { x: 50, y: 50, legacyPositioning: false }, alwaysFullscreen: false, header: 'Teacher hotspot', content: [{ library: 'H5P.Text 1.1',
        subContentId: '91000000-0000-4000-8000-000000000001', params: { text: '<p>Teacher popup.</p>' } }] }] };
  } else if (kind.startsWith('memory-')) {
    child.library = 'H5P.MemoryGame 1.3'; child.params = { cards: [
      { image, imageAlt: 'Teacher card', match: image, matchAlt: 'Teacher match' },
      { image, imageAlt: 'Another teacher card' }
    ] };
    child.params.cards[0][kind === 'memory-image-alt' ? 'imageAlt' : 'matchAlt'] = text;
  } else if (kind.startsWith('drag-')) {
    child.library = 'H5P.DragQuestion 1.14'; child.params = buildTextDragDropNativeParameters({ dropPairs: [
      { draggableText: 'Inspection', dropZoneLabel: 'Safety', tip: 'Check the source.', explanation: 'Inspections reduce workplace risk.' },
      { draggableText: 'Practice', dropZoneLabel: 'Learning', tip: 'Review the source.', explanation: 'Practice supports learning.' }
    ] });
    if (kind === 'drag-drop-label') child.params.question.task.dropZones[0].label = `<p>${text}</p>`;
    else child.params.question.task.elements[1].type.params.text = `<p>${text}</p>`;
  } else throw Error('Unknown local label fixture.');
  return f;
}
const labelKinds = ['image-alt', 'image-title', 'chart-label', 'dialog-card-image-alt', 'hotspot-background-alt',
  'memory-image-alt', 'memory-match-alt', 'drag-drop-label', 'drag-draggable-feedback'];

test.each(labelKinds)('decoded markup in actual selected %s is refused before assets or a camera seal', async kind => {
  const f = labelFixture(kind, decodedPayload);
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_DECODE_UNSAFE', status: 422 });
  expect(f.readAsset).not.toHaveBeenCalled();
  const baseline = labelFixture(kind, 'Teacher label'), admitted = await admit(baseline), document = documentFrom(f, admitted);
  await expect(certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries }))
    .rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
  expect(() => prepareArScavengerPreviewDocument(document)).toThrow();
});

test.each(labelKinds)('ordinary Unicode, entities and comparison math remain unchanged in %s', async kind => {
  const f = labelFixture(kind, 'Teacher café 中文 🧠 &amp; learner: 2 &lt; 3'), before = JSON.stringify(f.source);
  const admitted = await admit(f);
  expect(admitted.parameters).toEqual(f.source.parameters); expect(JSON.stringify(f.source)).toBe(before);
  const document = documentFrom(f, admitted);
  await certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries });
  expect(prepareArScavengerPreviewDocument(document)).toMatchObject({ camera: true, recording: false });
});

test('a root title-screen Image receives the same selected-library text guard', async () => {
  const f = fixture();
  f.source.parameters.titleScreen.titleScreenImage = { library: 'H5P.Image 1.1', params: {
    file: structuredClone(f.source.parameters.markers[0].markerImage), decorative: false, alt: decodedPayload
  }, subContentId: 'a1000000-0000-4000-8000-000000000001' };
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_DECODE_UNSAFE' }); expect(f.readAsset).not.toHaveBeenCalled();
});

test('native double parsing turns canonical entity text into a real handler-bearing element; source inspection stays inert', () => {
  const getText = node => node.type === 'text' ? node.data : (node.children || []).map(getText).join('');
  const firstText = parseDocument(decodedPayload).children.map(getText).join('');
  expect(firstText).toBe('<img src=x onerror=void(0)>');
  const second = parseDocument(firstText).children.find(node => node.name === 'img');
  expect(second.attribs.onerror).toBe('void(0)');
});

test('the SDK also refuses an unstable entity-encoded control before any resource read', async () => {
  const f = labelFixture('image-alt', 'Teacher &#1; label');
  await expect(admit(f)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' }); expect(f.readAsset).not.toHaveBeenCalled();
});
