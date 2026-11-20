import { afterAll, beforeAll, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import H5P from '@lumieducation/h5p-server';
import { createLumiContentFileRouter } from '../../services/h5pLumiContentFileRouter.js';
import { buildIFrameTextAsset, buildIFrameTextDocument } from '../../services/iframeTextDocumentService.js';
import { sendOwnedMediaResponse } from '../../utils/ownedMediaResponse.js';
import { sendVerifiedIFrameTextResponse } from '../../services/iframeTextPreviewResponse.js';

const owner = { id: 'iframe-framing-owner', name: 'Synthetic teacher', type: 'local' };
const body = 'Read every line.\n中文 café 🧠; 2 < 3; <script>inert</script>.\nFINAL LINE';
const asset = buildIFrameTextAsset({ readingText: body }), document = buildIFrameTextDocument({ content: { readingText: body } });
const binary = (res, done) => { const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => done(null, Buffer.concat(chunks))); };
let directory, storage, editor, app, nextId = 17;
const permission = jest.fn(async user => user?.id === owner.id);
function shell(library, parameters) {
  return { ...document.metadata, mainLibrary: library.split(' ')[0],
    preloadedDependencies: [{ machineName: library.split(' ')[0], majorVersion: Number(library.split(' ')[1].split('.')[0]),
      minorVersion: Number(library.split(' ')[1].split('.')[1]) }], parameters };
}
function parameters(kind) {
  const node = { library: document.library, params: structuredClone(document.parameters), subContentId: 'reading-child', metadata: { title: 'Saved reading' } };
  if (kind === 'H5P.IFrameEmbed 1.0') return node.params;
  const column = { content: [{ content: node, useSeparator: 'auto' }] };
  return kind === 'H5P.Column 1.18' ? column : { chapters: [{ library: 'H5P.Column 1.18', params: column, subContentId: 'reading-chapter', metadata: { title: 'Chapter' } }] };
}
async function saved(library = document.library, params = parameters(library), bytes = asset.bytes) {
  const id = String(nextId++), metadata = shell(library, params); delete metadata.parameters;
  await storage.addContent(metadata, params, owner, id);
  await storage.addFile(id, asset.path, Readable.from([bytes]), owner);
  return `/runtime/content/${id}/${asset.path}`;
}
const get = url => request(app).get(url).set('x-fixture-user', owner.id).buffer(true).parse(binary);
beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'iframe-framing-'));
  storage = new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content'));
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false; config.contentFilesUrl = '/content'; config.temporaryFilesUrl = '/temporary';
  editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config, {}, storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temporary')), undefined, undefined,
    { permissionSystem: { checkForContent: permission, checkForTemporaryFile: async user => user?.id === owner.id, checkForGeneralAction: async () => false } });
  app = express(); app.use(helmet()); app.use((req, res, next) => {
    if (!req.headers['x-fixture-user']) return res.status(401).end();
    req.user = req.headers['x-fixture-user'] === owner.id ? owner : { ...owner, id: 'foreign' }; next();
  });
  app.use('/runtime', createLumiContentFileRouter(editor, { handleErrors: false }));
  app.get('/ordinary-media', (req, res) => sendOwnedMediaResponse(req, res, { bytes: Buffer.from('ordinary'), mime: 'video/mp4' }));
  app.get('/invalid-reading', (req, res, next) => { try { sendVerifiedIFrameTextResponse(req, res, { bytes: Buffer.from('No BOM'), mime: asset.mime, sha256: asset.sha256 }); } catch (error) { next(error); } });
  app.use((error, _req, res, _next) => res.status(error.httpStatusCode || error.status || 500).json({ code: 'UNAVAILABLE' }));
});
afterAll(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });

test.each(['H5P.IFrameEmbed 1.0', 'H5P.Column 1.18', 'H5P.InteractiveBook 1.11'])('real SDK %s stored reading removes only conflicting XFO after exact file verification', async library => {
  const url = await saved(library), response = await get(url).set('Origin', 'null');
  expect(response.status).toBe(200); expect(response.body).toEqual(asset.bytes);
  expect(response.headers['x-frame-options']).toBeUndefined();
  expect(response.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['content-type']).toBe(asset.mime); expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers['cross-origin-resource-policy']).toBe('same-origin');
});

