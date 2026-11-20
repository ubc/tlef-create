import { assertMaterialImagePrintableExport } from '../../services/materialImageExportPolicy.js';
import { jest } from '@jest/globals';
import { normalizeMaterialImageSelection, validateMaterialImagePlanBindings } from '../../services/materialImagePlanBindings.js';
import { normalizeGenerationConfigs } from '../../services/questionBatchGeneration.js';
import { requestsMaterialImageQuestion, proposeNativeMaterialImage, validateNativeMaterialImage,
  buildMaterialImageNativeCandidate } from '../../services/authoring/materialImageNativeAuthoring.js';
import { createMaterialImageQuestionPreviewToken, verifyMaterialImageQuestionPreviewToken,
  createMaterialImageQuestionPreviewResolver, createMaterialImageQuestionPreviewURLs } from '../../services/materialImageQuestionPreviewAssets.js';

const owner = 'a'.repeat(24), quizId = 'b'.repeat(24), materialId = 'c'.repeat(24), sessionId = 'd'.repeat(24);
const image = { materialId, imageId: `mi_${'e'.repeat(32)}`, sha256: 'f'.repeat(64) };
const quiz = { _id: quizId, createdBy: owner, materials: [{ _id: materialId }] };
const session = { _id: sessionId, owner, materialIds: [materialId], courseId: '1'.repeat(24) };

describe('material image workflow source boundaries', () => {
  test('normalization keeps identifiers only and refuses paths, wrong hashes and unknown fields', () => {
    expect(normalizeMaterialImageSelection(image)).toEqual(image);
    for (const value of [{ ...image, path: '/tmp/secret' }, { ...image, sha256: 'bad' }, { ...image, imageId: '../x' }, null]) {
      expect(() => normalizeMaterialImageSelection(value)).toThrow();
    }
  });
  test('persistent job input retains image and its hash without changing ordinary text configs', () => {
    expect(normalizeGenerationConfigs([{ questionType: 'multiple-choice', selectionMode: 'single', materialImage: image }])[0].materialImage).toEqual(image);
    expect(normalizeGenerationConfigs([{ questionType: 'multiple-choice' }])).toEqual([{ questionType: 'multiple-choice' }]);
    for (const config of [{ questionType: 'true-false', materialImage: image }, { questionType: 'multiple-choice', selectionMode: 'multiple', materialImage: image }]) {
      expect(() => normalizeGenerationConfigs([config])).toThrow();
    }
  });
  test('preflight checks current quiz selection and reads each exact owned pin once', async () => {
    const readImage = jest.fn(async () => ({}));
    await validateMaterialImagePlanBindings([{ type: 'multiple-choice', materialImage: image }, { type: 'multiple-choice', materialImage: image }], { owner, quizId, quiz, readImage });
    expect(readImage).toHaveBeenCalledTimes(1);
    expect(readImage.mock.calls[0][0]).toMatchObject({ ownerId: owner, materialIds: [materialId], expectedSha256: image.sha256 });
    await expect(validateMaterialImagePlanBindings([{ type: 'multiple-choice', materialImage: image }], { owner, quizId, quiz: { ...quiz, materials: [] }, readImage })).rejects.toThrow();
    await expect(validateMaterialImagePlanBindings([{ type: 'multiple-choice', selectionMode: 'multiple', materialImage: image }], { owner, quizId, quiz, readImage })).rejects.toThrow();
  });
  test.each(['Generate an image-based question', 'Use the image from uploaded materials', '根据材料图片出一道选择题', '看图选择正确答案', '请生成一道图片题', '生成图像题', '用图片生成一道单选题'])('native image intent: %s', text => expect(requestsMaterialImageQuestion(text)).toBe(true));
  test.each(['Make a text question without images', '不要使用图片', 'Create a normal text question'])('ordinary text intent stays unchanged: %s', text => expect(requestsMaterialImageQuestion(text)).toBe(false));
  test('native proposal pins a real available PDF page and exposes the choice before approval', async () => {
    const listImages = jest.fn(async () => [
      { ...image, materialName: 'Course PDF', sourceKind: 'pdf-page-render', pageNumber: 1 },
      { ...image, imageId: `mi_${'2'.repeat(32)}`, materialName: 'Course PDF', sourceKind: 'pdf-page-render', pageNumber: 2 }
    ]);
    const result = await proposeNativeMaterialImage({ session, library: 'H5P.MultiChoice 1.16', instructions: 'Generate image-based question using page 2.', context: {}, listImages });
    expect(result.pageNumber).toBe(2); expect(result.sha256).toBe(image.sha256);
    await expect(proposeNativeMaterialImage({ session, library: 'H5P.TrueFalse 1.8', instructions: 'Create image-based question', context: {}, listImages })).rejects.toThrow();
    await expect(proposeNativeMaterialImage({ session, library: 'H5P.MultiChoice 1.16', instructions: 'Create image-based question', context: {}, listImages: async () => [] })).rejects.toThrow();
  });
  test('native freshness refuses changed/foreign image before any generation', async () => {
    const readImage = jest.fn(async () => ({}));
    await validateNativeMaterialImage({ session, contract: { library: 'H5P.MultiChoice 1.16', materialImage: image }, readImage });
    expect(readImage.mock.calls[0][0].expectedSha256).toBe(image.sha256);
    await expect(validateNativeMaterialImage({ session: { ...session, materialIds: [] }, contract: { library: 'H5P.MultiChoice 1.16', materialImage: image }, readImage })).rejects.toThrow();
    expect(readImage).toHaveBeenCalledTimes(1);
  });
  test('native builder passes actual owned image and all material RAG metadata to shared draft/review', async () => {
    const question = { reviewSummary: { mediaInspection: 'vision-performed' }, sourceReferences: [{ materialId }] };
    const generate = jest.fn(async () => ({ questionData: question }));
    const fresh = jest.fn(async () => {});
    const result = await buildMaterialImageNativeCandidate({ session, run: { _id: '3'.repeat(24) }, plan: { materialImage: image, instructions: 'Read the image' },
      context: { sources: [{ materialId, excerpt: 'Source fact', pageNumber: 2 }], objectives: [{ id: 'goal-1', text: 'Interpret the visual' }] },
      fresh, generate, buildDocument: async () => ({ packaging: { materialImageQuestion: { receiptId: '4'.repeat(32) } } }) });
    expect(generate.mock.calls[0][0]).toMatchObject({ owner, scopeKind: 'authoring-session', scopeId: sessionId, imageRef: image,
      relevantContent: [{ content: 'Source fact', metadata: { materialId, pageNumber: 2 } }], requiredLearningGoals: [{ id: 'goal-1', text: 'Interpret the visual' }] });
    expect(result.reviewSummary.mediaInspection).toBe('vision-performed'); expect(fresh).toHaveBeenCalledTimes(2);
  });
});

