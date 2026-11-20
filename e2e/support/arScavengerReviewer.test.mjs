// Real reviewer/prompt/schema with in-memory completion only. No app or DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import { createARFixtureRouter, makeTeacherSource, source, objective, normalInstruction, nativeInstruction } from './arScavengerFixture.mjs';
import { officialFixture } from './arScavengerPackages.mjs';
import { extractArScavengerSlots, mergeArScavengerExactPatches, stripArScavengerWritableFields } from '../../routes/create/services/arScavengerActivityContracts.js';
import { arScavengerGenerationContract } from '../../routes/create/services/arScavengerQuestionStrategy.js';

const connect = net.Socket.prototype.connect; let socketAttempts = 0;
net.Socket.prototype.connect = function () { socketAttempts++; throw Error('AR_REVIEWER_TEST_SOCKET_FORBIDDEN'); };
test.after(() => { net.Socket.prototype.connect = connect; assert.equal(socketAttempts, 0); });
const { reviewQuestionSemantics } = await import('../../routes/create/services/questionSemanticReview.js');
const { getAuthoringOperationScope } = await import('../../routes/create/services/authoring/authoringOperations.js');
assert.equal(getAuthoringOperationScope(), undefined);
const generated = JSON.parse(await fs.readFile(new URL('../../' + officialFixture, import.meta.url)));
const evidence = [source.text, ...source.pdfPages, source.docx].join('\n\n');
const request = prompt => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] });
const requiredGoals = [{ id: 'owned-safety-goal', text: objective }, { id: 'owned-readiness-goal', text: 'Explain Cedar readiness and the complete inspection schedule.' }];

function setup(selected) {
  const original = makeTeacherSource(generated).source; let index = 0;
  const template = { ...original, slots: extractArScavengerSlots(original.parameters, { idFactory: () => 'actual-owned-slot-' + ++index }) };
  const instruction = selected === 'normal' ? normalInstruction : nativeInstruction, router = createARFixtureRouter();
  const prompt = arScavengerGenerationContract.prompt({ template, questionConfig: { customPrompt: instruction, learningObjective: objective, relevantContent: [{ content: evidence }] } });
  const draft = router.completion(request(prompt));
  const question = selected === 'normal' ? draft : { ...draft, content: mergeArScavengerExactPatches(original.parameters, template.slots, draft.content.textPatches) };
  return { selected, router, original, template, instruction, question, options: { questionType: selected === 'normal' ? 'ar-scavenger' : 'H5P.ARScavenger 1.4',
    scope: selected === 'normal' ? 'question' : 'activity', relevantContent: [{ content: evidence }],
    instructorContext: arScavengerGenerationContract.reviewContext(template), instructorRequest: instruction } };
}

for (const selected of ['normal', 'native']) for (const goals of [[], requiredGoals]) {
  test(`actual ${selected} reviewer accepts fixture schema with ${goals.length} required goals and preserves full original constraints`, async () => {
    const state = setup(selected); let response, schema;
    const checked = await reviewQuestionSemantics(state.question, { ...state.options, requiredLearningGoals: goals, complete: async options => {
      schema = options.jsonSchema.schema; response = state.router.completion(request(options.prompt));
      return { content: JSON.stringify(response) };
    } });
    assert.equal(Object.hasOwn(response, 'goalCoverage'), goals.length > 0);
    assert.equal(schema.required.includes('goalCoverage'), goals.length > 0);
    assert.deepEqual(checked.content, state.question.content); assert.deepEqual(checked.correctAnswer, null);
    assert.equal(checked.reviewSummary.kind, 'semantic');
    if (goals.length) assert.deepEqual(checked.reviewSummary.goalCoverage, goals.map(goal => ({ id: goal.id, isCovered: true })));
    else assert.equal(Object.hasOwn(checked.reviewSummary, 'goalCoverage'), false);
    if (selected === 'native') assert.deepEqual(stripArScavengerWritableFields(checked.content), stripArScavengerWritableFields(state.original.parameters));
    assert.equal(state.router.proof().counts[selected + 'Draft'], 1); assert.equal(state.router.proof().counts[selected + 'Review'], 1);
    assert.deepEqual(state.router.proof().violations, []);
  });
}

test('actual reviewer still rejects the old extra empty coverage field when its schema has no goals', async () => {
  const state = setup('normal');
  await assert.rejects(reviewQuestionSemantics(state.question, { ...state.options, complete: async options => ({
    content: JSON.stringify({ ...state.router.completion(request(options.prompt)), goalCoverage: [] })
  }) }), error => error.code === 'QUESTION_QUALITY_REVIEW' && error.qualityFailureReason === 'REVIEW_INVALID_RESPONSE');
});

test('native fixture keeps inherited-answer/full-document checks before returning any successful verdict', async () => {
  const state = setup('native'); state.question.content.markers[1].interaction.interaction.params.choices[0].answers.reverse();
  let actualFailure;
  await assert.rejects(reviewQuestionSemantics(state.question, { ...state.options, requiredLearningGoals: requiredGoals, complete: async options => {
    try { return { content: JSON.stringify(state.router.completion(request(options.prompt))) }; }
    catch (error) { actualFailure = error.code; throw error; }
  } }), error => error.code === 'QUESTION_QUALITY_REVIEW' && error.qualityFailureReason === 'REVIEW_UNAVAILABLE');
  assert.equal(actualFailure, 'AR_FIXTURE_NATIVE_WHOLE_REVIEW'); assert.equal(state.router.proof().counts.nativeReview, 0);
});
