import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import vm from 'node:vm';
import { materialImageSHA, materialImageQuestionIdentity, MATERIAL_IMAGE_QUESTION_VERSION } from '../../services/materialImageQuestionContracts.js';
import { createH5PPreviewToken } from '../../utils/h5pPreviewToken.js';

const owner = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), materialId = '4'.repeat(24), objectiveId = '5'.repeat(24);
const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
const image = { version: MATERIAL_IMAGE_QUESTION_VERSION, materialId, imageId: `mi_${'6'.repeat(32)}`, sha256: materialImageSHA(pixels),
  generationReceiptId: 'a'.repeat(32), mime: 'image/png', width: 1, height: 1, alt: 'A material panel with two colored regions.' };
const clone = value => JSON.parse(JSON.stringify(value));
let source, signedIn;
const findOne = jest.fn(), readSnapshot = jest.fn();
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne, exists: jest.fn() } }));
// The sole private persistence boundary is replaced. The real controller,
// materializer, converters, dependency resolver, token signer and native HTML
// renderer all run, so a fallback to unresolved legacy conversion fails here.
jest.unstable_mockModule('../../services/materialImageQuestionGenerationService.js', () => ({
  readMaterialImageQuestionSnapshot: readSnapshot,
  generateReviewedMaterialImageQuestion: jest.fn(), removeMaterialImageQuestionReceipts: jest.fn()
}));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, res, next) => {
  if (!signedIn) return res.status(401).send('Sign in'); req.user = { id: owner }; next();
} }));
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const { verifyMaterialImageQuestionPreviewToken } = await import('../../services/materialImageQuestionPreviewAssets.js');
const { convertQuestionToH5P } = await import('../../services/h5pExportService.js');
// Dispatch the real registered middleware stack in process. No listener,
// backing service, transport or browser is started by these unit regressions.
function invokeRoute(address) {
  const url = new URL(address, 'http://create.example.test');
  const item = url.pathname.match(/^\/quiz\/([^/]+)\/render-item\/([^/]+)$/u);
  const whole = url.pathname.match(/^\/quiz\/([^/]+)\/render$/u);
  const routePath = item ? '/quiz/:quizId/render-item/:questionId' : '/quiz/:quizId/render';
  const registered = router.stack.find(layer => layer.route?.path === routePath);
  if (!registered || !item && !whole) throw new Error('Missing actual preview route');
  return new Promise((resolve, reject) => {
    const headers = {}, req = { method: 'GET', headers: {}, body: {},
      params: { quizId: (item || whole)[1], ...(item && { questionId: item[2] }) },
      query: Object.fromEntries(url.searchParams), get: () => undefined };
    const res = { statusCode: 200, typeValue: '', locals: {},
      setHeader(name, value) { headers[name.toLowerCase()] = value; return this; },
      removeHeader(name) { delete headers[name.toLowerCase()]; return this; },
      status(value) { this.statusCode = value; return this; },
      type(value) { this.typeValue = value; return this; },
      send(value) { resolve({ status: this.statusCode, type: this.typeValue, text: String(value), headers }); return this; },
      json(value) { resolve({ status: this.statusCode, type: 'application/json', text: JSON.stringify(value), body: value, headers }); return this; } };
    let index = -1;
    const next = error => {
      if (error) { reject(error); return; }
      const layer = registered.route.stack[++index];
      if (!layer) { reject(new Error('Preview route ended without a response')); return; }
      try { Promise.resolve(layer.handle(req, res, next)).catch(reject); } catch (caught) { reject(caught); }
    };
    next();
  });
}
const query = value => { const result = { populate: () => result, then: (yes, no) => Promise.resolve(value).then(yes, no) }; return result; };
const makeQuestion = () => ({ _id: questionId, type: 'multiple-choice', questionText: 'Which region in the displayed panel is green?',
  correctAnswer: 'Left', explanation: 'The left region is green.', difficulty: 'moderate', learningObjective: { _id: objectiveId },
  content: { materialImage: clone(image), selectionMode: 'single', options: ['Left', 'Right'].map((text, order) => ({ text, order,
    isCorrect: order === 0, tip: 'Compare the two visible regions.', chosenFeedback: order === 0 ? 'The left region is green.' : 'That region is blue.',
    notChosenFeedback: 'Compare this option with the actual image.' })) } });
