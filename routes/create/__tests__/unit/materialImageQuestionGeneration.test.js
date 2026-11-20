import { describe, expect, jest, test } from '@jest/globals';
import { createMaterialImageQuestionGenerationService } from '../../services/materialImageQuestionGenerationService.js';
import { materialImageSHA, MATERIAL_IMAGE_QUESTION_VERSION, MATERIAL_IMAGE_REVIEW_POLICY_VERSION,
  MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION } from '../../services/materialImageQuestionContracts.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
import { createMaterialImageQuestionDocumentService } from '../../services/materialImageQuestionDocumentService.js';

const owner = '111111111111111111111111', scopeId = '222222222222222222222222', materialId = '333333333333333333333333';
const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
const image = { materialId, imageId: 'page-1', sha256: materialImageSHA(pixels), mimeType: 'image/png', width: 1, height: 1,
  materialName: 'Synthetic visual material', sourceFile: 'synthetic.pdf', context: 'The left container has a red marker.', caption: '',
  sourceReference: { materialId, materialName: 'Synthetic visual material', sourceFile: 'synthetic.pdf', pageNumber: 1, pageStart: 1, pageEnd: 1,
    excerpt: 'The left container has a red marker.', materialImageId: 'page-1', materialImageSha256: materialImageSHA(pixels) } };
const draft = () => ({ questionText: 'Which container in the image has a red marker?',
  options: [true, false, false].map((isCorrect, index) => ({ text: ['Left container', 'Right container', 'Both containers'][index], isCorrect,
    tip: 'Compare the markers in the image.', chosenFeedback: isCorrect ? 'The left marker is red.' : 'Compare that marker with the red marker.',
    notChosenFeedback: isCorrect ? 'The left container has the red marker.' : 'This option does not identify the red marker.' })),
  correctAnswer: 'Left container', explanation: 'The visible red marker belongs to the left container.', alt: 'Two containers with differently colored markers.' });
const verdict = () => ({ ...Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(key => [key, true])),
  imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true, issues: [], goalCoverage: [{ id: 'goal-red', isCovered: true }],
  optionFeedbackChecks: draft().options.map((_option, optionIndex) => ({ optionIndex, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true })) });
const clone = value => {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
  return value;
};
function memoryReceipts() {
  const records = new Map();
  const matches = (record, query) => Object.entries(query).every(([key, value]) => record[key] === value);
  return { records, createIndexes: jest.fn(async () => {}),
    findOne: jest.fn(async query => clone([...records.values()].find(value => matches(value, query)) || null)),
    create: jest.fn(async record => {
      if ([...records.values()].some(value => ['owner', 'scopeKind', 'scopeId', 'requestId', 'questionId'].every(key => value[key] === record[key]))) throw Object.assign(new Error('Duplicate operation'), { code: 11000 });
      records.set(record._id, clone(record)); return clone(record);
    }),
    deleteMany: jest.fn(async () => ({ deletedCount: 1 })),
    updateOne: jest.fn(async (query, update) => {
      const record = [...records.values()].find(value => matches(value, query));
      if (!record) return { matchedCount: 0 };
      Object.assign(record, clone(update.$set)); return { matchedCount: 1 };
    }) };
}
function setup() {
  const receipts = memoryReceipts(), readImage = jest.fn(async () => ({ image: clone(image), bytes: Buffer.from(pixels) }));
  const assertOwnedScope = jest.fn(async () => {}), guard = jest.fn(async () => {});
  const completeVision = jest.fn(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'material_image_single_choice' ? draft() : verdict()),
    model: 'synthetic-vision', usage: { input_tokens: 20, output_tokens: 10, total_tokens: 30 },
    metadata: { imageSHA256s: [image.sha256], retries: 0 } }));
  const service = createMaterialImageQuestionGenerationService({ receipts, readImage, completeVision, assertOwnedScope });
  const input = overrides => ({ owner, scopeKind: 'quiz', scopeId, requestId: 'synthetic-stable-request', questionId: 'image-item', materialIds: [materialId],
    imageRef: { materialId, imageId: image.imageId, sha256: image.sha256 }, relevantContent: [{ content: 'The marker colors identify each container.', metadata: { materialId, pageNumber: 1 } }],
    learningObjective: 'Identify a colored marker in a diagram.', requiredLearningGoals: [{ id: 'goal-red', text: 'Identify the red-marked container in a diagram.' }],
    instructorRequest: 'Ask one image question with three text options.', guard, ...overrides });
  return { receipts, readImage, assertOwnedScope, completeVision, service, input, guard };
}

