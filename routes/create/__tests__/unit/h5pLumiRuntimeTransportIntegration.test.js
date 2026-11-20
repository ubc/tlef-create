import { afterAll, beforeAll, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import H5P from '@lumieducation/h5p-server';
import H5PExpress from '@lumieducation/h5p-express';
import { syntheticOwnedMp4, syntheticOwnedVTT } from '../fixtures/ownedMediaVideoFixture.js';

const owner = { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Synthetic composition teacher', type: 'local' };
const foreign = { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'Other composition teacher', type: 'local' };
const exists = jest.fn(async query => query.owner === owner.id && query.lumiContentId === '18');
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: { exists } }));
let directory, editor, runtime, application, temporaryName;
const oldRoot = process.env.H5P_STORAGE_ROOT;
const binary = (response, callback) => {
  const chunks = []; response.on('data', chunk => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
};
const get = url => request(application).get(url).buffer(true).parse(binary);
beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-lumi-runtime-composition-'));
  process.env.H5P_STORAGE_ROOT = directory;
  const lumi = await import('../../services/lumiService.js');
  await lumi.initializeLumi(); editor = lumi.getEditor(); runtime = lumi.getH5PExpressRouter();
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(directory, 'h5p-content'));
  await storage.addContent({ title: 'Synthetic current runtime composition' }, {}, owner, '18');
  await storage.addFile('18', 'clips/teacher.mp4', Readable.from(syntheticOwnedMp4()), owner);
  await storage.addFile('18', 'captions/teacher.vtt', Readable.from(syntheticOwnedVTT()), owner);
  temporaryName = await editor.temporaryFileManager.addFile('teacher.mp4', Readable.from(syntheticOwnedMp4()), owner);
  application = express();
  application.use((req, _res, next) => { req.user = req.headers['x-fixture-owner'] === foreign.id ? foreign : owner; next(); });
  application.use('/runtime', runtime);
});
afterAll(async () => {
  if (oldRoot === undefined) delete process.env.H5P_STORAGE_ROOT; else process.env.H5P_STORAGE_ROOT = oldRoot;
  await fs.rm(directory, { recursive: true, force: true });
});
const permanent = filename => '/runtime/content/18/' + filename;

test('the actual CREATE factory replaces only the two official file routes', () => {
  expect(runtime.stack).toHaveLength(2);
  const routes = router => router.stack.filter(layer => layer.route).map(layer => layer.route.path);
  expect(routes(runtime.stack[0].handle)).toEqual([
    `${editor.config.contentFilesUrl}/:id/:file(*)`, `${editor.config.temporaryFilesUrl}/:file(*)`
  ]);
  const old = routes(H5PExpress.h5pAjaxExpressRouter(editor, directory, directory));
  const replacement = routes(runtime.stack[1].handle);
  expect(replacement).toEqual(old.filter(p => !routes(runtime.stack[0].handle).includes(p)));
  expect(old.length - replacement.length).toBe(2);
});
test('the actual composed permanent path uses verified MIME and exact selected video bytes', async () => {
  const res = await get(permanent('clips/teacher.mp4')).set('Range', 'bytes=0-31');
  expect(res.status).toBe(206); expect(res.headers['content-type']).toBe('video/mp4');
  expect(res.body).toEqual(syntheticOwnedMp4().subarray(0, 32));
});
test('the actual composed temporary path retains owner scope and the real video MIME', async () => {
  const url = '/runtime/temp-files/' + temporaryName;
  const res = await get(url).set('Range', 'bytes=0-7');
  expect(res.status).toBe(206); expect(res.headers['content-type']).toBe('video/mp4');
  expect(res.body).toEqual(syntheticOwnedMp4().subarray(0, 8));
  const denied = await request(application).get(url).set('x-fixture-owner', foreign.id).set('Range', 'bytes=0-7');
  expect(denied.status).toBe(404); expect(denied.headers['content-range']).toBeUndefined();
});
test('permanent ownership is enforced before range length is disclosed', async () => {
  const res = await request(application).get(permanent('clips/teacher.mp4')).set('x-fixture-owner', foreign.id).set('Range', 'bytes=99999-');
  expect(res.status).toBe(403); expect(res.headers['content-range']).toBeUndefined();
  expect(exists).toHaveBeenCalledWith({ owner: foreign.id, lumiContentId: '18' });
});
test('HEAD ignores the Range field and includes the full private video length without its bytes', async () => {
  const res = await request(application).head(permanent('clips/teacher.mp4')).set('Range', 'bytes=99999-');
  expect(res.status).toBe(200); expect(res.text).toBeUndefined();
  expect(res.headers['content-length']).toBe(String(syntheticOwnedMp4().length));
  expect(res.headers['content-range']).toBeUndefined();
});
test('existing WebVTT files keep their full exact UTF-8 source', async () => {
  const res = await get(permanent('captions/teacher.vtt'));
  expect(res.status).toBe(200); expect(res.headers['content-type']).toMatch(/^text\/vtt/u);
  expect(res.body).toEqual(syntheticOwnedVTT());
});
test('the original SDK core asset route still serves the installed runtime', async () => {
  const res = await get('/runtime/core/js/h5p.js');
  expect(res.status).toBe(200);
  expect(res.body).toEqual(await fs.readFile(new URL('../../h5p-core/js/h5p.js', import.meta.url)));
});
