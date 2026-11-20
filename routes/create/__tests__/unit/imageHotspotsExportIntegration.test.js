import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { imageHotspotsOwnedFixture } from '../../../../e2e/support/imageHotspotsFixtures.mjs';

const source = imageHotspotsOwnedFixture(), owner = '111111111111111111111111', quizId = '222222222222222222222222';
const versionId = '333333333333333333333333', questionId = '444444444444444444444444';
const version = { id: versionId, _id: versionId, library: source.library, digest: 'a'.repeat(64), cards: [],
  slots: [{ id: 'h1' }, { id: 'b1' }, { id: 'h2' }, { id: 'b2' }], parameters: source.params, metadata: source.metadata,
  title: source.title, createdAt: '2026-10-14T00:00:00Z', sourceTitle: source.title,
  files: source.images, assets: source.media.map(asset => ({ path: asset.filename, mime: 'image/png', sha256: asset.sha256 })) };
const actualStore = await import('../../services/h5pMediaVersionService.js');
const resolveActivity = jest.fn(async (id, scope) => {
  if (id !== versionId || scope.owner !== owner || scope.quizId !== quizId) throw Object.assign(new Error('Unavailable'), { status: 404 });
  return version;
});
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: resolveActivity }));
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const { renderNativeH5PPreview } = await import('../../services/h5pNativePreviewService.js');
const { renderMarkdownQuestion } = await import('../../services/markdownExportService.js');
const { createPDFExport } = await import('../../services/pdfExportService.js');
const question = () => ({ _id: questionId, type: 'image-hotspots', questionText: 'Read the saved source popup. 阅读课程材料。',
  content: { nativeActivityVersionId: versionId }, correctAnswer: 'STALE_VISUAL_KEY', explanation: 'Reflect on the explicit source facts.' });
const quiz = format => ({ _id: quizId, createdBy: owner, name: 'Source reading', questions: [question()],
  settings: { targetFormat: format }, chapters: [] });
