import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import express from 'express';
import request from 'supertest';
import H5P from '@lumieducation/h5p-server';
import H5PExpress from '@lumieducation/h5p-express';
import { createLumiContentFileRouter } from '../../services/h5pLumiContentFileRouter.js';
import { syntheticOwnedMp4, syntheticOwnedWebm, syntheticOwnedVTT } from '../fixtures/ownedMediaVideoFixture.js';

const owner = { id: 'lumi-stream-owner', name: 'Synthetic teacher', type: 'local' };
const foreign = { id: 'lumi-stream-other', name: 'Other teacher', type: 'local' };
const binary = (response, callback) => {
  const chunks = [];
  response.on('data', chunk => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
};
const files = new Map([
  ['clips/teacher.mp4', syntheticOwnedMp4()], ['clips/teacher.webm', syntheticOwnedWebm()],
  ['captions/teacher.vtt', syntheticOwnedVTT()], ['manual.txt', Buffer.from('Historical manual file.')],
  ['empty.txt', Buffer.alloc(0)]
]);
let root, editor, storage, temporary, temporaryName, app;
const permission = jest.fn(), tempPermission = jest.fn();

function application(runtime, { captureError = () => {}, captureRequest = () => {} } = {}) {
  const server = express();
  server.use((req, res, next) => {
    const user = req.headers['x-fixture-user'];
    if (!user) return res.status(401).end();
    req.user = user === owner.id ? owner : foreign;
    captureRequest(req, res);
    next();
  });
  server.use('/runtime', runtime);
  server.use((error, _req, res, _next) => {
    captureError(error);
    res.status(error.httpStatusCode || 500).json({ code: error.errorId || 'FILE_UNAVAILABLE' });
  });
  return server;
}
const get = (url, target = app) => request(target).get(url).set('x-fixture-user', owner.id).buffer(true).parse(binary);
const contentURL = filename => `/runtime/native-content/17/${filename}`;
const tempURL = filename => `/runtime/native-temporary/${filename}`;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'create-lumi-stream-'));
  storage = new H5P.fsImplementations.FileContentStorage(path.join(root, 'content'));
  temporary = new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(root, 'temporary'));
  const config = new H5P.H5PConfig();
  config.sendUsageStatistics = false;
  config.contentFilesUrl = '/native-content'; config.temporaryFilesUrl = '/native-temporary';
  permission.mockImplementation(async (user, _action, id) => user === owner && String(id) === '17');
  tempPermission.mockImplementation(async user => Boolean(user));
  editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config, {}, storage,
    temporary, undefined, undefined, { permissionSystem: {
      checkForContent: permission, checkForTemporaryFile: tempPermission, checkForGeneralAction: async () => false
    } });
  await storage.addContent({ title: 'Synthetic owned native content' }, {}, owner, '17');
  for (const [name, bytes] of files) await storage.addFile('17', name, Readable.from(bytes), owner);
  temporaryName = await editor.temporaryFileManager.addFile('teacher.mp4', Readable.from(files.get('clips/teacher.mp4')), owner);
  // A sparse historical manual file proves this route has no private-template
  // admission or Buffer-size cap. Only selected bytes are requested below.
  await fs.writeFile(path.join(root, 'content', '17', 'large.mp4'), Buffer.from('LARGE'));
  await fs.truncate(path.join(root, 'content', '17', 'large.mp4'), 64 * 1024 * 1024);
  app = application(createLumiContentFileRouter(editor));
});
afterAll(async () => {
  jest.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
  await expect(fs.access(root)).rejects.toThrow();
});
beforeEach(() => { permission.mockClear(); tempPermission.mockClear(); });

test('retains an actual stock SDK negative: both partial routes send a filename as Content-Type', async () => {
  const old = application(H5PExpress.h5pAjaxExpressRouter(editor, root, root));
  const permanent = await get(contentURL('clips/teacher.mp4'), old).set('Range', 'bytes=0-7');
  expect(permanent.status).toBe(206); expect(permanent.headers['content-type']).toBe('clips/teacher.mp4');
  expect(permanent.body).toEqual(files.get('clips/teacher.mp4').subarray(0, 8));
  const temp = await get(tempURL(temporaryName), old).set('Range', 'bytes=0-7');
  expect(temp.status).toBe(206); expect(temp.headers['content-type']).toBe(temporaryName);
});

