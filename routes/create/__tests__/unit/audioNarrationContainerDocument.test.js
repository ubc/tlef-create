import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { describe, expect, test } from '@jest/globals';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';
import { readStudioLibraries, libraryProblems } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { saveNativeH5PDocument } from '../../services/h5pEditorService.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';

const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server'), AdmZip = require('adm-zip');
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const { ContentFileScanner } = require('@lumieducation/h5p-server/build/src/ContentFileScanner.js');
const libraryRoot = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const libraries = readStudioLibraries(), clone = value => JSON.parse(JSON.stringify(value));
const sha = value => createHash('sha256').update(value).digest('hex');
const owner = 'abcdef123456789012345678', scopeId = '1234567890abcdef12345678', receiptId = '1'.repeat(32);
const cases = [
  { library: 'H5P.Column 1.18', kind: 'column' },
  { library: 'H5P.Column 1.20', kind: 'column' },
  { library: 'H5P.InteractiveBook 1.11', kind: 'book', column: 'H5P.Column 1.18' },
  { library: 'H5P.InteractiveBook 1.13', kind: 'book', column: 'H5P.Column 1.20',
    missingRuntimeAssets: ['H5P.InteractiveBook-1.13/dist/h5p-interactive-book.js',
      'H5P.InteractiveBook-1.13/dist/h5p-interactive-book.css'] },
  { library: 'H5P.CoursePresentation 1.26', kind: 'presentation', rawExportContainsDevelopmentFiles: true },
  { library: 'H5P.CoursePresentation 1.27', kind: 'presentation', rawExportContainsDevelopmentFiles: true }
];
const actor = { id: 'synthetic-audio-container-owner', name: 'Synthetic Audio author', type: 'local' };

// Synthetic non-silent PCM16 tone: not provider speech, an alignment check or
// evidence that any browser played a sound. The reader is an owned test facade.
function fixture() {
  const frames = 4800, bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(frames * 2, 40);
  for (let index = 0; index < frames; index++) bytes.writeInt16LE(Math.round(Math.sin(index * Math.PI / 24) * 2000), 44 + index * 2);
  const narrationText = normalizeAudioNarrationText('Synthetic source recap. 中文 café.'), scriptSHA256 = sha(narrationText);
  const scope = { owner, scopeKind: 'quiz', scopeId }, asset = { sha256: sha(bytes), bytes: bytes.length, mime: 'audio/wav',
    metadata: { scriptSHA256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } };
  let reads = 0;
  const documents = createAudioNarrationDocumentService({ readAudio: async query => {
    expect(query).toEqual({ ...scope, receiptId, scriptSHA256, signal: undefined }); reads++;
    return { receiptId, bytes: Buffer.from(bytes), asset: structuredClone(asset) };
  } });
  return { bytes, asset, scope, documents, reads: () => reads,
    input: { ...scope, title: 'Synthetic Audio', content: { narrationText, audioSynthesisReceiptId: receiptId } } };
}
function columnParams(child) { return { content: [{ content: child, useSeparator: 'disabled' }] }; }
function runnable(library, params) { return { library, params, subContentId: randomUUID(), metadata: { title: 'Synthetic Audio page', license: 'U' } }; }
function wrap(entry, audio) {
  const child = runnable(audio.library, clone(audio.parameters));
  if (entry.kind === 'column') return columnParams(child);
  if (entry.kind === 'book') return { showCoverPage: false, chapters: [runnable(entry.column, columnParams(child))] };
  return { presentation: { slides: [{ elements: [{ x: 5, y: 5, width: 90, height: 20, action: child,
    title: 'Synthetic listening resource', backgroundOpacity: 0, displayAsButton: false, invisible: false }],
    keywords: [{ main: 'Synthetic Audio', subs: [] }] }], keywordListEnabled: true },
  override: { activeSurface: false, hideSummarySlide: true, showSolutionButton: 'off', retryButton: 'off', enablePrintButton: false } };
}
function findAudio(value, found = []) {
  if (value && typeof value === 'object') {
    if (value.library === 'H5P.Audio 1.5') found.push(value);
    for (const child of Object.values(value)) findAudio(child, found);
  }
  return found;
}
function configuration() {
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false; config.coreApiVersion = { ...H5P_CORE_API };
  return config;
}
function localEditor(directory) {
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content'));
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, configuration(),
    new H5P.fsImplementations.FileLibraryStorage(libraryRoot), storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temporary')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true,
      checkForGeneralAction: async () => false } });
  return { editor, storage };
}
async function streamBytes(stream) {
  const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks);
}
async function exportBytes(editor, id) {
  const chunks = [], output = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
  const done = finished(output); await editor.exportContent(id, output, actor); await done; return Buffer.concat(chunks);
}
function definition(library) {
  const entry = libraries.get(library); return { machineName: entry.descriptor.machineName,
    majorVersion: entry.descriptor.majorVersion, minorVersion: entry.descriptor.minorVersion };
}
async function assertDeclaredDependencyAssets(zip, metadata, knownMissingAssets = []) {
  const seen = new Set();
  async function visit(dependency) {
    const name = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (seen.has(name)) return; seen.add(name);
    const descriptor = JSON.parse(await fs.readFile(path.join(libraryRoot, name, 'library.json'), 'utf8'));
    expect(JSON.parse(zip.readAsText(`${name}/library.json`))).toEqual(descriptor);
    for (const file of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []]) {
      const filename = `${name}/${file.path}`;
      if (knownMissingAssets.includes(filename)) {
        expect(zip.getEntry(filename)).toBeNull();
        await expect(fs.stat(path.join(libraryRoot, filename))).rejects.toMatchObject({ code: 'ENOENT' });
        continue;
      }
      const bytes = zip.readFile(`${name}/${file.path}`); expect(bytes).not.toBeNull();
      expect(sha(bytes)).toBe(sha(await fs.readFile(path.join(libraryRoot, name, file.path))));
    }
    for (const child of [...descriptor.preloadedDependencies || [], ...descriptor.editorDependencies || []]) await visit(child);
  }
  for (const dependency of metadata.preloadedDependencies || []) await visit(dependency);
  expect(seen).toContain('H5P.Audio-1.5'); expect(seen).toContain('FontAwesome-4.5'); expect(seen).toContain('H5PEditor.ShowWhen-1.0');
}

