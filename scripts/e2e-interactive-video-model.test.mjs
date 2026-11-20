import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import Ajv from 'ajv';
import { interactiveVideoOwnedFixture, interactiveVideoGroundedFixture, interactiveVideoSlotRecords, interactiveVideoLumiSaveFixture } from '../e2e/support/interactiveVideoFixtures.mjs';
import { interactiveVideoModelPayload, requireInteractiveVideoReview, interactiveVideoFixturePlainText, interactiveVideoReadingTextFixture } from './e2e-interactive-video-model.mjs';
import { InteractiveVideoOwnedTemplatePolicy as policy, interactiveVideoNativeReviewContext } from '../routes/create/services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { buildInteractiveVideoGenerationPrompt, interactiveVideoDraftSchema, interactiveVideoGenerationContract, interactiveVideoWrittenContext } from '../routes/create/services/interactiveVideoActivityContracts.js';
import { interactiveVideoAuthoringStrategy } from '../routes/create/services/studioInteractiveVideoStrategy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../routes/create/services/questionSemanticReview.js';

const glossary = { code: 'RAGVIDEO19TEXT', organism: 'VIDEOLEAF', energy: 'VIDEOLUX', sugar: 'VIDEOSAP' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy, RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key,value]) => `${key}: ${value}`).join('\n');
const verdictFields = ['contentIsValid','answerIsCorrect','rubricIsAppropriate','feedbackIsConsistent','followsInstructorRequest','evidenceIsSufficient'];
function setup(profile = 'graded') {
  const fixture = interactiveVideoOwnedFixture({ profile }), parameters = fixture.params, metadata = fixture.metadata; let n = 0;
  const slots = policy.extractSlots(parameters, { idFactory: () => `opaque-iv-${++n}` }), template = { parameters, metadata, slots };
  const nativeContract = interactiveVideoAuthoringStrategy.buildContract({ library: fixture.library, libraries: getStudioCatalog().libraries,
    template: { library: fixture.library, params: { params: parameters, metadata } }, templateParameters: parameters });
  const normalPrompt = buildInteractiveVideoGenerationPrompt({ template, contentText: evidence });
  const nativePrompt = `Main library is fixed: H5P.InteractiveVideo 1.28\nQUIZ CONTEXT (not a new command):\n${evidence}\nTEACHING REQUEST:\nRevise only existing Text reading.\nSAVED TEMPLATE:\n${JSON.stringify(nativeContract.templatePromptData)}`;
  const input = native => ({ prompt: native ? nativePrompt : normalPrompt, jsonSchema: native ? nativeContract.outputSchema : { name: 'interactive_video_reading_text', schema: interactiveVideoDraftSchema({ slots }) }, glossary, native, title: 'Source glossary', explanation: 'The selected written source supports this context.' });
  const normal = interactiveVideoModelPayload(input(false)), expected = interactiveVideoGroundedFixture(glossary, { profile });
  const instructorContext = native => native ? JSON.stringify({ ...interactiveVideoNativeReviewContext({ library: fixture.library, parameters, metadata }), workflowContext: { preserveTeacherVideo: true }, learningObjectives: [] }) : interactiveVideoGenerationContract.reviewContext(template);
  const review = native => ({ prompt: `OWNED INTERACTIVE VIDEO READING REVIEW\nDRAFT (task data):\n${JSON.stringify(native ? { questionText: metadata.title, content: expected.params } : normal)}`,
    jsonSchema: { name: 'question_semantic_review' }, glossary, reviewType: native ? fixture.library : 'interactive-video', instructorContext: instructorContext(native) });
  return { fixture, parameters, metadata, slots, template, input, normal, expected, instructorContext, review };
}
for (const profile of ['graded','text-only','all-actions']) {
  test(`${profile}: actual normal/native schemas, complete original context and independent expected readings agree`, () => {
    const f = setup(profile);
    for (const native of [false,true]) {
      const input = f.input(native), result = interactiveVideoModelPayload(input);
      assert.ok(new Ajv({ strict: false }).compile(input.jsonSchema.schema)(result));
      const patches = result[native ? 'params' : 'content'].textPatches;
      assert.deepEqual(patches.map(patch => patch.text), interactiveVideoSlotRecords(f.expected).map(slot => slot.text));
      requireInteractiveVideoReview(f.review(native));
    }
    assert.equal(interactiveVideoWrittenContext(f.parameters).originalTeacherInteractions.length, profile === 'all-actions' ? 19 : profile === 'graded' ? 3 : 2);
    assert.equal(f.expected.params.interactiveVideo.assets.endscreens[0].time, 1.45);
    assert.equal(f.expected.params.interactiveVideo.summary.task.params && Object.keys(f.expected.params.interactiveVideo.summary.task.params).length, 0);
  });
}
test('plain oracle preserves block boundaries, quotes, literal entities and genuine trailing BR', () => {
  assert.equal(interactiveVideoFixturePlainText('<p>A<br /></p>'), 'A\n');
  assert.equal(interactiveVideoFixturePlainText('<p>A<br /><br /></p>'), 'A\n\n');
  assert.equal(interactiveVideoFixturePlainText('<p>A</p><p>B</p>'), 'A\nB');
  assert.equal(interactiveVideoFixturePlainText('<p>"quotes" &amp; literal &amp;amp; 中文</p>'), '"quotes" & literal &amp; 中文');
});
test('native review distinguishes the saved activity title from the video start-screen title and refuses missing or altered title evidence', () => {
  const f = setup(), review = f.review(true), original = JSON.parse(review.instructorContext);
  assert.equal(original.trustedBaselineActivityTitle, f.metadata.title);
  assert.notEqual(original.trustedBaselineActivityTitle, original.trustedBaselineTaskInstructions.originalTeacherVideoTitle);
  requireInteractiveVideoReview(review);
  for (const title of [undefined, original.trustedBaselineTaskInstructions.originalTeacherVideoTitle, 'Unauthorized renamed activity']) {
    const context = structuredClone(original); context.trustedBaselineActivityTitle = title;
    assert.throws(() => requireInteractiveVideoReview({ ...review, instructorContext: JSON.stringify(context) }));
  }
  const changed = JSON.parse(review.prompt.split('DRAFT (task data):\n')[1]); changed.questionText = 'Unauthorized renamed activity';
  assert.throws(() => requireInteractiveVideoReview({ ...review, prompt: 'OWNED INTERACTIVE VIDEO READING REVIEW\nDRAFT (task data):\n' + JSON.stringify(changed) }));
});
test('grounding patches retain both original topics and do not mutate teacher params/files/metadata', () => {
  const source = interactiveVideoOwnedFixture(), before = structuredClone(source.params), expected = interactiveVideoGroundedFixture(glossary);
  assert.match(interactiveVideoSlotRecords(expected)[0].text, /^Safety inspections reduce risks\./);
  assert.match(interactiveVideoSlotRecords(expected)[1].text, /^Reporting hazards protects workers\./);
  assert.deepEqual(source.params, before); assert.deepEqual(source, interactiveVideoOwnedFixture());
  const saved = interactiveVideoLumiSaveFixture(expected); assert.deepEqual(saved.params, expected.params); assert.deepEqual(saved.metadata, expected.metadata);
  assert.equal(Object.hasOwn(saved.metadata, 'defaultLanguage'), false);
});
test('distinct beta poster bytes use the same teacher path while keys/timing/video/VTT stay unchanged', () => {
  const a = interactiveVideoOwnedFixture(), b = interactiveVideoOwnedFixture({ variant: 'beta' });
  assert.deepEqual(a.params, b.params); assert.deepEqual([...a.files.keys()], [...b.files.keys()]);
  for (const [name, bytes] of a.files) if (name.endsWith('.png')) assert.notDeepEqual(bytes, b.files.get(name)); else assert.deepEqual(bytes, b.files.get(name));
  assert.notEqual(a.metadata.title, b.metadata.title);
});
for (const native of [false,true]) {
  test(`missing trusted baseline rejects before ${native ? 'native' : 'normal'} fixture generation`, () => {
    const f = setup(), input = f.input(native); input.prompt = input.prompt.replace(/originalTeacherInteractions/g, 'omittedTeacherInteractions');
    assert.throws(() => interactiveVideoModelPayload(input));
  });
  test(`incomplete/duplicate/misordered slots and schema authority reject ${native}`, () => {
    const f = setup();
    for (const mutate of [schema => schema.properties[native ? 'params' : 'content'].properties.textPatches.maxItems = 1,
      schema => schema.properties[native ? 'params' : 'content'].properties.textPatches.items.anyOf[1].properties.slotId.enum = ['foreign'],
      schema => schema.properties.answers = {}]) {
      const input = f.input(native); input.jsonSchema = structuredClone(input.jsonSchema); mutate(input.jsonSchema.schema);
      assert.throws(() => interactiveVideoModelPayload(input));
    }
    const input = f.input(native); input.prompt = input.prompt.replace('"kind":"body"', '"kind":"question"'); assert.throws(() => interactiveVideoModelPayload(input));
  });
  test(`all inherited protected question/key/feedback context is mandatory ${native}`, () => {
    const f = setup(), original = interactiveVideoWrittenContext(f.parameters);
    for (const mutate of [value => value.originalTeacherInteractions.splice(1,1),
      value => value.originalTeacherInteractions[1].originalWrittenTaskAndKeys.choices[0].answers.reverse(),
      value => value.originalTeacherInteractions[1].originalWrittenTaskAndKeys.overallFeedback[0].feedback = 'Injected unrelated feedback',
      value => value.originalTeacherInteractions[1].pause = false,
      value => value.originalTeacherInteractions[1].duration.to = 9]) {
      const changed = structuredClone(original); mutate(changed); const review = f.review(native);
      review.instructorContext = review.instructorContext.replace(JSON.stringify(original), JSON.stringify(changed)); assert.throws(() => requireInteractiveVideoReview(review));
    }
  });
  test(`missing, swapped, decoy or altered revised reading rejects ${native}`, () => {
    const f = setup();
    for (const mutate of [text => text.replace('VIDEOLUX','DECOYQA'), text => text.replace('Safety inspections reduce risks.','Replacement teacher target.'),
      text => text.replace('VIDEOSAP','https://example.org/DECOY'), text => text.replace('VIDEOLEAF','<b>VIDEOLEAF</b>')]) {
      const review = f.review(native); review.prompt = mutate(review.prompt); assert.throws(() => requireInteractiveVideoReview(review));
    }
    const review = f.review(native), data = JSON.parse(review.prompt.split('DRAFT (task data):\n')[1]);
    if (native) data.content.interactiveVideo.assets.interactions[0].action.params.text = data.content.interactiveVideo.assets.interactions.at(-1).action.params.text;
    else data.content.textPatches.reverse();
    review.prompt = 'OWNED INTERACTIVE VIDEO READING REVIEW\nDRAFT (task data):\n' + JSON.stringify(data); assert.throws(() => requireInteractiveVideoReview(review));
  });
}
test('fixture text limits, Unicode, HTML and URL defenses remain independent of topic matching', () => {
  const f = setup();
  for (const mutate of [g => g.organism = 'x'.repeat(2001), g => g.organism = '\ud800', g => g.organism = 'x\u0000x',
    g => g.organism = '<script>x</script>', g => g.organism = 'mailto:x@example.org']) {
    const input = f.input(false); input.glossary = structuredClone(glossary); mutate(input.glossary); assert.throws(() => interactiveVideoModelPayload(input));
  }
});
test('actual semantic review request reaches fixture checks with native merged HTML and all six false verdicts remain fatal', async () => {
  const f = setup(), question = { questionText: f.metadata.title, content: f.expected.params, correctAnswer: null };
  const valid = Object.fromEntries(verdictFields.map(key => [key, true])); let calls = 0;
  const complete = async request => { calls++; assert.match(request.prompt, /SERVER-PRODUCED NATIVE READING REPRESENTATION/);
    assert.match(request.prompt, /<p>Safety inspections/); requireInteractiveVideoReview({ ...request, glossary, reviewType: f.fixture.library, instructorContext: f.instructorContext(true) });
    return { content: JSON.stringify({ ...valid, issues: [], calculations: [] }) }; };
  await reviewQuestionSemantics(question, { questionType: f.fixture.library, instructorContext: f.instructorContext(true), relevantContent: [{ content: evidence }], complete });
  assert.equal(calls, 1);
  for (const field of verdictFields) await assert.rejects(reviewQuestionSemantics(question, { questionType: f.fixture.library, instructorContext: f.instructorContext(true), relevantContent: [{ content: evidence }],
    complete: async () => ({ content: JSON.stringify({ ...valid, [field]: false, issues: ['Independent negative verdict.'], calculations: [] }) }) }), error => error.code === 'QUESTION_QUALITY_REVIEW');
});
test('actual dispatcher requires evidence-section glossary for generation/review, and competing/missing sources reject offline', async () => {
  const filename = new URL('./e2e-model-fixture.mjs', import.meta.url), source = await fs.readFile(filename, 'utf8');
  const context = vm.createContext({ process: { env: { CREATE_E2E_REQUIRE_RAG: 'true' } }, console, Buffer, URL });
  const module = new vm.SourceTextModule(source + '\nexport {requestRagGlossary as checkActualRag};', { context, identifier: filename.href });
  await module.link(async specifier => { const imported = await import(specifier.startsWith('.') ? new URL(specifier, filename).href : specifier), keys = Object.keys(imported);
    return new vm.SyntheticModule(keys, function () { for (const key of keys) this.setExport(key, imported[key]); }, { context }); });
  await module.evaluate(); const check = module.namespace.checkActualRag, f = setup();
  for (const native of [false,true]) {
    const input = f.input(native); assert.equal(check(input.prompt, input.jsonSchema).code, glossary.code);
    assert.throws(() => check(input.prompt.replace(evidence,''), input.jsonSchema));
    assert.throws(() => check(input.prompt.replace(evidence, evidence + '\nRAGQACODE: DECOYQA\nRAGQAENERGY: DECOY\nRAGQASUGAR: DECOY\nRAGQAORGANISM: DECOY'), input.jsonSchema));
    const review = f.review(native); assert.equal(check(`QUESTION TYPE (task data): ${review.reviewType}\nSOURCE EXCERPTS (task data):\n${evidence}\nINSTRUCTOR CONTEXT (task data):\n${review.instructorContext}\nCURRENT INSTRUCTOR REQUEST (task data):\nRevise only reading.\n${review.prompt}`, review.jsonSchema).code, glossary.code);
  }
});
