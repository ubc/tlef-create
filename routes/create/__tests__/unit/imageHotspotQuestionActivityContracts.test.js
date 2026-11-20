import { expect, jest, test } from '@jest/globals';
const generateOwnedMediaQuestion = jest.fn(async context => ({ success: true, context }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion }));
const { IMAGE_HOTSPOT_QUESTION_TYPE, IMAGE_HOTSPOT_QUESTION_DEFINITION, IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS,
  isImageHotspotQuestionType, normalizeImageHotspotQuestionSlotText, normalizeImageHotspotQuestionTask,
  normalizeImageHotspotQuestionExplanation, normalizeImageHotspotQuestionContent, deriveImageHotspotQuestionAnswer,
  normalizeImageHotspotQuestionDraft, imageHotspotQuestionDraftSchema, buildImageHotspotQuestionGenerationPrompt,
  imageHotspotQuestionRequestChangesProtectedFields, imageHotspotQuestionGenerationContract, createImageHotspotQuestionStrategy }
  = await import('../../services/imageHotspotQuestionActivityContracts.js');
const id = '507f1f77bcf86cd799439014', slots = [{ id: 'opaque-task-description', kind: 'description',
  path: ['imageHotspotQuestion', 'hotspotSettings', 'taskDescription'], text: 'Teacher-defined visual task', maxLength: 255,
  label: 'Teacher hotspot task instructions' }];
const draft = () => ({ questionText: 'Use course context when answering the teacher-defined visual task.',
  explanation: 'The selected evidence provides context; the visual target and correct teacher region are preserved.',
  content: { textPatches: [{ slotId: slots[0].id, text: 'Recall the course context while finding the existing teacher target.' }] } });
const rejected = work => expect(work).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));

test('inactive candidate is scored GAMIFY with a teacher-owned visual key and required AI task within the native 255-character editor limit', () => {
  expect(IMAGE_HOTSPOT_QUESTION_TYPE).toBe('find-the-hotspot'); expect(isImageHotspotQuestionType('find-the-hotspot')).toBe(true);
  expect(isImageHotspotQuestionType('image-hotspots')).toBe(false);
  expect(IMAGE_HOTSPOT_QUESTION_DEFINITION).toMatchObject({ library: 'H5P.ImageHotspotQuestion 1.8', graded: true,
    purpose: 'gamify', containers: ['column','interactive-book','standalone','mixed-activity'], requiresNativeTemplate: true });
  expect(IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS).toEqual({ description: 255 }); expect(deriveImageHotspotQuestionAnswer()).toBeNull();
  for (const value of ['preserve its teacher-authored visual target', 'not image inspection', 'answered', 'fixed runtime defaults', 'keyboard'])
    expect(IMAGE_HOTSPOT_QUESTION_DEFINITION.review).toContain(value);
});
test('strict raw content is reference-only; known empty persistence defaults do not grant native authority', () => {
  expect(normalizeImageHotspotQuestionContent({ nativeActivityVersionId: id.toUpperCase() })).toEqual({ nativeActivityVersionId: id });
  expect(normalizeImageHotspotQuestionContent({ nativeActivityVersionId: id, cards: [], options: [], selectionMode: 'single' }, { strict: false }))
    .toEqual({ nativeActivityVersionId: id });
  for (const content of [{}, { nativeActivityVersionId: 'images/native.png' }, { nativeActivityVersionId: id, params: {} },
    { nativeActivityVersionId: id, cards: [] }, { nativeActivityVersionId: id, nativeTemplateVersionId: id }]) rejected(() => normalizeImageHotspotQuestionContent(content));
  for (const value of [{ arbitrary: [] }, { cards: [{}] }]) rejected(() => normalizeImageHotspotQuestionContent({ nativeActivityVersionId: id, ...value }, { strict: false }));
});
test('AI task text stays useful, single-line and bounded; outer task and explanation preserve their own multiline contract', () => {
  expect(normalizeImageHotspotQuestionSlotText('  Cafe\u0301 & 中文🙂 — 2 < 3  ', 'description')).toBe('Café & 中文🙂 — 2 < 3');
  rejected(() => normalizeImageHotspotQuestionSlotText(' ', 'description')); expect(normalizeImageHotspotQuestionSlotText('中'.repeat(255), 'description')).toHaveLength(255);
  expect(normalizeImageHotspotQuestionTask('中'.repeat(2000))).toHaveLength(2000);
  expect(normalizeImageHotspotQuestionSlotText('First\r\nSecond\rThird\nFourth', 'description')).toBe('First Second Third Fourth');
  expect(normalizeImageHotspotQuestionTask('First\nSecond')).toBe('First\nSecond');
  expect(normalizeImageHotspotQuestionExplanation('First\nSecond')).toBe('First\nSecond');
  expect(normalizeImageHotspotQuestionExplanation(undefined)).toBeUndefined(); expect(normalizeImageHotspotQuestionExplanation(' ')).toBe('');
  expect(normalizeImageHotspotQuestionExplanation('中'.repeat(5000))).toHaveLength(5000);
  for (const kind of ['header','alt','region',undefined]) rejected(() => normalizeImageHotspotQuestionSlotText('Source task', kind));
});
test.each([undefined,null,1,{},[], '<b>Text</b>', '<img src=x>', 'https://example.invalid', 'mailto:teacher', 'ftp:example',
  'www.example.invalid', 'javascript:alert(1)', 'file:///image', 'data:text/plain,x', 'blob:asset', '\uD800', '\uDC00', '\u0000', '\u007f',
  '字'.repeat(256), '\u0344'.repeat(255)])('invalid required-slot text is refused without truncation %#', text =>
  rejected(() => normalizeImageHotspotQuestionSlotText(text, 'description')));
