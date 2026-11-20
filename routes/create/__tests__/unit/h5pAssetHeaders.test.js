import { describe, expect, jest, test } from '@jest/globals';
import { readFile } from 'node:fs/promises';
import express from 'express';
import cors from 'cors';
import request from 'supertest';
import { allowSandboxedH5PAsset, allowSandboxedH5PLibraryPreflight } from '../../middleware/h5pAssetHeaders.js';

describe('sandboxed H5P asset headers', () => {
  const testApp = () => {
    const app = express();
    app.use(allowSandboxedH5PLibraryPreflight);
    app.use(cors({ origin: ['http://localhost:8092'], credentials: true }));
    app.get('/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', allowSandboxedH5PAsset, (_req, res) => res.json({ machineName: 'H5P.Timeline' }));
    return app;
  };
  test('an opaque player can preflight and read its public Timeline descriptor without credentials', async () => {
    const app = testApp();
    const preflight = await request(app).options('/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json')
      .set('Origin', 'null').set('Access-Control-Request-Method', 'GET').set('Access-Control-Request-Headers', 'content-type');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('*');
    expect(preflight.headers['access-control-allow-methods']).toBe('GET, HEAD');
    expect(preflight.headers['access-control-allow-headers']).toContain('Content-Type');
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();
    const descriptor = await request(app).get('/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json').set('Origin', 'null');
    expect(descriptor.status).toBe(200);
    expect(descriptor.body).toEqual({ machineName: 'H5P.Timeline' });
    expect(descriptor.headers['access-control-allow-origin']).toBe('*');
  });
  test('the same policy works on raw Connect HTTP objects before a development proxy', async () => {
    const app = (req, res) => allowSandboxedH5PLibraryPreflight(req, res, () => {
      res.statusCode = 418;
      res.end('Unmatched request');
    });
    const result = await request(app).options('/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json?revision=1')
      .set('Origin', 'null').set('Access-Control-Request-Method', 'GET').set('Access-Control-Request-Headers', 'content-type, x-requested-with');
    expect(result.status).toBe(204);
    expect(result.headers['access-control-allow-origin']).toBe('*');
    expect(result.headers['access-control-allow-credentials']).toBeUndefined();
    const privateResult = await request(app).options('/api/create/questions/private').set('Origin', 'null').set('Access-Control-Request-Method', 'GET');
    expect(privateResult.status).toBe(418);
    expect(privateResult.headers['access-control-allow-origin']).toBeUndefined();
  });
  test.each([
    ['POST', 'content-type'], ['DELETE', 'content-type'], ['GET', 'authorization'], ['GET', 'x-private-token']
  ])('public library preflight refuses %s with %s', async (method, headers) => {
    const result = await request(testApp()).options('/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json')
      .set('Origin', 'null').set('Access-Control-Request-Method', method).set('Access-Control-Request-Headers', headers);
    expect(result.status).toBe(403);
    expect(result.headers['access-control-allow-origin']).toBeUndefined();
  });
  test.each(['/api/create/materials/source', '/api/create/h5p-preview/quiz/private/render', '/api/create/questions/private'])('opaque preflight does not grant access to protected %s', async endpoint => {
    const result = await request(testApp()).options(endpoint).set('Origin', 'null').set('Access-Control-Request-Method', 'GET');
    expect(result.headers['access-control-allow-origin']).toBeUndefined();
  });
  test('allows icon fonts and other public runtime assets in opaque-origin previews', () => {
    const setHeader = jest.fn();
    const next = jest.fn();

    allowSandboxedH5PAsset({}, { setHeader }, next);

    expect(setHeader).toHaveBeenCalledWith('Access-Control-Allow-Origin', '*');
    expect(setHeader).toHaveBeenCalledWith('Cross-Origin-Resource-Policy', 'cross-origin');
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('the resize bridge supports sandboxed frames whose origin is opaque', async () => {
    const source = await readFile(
      new URL('../../h5p-core/js/h5p-resizer.js', import.meta.url),
      'utf8'
    );

    expect(source).toContain("window.origin === 'null' || event.origin === 'null'");
    expect(source).toContain("? '*'");
    expect(source).toContain('event.source.postMessage(data, targetOrigin)');
  });
});
