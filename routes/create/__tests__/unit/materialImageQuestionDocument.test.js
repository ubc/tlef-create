import { describe, expect, jest, test } from '@jest/globals';
import { createMaterialImageQuestionDocumentService, getMaterializedMaterialImageMedia } from '../../services/materialImageQuestionDocumentService.js';
import { materialImageSHA, MATERIAL_IMAGE_QUESTION_VERSION, materialImageQuestionIdentity } from '../../services/materialImageQuestionContracts.js';
import { convertQuestionToH5P, generateH5PQuestionSet } from '../../services/h5pExportService.js';
import { formatContentForDatabase } from '../../services/questionContentService.js';
import Question from '../../models/Question.js';

const owner = '111111111111111111111111', scopeId = '222222222222222222222222', materialId = '333333333333333333333333';
const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
const reference = { version: MATERIAL_IMAGE_QUESTION_VERSION, materialId, imageId: 'page-1', sha256: materialImageSHA(pixels),
  generationReceiptId: 'a'.repeat(32), mime: 'image/png', width: 1, height: 1, alt: 'Two containers have differently colored markers.' };
const question = () => ({ _id: '444444444444444444444444', type: 'multiple-choice', questionText: 'Which marker in the image is red?',
  correctAnswer: 'Left', explanation: 'The red marker is on the left.', content: { selectionMode: 'single', materialImage: structuredClone(reference),
    options: ['Left', 'Right'].map((text, order) => ({ text, order, isCorrect: order === 0, tip: 'Compare the markers.',
      chosenFeedback: order === 0 ? 'The left marker is red.' : 'The right marker is blue.', notChosenFeedback: 'Compare the two visible markers.' })) } });
function setup() {
  const readSnapshot = jest.fn(async input => {
    if (input.owner !== owner || input.scopeId !== scopeId || !['quiz', 'authoring-session'].includes(input.scopeKind)
      || input.question && materialImageQuestionIdentity(input.question) !== materialImageQuestionIdentity(question())) throw new Error('Wrong owned snapshot');
    return { image: { materialId, imageId: 'page-1', sha256: reference.sha256, mime: 'image/png', width: 1, height: 1 },
      bytes: Buffer.from(pixels), question: question(), receiptId: reference.generationReceiptId, sha256: reference.sha256 };
  });
  return { readSnapshot, ...createMaterialImageQuestionDocumentService({ readSnapshot }) };
}