describe('saved image preview capabilities', () => {
  const claims = { userId: owner, quizId, questionId: '5'.repeat(24), receiptId: '6'.repeat(32), sha256: image.sha256 };
  test('token binds exact owner/question/image and expires', () => {
    const token = createMaterialImageQuestionPreviewToken(claims, { now: 1000 });
    expect(verifyMaterialImageQuestionPreviewToken(token, claims, { now: 2000 })).toMatchObject(claims);
    expect(verifyMaterialImageQuestionPreviewToken(token, { sha256: '7'.repeat(64) }, { now: 2000 })).toBeNull();
    expect(verifyMaterialImageQuestionPreviewToken(token, {}, { now: 301001 })).toBeNull();
    expect(verifyMaterialImageQuestionPreviewToken(token + 'x', {}, { now: 2000 })).toBeNull();
  });
  test('a token alone cannot read an unpublished or substituted question', async () => {
    const token = createMaterialImageQuestionPreviewToken(claims, { now: 1000 });
    const readSnapshot = jest.fn(async () => ({}));
    const resolve = createMaterialImageQuestionPreviewResolver({ findQuestions: async () => [], readSnapshot });
    await expect(resolve(token, {}, { now: 2000 })).rejects.toMatchObject({ status: 404 });
    expect(readSnapshot).not.toHaveBeenCalled();
  });
  test('published matching image uses immutable receipt snapshot and verifies its result', async () => {
    const token = createMaterialImageQuestionPreviewToken(claims, { now: 1000 });
    const question = { _id: claims.questionId, type: 'multiple-choice', content: { materialImage: { generationReceiptId: claims.receiptId, sha256: claims.sha256 } } };
    const readSnapshot = jest.fn(async () => ({ receiptId: claims.receiptId, sha256: claims.sha256, bytes: Buffer.from('test'), image: { mime: 'image/png' } }));
    const resolve = createMaterialImageQuestionPreviewResolver({ findQuestions: async () => [question], readSnapshot });
    expect((await resolve(token, {}, { now: 2000 })).mime).toBe('image/png');
    expect(readSnapshot.mock.calls[0][0]).toMatchObject({ owner, scopeKind: 'quiz', scopeId: quizId, question });
    const urls = createMaterialImageQuestionPreviewURLs({ packaging: { mediaAssets: [{ path: 'image.png', questionId: claims.questionId,
      materialImageReceiptId: claims.receiptId, sha256: claims.sha256 }, { path: 'other', receiptId: 'audio' }] } }, { owner, quizId });
    expect(Object.keys(urls)).toEqual(['image.png']);
  });
});


describe('required material images cannot disappear from print exports', () => {
  test('text-only exports remain available', () => {
    expect(() => assertMaterialImagePrintableExport({ questions: [{ type: 'multiple-choice', content: { options: [] } }] })).not.toThrow();
  });
  test('a visual question produces an explicit H5P recovery message before output', () => {
    expect(() => assertMaterialImagePrintableExport({ questions: [{ type: 'multiple-choice', content: { materialImage: image } }] })).toThrow(/Use H5P export/);
    try { assertMaterialImagePrintableExport({ questions: [{ content: { materialImage: image } }] }); }
    catch (error) { expect(error).toMatchObject({ status: 422, code: 'MATERIAL_IMAGE_PRINT_EXPORT_UNAVAILABLE' }); }
  });
});
