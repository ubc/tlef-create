import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { imageJuxtapositionOwnedFixture } from '../../../../e2e/support/imageJuxtapositionFixtures.mjs';
const source = imageJuxtapositionOwnedFixture(), owner = '111111111111111111111111', quizId = '222222222222222222222222';
const versionId = '333333333333333333333333', questionId = '444444444444444444444444';
const version = { id: versionId, _id: versionId, library: source.library, digest: 'a'.repeat(64), cards: [], slots: [{ id: 'comparison-1' }],
  parameters: source.params, metadata: source.metadata, title: source.title, createdAt: '2026-10-14T00:00:00Z', sourceTitle: source.title,
  files: source.images, assets: source.media.map(asset => ({ path: asset.filename, mime: 'image/png', sha256: asset.sha256 })) };
const actualStore = await import('../../services/h5pMediaVersionService.js');
const resolveActivity = jest.fn(async (id, scope) => {
  if (id !== versionId || scope.owner !== owner || scope.quizId !== quizId) throw Object.assign(new Error('Unavailable'), { status: 404 }); return version;
});
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore, resolveMediaActivityVersion: resolveActivity }));
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const { renderNativeH5PPreview } = await import('../../services/h5pNativePreviewService.js');
const { renderMarkdownQuestion } = await import('../../services/markdownExportService.js');
const { createPDFExport } = await import('../../services/pdfExportService.js');
const question = () => ({ _id: questionId, type: 'image-juxtaposition', questionText: 'Read the source to guide your comparison. 根据材料比较教师图片。',
  content: { nativeActivityVersionId: versionId }, correctAnswer: 'STALE_VISUAL_KEY', explanation: 'Reflect on the explicit source facts.' });
const quiz = format => ({ _id: quizId, createdBy: owner, name: 'Comparison reading', questions: [question()], settings: { targetFormat: format } });
const roots = [];
afterEach(async () => { for (const directory of roots.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });
async function temporary() { const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'juxtaposition-export-unit-')); roots.push(directory); return directory; }

test('comparison public summary returns one text field and two images without protected labels/paths/identities', () => {
  expect(actualStore.mediaVersionSummary(version)).toEqual({ id: versionId, title: source.title, library: source.library,
    cardCount: 0, slotCount: 1, imageCount: 2, createdAt: version.createdAt, sourceTitle: source.title });
  const text = JSON.stringify(actualStore.mediaVersionSummary(version));
  for (const side of source.sides) { expect(text).not.toContain(side.filename); expect(text).not.toContain(side.label); expect(text).not.toContain(side.child.subContentId); }
  expect(text).not.toMatch(/startingPosition|sliderOrientation|taskDescription|imageVisibleMessage/);
});

test('actual Standalone document, preview and package retain before/after identity, two media files and full runtime dependency closure', async () => {
  const before = structuredClone(source.params), input = quiz('standalone'), document = await buildNativeH5PDocument(input);
  expect(document.library).toBe('H5P.ImageJuxtaposition 1.5');
  const expected = structuredClone(before);
  for (const side of ['imageBefore', 'imageAfter']) expected[side][side].params.file.path = `media/${versionId}/${before[side][side].params.file.path}`;
  expect(document.parameters).toEqual(expected); expect(document.parameters.behavior.startingPosition).toBe(0);
  expect(document.parameters.a11y).not.toHaveProperty('Dummy');
  for (const field of ['license', 'licenseVersion', 'authors', 'licenseExtras', 'changes']) expect(document.metadata[field]).toEqual(source.metadata[field]);
  expect(document.packaging.mediaAssets).toHaveLength(2);
  for (const asset of document.packaging.mediaAssets) expect(asset.bytes).toEqual(source.images.get(asset.sourcePath));
  expect(document.packaging.allLibs.has('H5P.Image-1.1')).toBe(true);
  expect(document.metadata.preloadedDependencies).toContainEqual({ machineName: 'H5P.Image', majorVersion: '1', minorVersion: '1' });
  const html = await renderNativeH5PPreview(document, { contentId: 'comparison-dependency-regression' });
  expect(html).toContain('H5P.Image-1.1/image.js');
  expect(html).toContain('H5P.ImageJuxtaposition-1.5/dist/h5p-image-juxtaposition.js');
  const directory = await temporary(), filename = path.join(directory, 'source.h5p');
  await createH5PPackage(input, filename, { document });
  const zip = new AdmZip(await fs.readFile(filename));
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(expected);
  for (const asset of document.packaging.mediaAssets) expect(zip.readFile(`content/${asset.path}`)).toEqual(asset.bytes);
  expect(JSON.parse(zip.readAsText('H5P.ImageJuxtaposition-1.5/library.json')).patchVersion).toBe(4);
  expect(zip.getEntry('H5P.Image-1.1/image.js')).not.toBeNull();
  expect(source.params).toEqual(before); expect(input.questions[0].content).toEqual({ nativeActivityVersionId: versionId });
});

test.each(['column', 'interactive-book', 'question-set'])('comparison explicitly rejects %s rather than silently wrapping or skipping native content', async format => {
  await expect(buildNativeH5PDocument(quiz(format))).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER', status: 400 });
});
test('Standalone comparison rejects two questions instead of creating an implicit collection', async () => {
  const input = quiz('standalone'); input.questions.push({ ...question(), _id: '555555555555555555555555' });
  await expect(buildNativeH5PDocument(input)).rejects.toMatchObject({ code: 'INVALID_STANDALONE_H5P_SOURCE' });
});

test.each(['questions', 'answers', 'combined'])('Markdown and real %s PDF preserve a bilingual task without fake visual keys or private references', async mode => {
  const markdown = renderMarkdownQuestion(question(), 0, mode);
  expect(markdown).toContain('Image Juxtaposition'); expect(markdown).toContain('Read the source to guide your comparison');
  expect(markdown).toContain('根据材料比较教师图片。');
  expect(markdown).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|333333333333333333333333|### Answer\n/);
  if (mode === 'questions') expect(markdown).toContain('interactive activity');
  else { expect(markdown).toContain('### Activity Notes'); expect(markdown).toContain('automatic slider\\-completed event'); }
  const directory = await temporary(), filename = path.join(directory, 'comparison.pdf');
  await createPDFExport(quiz('standalone'), filename, mode);
  const pdf = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try { for (let index = 1; index <= pdf.numPages; index++) text += (await (await pdf.getPage(index)).getTextContent()).items.map(item => item.str).join(' '); }
  finally { await pdf.destroy(); }
  expect(text).toContain('Read the source to guide your comparison'); expect(text).toContain('根据材料比较教师图片。');
  expect(text).not.toMatch(/STALE_VISUAL_KEY|nativeActivityVersionId|333333333333333333333333|Answer:|\u0000/);
  if (mode !== 'questions') { expect(text).toContain('Activity notes:'); expect(text).toContain('automatic slider-completed event'); }
});
