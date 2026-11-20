import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { buildIFrameTextDocument, materializeIFrameTextDocument } from '../../services/iframeTextDocumentService.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const contentId = `text-${quizId}`, body = '完整阅读 🧠\nLiteral <script>alert(1)</script> remains text.\nFINAL LINE';
const current = () => ({ _id: questionId, type: 'iframe-embed', content: { readingText: body } });
let published, snapshots;
const member = jest.fn(), findQuestion = jest.fn(), findQuiz = jest.fn(), auth = jest.fn((_req, res) => res.sendStatus(401));
jest.unstable_mockModule('../../models/Question.js', () => ({ default: { findOne: findQuestion, exists: jest.fn() } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { exists: member, findOne: findQuiz } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: jest.fn(), renderMixedActivityPreview: jest.fn() }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: jest.fn() }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: auth }));
const { projectIFrameTextPreviewDocument, createIFrameTextPreviewToken } = await import('../../services/iframeTextPreviewAssets.js');
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express(); app.use(helmet()); app.use('/api/create/h5p-preview', router);
app.use((_error, _req, res, _next) => res.status(500).send('Unavailable.'));
const originalSecret = process.env.H5P_PREVIEW_SIGNING_SECRET;
afterAll(() => {
  if (originalSecret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET;
  else process.env.H5P_PREVIEW_SIGNING_SECRET = originalSecret;
});
function fixture(options = {}) {
  const document = materializeIFrameTextDocument(buildIFrameTextDocument({ content: { readingText: body }, questionId }));
  const projected = projectIFrameTextPreviewDocument(document, { owner, quizId, contentId, ...options });
  return { document, url: `/api/create/h5p-preview/content/${contentId}/${projected.parameters.source}` };
}
const binary = (res, done) => { const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => done(null, Buffer.concat(chunks))); };
const get = url => request(app).get(url).buffer(true).parse(binary);
beforeEach(() => {
  process.env.H5P_PREVIEW_SIGNING_SECRET = 'synthetic-iframe-unit-secret';
  jest.clearAllMocks(); published = current(); snapshots = [];
  member.mockImplementation(async filter => filter.createdBy === owner && Boolean(published));
  findQuestion.mockImplementation(filter => ({ select: () => ({ lean: async () => filter.createdBy === owner ? published : null }) }));
  findQuiz.mockImplementation(filter => ({ select: async () => filter.createdBy === owner ? { exports: snapshots } : null }));
});

test('real signed content route serves exact UTF-8 BOM bytes to an opaque player with inert TXT headers', async () => {
  const { document, url } = fixture();
  const response = await get(url).set('Origin', 'null');
  expect(response.status).toBe(200);
  expect(response.body).toEqual(document.packaging.textAssets[0].bytes);
  expect(response.headers['content-type']).toBe('text/plain; charset=utf-8');
  expect(response.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  expect(response.headers['x-frame-options']).toBeUndefined();
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers['access-control-allow-origin']).toBe('*');
  expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  expect(auth).not.toHaveBeenCalled();
  expect(member).toHaveBeenCalledWith({ _id: quizId, createdBy: owner, questions: questionId });
  expect(findQuestion).toHaveBeenCalledWith({ _id: questionId, quiz: quizId, createdBy: owner, type: 'iframe-embed' });
});

test('authorized HEAD and Range retain the same exact digest-bound representation', async () => {
  const { document, url } = fixture(), bytes = document.packaging.textAssets[0].bytes;
  const head = await request(app).head(url).set('Range', 'bytes=999999-');
  expect(head.status).toBe(200); expect(Number(head.headers['content-length'])).toBe(bytes.length);
  expect(head.headers['x-frame-options']).toBeUndefined();
  expect(head.text).toBeUndefined();
  const range = await get(url).set('Range', 'bytes=0-8');
  expect(range.status).toBe(206); expect(range.body).toEqual(bytes.subarray(0, 9));
  expect(range.headers['x-frame-options']).toBeUndefined();
  expect(range.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  expect(range.headers['content-range']).toBe(`bytes 0-8/${bytes.length}`);
});

test.each(['tampered', 'expired', 'wrong-content', 'wrong-digest'])('%s capability fails before looking up any owned content', async mode => {
  const { url } = fixture(mode === 'expired' ? { now: Date.now() - 301000 } : {});
  const invalid = mode === 'tampered' ? url.replace('/iframe-text/', '/iframe-text/x')
    : mode === 'wrong-content' ? url.replace(contentId, `text-${'9'.repeat(24)}`)
      : mode === 'wrong-digest' ? url.replace(/reading-[a-f0-9]{64}/u, `reading-${'9'.repeat(64)}`) : url;
  const response = await request(app).get(invalid).set('If-None-Match', '*');
  expect(response.status).toBe(403);
  expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(member).not.toHaveBeenCalled(); expect(findQuestion).not.toHaveBeenCalled(); expect(findQuiz).not.toHaveBeenCalled();
});

test('an edited, deleted or foreign-owned current Question cannot satisfy a prior capability', async () => {
  const { document, url } = fixture();
  published = { ...current(), content: { readingText: 'Changed reading.' } };
  expect((await request(app).get(url)).status).toBe(404);
  published = null;
  expect((await request(app).get(url)).status).toBe(404);
  const token = createIFrameTextPreviewToken({ userId: '8'.repeat(24), quizId, questionId, contentId,
    fileSHA256: document.packaging.textAssets[0].sha256 });
  const foreign = url.replace(/iframe-text\/[^/]+\//u, `iframe-text/${token}/`);
  expect((await request(app).get(foreign)).status).toBe(404);
});

test('an exact owned immutable Canvas snapshot may retain its published reading after the live Question changes', async () => {
  const { document, url } = fixture();
  published = null;
  snapshots = [{ canvasExport: { mixedActivitySnapshot: { questions: [current()] } } }];
  const response = await get(url);
  expect(response.status).toBe(200); expect(response.body).toEqual(document.packaging.textAssets[0].bytes);
  expect(findQuiz).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
  snapshots[0].canvasExport.mixedActivitySnapshot.questions[0].content.readingText = 'Altered snapshot.';
  expect((await request(app).get(url)).status).toBe(404);
});