const roots = [];
afterEach(async () => { for (const directory of roots.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });
async function temporary() { const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hotspots-export-unit-')); roots.push(directory); return directory; }
function activity(document) {
  if (document.library === source.library) return { library: document.library, params: document.parameters, metadata: document.metadata };
  if (document.library.startsWith('H5P.Column ')) return document.parameters.content.find(entry => entry.content.library === source.library).content;
  return document.parameters.chapters[0].params.content.find(entry => entry.content.library === source.library).content;
}

test('public summary exposes counts without protected image paths, coordinates, text or child IDs', () => {
  expect(actualStore.mediaVersionSummary(version)).toEqual({ id: versionId, title: source.title, library: source.library,
    cardCount: 0, slotCount: 4, hotspotCount: 2, imageCount: 2, createdAt: version.createdAt, sourceTitle: source.title });
  const serialized = JSON.stringify(actualStore.mediaVersionSummary(version));
  for (const asset of source.media) expect(serialized).not.toContain(asset.filename);
  for (const hotspot of source.params.hotspots) for (const child of hotspot.content) expect(serialized).not.toContain(child.subContentId);
  expect(serialized).not.toMatch(/position|hotspots|backgroundImageAltText|reading 1\.1/);
});

test.each([['column', 'H5P.Column 1.18'], ['interactive-book', 'H5P.InteractiveBook 1.11'], ['standalone', source.library]])
('a single %s Hotspots question retains the requested parent and exact protected native source in actual export', async (format, library) => {
  const original = structuredClone(source.params), input = quiz(format), document = await buildNativeH5PDocument(input);
  expect(document.library).toBe(library);
  const native = activity(document), expected = structuredClone(source.params);
  expected.image.path = `media/${versionId}/${expected.image.path}`;
  expected.hotspots[0].content[1].params.file.path = `media/${versionId}/${expected.hotspots[0].content[1].params.file.path}`;
  expect(native.params).toEqual(expected);
  expect(native.params.hotspots[1].position).toEqual({ x: 0, y: 0, legacyPositioning: false });
  if (format === 'standalone') for (const field of ['license', 'licenseVersion', 'authors', 'licenseExtras', 'changes'])
    expect(document.metadata[field]).toEqual(source.metadata[field]);
  else expect(native.metadata).toEqual(source.metadata);
  expect(document.packaging.mediaAssets).toHaveLength(2);
  for (const asset of document.packaging.mediaAssets) expect(asset.bytes).toEqual(source.images.get(asset.sourcePath));
  expect(input.questions[0].content).toEqual({ nativeActivityVersionId: versionId });
  expect(source.params).toEqual(original);
  const directory = await temporary(), filename = path.join(directory, 'source.h5p');
  await createH5PPackage(input, filename, { document });
  const zip = new AdmZip(await fs.readFile(filename));
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);
  for (const asset of document.packaging.mediaAssets) expect(zip.readFile(`content/${asset.path}`)).toEqual(asset.bytes);
  expect(JSON.parse(zip.readAsText('H5P.ImageHotspots-1.10/library.json')).patchVersion).toBe(17);
  expect(zip.getEntries().filter(entry => entry.entryName.startsWith('content/') && !entry.isDirectory)).toHaveLength(3);
});

test('Question Set fails explicitly and Standalone rejects two activities before creating an invalid collection', async () => {
  await expect(buildNativeH5PDocument(quiz('question-set'))).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER', status: 400 });
  const input = quiz('standalone'); input.questions.push({ ...question(), _id: '555555555555555555555555' });
  await expect(buildNativeH5PDocument(input)).rejects.toMatchObject({ code: 'INVALID_STANDALONE_H5P_SOURCE' });
});

test('actual normal export and preview load both admitted popup child libraries instead of leaving missing H5P constructors', async () => {
  const document = await buildNativeH5PDocument(quiz('standalone'));
  for (const machineName of ['H5P.Text', 'H5P.Image']) {
    expect(document.packaging.allLibs.has(`${machineName}-1.1`)).toBe(true);
    expect(document.metadata.preloadedDependencies).toContainEqual({ machineName, majorVersion: '1', minorVersion: '1' });
  }
  const html = await renderNativeH5PPreview(document, { contentId: 'hotspot-dependency-regression' });
  expect(html).toContain('H5P.Text-1.1/scripts/text.js');
  expect(html).toContain('H5P.Image-1.1/image.js');
  const directory = await temporary(), filename = path.join(directory, 'popup-children.h5p');
  await createH5PPackage(quiz('standalone'), filename, { document });
  const zip = new AdmZip(await fs.readFile(filename));
  expect(zip.getEntry('H5P.Text-1.1/scripts/text.js')).not.toBeNull();
  expect(zip.getEntry('H5P.Image-1.1/image.js')).not.toBeNull();
});

test.each(['questions', 'answers', 'combined'])('Markdown and real %s PDF describe popup reading without exposing private refs or inventing an answer key', async mode => {
  const markdown = renderMarkdownQuestion(question(), 0, mode);
  expect(markdown).toContain('Image Hotspots'); expect(markdown).toContain('Read the saved source popup');
  expect(markdown).toContain('阅读课程材料。');
  expect(markdown).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|333333333333333333333333|### Answer\n/);
  if (mode === 'questions') expect(markdown).toContain('interactive activity');
  else { expect(markdown).toContain('### Activity Notes'); expect(markdown).toContain('automatic all\\-popup completion'); }
  const directory = await temporary(), filename = path.join(directory, 'reading.pdf');
  await createPDFExport(quiz('standalone'), filename, mode);
  const pdf = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try { for (let index = 1; index <= pdf.numPages; index++) text += (await (await pdf.getPage(index)).getTextContent()).items.map(item => item.str).join(' '); }
  finally { await pdf.destroy(); }
  expect(text).toContain('Read the saved source popup'); expect(text).toContain('阅读课程材料。');
  expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|333333333333333333333333|Answer:|\u0000/);
  if (mode !== 'questions') { expect(text).toContain('Activity notes:'); expect(text).toContain('automatic all-popup completion'); }
});
