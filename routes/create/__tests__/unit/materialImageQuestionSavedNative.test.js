import { describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { createMaterialImageQuestionSavedNative, MATERIAL_IMAGE_SAVED_NATIVE_VERSION } from '../../services/materialImageQuestionSavedNative.js';
import { materialImageQuestionIdentity, materialImageSHA, MATERIAL_IMAGE_QUESTION_VERSION, MATERIAL_IMAGE_REVIEW_POLICY_VERSION } from '../../services/materialImageQuestionContracts.js';
import { MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION } from '../../services/materialImageQuestionDocumentService.js';

const owner = '1'.repeat(24), sessionId = '2'.repeat(24), materialId = '3'.repeat(24), receiptId = 'a'.repeat(32);
const pixels = Buffer.from('immutable synthetic PNG pixel snapshot');
const image = { version: MATERIAL_IMAGE_QUESTION_VERSION, materialId, imageId: `mi_${'4'.repeat(32)}`, sha256: materialImageSHA(pixels),
  generationReceiptId: receiptId, mime: 'image/png', width: 40, height: 20, alt: 'Two containers with colored markers.' };
const clone = value => JSON.parse(JSON.stringify(value));
function setup() {
  const session = { _id: sessionId, owner, title: 'Inspect the material image' };
  const question = { type: 'multiple-choice', questionText: 'Which container is red?', correctAnswer: 'Left', explanation: 'The left marker is red.',
    reviewSummary: { policyVersion: MATERIAL_IMAGE_REVIEW_POLICY_VERSION },
    content: { materialImage: clone(image), selectionMode: 'single', options: ['Left', 'Right'].map((text, order) => ({ text, order,
      isCorrect: order === 0, tip: 'Compare the colors.', chosenFeedback: 'Check that visible marker.', notChosenFeedback: 'Compare the two visible markers.' })) } };
  const reference = { version: MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION, scopeKind: 'authoring-session', scopeId: sessionId,
    receiptId, questionHash: materialImageQuestionIdentity(question), question };
  const contract = { library: 'H5P.MultiChoice 1.16', reviewPolicyVersion: MATERIAL_IMAGE_REVIEW_POLICY_VERSION,
    materialImage: { materialId, imageId: image.imageId, sha256: image.sha256 }, materialImageQuestion: reference };
  const expected = { library: 'H5P.MultiChoice 1.16', metadata: { title: session.title, mainLibrary: 'H5P.MultiChoice', license: 'U', language: 'en', embedTypes: ['iframe'] },
    parameters: { question: '<p>Which container is red?</p>', media: { disableImageZooming: false,
      type: { library: 'H5P.Image 1.1', params: { file: { path: 'media/material-images/original.png', mime: 'image/png', width: 40, height: 20 },
        decorative: false, alt: image.alt, title: '' }, metadata: { title: 'Course material image', license: 'U' } } },
      answers: [{ text: 'Left\n', correct: true, tipsAndFeedback: { tip: 'Compare.', chosenFeedback: 'Red.', notChosenFeedback: 'Choose red.' } },
        { text: 'Right\n', correct: false, tipsAndFeedback: { tip: 'Compare.', chosenFeedback: 'Blue.', notChosenFeedback: 'Correctly skipped.' } }],
      behaviour: { enableRetry: true, enableSolutionsButton: true, type: 'single', randomAnswers: true }, UI: { checkAnswerButton: 'Check' }, overallFeedback: [] },
    packaging: { materialImageQuestion: clone(reference) } };
  const metadata = { ...clone(expected.metadata), preloadedDependencies: [{ machineName: 'H5P.MultiChoice', majorVersion: 1, minorVersion: 16 },
    { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }] };
  const current = { library: expected.library, params: { params: clone(expected.parameters), metadata: clone(metadata) } };
  current.params.params.media.type.params.file.path = 'images/sdk-owned-123.png';
  const record = { owner, authoringSessionId: sessionId, lumiContentId: 'saved-content', mainLibrary: 'H5P.MultiChoice', title: session.title };
  const findOwnedContent = jest.fn(async () => record), assertActive = jest.fn(async () => {}), user = { id: 'system-reader' };
  const buildDocument = jest.fn(async input => {
    if (materialImageQuestionIdentity(input.question) !== reference.questionHash || input.owner !== owner || input.scopeId !== sessionId) throw new Error('Wrong immutable receipt');
    return clone(expected);
  });
  const editor = { getContent: jest.fn(async () => clone(current)), findLibrariesInParameters: jest.fn(() => []),
    generateContentMetadata: jest.fn(async () => clone(metadata)), contentManager: {
      getContentFileStream: jest.fn(async () => Readable.from([pixels.subarray(0, 9), pixels.subarray(9)])),
      listContentFiles: jest.fn(async () => ['images/sdk-owned-123.png']) } };
  const assertSaved = createMaterialImageQuestionSavedNative({ findOwnedContent, editorForRead: () => editor,
    userForRead: () => user, buildDocument });
  const input = overrides => ({ session, contract, contentId: 'saved-content', assertActive, ...overrides });
  return { session, question, reference, contract, expected, current, record, findOwnedContent, assertActive, editor, buildDocument, assertSaved, input };
}

describe('Accept verifies actual saved native image bytes and full question parameters', () => {
  test('allows only the SDK image filename mapping and returns a JSON-safe immutable resource manifest', async () => {
    const state = setup(), result = await state.assertSaved(state.input());
    expect(result).toMatchObject({ version: MATERIAL_IMAGE_SAVED_NATIVE_VERSION, contentId: 'saved-content', receiptId,
      path: 'images/sdk-owned-123.png', sha256: image.sha256, bytes: pixels.length });
    expect(result.parametersHash).toMatch(/^[a-f0-9]{64}$/u); expect(result.metadataHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(result)).not.toContain(pixels.toString('base64')); expect(state.editor.getContent).toHaveBeenCalledTimes(2);
    expect(state.findOwnedContent).toHaveBeenCalledTimes(2); expect(state.assertActive.mock.calls.length).toBeGreaterThan(3);
    expect(state.editor.generateContentMetadata.mock.calls[0][1]).toMatchObject({ machineName: 'H5P.MultiChoice', majorVersion: 1, minorVersion: 16 });
  });
  test.each(['root-library', 'image-library', 'question', 'key', 'feedback', 'alt', 'dimensions', 'mime', 'retry', 'additional-setting'])('unchanged receipt does not excuse tampered saved %s', async field => {
    const state = setup(), params = state.current.params.params;
    if (field === 'root-library') state.current.library = 'H5P.TrueFalse 1.8';
    if (field === 'image-library') params.media.type.library = 'H5P.Video 1.6';
    if (field === 'question') params.question = '<p>A different question</p>';
    if (field === 'key') params.answers[1].correct = true;
    if (field === 'feedback') params.answers[0].tipsAndFeedback.chosenFeedback = 'Wrong feedback';
    if (field === 'alt') params.media.type.params.alt = 'The opposite image';
    if (field === 'dimensions') params.media.type.params.file.width = 400;
    if (field === 'mime') params.media.type.params.file.mime = 'text/html';
    if (field === 'retry') params.behaviour.enableRetry = false;
    if (field === 'additional-setting') params.behaviour.unreviewed = true;
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
    expect(state.editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
  });
  test.each(['../foreign.png', '/private/foreign.png', 'https://example.invalid/a.png', 'images/pending.png#tmp'])('unsafe saved path %s is rejected', async path => {
    const state = setup(); state.current.params.params.media.type.params.file.path = path;
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
  });
  test('an extra native image or inventory file is rejected', async () => {
    const state = setup(); state.current.params.params.otherImage = { path: 'images/extra.png' };
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
    delete state.current.params.params.otherImage;
    state.editor.contentManager.listContentFiles.mockResolvedValue(['images/sdk-owned-123.png', 'images/extra.png']);
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
  });
  test('replacing saved image bytes is rejected while the completed receipt is unchanged', async () => {
    const state = setup(); state.editor.contentManager.getContentFileStream.mockResolvedValue(Readable.from([Buffer.from('different pixels')]));
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
  });
  test.each(['owner', 'session', 'main-library', 'title', 'license', 'dependency'])('owned content and SDK metadata retain exact %s', async field => {
    const state = setup();
    if (field === 'owner') state.record.owner = '9'.repeat(24);
    if (field === 'session') state.record.authoringSessionId = '9'.repeat(24);
    if (field === 'main-library') state.record.mainLibrary = 'H5P.TrueFalse';
    if (field === 'title') state.record.title = 'Foreign title';
    if (field === 'license') state.current.params.metadata.license = 'CC BY';
    if (field === 'dependency') state.current.params.metadata.preloadedDependencies = [];
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
  });
  test('a parameter race between before/after reads is rejected', async () => {
    const state = setup(); let reads = 0;
    state.editor.getContent.mockImplementation(async () => { const current = clone(state.current); if (++reads > 1) current.params.params.answers[0].correct = false; return current; });
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
  });
  test('a removed owner record or lost execution lease cannot pass verification', async () => {
    const state = setup(); state.findOwnedContent.mockResolvedValueOnce(state.record).mockResolvedValueOnce(null);
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
    const cancelled = setup(); cancelled.assertActive.mockRejectedValue(new Error('Cancelled execution'));
    await expect(cancelled.assertSaved(cancelled.input())).rejects.toThrow('Cancelled'); expect(cancelled.editor.getContent).not.toHaveBeenCalled();
  });
  test('a stale receipt or approved-image pin cannot certify another visual question', async () => {
    const state = setup(); state.contract.materialImage.sha256 = 'f'.repeat(64);
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
    expect(state.buildDocument).not.toHaveBeenCalled();
  });
  test('a completed v1 native receipt remains historical evidence and cannot certify a new save or acceptance', async () => {
    const state = setup(); state.contract.reviewPolicyVersion = 'material-image-vision-review-v1';
    state.question.reviewSummary.policyVersion = 'material-image-vision-review-v1';
    await expect(state.assertSaved(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_SAVED_NATIVE' });
    expect(state.findOwnedContent).not.toHaveBeenCalled(); expect(state.buildDocument).not.toHaveBeenCalled();
  });
});