describe('installed Audio 1.5.28 exact container semantics', () => {
  test('the audited child is stock Audio 1.5.28 with no microphone or score API', async () => {
    expect(libraries.get('H5P.Audio 1.5').descriptor).toMatchObject({ majorVersion: 1, minorVersion: 5, patchVersion: 28, embedTypes: ['iframe'] });
    const runtime = await fs.readFile(path.join(libraryRoot, 'H5P.Audio-1.5/scripts/audio.js'), 'utf8');
    expect(runtime).not.toMatch(/getUserMedia|mediaDevices|SpeechRecognition|getMaxScore|getScore/);
    // This assertion is an explicit source property, not browser execution.
  });
  test.each(['H5P.QuestionSet 1.20', 'H5P.QuestionSet 1.21'])('%s rejects an Audio child rather than manufacturing a scored question', library => {
    const field = libraries.get(library).semantics.find(item => item.name === 'questions').field;
    expect(field.options).not.toContain('H5P.Audio 1.5');
    expect(() => normalizeStudioParameters(library, { introPage: { showIntroPage: false },
      questions: [runnable('H5P.Audio 1.5', {})] }, libraries)).toThrow('allowed nested library');
  });
  test.each(cases.filter(item => item.kind === 'book'))('$library requires its exact Column chapter; direct Audio chapters are excluded', entry => {
    const field = libraries.get(entry.library).semantics.find(item => item.name === 'chapters').field.fields.find(item => item.name === 'chapter');
    expect(field.options).toEqual([entry.column]);
    expect(() => normalizeStudioParameters(entry.library, { showCoverPage: false,
      chapters: [runnable('H5P.Audio 1.5', {})] }, libraries)).toThrow('allowed nested library');
  });
});

