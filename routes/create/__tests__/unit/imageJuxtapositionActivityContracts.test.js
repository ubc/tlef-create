import fs from 'node:fs/promises';
import { describe, expect, jest, test } from '@jest/globals';

const generateOwnedMediaQuestion = jest.fn(async context => ({ success: true, context }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion }));
const { IMAGE_JUXTAPOSITION_TYPE, IMAGE_JUXTAPOSITION_DEFINITION, IMAGE_JUXTAPOSITION_TEXT_LIMITS,
  isImageJuxtapositionType, normalizeImageJuxtapositionText, normalizeImageJuxtapositionSlotText, normalizeImageJuxtapositionTask,
  normalizeImageJuxtapositionExplanation, normalizeImageJuxtapositionContent, normalizeImageJuxtapositionVersionId,
  deriveImageJuxtapositionAnswer, normalizeImageJuxtapositionDraft, imageJuxtapositionDraftSchema,
  buildImageJuxtapositionGenerationPrompt, createImageJuxtapositionQuestionStrategy,
  imageJuxtapositionRequestChangesProtectedFields, imageJuxtapositionGenerationContract }
  = await import('../../services/imageJuxtapositionActivityContracts.js');

const versionId = '507f1f77bcf86cd799439014';
const slots = [{ id: 'description-opaque', kind: 'description', path: ['taskDescription'],
  text: 'Teacher comparison reading', maxLength: 2000, label: 'Comparison reading instructions' }];
const draft = () => ({ questionText: 'Read the source relationship while using the saved comparison slider.',
  explanation: 'The selected source explains the relationship; the instructor owns the unchanged images and labels.',
  content: { textPatches: [{ slotId: slots[0].id, text: 'Energy supports the process stated in the selected course source.' }] } });
const rejected = action => expect(action).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));