test.each(['permanent', 'temporary'])('default %s denial preserves the official SDK error status and JSON format', async kind => {
  const url = kind === 'permanent' ? contentURL('clips/teacher.mp4') : tempURL(temporaryName);
  const old = application(H5PExpress.h5pAjaxExpressRouter(editor, root, root));
  const original = await request(old).get(url).set('x-fixture-user', foreign.id).set('Range', 'bytes=0-7');
  const adapted = await request(app).get(url).set('x-fixture-user', foreign.id).set('Range', 'bytes=0-7');
  expect(adapted.status).toBe(kind === 'permanent' ? 403 : 404);
  expect(adapted.status).toBe(original.status); expect(adapted.body).toEqual(original.body);
  expect(adapted.headers['content-range']).toBeUndefined();
});

test('the official router supports disabling only its two file routes without changing any other routes', () => {
  const routes = router => router.stack.filter(layer => layer.route).map(layer => ({ path: layer.route.path, methods: layer.route.methods }));
  const original = routes(H5PExpress.h5pAjaxExpressRouter(editor, root, root));
  const composed = routes(H5PExpress.h5pAjaxExpressRouter(editor, root, root,
    { routeGetContentFile: false, routeGetTemporaryContentFile: false }));
  const removed = [`${editor.config.contentFilesUrl}/:id/:file(*)`, `${editor.config.temporaryFilesUrl}/:file(*)`];
  expect(composed).toEqual(original.filter(route => !removed.includes(route.path)));
  expect(original.length - composed.length).toBe(2);
});

