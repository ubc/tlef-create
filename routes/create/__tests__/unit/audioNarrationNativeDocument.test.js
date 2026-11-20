import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { normalizeAudioNarrationText, AUDIO_NARRATION_CONTRACT_VERSION } from '../../services/audioNarrationContracts.js';
import { createAudioNarrationRevisionSourceResolver } from '../../services/authoring/audioNarrationRevisionSource.js';
import { AUDIO_AI_VOICE_DISCLOSURE, inspectSynthesizedWav } from '../../services/audioSynthesisService.js';
import { saveNativeH5PDocument } from '../../services/h5pEditorService.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';

const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server'), AdmZip = require('adm-zip');
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const AjaxEndpoint = require('@lumieducation/h5p-server/build/src/H5PAjaxEndpoint.js').default;
const { ContentFileScanner } = require('@lumieducation/h5p-server/build/src/ContentFileScanner.js');
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const owner = 'abcdef123456789012345678', scopeId = '1234567890abcdef12345678', receiptId = '1'.repeat(32);
const sha = value => createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));

// A non-silent synthetic PCM tone, not a provider result or a speech/alignment
// test. The owned-asset facade below is only a deterministic SDK test fixture.
function syntheticPcmWav() {
  const frames = 9600, bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(frames * 2, 40);
  for (let frame = 0; frame < frames; frame++) bytes.writeInt16LE(Math.round(Math.sin(frame * Math.PI / 24) * 2000), 44 + frame * 2);
  return bytes;
}
function fixture(scopeKind = 'quiz') {
  const bytes = syntheticPcmWav(), narrationText = normalizeAudioNarrationText('Synthetic course: Glideleaf uses Glidelux as energy input. 中文 café.'),
    scriptSHA256 = sha(narrationText), audioSHA256 = sha(bytes);
  const scope = { owner, scopeKind, scopeId }, privatePath = '/synthetic-private-store/never-persist-this.wav';
  const asset = { id: '2'.repeat(32), mime: 'audio/wav', sha256: audioSHA256, bytes: bytes.length, privatePath,
    metadata: { scriptSHA256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } };
  const readAudio = jest.fn(async request => {
    if (Object.keys(scope).some(key => request[key] !== scope[key]) || request.receiptId !== receiptId || request.scriptSHA256 !== scriptSHA256) {
      throw Object.assign(new Error('Synthetic asset is outside the requested owned scope.'), { code: 'SYNTHETIC_AUDIO_OWNERSHIP' });
    }
    return { receiptId, asset: structuredClone(asset), bytes: Buffer.from(bytes), privatePath };
  });
  const service = createAudioNarrationDocumentService({ readAudio });
  return { bytes, narrationText, scriptSHA256, audioSHA256, privatePath, scope, asset, readAudio, service,
    input: { ...scope, content: { narrationText, audioSynthesisReceiptId: receiptId }, title: 'Synthetic Audio lesson 中文' } };
}
async function streamBytes(stream) {
  const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks);
}
async function exportedBytes(editor, contentId, actor) {
  const chunks = [], stream = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
  const done = finished(stream); await editor.exportContent(contentId, stream, actor); await done; return Buffer.concat(chunks);
}
async function filesUnder(directory, prefix = '') {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...await filesUnder(path.join(directory, entry.name), relative));
    else if (entry.isFile()) result.push(relative);
    else throw new Error('Unexpected nonregular vendored library fixture.');
  }
  return result.sort();
}
async function dependencyClosure() {
  const found = new Map();
  async function visit(dependency) {
    const name = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (found.has(name)) return;
    const descriptor = JSON.parse(await fs.readFile(path.join(libraries, name, 'library.json'), 'utf8'));
    found.set(name, descriptor);
    for (const child of [...descriptor.preloadedDependencies || [], ...descriptor.editorDependencies || []]) await visit(child);
  }
  await visit({ machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 });
  return found;
}
function config() {
  const value = new H5P.H5PConfig(); value.sendUsageStatistics = false;
  // Match the application's pinned real core API. Content/library extension
  // whitelists remain the untouched SDK defaults.
  value.coreApiVersion = { ...H5P_CORE_API }; return value;
}
function createLocalEditor(directory) {
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content'));
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config(),
    new H5P.fsImplementations.FileLibraryStorage(libraries), storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temporary')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true,
      checkForGeneralAction: async () => false } });
  return { editor, storage };
}