describe('owned material pixels to independently reviewed single-answer question', () => {
  test('both prompts specify all four learner feedback actions and review preserves the exact indexed draft cases', async () => {
    const state = setup(); await state.service.generateReviewedMaterialImageQuestion(state.input());
    for (const [options] of state.completeVision.mock.calls) {
      for (const phrase of ['Correct option, selected:', 'Correct option, not selected:', 'Incorrect option, selected:', 'Incorrect option, not selected:']) expect(options.prompt).toContain(phrase);
    }
    const review = state.completeVision.mock.calls[1][0], task = JSON.parse(review.prompt.split('TASK DATA: ').at(-1));
    expect(task.optionFeedbackCases).toEqual(draft().options.map((option, optionIndex) => ({ optionIndex, optionText: option.text, isCorrect: option.isCorrect,
      chosenFeedback: option.chosenFeedback, notChosenFeedback: option.notChosenFeedback,
      selectedAction: option.isCorrect ? 'Learner selected the correct option.' : 'Learner selected an incorrect option.',
      unselectedAction: option.isCorrect ? 'Learner omitted the correct option.' : 'Learner excluded an incorrect option.' })));
    expect(review.jsonSchema.schema.properties.optionFeedbackChecks).toMatchObject({ minItems: 3, maxItems: 3 });
  });
  test('the observed contradictory Green omitted-option feedback is rejected through its independent false branch verdict', async () => {
    // Exact learner text observed in the first real run, recorded in the independent quality audit.
    // This verifies fail-closed verdict handling; it does not pretend to prove natural-language correctness deterministically.
    const state = setup(), bad = draft(); bad.options[0].text = 'Green'; bad.correctAnswer = 'Green';
    bad.options[0].notChosenFeedback = 'This is not the colour shown on the left; compare the panel’s two halves.';
    const rejected = verdict(); rejected.optionFeedbackChecks[0].notChosenFeedbackIsConsistent = false;
    state.completeVision.mockImplementation(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'material_image_single_choice' ? bad : rejected) }));
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_REVIEW' });
    expect([...state.receipts.records.values()][0].phase).toBe('failed'); expect(state.completeVision).toHaveBeenCalledTimes(2);
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_FAILED' });
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('completed v1 snapshot and preview/export materialization preserve exact content/pixels without repurchase or fabricated checks', async () => {
    const state = setup(), generated = await state.service.generateReviewedMaterialImageQuestion(state.input()), record = [...state.receipts.records.values()][0];
    record.policyVersion = MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION; record.inputHash = 'original-legacy-operation-hash';
    for (const review of [record.result.reviewSummary, record.result.generationMetadata.reviewSummary]) {
      review.policyVersion = MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION; delete review.optionFeedbackChecks;
    }
    const expected = clone(record.result); state.completeVision.mockClear(); state.readImage.mockClear();
    state.readImage.mockRejectedValue(new Error('Original source was removed.'));
    const saved = await state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: generated.questionData.content, question: expected });
    expect(saved.question).toEqual(expected); expect(saved.bytes.equals(pixels)).toBe(true);
    expect(saved.question.reviewSummary.policyVersion).toBe(MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION); expect(saved.question.reviewSummary.optionFeedbackChecks).toBeUndefined();
    const documents = createMaterialImageQuestionDocumentService({ readSnapshot: state.service.readMaterialImageQuestionSnapshot });
    const resolved = await documents.materializeMaterialImageQuestions({ _id: scopeId, createdBy: owner, questions: [expected] });
    expect(resolved.quiz.questions[0]).toEqual(expected); expect(resolved.assets[0].bytes.equals(pixels)).toBe(true);
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_OPERATION_CHANGED' });
    expect(state.readImage).not.toHaveBeenCalled(); expect(state.completeVision).not.toHaveBeenCalled();
  });
  test.each(['missing', 'duplicate', 'false', 'string', 'unknown-index'])('a stored v2 %s branch check cannot be served as reviewed', async field => {
    const state = setup(), result = await state.service.generateReviewedMaterialImageQuestion(state.input()), record = [...state.receipts.records.values()][0];
    const values = record.result.reviewSummary.optionFeedbackChecks;
    if (field === 'missing') values.pop(); if (field === 'duplicate') values[1].optionIndex = 0;
    if (field === 'false') values[0].notChosenFeedbackIsConsistent = false;
    if (field === 'string') values[0].chosenFeedbackIsConsistent = 'true';
    if (field === 'unknown-index') values[0].optionIndex = 4;
    await expect(state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: result.questionData.content, question: result.questionData }))
      .rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INTEGRITY' });
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('a v1 receipt cannot be relabelled v2 or gain invented per-option review checks', async () => {
    const state = setup(), result = await state.service.generateReviewedMaterialImageQuestion(state.input()), record = [...state.receipts.records.values()][0];
    record.policyVersion = MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION; record.result.reviewSummary.policyVersion = MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION;
    await expect(state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: result.questionData.content, question: result.questionData }))
      .rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INTEGRITY' });
    delete record.result.reviewSummary.optionFeedbackChecks; record.policyVersion = MATERIAL_IMAGE_REVIEW_POLICY_VERSION;
    await expect(state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: result.questionData.content, question: result.questionData }))
      .rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INTEGRITY' });
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('draft and independent review receive identical actual pixels after a durable private copy', async () => {
    const state = setup();
    state.completeVision.mockImplementation(async options => {
      const record = [...state.receipts.records.values()][0];
      expect(Buffer.isBuffer(record.imageBytes)).toBe(true); expect(record.imageBytes.equals(pixels)).toBe(true);
      expect(options.images[0].bytes.equals(pixels)).toBe(true); expect(options.images[0].sha256).toBe(image.sha256);
      expect(options.prompt).not.toContain(pixels.toString('base64'));
      expect(record.phase).toBe(options.jsonSchema.name === 'material_image_single_choice' ? 'draft-started' : 'review-started');
      return { content: JSON.stringify(record.phase === 'draft-started' ? draft() : verdict()), model: 'synthetic-vision', usage: { total_tokens: 30 } };
    });
    const result = await state.service.generateReviewedMaterialImageQuestion(state.input());
    expect(result.questionData).toMatchObject({ type: 'multiple-choice', correctAnswer: 'Left container',
      content: { selectionMode: 'single', materialImage: { version: MATERIAL_IMAGE_QUESTION_VERSION, materialId, imageId: 'page-1', sha256: image.sha256 } },
      reviewSummary: { mediaInspection: 'vision-performed', visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true },
        goalCoverage: [{ id: 'goal-red', isCovered: true }] } });
    expect(result.questionData.sourceReferences[0]).toEqual(image.sourceReference);
    expect(result.tokenUsage.totalTokens).toBe(60); expect(state.completeVision).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain(pixels.toString('base64'));
    expect([...state.receipts.records.values()][0].phase).toBe('completed');
  });
  test('completed replay and snapshot serving buy no model calls and survive original material deletion', async () => {
    const state = setup(), first = await state.service.generateReviewedMaterialImageQuestion(state.input());
    state.readImage.mockRejectedValue(new Error('Original source was deleted'));
    const again = await state.service.generateReviewedMaterialImageQuestion(state.input()); expect(again.reused).toBe(true);
    const saved = await state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: first.questionData.content, question: first.questionData });
    expect(saved.bytes.equals(pixels)).toBe(true); expect(saved.question).toEqual(first.questionData); expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('an adapter cannot mutate the immutable stored pixels passed to later review', async () => {
    const state = setup(); state.completeVision.mockImplementationOnce(async options => {
      options.images[0].bytes[0] ^= 1; return { content: JSON.stringify(draft()) };
    });
    await state.service.generateReviewedMaterialImageQuestion(state.input());
    expect(state.completeVision.mock.calls[1][0].images[0].bytes.equals(pixels)).toBe(true);
    expect([...state.receipts.records.values()][0].imageBytes.equals(pixels)).toBe(true);
  });
  test('native authoring sessions use the same owned generation contract', async () => {
    const state = setup(); const result = await state.service.generateReviewedMaterialImageQuestion(state.input({ scopeKind: 'authoring-session' }));
    expect([...state.receipts.records.values()][0]).toMatchObject({ owner, scopeKind: 'authoring-session', scopeId, phase: 'completed' });
    await expect(state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: result.questionData.content })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_NOT_FOUND' });
  });
  test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient', 'imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous'])('a false %s check rejects the draft without automatic retries', async key => {
    const state = setup(); state.completeVision.mockImplementation(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'material_image_single_choice' ? draft() : { ...verdict(), [key]: false }) }));
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_REVIEW' });
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_FAILED' });
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test.each([[{ id: 'goal-red', isCovered: false }], [], [{ id: 'unknown-goal', isCovered: true }], [{ id: 'goal-red', isCovered: true }, { id: 'goal-red', isCovered: true }]].map(coverage => [coverage]))('goal coverage must be exact and fully true: %j', async coverage => {
    const state = setup(); state.completeVision.mockImplementation(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'material_image_single_choice' ? draft() : { ...verdict(), goalCoverage: coverage }) }));
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_REVIEW' }); expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('model cannot replace the selected image or add image URLs to its draft', async () => {
    const state = setup(); state.completeVision.mockResolvedValue({ content: JSON.stringify({ ...draft(), materialImage: { url: 'https://example.invalid/image.png' } }) });
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INVALID' }); expect(state.completeVision).toHaveBeenCalledTimes(1);
  });
  test('concurrent same operation has one durable claim', async () => {
    const state = setup(); let release, entered;
    const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
    state.completeVision.mockImplementationOnce(async () => { entered(); await gate; return { content: JSON.stringify(draft()) }; });
    const first = state.service.generateReviewedMaterialImageQuestion(state.input()); await started;
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_RECOVERY_REQUIRED' });
    release(); await first; expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test.each([1, 2])('an uncertain model phase %i is never purchased again', async callNumber => {
    const state = setup(); state.completeVision.mockImplementation(async options => {
      if (state.completeVision.mock.calls.length === callNumber) throw new Error('private-key private-provider-body');
      return { content: JSON.stringify(options.jsonSchema.name === 'material_image_single_choice' ? draft() : verdict()) };
    });
    const error = await state.service.generateReviewedMaterialImageQuestion(state.input()).catch(value => value);
    expect(error.code).toBe('MATERIAL_IMAGE_QUESTION_GENERATION_FAILED'); expect(error.message + error.stack + JSON.stringify(error)).not.toContain('private-');
    expect([...state.receipts.records.values()][0]).toMatchObject({ phase: 'failed', failure: { outcomeUncertain: true } });
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_FAILED' });
    expect(state.completeVision).toHaveBeenCalledTimes(callNumber);
  });
  test('changed request, evidence, image or scope cannot reuse a paid operation', async () => {
    const state = setup(); await state.service.generateReviewedMaterialImageQuestion(state.input());
    for (const overrides of [{ instructorRequest: 'A different question.' }, { relevantContent: [] }, { imageRef: { materialId, imageId: 'page-2', sha256: image.sha256 } }]) {
      await expect(state.service.generateReviewedMaterialImageQuestion(state.input(overrides))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_OPERATION_CHANGED' });
    }
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('current image changing after draft stops before the review request', async () => {
    const state = setup(); state.completeVision.mockImplementationOnce(async () => {
      state.readImage.mockResolvedValue({ image: { ...image, sha256: 'a'.repeat(64) }, bytes: pixels });
      return { content: JSON.stringify(draft()) };
    });
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input())).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_SOURCE_CHANGED' }); expect(state.completeVision).toHaveBeenCalledTimes(1);
  });
  test.each(['answer', 'image', 'question', 'feedback', 'bytes'])('saved %s tampering is rejected by immutable snapshot serving', async field => {
    const state = setup(), result = await state.service.generateReviewedMaterialImageQuestion(state.input()), question = clone(result.questionData);
    if (field === 'answer') question.content.options[0].isCorrect = false;
    if (field === 'image') question.content.materialImage.sha256 = 'a'.repeat(64);
    if (field === 'question') question.questionText = 'Another task';
    if (field === 'feedback') question.content.options[0].chosenFeedback = 'Another feedback';
    if (field === 'bytes') [...state.receipts.records.values()][0].imageBytes[0] ^= 1;
    await expect(state.service.readMaterialImageQuestionSnapshot({ owner, scopeKind: 'quiz', scopeId, content: question.content, question })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INTEGRITY' });
    expect(state.completeVision).toHaveBeenCalledTimes(2);
  });
  test('missing lease, unselected material and oversized image fail before a provider call', async () => {
    for (const overrides of [{ guard: undefined }, { materialIds: ['444444444444444444444444'] }]) {
      const state = setup(); await expect(state.service.generateReviewedMaterialImageQuestion(state.input(overrides))).rejects.toBeDefined(); expect(state.completeVision).not.toHaveBeenCalled();
    }
    const state = setup(), bytes = Buffer.alloc(2 * 1024 * 1024 + 1); state.readImage.mockResolvedValue({ image: { ...image, sha256: materialImageSHA(bytes) }, bytes });
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input({ imageRef: { materialId, imageId: image.imageId } }))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_IMAGE' }); expect(state.completeVision).not.toHaveBeenCalled();
  });
  test('foreign evidence metadata is rejected before copying pixels or dispatching a provider request', async () => {
    const state = setup();
    await expect(state.service.generateReviewedMaterialImageQuestion(state.input({ relevantContent: [{ content: 'Foreign source.', metadata: { materialId: '5'.repeat(24) } }] }))).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_SOURCE_CHANGED' });
    expect(state.readImage).not.toHaveBeenCalled(); expect(state.completeVision).not.toHaveBeenCalled();
  });
  test('private receipt deletion is bounded by owner and explicit quiz/session IDs', async () => {
    const state = setup(); expect(await state.service.removeMaterialImageQuestionReceipts({ owner })).toEqual({ deletedCount: 0 }); expect(state.receipts.deleteMany).not.toHaveBeenCalled();
    expect(await state.service.removeMaterialImageQuestionReceipts({ owner, quizIds: [scopeId], sessionIds: ['6'.repeat(24)] })).toEqual({ deletedCount: 1 });
    expect(state.receipts.deleteMany).toHaveBeenCalledWith({ owner, $or: [{ scopeKind: 'quiz', scopeId: { $in: [scopeId] } }, { scopeKind: 'authoring-session', scopeId: { $in: ['6'.repeat(24)] } }] });
    await expect(state.service.removeMaterialImageQuestionReceipts({ owner: '', quizIds: [scopeId] })).rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_INPUT' });
    expect(state.completeVision).not.toHaveBeenCalled();
  });
});