function initializedRunnable(html) {
  const document = { baseURI: `http://create.example.test/api/create/h5p-preview/quiz/${quizId}/render`, createElement: () => ({}), getElementById: () => null };
  const sandbox = { document, URL, location: { origin: 'http://create.example.test' }, parent: { postMessage() {} }, setTimeout() {} }; sandbox.window = sandbox;
  const context = vm.createContext(sandbox), scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  vm.runInContext(scripts[0][1], context);
  const newRunnable = jest.fn(() => null);
  sandbox.H5P = { jQuery: () => ({ ready: callback => callback() }), init() {}, newRunnable, instances: [], getCrossOrigin: () => null };
  vm.runInContext(scripts.at(-1)[1], context);
  return clone(newRunnable.mock.calls[0][0]);
}
function questionParameters(runnable) {
  if (runnable.library === 'H5P.Column 1.18') return runnable.params.content[0].content.params;
  if (runnable.library === 'H5P.QuestionSet 1.20') return runnable.params.questions[0].params;
  if (runnable.library === 'H5P.InteractiveBook 1.11') return runnable.params.chapters[0].params.content[0].content.params;
  throw new Error('Unexpected native root: ' + runnable.library);
}
beforeEach(() => {
  jest.clearAllMocks(); signedIn = true;
  source = { _id: quizId, createdBy: owner, name: 'Owned material image preview', settings: { targetFormat: 'column' },
    learningObjectives: [{ _id: objectiveId }], questions: [makeQuestion()], chapters: [] };
  findOne.mockImplementation(filter => query(filter._id === quizId && filter.createdBy === owner ? { ...source, toObject: () => clone(source) } : null));
  readSnapshot.mockImplementation(async input => {
    if (input.owner !== owner || input.scopeKind !== 'quiz' || input.scopeId !== quizId
      || materialImageQuestionIdentity(input.question) !== materialImageQuestionIdentity(makeQuestion())) throw new Error('Unverified image question');
    return { image: { materialId, imageId: image.imageId, sha256: image.sha256, mime: 'image/png', width: 1, height: 1 },
      bytes: Buffer.from(pixels), question: makeQuestion(), receiptId: image.generationReceiptId, sha256: image.sha256 };
  });
});

describe('actual normal preview route resolves owned material images before native conversion', () => {
  test.each([['column', 'H5P.Column 1.18'], ['question-set', 'H5P.QuestionSet 1.20'], ['interactive-book', 'H5P.InteractiveBook 1.11']])('%s preview carries the private object binding through the real builder and HTML initializer', async (format, library) => {
    const response = await invokeRoute(`/quiz/${quizId}/render?containerMode=${format}`);
    expect(response.status).toBe(200); expect(response.type).toBe('text/html'); expect(response.text).not.toContain('Resolve this question');
    const runnable = initializedRunnable(response.text), params = questionParameters(runnable); expect(runnable.library).toBe(library);
    expect(params.media.type.library).toBe('H5P.Image 1.1'); expect(params.media.type.params.alt).toBe(image.alt);
    const url = new URL(params.media.type.params.file.path); expect(url.pathname).toBe(`/api/create/h5p-preview/material-image-assets/${image.generationReceiptId}/image`);
    expect(verifyMaterialImageQuestionPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId, receiptId: image.generationReceiptId, sha256: image.sha256 })).not.toBeNull();
    expect(params.answers.filter(answer => answer.correct).map(answer => answer.text.replace(/<[^>]*>/gu, '').trim())).toEqual(['Left']);
    expect(params.behaviour).toMatchObject({ type: 'single', enableRetry: true }); expect(readSnapshot).toHaveBeenCalledTimes(1);
    expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts;'); expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
    expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
    expect(response.text).not.toContain(pixels.toString('base64')); expect(response.text).not.toContain('imageBytes');
  });
  test('ordinary text Multiple Choice still uses its existing legacy preview', async () => {
    delete source.questions[0].content.materialImage;
    const response = await invokeRoute(`/quiz/${quizId}/render?containerMode=column`);
    expect(response.status).toBe(200); expect(response.text).toContain('h5p-question-0'); expect(readSnapshot).not.toHaveBeenCalled();
  });
  test('an image question cannot enter an unsupported normal Standalone container', async () => {
    const response = await invokeRoute(`/quiz/${quizId}/render?containerMode=standalone`);
    expect(response.status).toBe(400); expect(response.text).toContain('Choose a compatible layout'); expect(readSnapshot).not.toHaveBeenCalled();
  });
  test('invalid owned receipt blocks native rendering rather than returning an absent or forged image', async () => {
    readSnapshot.mockRejectedValue(new Error('Synthetic missing receipt'));
    const response = await invokeRoute(`/quiz/${quizId}/render?containerMode=column`);
    expect(response.status).toBe(400); expect(response.text).toContain('Activity needs review'); expect(response.text).not.toContain('Synthetic missing receipt');
    expect(response.text).not.toContain('/material-image-assets/');
  });
  test('actual Mixed Activity child route resolves the same image without relying on the whole-quiz branch', async () => {
    const token = createH5PPreviewToken({ userId: owner, quizId, questionId });
    const response = await invokeRoute(`/quiz/${quizId}/render-item/${questionId}?token=${encodeURIComponent(token)}`);
    expect(response.status).toBe(200); expect(readSnapshot).toHaveBeenCalledTimes(1);
    const params = questionParameters(initializedRunnable(response.text)); expect(params.media.type.params.alt).toBe(image.alt);
    expect(new URL(params.media.type.params.file.path).pathname).toContain('/material-image-assets/');
  });
  test('raw JSON retains no materialization authority after the successful route resolves its own clone', async () => {
    expect((await invokeRoute(`/quiz/${quizId}/render?containerMode=column`)).status).toBe(200);
    expect(() => convertQuestionToH5P(clone(source.questions[0]), {})).toThrow('Resolve this question');
  });
  test('authentication, ownership and hidden objective selection are checked before private pixels are read', async () => {
    signedIn = false; expect((await invokeRoute(`/quiz/${quizId}/render`)).status).toBe(401);
    signedIn = true; expect((await invokeRoute(`/quiz/${'9'.repeat(24)}/render`)).status).toBe(404);
    expect((await invokeRoute(`/quiz/${quizId}/render?lo=${'9'.repeat(24)}`)).status).toBe(400);
    expect(readSnapshot).not.toHaveBeenCalled();
  });
});