describe('Image Juxtaposition immutable-template contract candidate', () => {
  test('definition exposes only Standalone/Mixed, template-required SUPPORT and ungraded reading without invented completion', () => {
    expect(IMAGE_JUXTAPOSITION_TYPE).toBe('image-juxtaposition'); expect(isImageJuxtapositionType('image-juxtaposition')).toBe(true);
    expect(isImageJuxtapositionType('image-hotspots')).toBe(false);
    expect(IMAGE_JUXTAPOSITION_DEFINITION).toMatchObject({ library: 'H5P.ImageJuxtaposition 1.5', label: 'Image Juxtaposition',
      purpose: 'support', graded: false, requiresNativeTemplate: true, containers: ['standalone', 'mixed-activity'] });
    for (const container of ['column', 'interactive-book', 'question-set']) expect(IMAGE_JUXTAPOSITION_DEFINITION.containers).not.toContain(container);
    expect(deriveImageJuxtapositionAnswer()).toBeNull();
    expect(IMAGE_JUXTAPOSITION_DEFINITION.review).toContain('neither automatic scoring nor scored/completed xAPI');
    expect(IMAGE_JUXTAPOSITION_DEFINITION.review).toContain('labels');
  });
  test('installed semantics has one optional taskDescription and protected paired images/labels/behavior/a11y; bundled child implements no scoring', async () => {
    const semantics = JSON.parse(await fs.readFile(new URL('../../h5p-libs/H5P.ImageJuxtaposition-1.5/semantics.json', import.meta.url), 'utf8'));
    expect(semantics.filter(field => field.name === 'taskDescription')).toHaveLength(1);
    expect(semantics.find(field => field.name === 'taskDescription')).toMatchObject({ type: 'text', widget: 'html', optional: true });
    for (const name of ['imageBefore', 'imageAfter']) expect(semantics.find(field => field.name === name).fields[0].options).toEqual(['H5P.Image 1.1']);
    expect(semantics.find(field => field.name === 'behavior').fields.map(field => field.name))
      .toEqual(['startingPosition', 'sliderOrientation', 'sliderColor']);
    expect(semantics.find(field => field.name === 'a11y').fields.map(field => field.name)).toContain('Dummy');
    const runtime = await fs.readFile(new URL('../../h5p-libs/H5P.ImageJuxtaposition-1.5/dist/h5p-image-juxtaposition.js', import.meta.url), 'utf8');
    expect(runtime).not.toMatch(/getScore|getMaxScore|resetTask|triggerXAPI|createXAPIEventTemplate/);
    expect(runtime).toContain('taskDescription'); expect(IMAGE_JUXTAPOSITION_TEXT_LIMITS).toEqual({ description: 2000 });
  });
  test('stored normal content is a canonical version reference only', () => {
    expect(normalizeImageJuxtapositionContent({ nativeActivityVersionId: versionId.toUpperCase() })).toEqual({ nativeActivityVersionId: versionId });
    expect(normalizeImageJuxtapositionVersionId(versionId)).toBe(versionId);
  });
  test.each([undefined, null, [], {}, { nativeActivityVersionId: 1 }, { nativeActivityVersionId: 'short' },
    { nativeActivityVersionId: 'G'.repeat(24) }, { nativeActivityVersionId: ' ' + versionId },
    { nativeActivityVersionId: versionId, params: {} }, { nativeActivityVersionId: versionId, textPatches: [] },
    { nativeActivityVersionId: versionId, taskDescription: 'source' }, { nativeActivityVersionId: versionId, imageBefore: {} },
    { nativeActivityVersionId: versionId, nativeTemplateVersionId: versionId }, { nativeActivityVersionId: versionId, beforeLabel: 'changed' }])
  ('rejects missing/forged/mutable/native stored content %#', content => rejected(() => normalizeImageJuxtapositionContent(content)));
  test('historical empty schema defaults may read, while strict writes and unknown/populated fields still refuse', () => {
    const content = { nativeActivityVersionId: versionId, cards: [], items: [], options: [], dropPairs: [], selectionMode: 'single' };
    expect(normalizeImageJuxtapositionContent(content, { strict: false })).toEqual({ nativeActivityVersionId: versionId });
    rejected(() => normalizeImageJuxtapositionContent(content));
    for (const addition of [{ cards: [{}] }, { imageBefore: {} }, { arbitrary: [] }, { selectionMode: 'multiple' }])
      rejected(() => normalizeImageJuxtapositionContent({ ...content, ...addition }, { strict: false }));
  });
  test('single optional description and manual explanation clear; normal task and AI explanation stay required', () => {
    expect(normalizeImageJuxtapositionSlotText(' \n ', 'description')).toBe('');
    expect(normalizeImageJuxtapositionExplanation(undefined)).toBeUndefined(); expect(normalizeImageJuxtapositionExplanation('  ')).toBe('');
    const input = draft(); input.content.textPatches[0].text = '  ';
    expect(normalizeImageJuxtapositionDraft(input, { slots })).toEqual({ ...input, correctAnswer: null, content: { textPatches: [{ slotId: slots[0].id, text: '' }] } });
    for (const questionText of [undefined, '', ' ', '中'.repeat(2001), '\u0344'.repeat(2000), '<p>Task</p>', 'mailto:task', '\uD800'])
      rejected(() => normalizeImageJuxtapositionDraft({ ...draft(), questionText }, { slots }));
    for (const explanation of [undefined, '', ' ', '中'.repeat(5001)])
      rejected(() => normalizeImageJuxtapositionDraft({ ...draft(), explanation }, { slots }));
  });
  test('ordinary Chinese/emoji/math/NFC and exact task/explanation/description bounds are preserved', () => {
    expect(normalizeImageJuxtapositionText('  cafe\u0301 中文🙂  ')).toBe('café 中文🙂');
    expect(normalizeImageJuxtapositionSlotText('2 < 3 and 4 > 1', 'description')).toBe('2 < 3 and 4 > 1');
    expect(normalizeImageJuxtapositionTask('中'.repeat(2000))).toHaveLength(2000);
    expect(normalizeImageJuxtapositionExplanation('中'.repeat(5000))).toHaveLength(5000);
    expect(normalizeImageJuxtapositionSlotText('中'.repeat(2000), 'description')).toHaveLength(2000);
    for (const explanation of ['中'.repeat(5001), '<p>Explanation</p>', 'https:explanation', '\uD800'])
      rejected(() => normalizeImageJuxtapositionExplanation(explanation));
  });
  test.each([undefined, null, 1, [], {}, '<p>Reading</p>', '<script>x</script>', '<img src=x>',
    'https://example.invalid', 'HTTP:example', 'ftp:example', 'mailto:a@example.invalid', 'www.example.invalid',
    'javascript:alert(1)', 'data:text/plain,x', 'vbscript:x', 'file:///x', 'blob:example', '\u0000', '\u0008', '\u007f',
    '\uD800', '\uDC00', 'A'.repeat(2001), '\u0344'.repeat(2000)])
  ('rejects unsafe or overbound description %#', value => rejected(() => normalizeImageJuxtapositionSlotText(value, 'description')));
  test.each(['unknown', 'header', 'body', null, undefined])('only description kind is admitted: %s', kind =>
    rejected(() => normalizeImageJuxtapositionSlotText('Source text', kind)));
  test('full fenced outer response normalizes plain text without manufacturing native fields or answers', () => {
    const input = draft(); input.content.textPatches[0].text = '  Source cafe\u0301 中文🙂  ';
    const fence = String.fromCharCode(96).repeat(3);
    const result = normalizeImageJuxtapositionDraft(fence + 'json\n' + JSON.stringify(input) + '\n' + fence, { slots });
    expect(result).toEqual({ ...input, correctAnswer: null, content: { textPatches: [{ slotId: slots[0].id, text: 'Source café 中文🙂' }] } });
    expect(Object.keys(result.content.textPatches[0])).toEqual(['slotId', 'text']);
  });
  test.each([
    value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: ['fake'] }),
    value => ({ ...value, correctAnswer: false }), value => ({ ...value, score: 1 }), value => ({ ...value, imagesInspected: true }),
    value => ({ ...value, content: { nativeActivityVersionId: versionId } }),
    value => ({ ...value, content: { ...value.content, labels: [] } }),
    value => ({ ...value, content: { textPatches: [] } }),
    value => ({ ...value, content: { textPatches: [...value.content.textPatches, value.content.textPatches[0]] } }),
    value => ({ ...value, content: { textPatches: [{ slotId: 'foreign', text: 'source' }] } }),
    value => ({ ...value, content: { textPatches: [{ slotId: 1, text: 'source' }] } }),
    ...['kind', 'path', 'position', 'imageBefore', 'imageAfter', 'beforeLabel', 'imageAlt', 'subContentId', 'nativeTemplateVersionId'].map(key =>
      value => ({ ...value, content: { textPatches: value.content.textPatches.map(patch => ({ ...patch, [key]: 'forged' })) } }))
  ])('rejects bare/native/graded/foreign/incomplete or authority-bearing draft %#', change =>
    rejected(() => normalizeImageJuxtapositionDraft(change(draft()), { slots })));
  test.each(['not JSON', '{', '[]', '{}', 'null'])('unreadable response retains safe private4xx contract %#', value =>
    rejected(() => normalizeImageJuxtapositionDraft(value, { slots })));
  test.each([undefined, null, [], [slots[0], slots[0]], [{ ...slots[0], kind: 'header' }],
    ...['', ' leading', 'has space', 'native/path', '\uD800', 'x'.repeat(151)].map(id => [{ ...slots[0], id }])])
  ('trusted inventory requires exactly one safe description slot %#', trusted => rejected(() => imageJuxtapositionDraftSchema({ slots: trusted })));
  test('schema fixes exactly one slot and2000 limit despite inflated inventory metadata', () => {
    const trusted = [{ ...slots[0], maxLength: 999999 }], result = imageJuxtapositionDraftSchema({ slots: trusted });
    expect(result).toMatchObject({ additionalProperties: false, required: ['questionText', 'explanation', 'content'] });
    expect(result.properties.content.properties.textPatches).toMatchObject({ minItems: 1, maxItems: 1,
      items: { additionalProperties: false, required: ['slotId', 'text'], properties: {
        slotId: { type: 'string', enum: ['description-opaque'] }, text: { type: 'string', minLength: 0, maxLength: 2000 }
      } } });
    const value = draft(); value.content.textPatches[0].text = '中'.repeat(2001);
    rejected(() => normalizeImageJuxtapositionDraft(value, { slots: trusted }));
    expect(JSON.stringify(result)).not.toContain('taskDescription'); expect(JSON.stringify(result)).not.toContain('imageBefore');
  });
  test('source-only prompt preserves evidence/instructor/history but excludes protected images/labels/alt/paths/child identities', () => {
    const privateSlots = slots.map(slot => ({ ...slot, path: ['SECRET_NATIVE_PATH'], imageBefore: 'SECRET_BEFORE',
      imageAfter: 'SECRET_AFTER', beforeLabel: 'SECRET_BEFORE_LABEL', afterLabel: 'SECRET_AFTER_LABEL',
      imageAlt: 'SECRET_ALT', subContentId: 'SECRET_UUID', metadata: { license: 'SECRET_LICENSE' } }));
    const prompt = buildImageJuxtapositionGenerationPrompt({ template: { slots: privateSlots, params: { image: 'SECRET_NATIVE_PARAMS' } },
      questionConfig: { learningObjective: { text: 'OBJECTIVE' }, courseContext: 'COURSE', relevantContent: { chunks: [{ text: 'SOURCE_ONLY_FACT' }] },
        customPrompt: 'CUSTOM REQUIREMENT', instructorPrompt: 'OVERRIDE', previousQuestions: [{ type: 'essay', questionText: 'PRIOR TASK', explanation: 'PRIOR EXPLANATION' }] } });
    for (const marker of ['OBJECTIVE', 'COURSE', 'SOURCE_ONLY_FACT', 'CUSTOM REQUIREMENT', 'OVERRIDE', 'PRIOR TASK', 'PRIOR EXPLANATION',
      'description-opaque', 'Teacher comparison reading', 'FULL OUTER RESPONSE JSON SCHEMA', 'ungraded comparison-reading resource'])
      expect(prompt).toContain(marker);
    for (const marker of ['SECRET_NATIVE_PATH', 'SECRET_BEFORE', 'SECRET_AFTER', 'SECRET_BEFORE_LABEL', 'SECRET_AFTER_LABEL',
      'SECRET_ALT', 'SECRET_UUID', 'SECRET_LICENSE', 'SECRET_NATIVE_PARAMS']) expect(prompt).not.toContain(marker);
    expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(imageJuxtapositionDraftSchema({ slots }));
    const overridden = buildImageJuxtapositionGenerationPrompt({ template: { slots }, contentText: 'EXPLICIT EVIDENCE', previousQuestionsText: 'EXPLICIT HISTORY',
      questionConfig: { relevantContent: [{ content: 'IGNORED EVIDENCE' }], previousQuestions: [{ questionText: 'IGNORED HISTORY' }] } });
    expect(overridden).toContain('EXPLICIT EVIDENCE'); expect(overridden).toContain('EXPLICIT HISTORY');
    expect(overridden).not.toContain('IGNORED EVIDENCE'); expect(overridden).not.toContain('IGNORED HISTORY');
  });
  test('first strategy version includes bounded trusted review inventory and independently protected before/after guidance', () => {
    const context = imageJuxtapositionGenerationContract.reviewContext({ slots }), inventory = JSON.parse(context.split('\n')[1]);
    expect(inventory).toEqual([{ slotId: 'description-opaque', kind: 'description', minLength: 0, maxLength: 2000 }]);
    expect(context).toContain('before/after image assignment, labels'); expect(context).toContain('No image inspection');
    expect(context).toContain('one exact description ID'); expect(context).toContain('not demand');
    expect(context).not.toContain('taskDescription'); expect(context).not.toContain('Teacher comparison reading');
  });
  test('unregistered strategy delegates only explicit Juxtaposition through mocked generic owned-media entry', async () => {
    const template = { slots }, normalized = normalizeImageJuxtapositionDraft(draft(), { slots });
    expect(imageJuxtapositionGenerationContract).toMatchObject({ type: 'image-juxtaposition', definition: IMAGE_JUXTAPOSITION_DEFINITION,
      strategyVersion: 'image-juxtaposition-owned-reading-template-v1', schemaName: 'image_juxtaposition_reading_text', maxDraftCharacters: 60000 });
    expect(imageJuxtapositionGenerationContract.schema(template)).toEqual(imageJuxtapositionDraftSchema({ slots }));
    expect(imageJuxtapositionGenerationContract.normalize(JSON.stringify(draft()), template)).toEqual(normalized);
    expect(imageJuxtapositionGenerationContract.patches(normalized)).toEqual(normalized.content.textPatches);
    const strategy = createImageJuxtapositionQuestionStrategy();
    expect(strategy.id).toBe(imageJuxtapositionGenerationContract.strategyVersion);
    expect(strategy.prompt({ template })).toContain(JSON.stringify(imageJuxtapositionDraftSchema({ slots })));
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft()), template })).toEqual(normalized);
    const context = { questionConfig: { questionType: 'image-juxtaposition', userId: 'owner', quizId: 'quiz', requestId: 'stable-request-id' },
      llmService: { mocked: true }, streaming: true };
    expect(await strategy.generate(context)).toEqual({ success: true, context }); expect(generateOwnedMediaQuestion).toHaveBeenCalledWith(context);
    await expect(strategy.generate({ questionConfig: { questionType: 'agamotto' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    await expect(strategy.generate({})).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
  });
});