describe('actual offline SDK Audio container byte roundtrip and explicit export/runtime limits', () => {
  test.each(cases)('$library preserves its owned WAV; runtime and raw-export eligibility are checked separately', async entry => {
    const f = fixture(), temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'create-audio-container-document-')));
    try {
      const reference = await f.documents.buildReferenceDocument(f.input), checkpoint = JSON.stringify(reference);
      const audio = await f.documents.materializeDocument(JSON.parse(checkpoint), f.scope);
      const trusted = new Map(audio.parameters.files.map(file => [file.path, file]));
      const parameters = normalizeStudioParameters(entry.library, wrap(entry, audio), libraries, trusted);
      const document = { library: entry.library, parameters, metadata: { title: `Synthetic ${entry.library}`, language: 'en',
        mainLibrary: definition(entry.library).machineName, embedTypes: ['iframe'], license: 'U',
        preloadedDependencies: [definition(entry.library)] }, packaging: { mediaAssets: audio.packaging.mediaAssets } };
      const { editor, storage } = localEditor(temp), saved = await saveNativeH5PDocument(editor, document, actor);
      const reopened = await editor.getContent(saved.id, actor), actual = clone(reopened.params.params), children = findAudio(actual);
      expect(reopened.library).toBe(entry.library); expect(children).toHaveLength(1);
      expect(children[0].params).toMatchObject({ playerMode: 'full', controls: true, autoplay: false, fitToWrapper: true });
      expect(children[0].params.files).toHaveLength(1); expect(children[0].params.files[0].mime).toBe('audio/wav');
      const filename = children[0].params.files[0].path;
      expect(filename).toMatch(/\.wav$/u); expect(filename).not.toContain('#tmp');
      expect((await streamBytes(await storage.getFileStream(saved.id, filename, actor))).equals(f.bytes)).toBe(true);
      const files = await new ContentFileScanner(editor.libraryManager).scanForFiles(actual, definition(entry.library));
      expect(files.map(file => file.filePath)).toEqual([filename]);
      const resaved = await editor.saveOrUpdateContentReturnMetaData(saved.id, actual, clone(reopened.params.metadata), entry.library, actor);
      expect(resaved.id).toBe(saved.id);
      const afterSave = await editor.getContent(saved.id, actor);
      expect(clone(afterSave.params.params)).toEqual(actual);
      expect(sha(await streamBytes(await storage.getFileStream(saved.id, filename, actor)))).toBe(f.asset.sha256);
      const zip = new AdmZip(await exportBytes(editor, saved.id)), exported = JSON.parse(zip.readAsText('content/content.json')),
        metadata = JSON.parse(zip.readAsText('h5p.json'));
      expect(exported).toEqual(actual); expect(zip.readFile(`content/${filename}`).equals(f.bytes)).toBe(true);
      expect(metadata.preloadedDependencies).toEqual(expect.arrayContaining([definition(entry.library), definition('H5P.Audio 1.5')]));
      if (entry.column) expect(metadata.preloadedDependencies).toEqual(expect.arrayContaining([definition(entry.column)]));
      await assertDeclaredDependencyAssets(zip, metadata, entry.missingRuntimeAssets);
      if (entry.missingRuntimeAssets) {
        // A descriptor allowlist does not make this incomplete installed minor
        // healthy. Keep this negative explicit; never claim browser acceptance.
        expect(libraryProblems(entry.library, libraries)).toEqual([
          'Missing runtime asset in H5P.InteractiveBook 1.13: dist/h5p-interactive-book.js',
          'Missing runtime asset in H5P.InteractiveBook 1.13: dist/h5p-interactive-book.css']);
      } else expect(libraryProblems(entry.library, libraries)).toEqual([]);
      const extracted = path.join(temp, 'validation'); await fs.mkdir(extracted); zip.extractAllTo(extracted, false);
      const validate = () => new PackageValidator(configuration(), { libraryExists: async () => false })
        .validateExtractedPackage(extracted, true, true, false);
      if (entry.missingRuntimeAssets) {
        await expect(validate()).rejects.toThrow('library-file-missing');
      } else if (entry.rawExportContainsDevelopmentFiles) {
        // Stock SDK exports every vendored file, including upstream development
        // files. No whitelist is relaxed or archive silently cleaned here.
        expect(zip.getEntries().some(item => /(?:crowdin\.yml|\.scss)$/u.test(item.entryName))).toBe(true);
        await expect(validate()).rejects.toThrow('not-in-whitelist');
      } else expect(await validate()).toBe(true);
      expect(f.reads()).toBe(2); expect(JSON.stringify(reference)).toBe(checkpoint);
      expect(await fs.readdir(path.join(temp, 'temporary'))).toEqual([]);
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
    await expect(fs.stat(temp)).rejects.toMatchObject({ code: 'ENOENT' });
  }, 30000);
});