describe('immutable material images in normal containers and native H5P storage', () => {
  test('Column/Book conversion and Question Set keep the same native Image media and scored text options', async () => {
    const state = setup(), result = await state.materializeMaterialImageQuestions({ _id: scopeId, createdBy: owner, questions: [question()] });
    const resolved = result.quiz.questions[0], columnChild = convertQuestionToH5P(resolved, {}), questionSet = generateH5PQuestionSet([resolved]);
    expect(columnChild.library).toBe('H5P.MultiChoice 1.16'); expect(columnChild.params.media.type.library).toBe('H5P.Image 1.1');
    expect(columnChild.params.media.type.params).toMatchObject({ decorative: false, alt: reference.alt,
      file: { mime: 'image/png', width: 1, height: 1 } });
    expect(questionSet.questions[0].params.media).toEqual(columnChild.params.media);
    expect(columnChild.params.answers.map(answer => answer.correct)).toEqual([true, false]);
    expect(result.assets[0]).toMatchObject({ path: columnChild.params.media.type.params.file.path, sha256: reference.sha256,
      materialImageReceiptId: reference.generationReceiptId, scopeKind: 'quiz', scopeId });
    expect(result.assets[0].bytes.equals(pixels)).toBe(true);
  });
  test('unresolved JSON cannot manufacture a trusted image file path', () => {
    expect(() => convertQuestionToH5P(question(), {})).toThrow('Resolve');
    expect(() => getMaterializedMaterialImageMedia(question())).toThrow('Resolve');
  });
  test('old text-only Multiple Choice preserves its output without a new media field', () => {
    const old = question(); delete old.content.materialImage;
    expect(convertQuestionToH5P(old, {}).params.media).toBeUndefined();
    expect(generateH5PQuestionSet([old]).questions[0].params.media).toEqual({ disableImageZooming: false });
  });
  test('JSON-safe native checkpoints materialize exact saved pixels only immediately before SDK persistence', async () => {
    const state = setup(), scope = { owner, scopeKind: 'authoring-session', scopeId };
    const referenceDocument = await state.buildMaterialImageNativeDocument({ question: question(), ...scope, title: 'Inspect course image' });
    expect(referenceDocument.library).toBe('H5P.MultiChoice 1.16'); expect(referenceDocument.packaging.mediaAssets).toBeUndefined();
    expect(JSON.stringify(referenceDocument)).not.toContain(pixels.toString('base64'));
    expect(referenceDocument.metadata.preloadedDependencies).toContainEqual({ machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 });
    const document = await state.materializeMaterialImageNativeDocument(referenceDocument, scope);
    expect(document.packaging.mediaAssets).toHaveLength(1); expect(document.packaging.mediaAssets[0].bytes.equals(pixels)).toBe(true);
    expect(document.parameters).toEqual(referenceDocument.parameters);
  });
  test.each(['native-key', 'native-image', 'scope', 'metadata', 'extra-asset'])('native %s modifications cannot pass the reviewed document boundary', async change => {
    const state = setup(), scope = { owner, scopeKind: 'authoring-session', scopeId };
    const document = await state.buildMaterialImageNativeDocument({ question: question(), ...scope, title: 'Inspect course image' });
    if (change === 'native-key') document.parameters.answers[0].correct = false;
    if (change === 'native-image') document.parameters.media.type.params.file.path = 'private/foreign.png';
    if (change === 'scope') document.packaging.materialImageQuestion.scopeId = '5'.repeat(24);
    if (change === 'metadata') document.metadata.license = 'CC BY';
    if (change === 'extra-asset') document.packaging.mediaAssets = [{ path: 'another.png' }];
    await expect(state.materializeMaterialImageNativeDocument(document, scope)).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_DOCUMENT' });
  });
  test('normal database formatter keeps only a well-formed generated image reference', () => {
    const current = question(); expect(formatContentForDatabase(current, 'multiple-choice').materialImage).toEqual(reference);
    current.content.materialImage.url = 'https://example.invalid/foreign.png';
    expect(() => formatContentForDatabase(current, 'multiple-choice')).toThrow('reference');
  });
  test('Question schema retains visual review provenance and typed image evidence references', () => {
    const model = new Question({ ...question(), quiz: scopeId, createdBy: owner, difficulty: 'moderate', generationMetadata: {
      materialImageGenerationReceiptId: reference.generationReceiptId, sourceReferences: [{ materialId, materialImageId: reference.imageId, materialImageSha256: reference.sha256 }],
      reviewSummary: { kind: 'semantic', policyVersion: 'material-image-vision-review-v1', mediaInspection: 'vision-performed', imageSHA256: reference.sha256,
        materialImageGenerationReceiptId: reference.generationReceiptId, visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true } } } });
    expect(model.toObject().content.materialImage).toEqual(reference);
    expect(model.toObject().generationMetadata.sourceReferences[0]).toMatchObject({ materialImageId: 'page-1', materialImageSha256: reference.sha256 });
    expect(model.toObject().generationMetadata.reviewSummary).toMatchObject({ mediaInspection: 'vision-performed', imageSHA256: reference.sha256,
      visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true } });
  });
  test('a loaded reviewed image question cannot remove its image and provenance to bypass validation', async () => {
    const loaded = Question.hydrate({ ...question(), quiz: scopeId, createdBy: owner, difficulty: 'moderate' });
    expect(loaded.$locals.materialImageWasPresent).toBe(true);
    loaded.content.materialImage = undefined; loaded.generationMetadata = {};
    await expect(loaded.validate()).rejects.toMatchObject({ errors: { 'content.materialImage': { message: 'Generate and review a new image question instead of removing its reviewed image.' } } });
  });
});