describe('owned Audio document reference and materialization boundaries', () => {
  test('reference checkpoint is portable JSON containing neither Buffer nor private storage path', async () => {
    const f = fixture(), document = await f.service.buildReferenceDocument(f.input), json = JSON.stringify(document);
    expect(JSON.parse(json)).toEqual(document); expect(json).not.toContain('"type":"Buffer"'); expect(json).not.toContain(f.privatePath);
    expect(document.packaging).not.toHaveProperty('mediaAssets'); expect(document.packaging.generatedAudio).toEqual({
      version: 'owned-generated-audio-v1', scopeKind: 'quiz', scopeId, receiptId,
      scriptSHA256: f.scriptSHA256, audioSHA256: f.audioSHA256, audioBytes: f.bytes.length });
    expect(document.parameters).toMatchObject({ playerMode: 'full', controls: true, autoplay: false, fitToWrapper: true,
      files: [{ path: `audio/generated-${receiptId}-${f.audioSHA256}.wav`, mime: 'audio/wav' }] });
    expect(f.readAudio).toHaveBeenCalledWith({ ...f.scope, receiptId, scriptSHA256: f.scriptSHA256, signal: undefined });
  });
  test('materialization resolves the owned receipt again and copies verified WAV bytes without mutating the JSON checkpoint', async () => {
    const f = fixture(), reference = await f.service.buildReferenceDocument(f.input), before = JSON.stringify(reference);
    const materialized = await f.service.materializeDocument(JSON.parse(before), f.scope);
    expect(f.readAudio).toHaveBeenCalledTimes(2); expect(JSON.stringify(reference)).toBe(before);
    expect(materialized.packaging.mediaAssets).toHaveLength(1);
    const asset = materialized.packaging.mediaAssets[0]; expect(Buffer.isBuffer(asset.bytes)).toBe(true);
    expect(asset.bytes).not.toBe(f.bytes); expect(sha(asset.bytes)).toBe(f.audioSHA256);
    expect(asset).toMatchObject({ path: reference.parameters.files[0].path, sha256: f.audioSHA256, mime: 'audio/wav' });
    expect(JSON.stringify({ ...materialized, packaging: undefined })).not.toContain(f.privatePath);
  });
  test.each(['foreign owner', 'foreign scope', 'different activity'])('materialization refuses %s without accepting another owned receipt', async mode => {
    const f = fixture(), document = await f.service.buildReferenceDocument(f.input);
    const other = { ...f.scope, ...(mode === 'foreign owner' ? { owner: 'b'.repeat(24) }
      : mode === 'foreign scope' ? { scopeKind: 'authoring-session' } : { scopeId: 'c'.repeat(24) }) };
    await expect(f.service.materializeDocument(document, other)).rejects.toBeDefined();
    expect(f.readAudio).toHaveBeenCalledTimes(mode === 'foreign owner' ? 2 : 1);
  });
  test.each(['autoplay', 'controls', 'file', 'metadata', 'reference hash', 'extra packaging'])('changed %s cannot be materialized as a trusted checkpoint', async change => {
    const f = fixture(), document = clone(await f.service.buildReferenceDocument(f.input));
    if (change === 'autoplay') document.parameters.autoplay = true;
    if (change === 'controls') document.parameters.controls = false;
    if (change === 'file') document.parameters.files[0].path = 'https://synthetic.invalid/audio.wav';
    if (change === 'metadata') document.metadata.license = 'CC BY';
    if (change === 'reference hash') document.packaging.generatedAudio.audioSHA256 = 'e'.repeat(64);
    if (change === 'extra packaging') document.packaging.privatePath = f.privatePath;
    await expect(f.service.materializeDocument(document, f.scope)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_DOCUMENT' });
    expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
  test('missing or changed returned bytes cannot be silently replaced by a new synthesis request', async () => {
    const f = fixture(), document = await f.service.buildReferenceDocument(f.input), changed = Buffer.from(f.bytes); changed.writeInt16LE(555, 46);
    f.readAudio.mockResolvedValue({ receiptId, asset: f.asset, bytes: changed });
    await expect(f.service.materializeDocument(document, f.scope)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_DOCUMENT' });
    f.readAudio.mockRejectedValue(Object.assign(new Error('Synthetic missing owned asset.'), { code: 'SYNTHETIC_AUDIO_MISSING' }));
    await expect(f.service.materializeDocument(document, f.scope)).rejects.toMatchObject({ code: 'SYNTHETIC_AUDIO_MISSING' });
    expect(f.readAudio).toHaveBeenCalledTimes(3);
  });
});

describe('actual offline Lumi SDK native Audio save, reopen and package export', () => {
  test.each(['quiz', 'authoring-session'])('%s: synthetic PCM16 bytes survive actual native save, ordinary resave, reopened player files and strict exported package', async scopeKind => {
    const f = fixture(scopeKind), temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'create-audio-native-document-test-')));
    const actor = { id: 'synthetic-audio-document-owner', name: 'Synthetic Audio author', type: 'local' };
    try {
      const { editor, storage } = createLocalEditor(temp), reference = await f.service.buildReferenceDocument(f.input);
      const checkpoint = JSON.parse(JSON.stringify(reference)), materialized = await f.service.materializeDocument(checkpoint, f.scope);
      const inspected = inspectSynthesizedWav(f.bytes);
      expect(inspected).toMatchObject({ codec: 'PCM', sampleRate: 24000, channels: 1, bitsPerSample: 16, durationSeconds: 0.4 });
      const saved = await saveNativeH5PDocument(editor, materialized, actor);
      const reopened = await editor.getContent(saved.id, actor), parameters = clone(reopened.params.params);
      expect(reopened.library).toBe('H5P.Audio 1.5'); expect(reopened.h5p.mainLibrary).toBe('H5P.Audio');
      expect(parameters).toMatchObject({ playerMode: 'full', controls: true, autoplay: false, fitToWrapper: true });
      expect(parameters.files).toHaveLength(1); expect(parameters.files[0].mime).toBe('audio/wav');
      const audioPath = parameters.files[0].path;
      expect(audioPath).not.toContain('#tmp'); expect(audioPath).not.toContain(f.privatePath); expect(audioPath).toMatch(/\.wav$/u);
      const permanentBytes = await streamBytes(await storage.getFileStream(saved.id, audioPath, actor));
      expect(sha(permanentBytes)).toBe(f.audioSHA256); expect(permanentBytes.equals(f.bytes)).toBe(true);
      expect(await editor.contentManager.listContentFiles(saved.id, actor)).toContain(audioPath);
      const scanned = await new ContentFileScanner(editor.libraryManager).scanForFiles(parameters,
        { machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 });
      expect(scanned.map(file => file.filePath)).toEqual([audioPath]);
      const served = await new AjaxEndpoint(editor).getContentFile(saved.id, audioPath, actor, () => undefined);
      const servedBytes = await streamBytes(served.stream);
      // The installed SDK MIME lookup uses this valid WAV alias; the saved
      // H5P audio file's own MIME remains audio/wav above.
      expect(served.mimetype).toBe('audio/wave'); expect(sha(servedBytes)).toBe(f.audioSHA256);

      // Use the same SDK method as a normal official-form Save, with the ID
      // retained. The original reference checkpoint is not substituted here.
      const resaved = await editor.saveOrUpdateContentReturnMetaData(saved.id, parameters, clone(reopened.params.metadata), reopened.library, actor);
      expect(resaved.id).toBe(saved.id);
      const afterSave = await editor.getContent(saved.id, actor);
      expect(clone(afterSave.params.params)).toEqual(parameters);
      expect(sha(await streamBytes(await storage.getFileStream(saved.id, audioPath, actor)))).toBe(f.audioSHA256);
      expect(afterSave.h5p.title).toBe(f.input.title);

      if (scopeKind === 'authoring-session') {
        const versionId = 'a'.repeat(24), generationReceiptId = '3'.repeat(32), session = { _id: scopeId, owner, currentVersionId: versionId };
        // AuthoringVersion persists SDK numeric IDs through its String field.
        const storedContentId = String(saved.id);
        const version = { _id: versionId, owner, sessionId: scopeId, contentId: storedContentId, library: 'H5P.Audio 1.5',
          nativeSourceContract: { library: 'H5P.Audio 1.5', audioNarration: { version: 'native-reviewed-audio-v1',
            generationReceiptId, audioSynthesisReceiptId: receiptId, scriptSHA256: f.scriptSHA256, narrationContractVersion: AUDIO_NARRATION_CONTRACT_VERSION } } };
        const resolve = createAudioNarrationRevisionSourceResolver({ findVersion: async query => {
          expect(query).toEqual({ _id: versionId, owner, sessionId: scopeId }); return version;
        }, isCurrent: async query => { expect(query).toEqual({ _id: scopeId, owner, currentVersionId: versionId }); return true; },
        readNarration: async request => {
          expect(request).toMatchObject({ owner, scopeKind, scopeId, receiptId: generationReceiptId });
          return { receiptId: generationReceiptId, scriptSHA256: f.scriptSHA256,
            questionData: { questionText: 'Synthetic listening task', content: f.input.content, correctAnswer: null, explanation: 'Synthetic notes' } };
        }, readAudio: f.readAudio,
        readNativeContent: async (contentId, userId) => { expect(userId).toBe(owner); return editor.getContent(contentId, actor); },
        readContentFile: async request => {
          expect(request).toMatchObject({ contentId: storedContentId, filename: audioPath, owner });
          return editor.contentManager.getContentFileStream(request.contentId, request.filename, actor);
        } });
        const source = await resolve({ session, expectedContentId: storedContentId });
        expect(source.scriptSHA256).toBe(f.scriptSHA256); expect(source.audioSHA256).toBe(f.audioSHA256);
        expect(source.questionData.content.narrationText).toBe(f.narrationText); expect(source.fingerprint).toMatch(/^[a-f0-9]{64}$/u);
        expect(JSON.stringify(source)).not.toContain('"type":"Buffer"');
      }

      const packageBytes = await exportedBytes(editor, saved.id, actor), zip = new AdmZip(packageBytes);
      const packageParameters = JSON.parse(zip.readAsText('content/content.json')), packageMetadata = JSON.parse(zip.readAsText('h5p.json'));
      expect(packageParameters).toEqual(parameters); expect(packageMetadata).toMatchObject({ title: f.input.title, mainLibrary: 'H5P.Audio' });
      expect(packageMetadata.preloadedDependencies).toEqual(expect.arrayContaining([{ machineName: 'H5P.Audio', majorVersion: 1, minorVersion: 5 }]));
      expect(sha(zip.readFile('content/' + audioPath))).toBe(f.audioSHA256);
      expect(zip.readFile('content/' + audioPath).equals(f.bytes)).toBe(true);
      const closure = await dependencyClosure();
      expect([...closure.keys()].sort()).toEqual(['FontAwesome-4.5', 'H5P.Audio-1.5', 'H5PEditor.ShowWhen-1.0']);
      for (const [name, descriptor] of closure) {
        const root = path.join(libraries, name), filenames = await filesUnder(root);
        for (const declared of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []]) {
          expect(filenames).toContain(declared.path); expect(zip.getEntry(name + '/' + declared.path)).not.toBeNull();
        }
        for (const filename of filenames) {
          const entry = zip.readFile(name + '/' + filename);
          expect(entry).not.toBeNull(); expect(sha(entry)).toBe(sha(await fs.readFile(path.join(root, filename))));
        }
      }
      expect(zip.getEntry('FontAwesome-4.5/fontawesome-webfont.woff2')).not.toBeNull();
      const extracted = path.join(temp, 'export-validation'); await fs.mkdir(extracted); zip.extractAllTo(extracted, false);
      expect(await new PackageValidator(config(), { libraryExists: async () => false }).validateExtractedPackage(extracted, true, true, false)).toBe(true);
      expect(f.readAudio).toHaveBeenCalledTimes(scopeKind === 'authoring-session' ? 4 : 2); expect(JSON.stringify(checkpoint)).toBe(JSON.stringify(reference));
      expect(await fs.readdir(path.join(temp, 'temporary'))).toEqual([]);
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
    await expect(fs.stat(temp)).rejects.toMatchObject({ code: 'ENOENT' });
  }, 30000);
});