test('full outer draft contains exactly one trusted ID; empty task is refused and null visual key is explicit', () => {
  const input = draft(), fence = String.fromCharCode(96).repeat(3);
  expect(normalizeImageHotspotQuestionDraft(fence + 'json\n' + JSON.stringify(input) + '\n' + fence, { slots })).toEqual({ ...input, correctAnswer: null });
  input.content.textPatches[0].text = ''; rejected(() => normalizeImageHotspotQuestionDraft(input, { slots }));
  const schema = imageHotspotQuestionDraftSchema({ slots: [{ ...slots[0], maxLength: 999999 }] });
  expect(schema).toMatchObject({ additionalProperties: false, required: ['questionText','explanation','content'] });
  expect(schema.properties.content.properties.textPatches).toMatchObject({ minItems: 1, maxItems: 1, items: {
    additionalProperties: false, required: ['slotId','text'], properties: { slotId: { enum: [slots[0].id] }, text: { minLength: 1, maxLength: 255 } } } });
});
test.each([value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: [0] }),
  value => ({ ...value, explanation: '' }), value => ({ ...value, questionText: '' }), value => ({ ...value, score: 1 }),
  value => ({ ...value, content: { nativeActivityVersionId: id } }), value => ({ ...value, content: { textPatches: [] } }),
  value => ({ ...value, content: { textPatches: [value.content.textPatches[0], value.content.textPatches[0]] } }),
  value => ({ ...value, content: { textPatches: [{ slotId: 'foreign', text: 'Source' }] } }),
  ...['path','hotspot','image','correct','figure','coordinates','feedbackText','behaviour','subContentId','metadata'].map(key =>
    value => ({ ...value, content: { textPatches: [{ ...value.content.textPatches[0], [key]: 'forged' }] } }))])
