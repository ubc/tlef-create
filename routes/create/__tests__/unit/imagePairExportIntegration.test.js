import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const versionId = '333333333333333333333333', questionId = '444444444444444444444444';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function ownedVersion({ retry = true, repeatedImages = false } = {}) {
  const fixture = imagePairOwnedFixture({ retry, repeatedImages });
  return { id: versionId, _id: versionId, library: fixture.source.library, digest: 'a'.repeat(64), cards: [],
    slots: [{ id: 'pair-task', kind: 'description', path: ['taskDescription'], maxLength: 2000 }],
    parameters: fixture.source.parameters, metadata: fixture.source.metadata, title: fixture.source.metadata.title,
    createdAt: '2026-10-14T00:00:00Z', sourceTitle: fixture.source.metadata.title, files: fixture.files,
    assets: [...fixture.files].map(([filename, bytes]) => ({ path: filename, mime: 'image/png', bytes: bytes.length, sha256: hash(bytes) })) };
}
let version = ownedVersion();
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
const question = () => ({ _id: questionId, type: 'image-pair',
  questionText: 'Use the course source to guide the teacher-defined pairing task. 根据材料说明教师的配对任务。',
  content: { nativeActivityVersionId: versionId }, correctAnswer: 'STALE_PAIR_KEY', explanation: 'Reflect on the explicit source facts.' });