describe('Image Juxtaposition protected-request guard', () => {
  test.each(['Replace the first image.', 'Add another image.', 'Delete the before image.', 'Swap the images.', 'Reverse the before images.',
    'Reorder both images.', 'Move the images.', 'Resize the image.', 'Change the image alt text.', 'Change the before label.',
    'Change labels descriptions.', 'Update image titles.', 'Change the behavior.', 'Set the slider position.', 'Set slider orientation.',
    'Change the slider color.', 'Change the starting position.', 'Change before/after assignment.', 'Change the image size.',
    'Change the licenses.', 'Update the authors.', 'Revise the settings.', 'Inspect these images.', 'Compare the pictures.',
    'Compare both images and identify differences.', 'Ask learners to compare both images and change the labels.',
    'Invite students to compare existing images; swap the images.', 'Ask learners to inspect both images.',
    'Do not change reading, but replace the image.', 'Keep images unchanged; change the labels.',
    '修改前后标签', '修改标签说明', '替换之前图片', '添加新图片', '交换前后图片', '修改图片替代文本', '调整尺寸', '设置滑块方向',
    '分析这些图片', '不要更换图片，然后调整位置'])
  ('rejects protected request: %s', instructions => expect(imageJuxtapositionRequestChangesProtectedFields(instructions)).toBe(true));
  test.each([undefined, '', 'Revise the comparison description using selected source facts.', 'Update the existing task description.',
    'Remove the comparison description.', 'Add a short reading explanation.', 'Change the image description.',
    'Preserve images, labels, child identities, settings and licenses.', 'Do not replace images or change labels.',
    "Don't reorder images; only revise the reading.", "Don't reorder both images; revise source reading.", 'Avoid adding images and removing labels.',
    'Revise existing reading without changing the images.', '不要修改图片或调整位置，只更新比较说明', '修改比较说明和现有阅读文字',
    '保留图片和标签，修改现有描述',
    'Rewrite the task instructions to ask learners to compare both images using the course notes.',
    'Revise the reading to invite students to compare existing images using source relationships.',
    'Write instructions that tell learners to compare the images.',
    '重写任务说明，让学生比较前后图片',
    '修改比较说明，邀请学习者比较现有图片'])
  ('permits single reading field or explicit preservation: %s', instructions => expect(imageJuxtapositionRequestChangesProtectedFields(instructions)).toBe(false));
});