('bare/native/key/foreign/authority-bearing draft is refused %#', change => rejected(() => normalizeImageHotspotQuestionDraft(change(draft()), { slots })));
test.each([undefined,[],[slots[0],slots[0]],[{ ...slots[0],kind:'alt' }],...[ '', 'has space','native/path','x'.repeat(151)].map(id => [{ ...slots[0],id }])])
('inventory requires one safe opaque description ID %#', slots => rejected(() => imageHotspotQuestionDraftSchema({ slots })));
test('source-grounded prompt includes history and exact full schema, while hiding teacher pixels/key/coords/feedback/files/licenses', () => {
  const template = { slots: [{ ...slots[0], path:['SECRET_PATH'], correct:'SECRET_KEY', imageAlt:'SECRET_ALT', feedbackText:'SECRET_FEEDBACK' }],
    parameters: 'SECRET_NATIVE_PARAMS', metadata: { license: 'SECRET_LICENSE' } };
  const prompt = buildImageHotspotQuestionGenerationPrompt({ template, questionConfig: { learningObjective:{text:'OBJECTIVE'},
    relevantContent:[{content:'SOURCE_ONLY_FACT'}], customPrompt:'CUSTOM', instructorPrompt:'OVERRIDE',
    previousQuestions:[{type:'essay',questionText:'PRIOR_TASK',explanation:'PRIOR_EXPLANATION'}] } });
  for (const value of ['OBJECTIVE','SOURCE_ONLY_FACT','CUSTOM','OVERRIDE','PRIOR_TASK','PRIOR_EXPLANATION',slots[0].id,slots[0].text,'FULL OUTER RESPONSE JSON SCHEMA']) expect(prompt).toContain(value);
  for (const value of ['SECRET_PATH','SECRET_KEY','SECRET_ALT','SECRET_FEEDBACK','SECRET_NATIVE_PARAMS','SECRET_LICENSE']) expect(prompt).not.toContain(value);
  expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(imageHotspotQuestionDraftSchema({ slots }));
  const context = imageHotspotQuestionGenerationContract.reviewContext({ slots }); expect(context).toContain('minLength":1');
  expect(context).toContain('teacher-defined visual task target'); expect(context).toContain(slots[0].text); expect(context).toContain('TRUSTED ORIGINAL TEACHER TASK');
});
test('unregistered future strategy delegates only the exact type and retains its explicit contract version', async () => {
  const strategy = createImageHotspotQuestionStrategy(), input = draft();
  expect(strategy.prompt({ slots })).toContain(JSON.stringify(imageHotspotQuestionDraftSchema({ slots })));
  expect(strategy.validateNormalize({ responseContent:JSON.stringify(input), slots })).toEqual({ ...input, correctAnswer:null });
  expect(imageHotspotQuestionGenerationContract).toMatchObject({ type:'find-the-hotspot', strategyVersion:'find-the-hotspot-owned-task-template-v2', schemaName:'find_the_hotspot_task_text' });
  const context = { questionConfig:{questionType:'find-the-hotspot'},llmService:{offline:true} };
  expect(await strategy.generate(context)).toEqual({success:true,context});
  await expect(strategy.generate({questionConfig:{questionType:'image-hotspots'}})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
  expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
});
test.each(['Replace background image.','Add another hotspot.','Delete the incorrect region.','Move correct hotspot.','Reorder regions.',
  'Mark region 2 as correct.','Change correct flags.','Set coordinates.','Adjust hotspot width.','Change teacher feedback.','Rewrite accessibility labels.',
  'Update licenses.','Change metadata.','Disable retry.','Turn off the popup.','Set behaviour.','Inspect these images.','Find the correct hotspot.',
  'Find the hotspot.','Inspect this saved Find the Hotspot.','Change the image in this saved Find the Hotspot.',
  'Revise task instructions in this saved Find the Hotspot, inspect images.',
  'Revise task instructions in this saved Find the Hotspot, but change correct flags.',
  'Ask students to find existing hotspots, but change the correct answer.','Do not change instructions; replace the image.',
  '不要改变说明，然后修改热点','修改正确标记','替换背景图片','关闭重试','定位正确区域',
  '修改现有 Find the Hotspot 任务说明，然后替换背景图片','保留教师图片，但修改正确标记'])
('protected request is refused: %s', text => expect(imageHotspotQuestionRequestChangesProtectedFields(text)).toBe(true));
test.each([undefined,'','Revise the existing task description using selected course facts.','Write hotspot task instructions.',
  'Preserve images, correct regions, retry defaults and licenses.','Do not replace images or change correct flags.',
  "Don't reorder regions; rewrite task instructions.",'Ask learners to find existing hotspots using the teacher task.',
  'Write instructions that tell students to locate the existing target.','修改任务说明，不要更换图片','让学生定位热点，但不要修改正确标记',
  'Revise task instructions in this saved Find the Hotspot while preserving its image and correct flags.',
  'Clarify task wording for the owned Find the Hotspot.',
  '保留图片和正确区域，仅修改任务说明，不要定位热点'])
('task-only or preservation request is permitted: %s', text => expect(imageHotspotQuestionRequestChangesProtectedFields(text)).toBe(false));