describe('real installed endpoint, SDK permission managers and filesystem storage', () => {
  test.each([
    ['clips/teacher.mp4', 'video/mp4'], ['clips/teacher.webm', 'video/webm'],
    ['captions/teacher.vtt', 'text/vtt; charset=utf-8'], ['manual.txt', 'text/plain; charset=utf-8']
  ])('GET preserves full %s bytes and the SDK MIME without an admission gate', async (name, mime) => {
    const result = await get(contentURL(name));
    expect(result.status).toBe(200); expect(result.body).toEqual(files.get(name));
    expect(result.headers['content-type']).toBe(mime);
    expect(result.headers['content-length']).toBe(String(files.get(name).length));
    expect(result.headers['accept-ranges']).toBe('bytes'); expect(result.headers.etag).toBeUndefined();
    expect(permission).toHaveBeenCalledTimes(2);
    for (const call of permission.mock.calls) expect(call).toEqual([owner, H5P.ContentPermission.View, '17']);
  });
  test.each([
    ['bytes=0-0', 0, 0], ['bytes=2-7', 2, 7], ['bytes=2-', 2, null],
    ['bytes=-3', -3, null], ['bytes=0-' + '9'.repeat(100), 0, null]
  ])('GET %s returns the exact selected bytes with the returned MIME', async (range, start, end) => {
    const bytes = files.get('clips/teacher.mp4');
    const from = start < 0 ? bytes.length + start : start, to = end ?? bytes.length - 1;
    const result = await get(contentURL('clips/teacher.mp4')).set('Range', range);
    expect(result.status).toBe(206); expect(result.headers['content-type']).toBe('video/mp4');
    expect(result.headers['content-range']).toBe(`bytes ${from}-${to}/${bytes.length}`);
    expect(result.headers['content-length']).toBe(String(to - from + 1)); expect(result.body).toEqual(bytes.subarray(from, to + 1));
  });
  test.each(['bytes=999999999999-', 'bytes=-0', 'bytes=7-2', 'bytes=invalid'])('authorized unsatisfiable %s returns416 before opening a stream', async range => {
    const opened = jest.spyOn(storage, 'getFileStream');
    try {
      const result = await get(contentURL('clips/teacher.mp4')).set('Range', range);
      expect(result.status).toBe(416); expect(result.headers['content-range']).toBe(`bytes */${files.get('clips/teacher.mp4').length}`);
      expect(result.body).toHaveLength(0); expect(opened).not.toHaveBeenCalled();
      expect(permission).toHaveBeenCalledWith(owner, H5P.ContentPermission.View, '17');
    } finally { opened.mockRestore(); }
  });
  test.each(['items=1-4', 'bytes=0-1,4-5'])('unsupported %s uses the full representation', async range => {
    const result = await get(contentURL('clips/teacher.mp4')).set('Range', range);
    expect(result.status).toBe(200); expect(result.body).toEqual(files.get('clips/teacher.mp4'));
    expect(result.headers['content-range']).toBeUndefined();
  });
  test.each(['"unsupported-strong"', 'W/"weak"', 'Wed, 21 Oct 2015 07:28:00 GMT'])('If-Range %s has no validator and receives full200', async value => {
    const result = await get(contentURL('clips/teacher.mp4')).set('Range', 'bytes=0-7').set('If-Range', value);
    expect(result.status).toBe(200); expect(result.body).toEqual(files.get('clips/teacher.mp4'));
    expect(result.headers['content-range']).toBeUndefined();
  });
  test.each([undefined, 'bytes=2-7', 'bytes=999999999999-', 'bytes=invalid'])('HEAD %s retains both official permission checks and destroys its unread stream', async range => {
    const original = storage.getFileStream.bind(storage), streams = [];
    const opened = jest.spyOn(storage, 'getFileStream').mockImplementation(async (...args) => {
      const stream = await original(...args); streams.push({ stream, read: jest.spyOn(stream, '_read') }); return stream;
    });
    try {
      let query = request(app).head(contentURL('clips/teacher.mp4')).set('x-fixture-user', owner.id);
      if (range !== undefined) query = query.set('Range', range);
      const result = await query;
      expect(result.status).toBe(200); expect(result.text).toBeUndefined();
      expect(result.headers['content-length']).toBe(String(files.get('clips/teacher.mp4').length));
      expect(result.headers['content-range']).toBeUndefined(); expect(result.headers['content-type']).toBe('video/mp4');
      expect(permission).toHaveBeenCalledTimes(2); expect(streams).toHaveLength(1);
      expect(streams[0].stream.destroyed).toBe(true); expect(streams[0].read).not.toHaveBeenCalled();
    } finally { opened.mockRestore(); }
  });
  test('temporary bytes use the actual user-scoped SDK storage and the correct partial MIME', async () => {
    const result = await get(tempURL(temporaryName)).set('Range', 'bytes=2-8');
    expect(result.status).toBe(206); expect(result.headers['content-type']).toBe('video/mp4');
    expect(result.body).toEqual(files.get('clips/teacher.mp4').subarray(2, 9));
    expect(tempPermission.mock.calls.every(call => call[0] === owner)).toBe(true);
    const refused = await request(app).get(tempURL(temporaryName)).set('x-fixture-user', foreign.id).set('Range', 'bytes=0-0');
    expect(refused.status).toBe(404); expect(refused.headers['content-range']).toBeUndefined();
  });
  test('temporary HEAD retains its user-scoped permission checks and returns the whole length', async () => {
    const opened = jest.spyOn(temporary, 'getFileStream');
    try {
      const result = await request(app).head(tempURL(temporaryName)).set('x-fixture-user', owner.id).set('Range', 'bytes=0-7');
      expect(result.status).toBe(200); expect(result.text).toBeUndefined();
      expect(result.headers['content-type']).toBe('video/mp4'); expect(result.headers['content-range']).toBeUndefined();
      expect(result.headers['content-length']).toBe(String(files.get('clips/teacher.mp4').length));
      expect(tempPermission).toHaveBeenCalledTimes(2);
      const stream = await opened.mock.results[0].value;
      expect(stream.destroyed).toBe(true);
    } finally { opened.mockRestore(); }
  });
  test.each(['GET', 'HEAD'])('%s refuses foreign permanent content before exposing range length', async method => {
    const result = await request(app)[method.toLowerCase()](contentURL('clips/teacher.mp4'))
      .set('x-fixture-user', foreign.id).set('Range', 'bytes=999999999999-');
    expect(result.status).toBe(403); expect(result.headers['content-range']).toBeUndefined();
    expect(permission).toHaveBeenCalledWith(foreign, H5P.ContentPermission.View, '17');
  });
  test('outer authentication remains necessary and the adapter never manufactures a user', async () => {
    const result = await request(app).get(contentURL('clips/teacher.mp4'));
    expect(result.status).toBe(401); expect(permission).not.toHaveBeenCalled();
  });
  test('storage filename validation and missing-file H5pErrors reach next unchanged', async () => {
    const errors = [], checked = application(createLumiContentFileRouter(editor, { handleErrors: false }), { captureError: error => errors.push(error) });
    const traversal = await get(contentURL('%2e%2e%2foutside.mp4'), checked);
    expect(traversal.status).toBe(400); expect(errors[0]).toBeInstanceOf(H5P.H5pError);
    expect(errors[0].errorId).toBe('storage-file-implementations:illegal-relative-filename');
    const missing = await get(contentURL('missing.mp4'), checked).set('Range', 'bytes=0-7');
    expect(missing.status).toBe(404); expect(missing.headers['content-range']).toBeUndefined();
  });
  test('zero-byte and64MiB historical manual files retain existing SDK capacity', async () => {
    const empty = await get(contentURL('empty.txt'));
    expect(empty.status).toBe(200); expect(empty.headers['content-length']).toBe('0'); expect(empty.body).toHaveLength(0);
    const emptyRange = await get(contentURL('empty.txt')).set('Range', 'bytes=0-');
    expect(emptyRange.status).toBe(416); expect(emptyRange.headers['content-range']).toBe('bytes */0');
    const large = await get(contentURL('large.mp4')).set('Range', 'bytes=0-4');
    expect(large.status).toBe(206); expect(large.body).toEqual(Buffer.from('LARGE'));
    expect(large.headers['content-range']).toBe(`bytes 0-4/${64 * 1024 * 1024}`);
    const head = await request(app).head(contentURL('large.mp4')).set('x-fixture-user', owner.id);
    expect(head.status).toBe(200); expect(head.headers['content-length']).toBe(String(64 * 1024 * 1024));
  });
});

