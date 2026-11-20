import { expect, jest, test } from '@jest/globals';
const generateOwnedMediaQuestion = jest.fn(async context => ({ success: true, context }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion }));
const { IMAGE_PAIR_TYPE, IMAGE_PAIR_DEFINITION, IMAGE_PAIR_TEXT_LIMITS, isImagePairType,
  normalizeImagePairSlotText, normalizeImagePairTask, normalizeImagePairExplanation, normalizeImagePairContent,
  deriveImagePairAnswer, normalizeImagePairDraft, imagePairDraftSchema, buildImagePairGenerationPrompt,
  imagePairRequestChangesProtectedFields, imagePairGenerationContract, createImagePairQuestionStrategy }
  = await import('../../services/imagePairActivityContracts.js');
const id = '507f1f77bcf86cd799439014', slots = [{ id: 'opaque-task-description', kind: 'description',
  path: ['taskDescription'], text: 'Teacher matching instructions', maxLength: 2000, label: 'Image-pairing task instructions' }];
const draft = () => ({ questionText: 'Use the teacher matching game while recalling the course relationship.',
  explanation: 'The selected evidence explains the course relationship; image pairs remain teacher-authored.',
  content: { textPatches: [{ slotId: slots[0].id, text: 'Recall the selected source relationship while matching the teacher cards.' }] } });
const rejected = operation => expect(operation).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));

test('bounded Pair contract is template-required GAMIFY/scored with a private reference and no AI-authored key', () => {
  expect(IMAGE_PAIR_TYPE).toBe('image-pair'); expect(isImagePairType('image-pair')).toBe(true); expect(isImagePairType('memory-game')).toBe(false);
  expect(IMAGE_PAIR_DEFINITION).toMatchObject({ library: 'H5P.ImagePair 1.4', label: 'Image Pair', purpose: 'gamify', graded: true,
    containers: ['standalone','mixed-activity'], dependencies: ['H5P.ImagePair'], requiresNativeTemplate: true });
  expect(deriveImagePairAnswer()).toBeNull(); expect(IMAGE_PAIR_TEXT_LIMITS).toEqual({ description: 2000 });
  expect(IMAGE_PAIR_DEFINITION.review).toContain('root completed xAPI'); expect(IMAGE_PAIR_DEFINITION.review).toContain('no getScore/getMaxScore/resetTask API');
  expect(IMAGE_PAIR_DEFINITION.review).toContain('false suppresses it'); expect(IMAGE_PAIR_DEFINITION.review).toContain('not image inspection');
});
test('reference-only reads accept recognized empty schema defaults, strict writes reject native payloads', () => {
  expect(normalizeImagePairContent({ nativeActivityVersionId: id.toUpperCase() })).toEqual({ nativeActivityVersionId: id });
  expect(normalizeImagePairContent({ nativeActivityVersionId: id, cards: [], options: [], selectionMode: 'single' }, { strict: false })).toEqual({ nativeActivityVersionId: id });
  for (const content of [{}, { nativeActivityVersionId: '../images/x' }, { nativeActivityVersionId: id, taskDescription: 'unsafe' },
    { nativeActivityVersionId: id, cards: [] }, { nativeActivityVersionId: id, nativeTemplateVersionId: id }]) rejected(() => normalizeImagePairContent(content));
  rejected(() => normalizeImagePairContent({ nativeActivityVersionId: id, arbitrary: [] }, { strict: false }));
  rejected(() => normalizeImagePairContent({ nativeActivityVersionId: id, cards: [{}] }, { strict: false }));
});
test('task slot is required; manual explanation may clear; exact limits and NFC/literal math/Chinese work', () => {
  expect(normalizeImagePairSlotText('  Cafe\u0301 & 中文🙂 — 2 < 3  ', 'description')).toBe('Café & 中文🙂 — 2 < 3');
  expect(normalizeImagePairSlotText('中'.repeat(2000), 'description')).toHaveLength(2000);
  expect(normalizeImagePairTask('中'.repeat(2000))).toHaveLength(2000);
  expect(normalizeImagePairExplanation(undefined)).toBeUndefined(); expect(normalizeImagePairExplanation(' ')).toBe('');
  expect(normalizeImagePairExplanation('中'.repeat(5000))).toHaveLength(5000);
  for (const kind of ['header','alt','pair',undefined]) rejected(() => normalizeImagePairSlotText('Source task', kind));
});
test.each([undefined,null,1,{},[], '', ' ', '<b>Text</b>', '<img src=x>', 'https://example.invalid', 'mailto:teacher',
  'ftp:example', 'www.example.invalid', 'javascript:alert(1)', 'file:///image', 'data:text/plain,x', 'blob:asset', '\uD800', '\uDC00',
  '\u0000', '\u007f', '字'.repeat(2001), '\u0344'.repeat(2000)])('unsupported/empty/overlong model task-slot text is refused %#', text =>
  rejected(() => normalizeImagePairSlotText(text, 'description')));
