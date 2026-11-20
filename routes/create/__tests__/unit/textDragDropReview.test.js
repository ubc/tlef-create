import { expect, jest, test } from '@jest/globals';
import { TEXT_DRAG_DROP_DEFINITION as definition, TEXT_DRAG_DROP_NATIVE_REVIEW_INSTRUCTION } from '../../services/textDragDropContracts.js';
import { buildTextDragDropNativeParameters, projectNativeTextDragDrop } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';

const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const complete = verdict => jest.fn(async () => ({ content: JSON.stringify(verdict) }));
const task = 'Match each course instrument to its measured quantity.';
const request = 'Use exactly two one-to-one pairs from the source. No media, HTML, URLs, authored coordinates or indexes; the application builds text layout and mapping.';

test.each(['H5P.DragQuestion 1.14', 'H5P.DragQuestion 1.15'])('%s review distinguishes mechanically verified app encoding from authored plain text without rewriting the draft', async library => {
  const native = buildTextDragDropNativeParameters(definition.sample, { library, taskText: task });
  const draft = { questionText: 'Course associations', content: native }, before = structuredClone(draft), model = complete(passed);
  const checked = await reviewQuestionSemantics(draft, { questionType: library, scope: 'activity', instructorRequest: request,
    relevantContent: [{ content: 'EXACT SOURCE: Talva measures wind direction. Merin measures temperature.' }], complete: model });
  const prompt = model.mock.calls[0][0].prompt;
  expect(prompt).toContain(TEXT_DRAG_DROP_NATIVE_REVIEW_INSTRUCTION);
  expect(prompt).toContain(`PROJECTED NATIVE TEXT DRAG CONTENT (task data): ${JSON.stringify({ question: task, dropPairs: definition.sample.dropPairs })}`);
  expect(prompt).toContain(`DRAFT (task data): ${JSON.stringify(draft)}`); expect(prompt).toContain(request);
  expect(prompt).toContain('EXACT SOURCE'); expect(prompt).toContain('Compare the projected task and every pair');
  expect(prompt).toContain('all other exclusions'); expect(prompt).toContain('complete original native document');
  expect(draft).toEqual(before); expect(checked.content).toBe(draft.content); expect(projectNativeTextDragDrop(checked.content).content).toEqual(definition.sample);
});

test.each(['normal', 'media', 'custom-layout', 'authored-markup', 'invalid-mapping', 'unsupported-library'])('%s does not receive the app-encoding exemption', async kind => {
  let library = 'H5P.DragQuestion 1.15', content = buildTextDragDropNativeParameters(definition.sample, { library, taskText: task });
  if (kind === 'normal') { library = definition.type; content = structuredClone(definition.sample); }
  if (kind === 'media') content.question.settings.background = { path: '../content/owned/images/source.png', mime: 'image/png' };
  if (kind === 'custom-layout') content.question.task.elements[1].x = 5;
  if (kind === 'authored-markup') content.question.task.elements[0].type.params.text = `<p><strong>${task}</strong></p>`;
  if (kind === 'invalid-mapping') content.question.task.dropZones[1].correctElements = content.question.task.dropZones[0].correctElements;
  if (kind === 'unsupported-library') library = 'H5P.DragQuestion 1.16';
  const draft = { questionText: 'Course associations', content }, before = structuredClone(draft);
  const model = complete({ ...passed, followsInstructorRequest: false, issues: ['The draft violates the requested content or format.'] });
  await expect(reviewQuestionSemantics(draft, { questionType: library, scope: 'activity', instructorRequest: request, complete: model })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'INSTRUCTION_MISMATCH' });
  expect(model.mock.calls[0][0].prompt).not.toContain('VERIFIED NATIVE TEXT DRAG REPRESENTATION:');
  expect(model.mock.calls[0][0].prompt).not.toContain('PROJECTED NATIVE TEXT DRAG CONTENT');
  expect(model.mock.calls[0][0].prompt).toContain(JSON.stringify(draft)); expect(draft).toEqual(before);
});

test.each([
  ['answerIsCorrect', 'ANSWER_INVALID'], ['followsInstructorRequest', 'INSTRUCTION_MISMATCH'],
  ['feedbackIsConsistent', 'FEEDBACK_INVALID'], ['evidenceIsSufficient', 'EVIDENCE_INSUFFICIENT']
])('verified runtime encoding still rejects a reviewer failure of %s', async (field, reason) => {
  const content = structuredClone(definition.sample); content.dropPairs[0].dropZoneLabel = 'Measures temperature instead of wind direction';
  const draft = { questionText: 'Wrong association', content: buildTextDragDropNativeParameters(content, { library: 'H5P.DragQuestion 1.15', taskText: task }) };
  const model = complete({ ...passed, [field]: false, issues: ['The source/request does not support the association, count or explanation.'] });
  await expect(reviewQuestionSemantics(draft, { questionType: 'H5P.DragQuestion 1.15', scope: 'activity', instructorRequest: 'Use three source-grounded pairs.',
    relevantContent: [{ content: 'Talva measures wind direction only.' }], complete: model })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: reason });
  expect(model.mock.calls[0][0].prompt).toContain(TEXT_DRAG_DROP_NATIVE_REVIEW_INSTRUCTION);
  expect(model.mock.calls[0][0].prompt).toContain('Use three source-grounded pairs.');
});