function controlledEditor(makeStream) {
  const stats = jest.fn(async (_id, _file, user) => {
    if (user !== owner) throw new H5P.H5pError('fixture-permission-denied', {}, 403);
    return { size: 1024 * 1024 };
  });
  return { config: editor.config, contentManager: { getContentFileStats: stats },
    getContentFileStream: jest.fn(async () => makeStream()), temporaryFileManager: {} };
}

describe('real HTTP streaming cleanup with the official endpoint and controlled stream failures', () => {
  test('a source error before headers reaches next once and clears stale byte-length headers', async () => {
    const failure = new H5P.H5pError('fixture-stream-unavailable', {}, 404), errors = [];
    let stream;
    const runtime = controlledEditor(() => (stream = new Readable({ read() { this.destroy(failure); } })));
    const result = await get(contentURL('failed.mp4'), application(createLumiContentFileRouter(runtime, { handleErrors: false }), { captureError: error => errors.push(error) }));
    expect(result.status).toBe(404); expect(errors).toEqual([failure]); expect(stream.destroyed).toBe(true);
    expect(result.headers['content-range']).toBeUndefined(); expect(Number(result.headers['content-length'])).toBeLessThan(1024 * 1024);
  });
  test.each(['source-error', 'client-abort'])('%s after bytes destroys the stream without rewriting sent headers', async kind => {
    let stream, sent = false;
    const errors = [], runtime = controlledEditor(() => (stream = new Readable({
      read() {
        if (sent) return; sent = true; this.push(Buffer.alloc(1024, 7));
        if (kind === 'source-error') setImmediate(() => this.destroy(new Error('fixture-late-failure')));
      }
    })));
    const server = application(createLumiContentFileRouter(runtime), { captureError: error => errors.push(error) }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const observed = await new Promise((resolve, reject) => {
        const req = http.get({ host: '127.0.0.1', port: server.address().port,
          path: contentURL('stream.mp4'), headers: { 'x-fixture-user': owner.id } }, response => {
          response.once('data', bytes => {
            if (kind === 'client-abort') req.destroy();
            response.once('close', () => resolve({ status: response.statusCode, bytes: bytes.length }));
          });
          response.on('error', () => {});
        });
        req.on('error', error => { if (kind !== 'client-abort') reject(error); });
      });
      if (!stream.destroyed) await once(stream, 'close');
      expect(observed).toEqual({ status: 200, bytes: 1024 });
      expect(stream.destroyed).toBe(true); expect(errors).toEqual([]);
    } finally { await new Promise(resolve => server.close(resolve)); }
  }, 10000);
  test('an aborted request during awaited SDK loading destroys the late stream', async () => {
    let release, stream;
    const waiting = new Promise(resolve => { release = resolve; });
    const runtime = controlledEditor(() => new Readable({ read() {} }));
    runtime.getContentFileStream.mockImplementation(async () => {
      await waiting; stream = new Readable({ read() {} }); return stream;
    });
    let serverResponse;
    const server = application(createLumiContentFileRouter(runtime), { captureRequest: (_req, res) => { serverResponse = res; } })
      .listen(0, '127.0.0.1'); await once(server, 'listening');
    try {
      const req = http.get({ host: '127.0.0.1', port: server.address().port,
        path: contentURL('pending.mp4'), headers: { 'x-fixture-user': owner.id } });
      req.on('error', () => {});
      while (runtime.getContentFileStream.mock.calls.length === 0) await new Promise(resolve => setImmediate(resolve));
      const closed = new Promise(resolve => serverResponse.once('close', resolve));
      req.destroy(); await closed; release();
      for (let i = 0; i < 20 && !stream?.destroyed; i++) await new Promise(resolve => setTimeout(resolve, 5));
      expect(stream.destroyed).toBe(true);
    } finally { release(); await new Promise(resolve => server.close(resolve)); }
  });
});