const quiz = format => ({ _id: quizId, createdBy: owner, name: 'Teacher pairing task', questions: [question()], settings: { targetFormat: format } });
const roots = [];
afterEach(async () => { version = ownedVersion(); for (const directory of roots.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });
async function temporary() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pair-export-unit-')); roots.push(directory); return directory;
}
function assertDeclaredAssets(zip) {
  let checked = 0;
  for (const entry of zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.endsWith('/library.json'))) {
    const directory = path.posix.dirname(entry.entryName), descriptor = JSON.parse(entry.getData().toString('utf8'));
    for (const dependency of [...(descriptor.preloadedDependencies || []), ...(descriptor.editorDependencies || []), ...(descriptor.dynamicDependencies || [])]) {
      expect(zip.getEntry(dependency.machineName + '-' + dependency.majorVersion + '.' + dependency.minorVersion + '/library.json')).not.toBeNull();
    }
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) {
      const filename = path.posix.normalize(directory + '/' + asset.path), file = zip.getEntry(filename);
      expect(file).not.toBeNull(); expect(file.getData().length).toBeGreaterThan(0); checked++;
      const activeCss = file.getData().toString('utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      if (filename.endsWith('.css')) for (const match of activeCss.matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g)) {
        if (/^(?:data:|https?:|#|\/\/)/i.test(match[1])) continue;
        const target = path.posix.normalize(path.posix.dirname(filename) + '/' + match[1].split(/[?#]/)[0]);
        expect(zip.getEntry(target)).not.toBeNull();
      }
    }
  }
  expect(checked).toBeGreaterThan(0); return checked;
}
test('asset closure ignores nonexecuting CSS comments but still rejects a missing active CSS image', () => {
  const files = new Map([
    ['H5P.Fixture-1.0/library.json', Buffer.from(JSON.stringify({ preloadedCss: [{ path: 'style.css' }] }))],
    ['H5P.Fixture-1.0/style.css', Buffer.from('/* url("%22comment-only.png%22") */ .active { background: url(images/real.png); }')],
    ['H5P.Fixture-1.0/images/real.png', Buffer.from('actual local resource')]
  ]);
  const entries = () => [...files].map(([entryName, bytes]) => ({ entryName, isDirectory: false, getData: () => bytes }));
  const zip = { getEntries: entries, getEntry: filename => entries().find(entry => entry.entryName === filename) || null };
  expect(assertDeclaredAssets(zip)).toBe(1);
  files.delete('H5P.Fixture-1.0/images/real.png'); expect(() => assertDeclaredAssets(zip)).toThrow();
});

test('public summary reveals pair/image/slot counts without the private pairing key, alt, settings or paths', () => {
  expect(actualStore.mediaVersionSummary(version)).toEqual({ id: versionId, title: version.title, library: version.library,
    cardCount: 0, pairCount: 2, imageCount: 4, slotCount: 1, createdAt: version.createdAt, sourceTitle: version.sourceTitle });
  const summary = JSON.stringify(actualStore.mediaVersionSummary(version));
  expect(summary).not.toMatch(/taskDescription|behaviour|l10n|cards|matchAlt|imageAlt|images\/|copyright/);
  for (const file of version.assets) expect(summary).not.toContain(file.path);
  version = ownedVersion({ repeatedImages: true });
  expect(actualStore.mediaVersionSummary(version)).toMatchObject({ cardCount: 0, pairCount: 2, imageCount: 2, slotCount: 1 });
});

test.each([true, false])('actual Standalone document/preview/ZIP preserves flat pairing files and native retry %j without invented Image child libraries', async retry => {
  version = ownedVersion({ retry });
  const before = structuredClone(version.parameters), input = quiz('standalone'), document = await buildNativeH5PDocument(input);
  expect(document.library).toBe('H5P.ImagePair 1.4');
  const expected = structuredClone(before);
  for (const card of expected.cards) for (const field of ['image', 'match']) if (card[field]) card[field].path = 'media/' + versionId + '/' + card[field].path;
  expect(document.parameters).toEqual(expected); expect(document.parameters.behaviour).toBe(retry);
  expect(JSON.stringify(document.parameters)).not.toMatch(/subContentId|H5P\.Image 1\.1|STALE_PAIR_KEY/);
  for (const field of ['license', 'licenseVersion', 'authors', 'licenseExtras', 'changes']) expect(document.metadata[field]).toEqual(version.metadata[field]);
  expect(document.packaging.mediaAssets).toHaveLength(4);
  for (const asset of document.packaging.mediaAssets) expect(asset.bytes).toEqual(version.files.get(asset.sourcePath));
  expect(document.metadata.preloadedDependencies.some(dependency => dependency.machineName === 'H5P.Image')).toBe(false);
  const html = await renderNativeH5PPreview(document, { contentId: 'pair-dependency-regression' });
  expect(html).toContain('H5P.ImagePair-1.4/h5p-image-pair.js'); expect(html).toContain('H5P.ImagePair-1.4/h5p-image-pair-card.js');
  expect(html).not.toContain('H5P.Image-1.1/image.js');
  const filename = path.join(await temporary(), 'pair.h5p'); await createH5PPackage(input, filename, { document });
  const zip = new AdmZip(await fs.readFile(filename)), manifest = JSON.parse(zip.readAsText('h5p.json'));
  expect(manifest.mainLibrary).toBe('H5P.ImagePair');
  expect(manifest.preloadedDependencies.filter(dependency => dependency.machineName === 'H5P.ImagePair'))
    .toEqual([{ machineName: 'H5P.ImagePair', majorVersion: '1', minorVersion: '4' }]);
  expect(JSON.parse(zip.readAsText('H5P.ImagePair-1.4/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 4, patchVersion: 0 });
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(expected);
  const paths = new Set(document.packaging.mediaAssets.map(asset => 'content/' + asset.path));
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort())
    .toEqual(['content/content.json', ...paths].sort());
  for (const asset of document.packaging.mediaAssets) expect(hash(zip.readFile('content/' + asset.path))).toBe(hash(version.files.get(asset.sourcePath)));
  expect(assertDeclaredAssets(zip)).toBeGreaterThan(10);
  expect(version.parameters).toEqual(before); expect(input.questions[0].content).toEqual({ nativeActivityVersionId: versionId });
});

test('repeated-image template exports two files and retains omitted native match/matchAlt fields', async () => {
  version = ownedVersion({ repeatedImages: true });
  const input = quiz('standalone'), document = await buildNativeH5PDocument(input);
  expect(document.packaging.mediaAssets).toHaveLength(2);
  for (const card of document.parameters.cards) { expect(card).not.toHaveProperty('match'); expect(card).not.toHaveProperty('matchAlt'); }
  const filename = path.join(await temporary(), 'repeated.h5p'); await createH5PPackage(input, filename, { document });
  const zip = new AdmZip(await fs.readFile(filename));
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/') && !entry.entryName.endsWith('.json'))).toHaveLength(2);
  assertDeclaredAssets(zip);
});
test.each(['column', 'interactive-book', 'question-set'])('Pair explicitly refuses %s before creating an implicit unsupported wrapper', async format => {
  await expect(buildNativeH5PDocument(quiz(format))).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER', status: 400 });
});
test('Standalone Pair refuses two questions instead of silently exporting one or inventing a container', async () => {
  const input = quiz('standalone'); input.questions.push({ ...question(), _id: '555555555555555555555555' });
  await expect(buildNativeH5PDocument(input)).rejects.toMatchObject({ code: 'INVALID_STANDALONE_H5P_SOURCE' });
});

test.each(['questions', 'answers', 'combined'])('Markdown and actual bilingual %s PDF retain runtime scoring/conditional Retry notes without fake visual answer keys', async mode => {
  const markdown = renderMarkdownQuestion(question(), 0, mode);
  expect(markdown).toContain('Image Pair'); expect(markdown).toContain('guide the teacher');
  expect(markdown).toContain('根据材料说明教师的配对任务。');
  expect(markdown).not.toMatch(/STALE_PAIR_KEY|nativeActivityVersionId|333333333333333333333333|### Answer\n|images\/pair|Teacher left|Teacher right/);
  if (mode === 'questions') { expect(markdown).toContain('use Check'); expect(markdown).not.toContain('scores submitted matches'); }
  else { expect(markdown).toContain('### Activity Notes'); expect(markdown).toContain('scores submitted matches');
    expect(markdown).toContain('when the teacher enabled retry'); expect(markdown).not.toContain('ungraded'); }
  const filename = path.join(await temporary(), 'pair.pdf'); await createPDFExport(quiz('standalone'), filename, mode);
  const pdf = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
  let text = '';
  try { for (let index = 1; index <= pdf.numPages; index++) text += (await (await pdf.getPage(index)).getTextContent()).items.map(item => item.str).join(' '); }
  finally { await pdf.destroy(); }
  expect(text).toContain('guide the teacher'); expect(text).toContain('根据材料说明教师的配对任务。');
  expect(text).not.toMatch(/STALE_PAIR_KEY|nativeActivityVersionId|333333333333333333333333|Answer:|\u0000|Teacher left|Teacher right/);
  if (mode !== 'questions') { expect(text).toContain('Activity notes:'); expect(text).toContain('scores submitted matches');
    expect(text).toContain('when the teacher enabled retry'); expect(text).not.toContain('ungraded'); }
});
