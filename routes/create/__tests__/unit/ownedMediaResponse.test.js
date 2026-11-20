import { describe, expect, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { ownedMediaByteRange, sendOwnedMediaResponse } from '../../utils/ownedMediaResponse.js';
import { syntheticOwnedMp4, syntheticOwnedVTT } from '../fixtures/ownedMediaVideoFixture.js';

describe('owned local media single byte ranges', () => {
  test.each([
    ['bytes=0-0', { start: 0, end: 0 }], ['bytes=2-5', { start: 2, end: 5 }],
    ['bytes=8-', { start: 8, end: 9 }], ['bytes=-3', { start: 7, end: 9 }],
    ['bytes=-50', { start: 0, end: 9 }], ['bytes=0-1000', { start: 0, end: 9 }],
    ['bytes=0002-0005', { start: 2, end: 5 }], ['Bytes= 2-5 ', { start: 2, end: 5 }],
    ['bytes=-' + '9'.repeat(100), { start: 0, end: 9 }],
    ['bytes=2-' + '9'.repeat(100), { start: 2, end: 9 }]
  ])('resolves %s without numeric overflow', (header, expected) => {
    expect(ownedMediaByteRange(header, 10)).toEqual(expected);
  });
  test.each(['bytes=10-', 'bytes=99-100', 'bytes=7-4', 'bytes=-0', 'bytes=-',
    'bytes=hello', 'bytes=1.2-4', 'bytes=+1-4', 'bytes=' + '9'.repeat(100) + '-'])('refuses unsatisfiable %s', header => {
    expect(ownedMediaByteRange(header, 10)).toEqual({ unsatisfiable: true });
  });
  test.each([undefined, 'items=1-4', 'invalid', 'bytes=0-1,4-5'])('uses full representation for unsupported %s', header => {
    expect(ownedMediaByteRange(header, 10)).toBeNull();
  });
  test.each([0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])('requires a legal nonempty representation size: %s', length => {
    expect(() => ownedMediaByteRange('bytes=0-', length)).toThrow(TypeError);
  });
});

const response = () => ({
  headers: {}, statusCode: 200, body: undefined,
  set(name, value) { this.headers[name.toLowerCase()] = value; return this; },
  type(value) { return this.set('Content-Type', value); },
  status(value) { this.statusCode = value; return this; },
  end(value) { this.body = value; return this; }
});
describe('verified media response transport after authorization', () => {
  const file = { bytes: syntheticOwnedMp4(), mime: 'video/mp4' };
  const etag = '"' + createHash('sha256').update(file.bytes).digest('hex') + '"';
  test('sends the entire actual MP4 with inert private headers and a source-byte ETag', () => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: {} }, res, file);
    expect(res.statusCode).toBe(200); expect(res.body).toEqual(file.bytes);
    expect(res.headers).toEqual({ 'content-type': 'video/mp4', 'cache-control': 'private, no-store',
      'content-security-policy': "sandbox; default-src 'none'", 'x-content-type-options': 'nosniff',
      'content-disposition': 'inline', 'accept-ranges': 'bytes', etag, 'content-length': String(file.bytes.length) });
  });
  test('honors a matching strong If-Range for GET', () => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: { range: 'bytes=2-8', 'if-range': etag } }, res, file);
    expect(res.statusCode).toBe(206); expect(res.headers['content-range']).toBe(`bytes 2-8/${file.bytes.length}`);
    expect(res.headers['content-length']).toBe('7'); expect(res.headers.etag).toBe(etag);
    expect(res.body).toEqual(file.bytes.subarray(2, 9));
  });
  test.each(['"stale"', 'W/' + etag, 'Wed, 21 Oct 2015 07:28:00 GMT'])('sends the full current representation for nonmatching If-Range %s', value => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: { range: 'bytes=2-8', 'if-range': value } }, res, file);
    expect(res.statusCode).toBe(200); expect(res.body).toEqual(file.bytes); expect(res.headers['content-range']).toBeUndefined();
  });
  test('returns a bodyless 416 with exact source size for GET', () => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: { range: `bytes=${file.bytes.length}-` } }, res, file);
    expect(res.statusCode).toBe(416); expect(res.body).toBeUndefined();
    expect(res.headers['content-range']).toBe(`bytes */${file.bytes.length}`); expect(res.headers['content-length']).toBe('0');
  });
  test('HEAD supplies whole length and inert headers without returning the video body', () => {
    const res = response(); sendOwnedMediaResponse({ method: 'HEAD', headers: {} }, res, file);
    expect(res.statusCode).toBe(200); expect(res.body).toBeUndefined(); expect(res.headers['content-length']).toBe(String(file.bytes.length));
  });
  test.each(['bytes=2-8', `bytes=${file.bytes.length}-`, 'bytes=invalid'])('HEAD ignores Range %s and describes the whole representation', range => {
    const res = response(); sendOwnedMediaResponse({ method: 'HEAD', headers: { range, 'if-range': etag } }, res, file);
    expect(res.statusCode).toBe(200); expect(res.body).toBeUndefined();
    expect(res.headers['content-length']).toBe(String(file.bytes.length)); expect(res.headers['content-range']).toBeUndefined();
  });
  test.each(['GET', 'HEAD'])('evaluates failed strong If-Match before Range for %s', method => {
    const res = response(); sendOwnedMediaResponse({ method, headers: { 'if-match': 'W/' + etag, range: 'bytes=0-0' } }, res, file);
    expect(res.statusCode).toBe(412); expect(res.body).toBeUndefined(); expect(res.headers['content-range']).toBeUndefined();
  });
  test.each(['*', 'W/' + etag, '"other,tag", ' + etag])('evaluates matching weak If-None-Match %s before Range', value => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: { 'if-none-match': value, range: 'bytes=0-0' } }, res, file);
    expect(res.statusCode).toBe(304); expect(res.body).toBeUndefined(); expect(res.headers['content-range']).toBeUndefined();
    expect(res.headers['content-length']).toBeUndefined();
  });
  test.each(['*', '"other,tag", ' + etag])('matching strong If-Match %s permits a subsequent GET range', value => {
    const res = response(); sendOwnedMediaResponse({ method: 'GET', headers: { 'if-match': value, 'if-none-match': '"other"', range: 'bytes=0-0' } }, res, file);
    expect(res.statusCode).toBe(206); expect(res.body).toEqual(file.bytes.subarray(0, 1));
  });
  test('WebVTT has the same immutable bytes and protection headers', () => {
    const track = { bytes: syntheticOwnedVTT(), mime: 'text/vtt' }, res = response();
    sendOwnedMediaResponse({ method: 'GET', headers: {} }, res, track);
    expect(res.body).toEqual(track.bytes); expect(res.headers['content-type']).toBe('text/vtt');
    expect(res.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  });
});