test('verified Studio HEAD, Range and byte validators use the same complete verified buffer', async () => {
  const url = await saved(), full = await get(url);
  const head = await request(app).head(url).set('x-fixture-user', owner.id).set('Range', 'bytes=999999-');
  expect(head.status).toBe(200); expect(head.headers['content-length']).toBe(String(asset.bytes.length)); expect(head.text).toBeUndefined();
  const range = await get(url).set('Range', 'bytes=0-8');
  expect(range.status).toBe(206); expect(range.body).toEqual(asset.bytes.subarray(0, 9));
  expect(range.headers['content-range']).toBe(`bytes 0-8/${asset.bytes.length}`);
  for (const response of [head, range]) { expect(response.headers['x-frame-options']).toBeUndefined(); expect(response.headers['content-security-policy']).toBe("sandbox; default-src 'none'"); }
  const unchanged = await request(app).get(url).set('x-fixture-user', owner.id).set('If-None-Match', full.headers.etag);
  expect(unchanged.status).toBe(304); expect(unchanged.headers['x-frame-options']).toBeUndefined();
});

test('official SDK permission denial precedes saved-root inspection and preserves inherited XFO', async () => {
  const url = await saved(), read = jest.spyOn(editor, 'getContent');
  try {
    const anonymous = await request(app).get(url), foreign = await request(app).get(url).set('x-fixture-user', 'foreign');
    expect(anonymous.status).toBe(401); expect(foreign.status).toBe(403); expect(read).not.toHaveBeenCalled();
    for (const response of [anonymous, foreign]) expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  } finally { read.mockRestore(); }
});

test.each(['changed-file', 'missing-BOM', 'oversized-file'])('%s cannot gain a framing exception from a canonical-looking filename', async mode => {
  const bytes = mode === 'changed-file' ? Buffer.from('\ufeffChanged reading') : mode === 'missing-BOM' ? Buffer.from(body) : Buffer.alloc(18004, 65);
  const response = await get(await saved(document.library, parameters(document.library), bytes));
  expect(response.status).toBe(422); expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
});

test.each(['unreachable-path', 'metadata-lookalike', 'copyright-lookalike', 'unknown-root'])('%s preserves ordinary file framing and never grants the typed reading exception', async mode => {
  const lookalike = { library: document.library, params: structuredClone(document.parameters) };
  const library = mode === 'unknown-root' ? 'H5P.MultiChoice 1.16' : 'H5P.Column 1.18';
  const params = mode === 'metadata-lookalike' ? { content: [], metadata: { lookalike } }
    : mode === 'copyright-lookalike' ? { content: [], copyright: { lookalike } } : { content: [] };
  const response = await get(await saved(library, params));
  expect(response.status).toBe(200); expect(response.body).toEqual(asset.bytes);
  expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
});

test('a settings or saved-parameter change during full file verification fails before removing XFO', async () => {
  const url = await saved(), original = editor.getContent.bind(editor); let reads = 0;
  const read = jest.spyOn(editor, 'getContent').mockImplementation(async (...args) => {
    const actual = await original(...args); if (++reads === 2) actual.params.metadata.title += ' changed'; return actual;
  });
  try { const response = await get(url); expect(response.status).toBe(422); expect(response.headers['x-frame-options']).toBe('SAMEORIGIN'); }
  finally { read.mockRestore(); }
  const modified = parameters(document.library); modified.height = '700px';
  const response = await get(await saved(document.library, modified));
  expect(response.status).toBe(422); expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
});

test('temporary TXT, ordinary media and rejected TXT keep inherited XFO', async () => {
  const name = await editor.temporaryFileManager.addFile('teacher.txt', Readable.from([asset.bytes]), owner);
  const temp = await get('/runtime/temporary/' + name), media = await get('/ordinary-media'), invalid = await get('/invalid-reading');
  expect(temp.status).toBe(200); expect(media.status).toBe(200); expect(invalid.status).toBe(422);
  for (const response of [temp, media, invalid]) expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
});