test('full outer draft normalizes exact opaque patch and derives null without native data', () => {
  const input = draft(), fence = String.fromCharCode(96).repeat(3);
  expect(normalizeImagePairDraft(fence + 'json\n' + JSON.stringify(input) + '\n' + fence, { slots })).toEqual({ ...input, correctAnswer: null });
  const schema = imagePairDraftSchema({ slots: [{ ...slots[0], maxLength: 999999 }] });
  expect(schema).toMatchObject({ additionalProperties: false, required: ['questionText','explanation','content'] });
  expect(schema.properties.content.properties.textPatches).toMatchObject({ minItems: 1, maxItems: 1,
    items: { additionalProperties: false, required: ['slotId','text'], properties: {
      slotId: { enum: [slots[0].id] }, text: { minLength: 1, maxLength: 2000 } } } });
});
test.each([value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: [0,1] }),
  value => ({ ...value, explanation: '' }), value => ({ ...value, questionText: '' }), value => ({ ...value, score: 2 }),
  value => ({ ...value, content: { nativeActivityVersionId: id } }), value => ({ ...value, content: { textPatches: [] } }),
  value => ({ ...value, content: { textPatches: [value.content.textPatches[0],value.content.textPatches[0]] } }),
  value => ({ ...value, content: { textPatches: [{ slotId: 'foreign', text: 'Source' }] } }),
  ...['path','cards','image','match','imageAlt','pairKey','behaviour','allowRetry','subContentId','metadata'].map(key =>
    value => ({ ...value, content: { textPatches: [{ ...value.content.textPatches[0], [key]: 'forged' }] } }))])
('bare/native/key/foreign/incomplete/authority-bearing draft is refused %#', change => rejected(() => normalizeImagePairDraft(change(draft()), { slots })));
test.each([undefined,[],[slots[0],slots[0]],[{ ...slots[0],kind:'alt' }],...[ '', 'has space','native/path','x'.repeat(151)].map(id => [{ ...slots[0],id }])])
('inventory requires exactly one safe opaque description ID %#', slots => rejected(() => imagePairDraftSchema({ slots })));
test('source-only full outer prompt retains evidence/history/instructor but excludes pair/mime/path/alt/license authority', () => {
  const template = { slots: [{ ...slots[0], path:['SECRET_PATH'], imageAlt:'SECRET_ALT', pairKey:'SECRET_KEY', metadata:{ license:'SECRET_LICENSE' } }],
    parameters: { cards: 'SECRET_NATIVE_PARAMS' } };
  const prompt = buildImagePairGenerationPrompt({ template, questionConfig: { learningObjective: { text:'OBJECTIVE' },
    relevantContent: [{content:'SOURCE_ONLY_FACT'}], customPrompt:'CUSTOM', instructorPrompt:'OVERRIDE',
    previousQuestions:[{type:'essay',questionText:'PRIOR_TASK',explanation:'PRIOR_EXPLANATION'}] } });
  for (const value of ['OBJECTIVE','SOURCE_ONLY_FACT','CUSTOM','OVERRIDE','PRIOR_TASK','PRIOR_EXPLANATION',slots[0].id,slots[0].text,'FULL OUTER RESPONSE JSON SCHEMA']) expect(prompt).toContain(value);
  for (const value of ['SECRET_PATH','SECRET_ALT','SECRET_KEY','SECRET_LICENSE','SECRET_NATIVE_PARAMS']) expect(prompt).not.toContain(value);
  expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(imagePairDraftSchema({ slots }));
  const context = imagePairGenerationContract.reviewContext({ slots }); expect(context).toContain('minLength":1');
  expect(context).toContain('completed raw/max'); expect(context).not.toContain('Teacher matching instructions');
});
test('bounded Pair strategy validates before owned dispatch with explicit contract version/schema', async () => {
  const strategy = createImagePairQuestionStrategy(), input = draft();
  expect(strategy.prompt({ slots })).toContain(JSON.stringify(imagePairDraftSchema({ slots })));
  expect(strategy.validateNormalize({ responseContent: JSON.stringify(input), slots })).toEqual({ ...input, correctAnswer:null });
  expect(imagePairGenerationContract).toMatchObject({ type:'image-pair', strategyVersion:'image-pair-owned-task-template-v1', schemaName:'image_pair_task_text' });
  const context = { questionConfig:{questionType:'image-pair'},llmService:{offline:true} };
  expect(await strategy.generate(context)).toEqual({success:true,context});
  await expect(strategy.generate({questionConfig:{questionType:'memory-game'}})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
  expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
});
test.each(['Change the matching pairs.','Replace all images.','Add another image.','Delete the teacher image.','Swap both images.',
  'Reorder the cards.','Rewrite alternative text.','Change the pair map.','Set matching answers.','Change the image alt text.',
  'Update licenses.','Change metadata.','Disable retry.','Turn off the retry setting.','Enable show solution.','Set the behaviour.',
  'Inspect these images.','Match both images and find the correct answer.','Ask learners to match images, but change the pairs.',
  'Do not change instructions; replace the image.','不要改变说明，然后修改配对','修改匹配关系','替换图片','关闭重试','修改图片替代文本'])
('protected request is refused: %s', text => expect(imagePairRequestChangesProtectedFields(text)).toBe(true));
test.each([undefined,'','Revise the existing task description using selected course facts.','Write pairing task instructions.',
  'Preserve images, correct pairs, retry settings and licenses.','Do not replace images or change matching pairs.',
  "Don't reorder cards; rewrite task instructions.",'Ask learners to match images using the teacher pairs.',
  'Write instructions that tell students to pair existing images.','修改任务说明，不要更换图片','让学生匹配图片，但不要修改配对'])
('task-only/preservation request is permitted: %s', text => expect(imagePairRequestChangesProtectedFields(text)).toBe(false));
