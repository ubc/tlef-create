import fs from 'node:fs/promises';
import { describe, expect, jest, test } from '@jest/globals';

const generateOwnedMediaQuestion = jest.fn(async context => ({ success: true, context }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion }));
const { IMAGE_HOTSPOTS_TYPE, IMAGE_HOTSPOTS_DEFINITION, IMAGE_HOTSPOTS_TEXT_LIMITS, IMAGE_HOTSPOTS_TEMPLATE_LIMITS,
  isImageHotspotsType, normalizeImageHotspotsText, normalizeImageHotspotsSlotText, normalizeImageHotspotsTask,
  normalizeImageHotspotsExplanation, normalizeImageHotspotsContent, normalizeImageHotspotsVersionId,
  deriveImageHotspotsAnswer, normalizeImageHotspotsDraft, imageHotspotsDraftSchema, buildImageHotspotsGenerationPrompt,
  createImageHotspotsQuestionStrategy, imageHotspotsRequestChangesProtectedFields, imageHotspotsGenerationContract }
  = await import('../../services/imageHotspotsActivityContracts.js');

const versionId = '507f1f77bcf86cd799439014';
const inventory = (count = 2, bodiesPerHotspot = 1) => Array.from({ length: count }, (_, index) => [
  { id: 'header-opaque-' + index, kind: 'header', path: ['hotspots', index, 'header'],
    text: 'Teacher heading ' + (index + 1), maxLength: 120, label: 'Hotspot header' },
  ...Array.from({ length: bodiesPerHotspot }, (_, body) => ({ id: 'body-opaque-' + index + '-' + body,
    kind: 'body', path: ['hotspots', index, 'content', body, 'params', 'text'], text: 'Teacher reading ' + (index + 1),
    maxLength: 2000, label: 'Hotspot reading body' }))
]).flat();
const slots = inventory();
const draft = (trusted = slots) => ({ questionText: 'Open the existing hotspots and read the selected source notes.',
  explanation: 'The source explains the relationship. The instructor owns the unchanged images and positions.',
  content: { textPatches: trusted.map(slot => ({ slotId: slot.id, text: slot.kind === 'header'
    ? 'Source relationship' : 'Energy supports the process stated in the selected course source.' })) } });
const rejected = action => expect(action).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));

describe('Image Hotspots immutable-template reading contract candidate', () => {
  test('definition is template-required SUPPORT/ungraded with four supported formats and no Question Set or invented completion', () => {
    expect(IMAGE_HOTSPOTS_TYPE).toBe('image-hotspots'); expect(isImageHotspotsType('image-hotspots')).toBe(true);
    expect(isImageHotspotsType('image-multiple-hotspot-question')).toBe(false);
    expect(IMAGE_HOTSPOTS_DEFINITION).toMatchObject({ library: 'H5P.ImageHotspots 1.10', label: 'Image Hotspots',
      purpose: 'support', graded: false, requiresNativeTemplate: true,
      containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(IMAGE_HOTSPOTS_DEFINITION.containers).not.toContain('question-set'); expect(deriveImageHotspotsAnswer()).toBeNull();
    expect(IMAGE_HOTSPOTS_DEFINITION.review).toContain('not to native H5P semantics');
    expect(IMAGE_HOTSPOTS_DEFINITION.review).toContain('does not expose automatic grading or scored/completed xAPI');
  });
  test('actual installed semantics and scripts distinguish optional header, Text body, native admission and runtime scoring', async () => {
    const semantics = JSON.parse(await fs.readFile(new URL('../../h5p-libs/H5P.ImageHotspots-1.10/semantics.json', import.meta.url), 'utf8'));
    const hotspots = semantics.find(field => field.name === 'hotspots'), fields = hotspots.field.fields;
    expect(hotspots.min).toBe(1); expect(hotspots.max).toBeUndefined();
    expect(fields.find(field => field.name === 'header')).toMatchObject({ optional: true, type: 'text' });
    expect(fields.find(field => field.name === 'content').field.options).toContain('H5P.Text 1.1');
    const scripts = await Promise.all(['image-hotspots.js', 'hotspot.js', 'popup.js'].map(filename =>
      fs.readFile(new URL('../../h5p-libs/H5P.ImageHotspots-1.10/scripts/' + filename, import.meta.url), 'utf8')));
    expect(scripts.join('\n')).not.toMatch(/getScore|getMaxScore|resetTask|triggerXAPI|createXAPIEventTemplate/);
    expect(IMAGE_HOTSPOTS_TEMPLATE_LIMITS).toEqual({ hotspots: 20, textChildren: 40 });
  });
  test('persisted content stays exactly one immutable version reference', () => {
    expect(normalizeImageHotspotsContent({ nativeActivityVersionId: versionId.toUpperCase() }))
      .toEqual({ nativeActivityVersionId: versionId }); expect(normalizeImageHotspotsVersionId(versionId)).toBe(versionId);
  });
  test.each([undefined, null, [], {}, { nativeActivityVersionId: 1 }, { nativeActivityVersionId: 'short' },
    { nativeActivityVersionId: 'G'.repeat(24) }, { nativeActivityVersionId: ' ' + versionId },
    { nativeActivityVersionId: versionId, params: {} }, { nativeActivityVersionId: versionId, textPatches: [] },
    { nativeActivityVersionId: versionId, image: 'images/background.png' }, { nativeActivityVersionId: versionId, hotspots: [] },
    { nativeActivityVersionId: versionId, nativeTemplateVersionId: versionId }, { nativeActivityVersionId: versionId, cardCount: 2 }])
  ('rejects missing/forged/model-native stored content %#', content => rejected(() => normalizeImageHotspotsContent(content)));
  test('read-only normalization tolerates known empty Mongoose defaults without accepting populated or invented native fields', () => {
    const content = { nativeActivityVersionId: versionId, cards: [], items: [], options: [], dropPairs: [], selectionMode: 'single' };
    expect(normalizeImageHotspotsContent(content, { strict: false })).toEqual({ nativeActivityVersionId: versionId });
    rejected(() => normalizeImageHotspotsContent(content));
    for (const addition of [{ cards: [{}] }, { hotspots: [] }, { arbitrary: [] }, { selectionMode: 'multiple' }])
      rejected(() => normalizeImageHotspotsContent({ ...content, ...addition }, { strict: false }));
  });
  test('text normalization retains ordinary Chinese/emoji/math and NFC, while optional headers and manual explanation can clear', () => {
    expect(normalizeImageHotspotsText('  cafe\u0301 中文🙂  ')).toBe('café 中文🙂');
    expect(normalizeImageHotspotsSlotText('2 < 3 and 4 > 1', 'body')).toBe('2 < 3 and 4 > 1');
    expect(normalizeImageHotspotsSlotText(' \n ', 'header')).toBe('');
    expect(normalizeImageHotspotsExplanation(undefined)).toBeUndefined(); expect(normalizeImageHotspotsExplanation('  ')).toBe('');
    expect(normalizeImageHotspotsTask(' Read. ')).toBe('Read.');
  });
  test.each([undefined, null, 1, [], {}, '', ' ', '<p>Reading</p>', '<script>x</script>', '<img src=x>',
    'https://example.invalid', 'HTTP:example', 'ftp:example', 'mailto:a@example.invalid', 'www.example.invalid',
    'javascript:alert(1)', 'data:text/plain,x', 'vbscript:x', 'file:///x', 'blob:example', '\u0000', '\u0008', '\u007f',
    '\uD800', '\uDC00', 'A'.repeat(2001), '\u0344'.repeat(2000)])
  ('rejects blank or unsafe/overbound body text %#', value => rejected(() => normalizeImageHotspotsSlotText(value, 'body')));
  test.each(['unknown', 'title', 'description', null, undefined])('rejects unknown slot kind %s', kind =>
    rejected(() => normalizeImageHotspotsSlotText('Source text', kind)));
  test('full draft normalizes in trusted order without manufacturing keys or exposing source associations', () => {
    const input = draft(); input.content.textPatches.reverse(); input.content.textPatches.forEach(patch => { patch.text = '  ' + patch.text + '  '; });
    const fence = String.fromCharCode(96).repeat(3);
    const result = normalizeImageHotspotsDraft(fence + 'json\n' + JSON.stringify(input) + '\n' + fence, { slots });
    expect(result.content.textPatches.map(patch => patch.slotId)).toEqual(slots.map(slot => slot.id));
    expect(result).toEqual({ ...draft(), correctAnswer: null });
    expect(result.content.textPatches.every(patch => Object.keys(patch).join(',') === 'slotId,text')).toBe(true);
  });
  test('headers may clear but every existing body remains required', () => {
    const input = draft(); input.content.textPatches[0].text = '';
    expect(normalizeImageHotspotsDraft(input, { slots }).content.textPatches[0].text).toBe('');
    input.content.textPatches[1].text = ' \n '; rejected(() => normalizeImageHotspotsDraft(input, { slots }));
  });
  test.each([
    value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: ['fake'] }),
    value => ({ ...value, correctAnswer: false }), value => ({ ...value, score: 1 }), value => ({ ...value, imageInspected: true }),
    value => ({ ...value, content: { nativeActivityVersionId: versionId } }),
    value => ({ ...value, content: { ...value.content, hotspots: [] } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.slice(1) } }),
    value => ({ ...value, content: { textPatches: [...value.content.textPatches, value.content.textPatches[0]] } }),
    value => ({ ...value, content: { textPatches: [value.content.textPatches[0], ...value.content.textPatches.slice(0, -1)] } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, slotId: 'foreign' }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, slotId: 1 }) } }),
    ...['kind', 'path', 'position', 'x', 'y', 'imageAlt', 'subContentId', 'nativeTemplateVersionId'].map(key =>
      value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, [key]: 'forged' }) } }))
  ])('rejects bare/native/graded/foreign/incomplete or authority-bearing drafts %#', change =>
    rejected(() => normalizeImageHotspotsDraft(change(draft()), { slots })));
  test.each(['not JSON', '{', '[]', '{}', 'null'])('unreadable model response retains safe private4xx contract %#', value =>
    rejected(() => normalizeImageHotspotsDraft(value, { slots })));
  test.each(['header', 'body'])('schema and normalization enforce the fixed %s bound, not an inflated trusted maxLength', kind => {
    const limit = IMAGE_HOTSPOTS_TEXT_LIMITS[kind], trusted = slots.map(slot => ({ ...slot, maxLength: 999999 }));
    const value = draft(), index = slots.findIndex(slot => slot.kind === kind); value.content.textPatches[index].text = '中'.repeat(limit);
    expect(normalizeImageHotspotsDraft(value, { slots: trusted }).content.textPatches[index].text).toHaveLength(limit);
    value.content.textPatches[index].text += '中'; rejected(() => normalizeImageHotspotsDraft(value, { slots: trusted }));
    const variant = imageHotspotsDraftSchema({ slots: trusted }).properties.content.properties.textPatches.items.anyOf
      .find(candidate => candidate.properties.slotId.enum.includes(slots[index].id));
    expect(variant.properties.text).toEqual({ type: 'string', minLength: kind === 'header' ? 0 : 1, maxLength: limit });
  });
  test.each([undefined, null, [], inventory(0), inventory(21), inventory(1, 0), inventory(20, 3),
    [...slots, slots[0]], slots.map((slot, index) => index ? slot : { ...slot, kind: 'coordinates' }),
    ...['', ' leading', 'has space', 'native/path', '\uD800', 'x'.repeat(151)].map(id => slots.map((slot, index) => index ? slot : { ...slot, id })),
    slots.map((slot, index) => index === 1 ? { ...slot, kind: 'header' } : slot)])
  ('rejects unsafe/incomplete/out-of-admission trusted inventory %#', trusted => rejected(() => imageHotspotsDraftSchema({ slots: trusted })));
  test('minimum and maximum application admission preserve every exact slot without exposing native paths', () => {
    const minimum = imageHotspotsDraftSchema({ slots: inventory(1) });
    expect(minimum.properties.content.properties.textPatches).toMatchObject({ minItems: 2, maxItems: 2 });
    const trusted = inventory(20, 2), maximum = imageHotspotsDraftSchema({ slots: trusted }), patches = maximum.properties.content.properties.textPatches;
    expect(maximum.required).toEqual(['questionText', 'explanation', 'content']); expect(maximum.additionalProperties).toBe(false);
    expect(patches).toMatchObject({ minItems: 60, maxItems: 60 }); expect(patches.items.anyOf.map(variant => variant.properties.slotId.enum.length)).toEqual([20, 40]);
    expect(normalizeImageHotspotsDraft(draft(trusted), { slots: trusted }).content.textPatches).toHaveLength(60);
    expect(JSON.stringify(maximum)).not.toContain('hotspots'); expect(JSON.stringify(maximum)).not.toContain('position');
  });
  test.each([undefined, '', ' ', 'E'.repeat(5001)])('AI explanation remains required though manual explanation can be empty %#', explanation =>
    rejected(() => normalizeImageHotspotsDraft({ ...draft(), explanation }, { slots })));
  test('outer task and optional manual explanation retain their separate exact bounds and plain text guarantees', () => {
    expect(normalizeImageHotspotsTask('中'.repeat(2000))).toHaveLength(2000);
    expect(normalizeImageHotspotsExplanation('中'.repeat(5000))).toHaveLength(5000);
    for (const questionText of [undefined, '', ' ', '中'.repeat(2001), '\u0344'.repeat(2000), '<p>Task</p>', 'mailto:task', '\uD800'])
      rejected(() => normalizeImageHotspotsDraft({ ...draft(), questionText }, { slots }));
    for (const explanation of ['中'.repeat(5001), '<p>Explanation</p>', 'https:explanation', '\uD800'])
      rejected(() => normalizeImageHotspotsExplanation(explanation));
  });
  test('prompt retains selected source/instructor/history but excludes native paths, coordinates, media, alt and child identities', () => {
    const privateSlots = slots.map(slot => ({ ...slot, path: ['SECRET_NATIVE_PATH'], x: 'SECRET_X', y: 'SECRET_Y',
      imageAlt: 'SECRET_ALT', file: 'SECRET_FILE', subContentId: 'SECRET_UUID', metadata: { license: 'SECRET_LICENSE' } }));
    const prompt = buildImageHotspotsGenerationPrompt({ template: { slots: privateSlots, params: { image: 'SECRET_NATIVE_PARAMS' } },
      questionConfig: { learningObjective: { text: 'OBJECTIVE' }, courseContext: 'COURSE', relevantContent: { chunks: [{ text: 'SOURCE_ONLY_FACT' }] },
        customPrompt: 'CUSTOM REQUIREMENT', instructorPrompt: 'OVERRIDE', previousQuestions: [{ type: 'essay', questionText: 'PRIOR TASK', explanation: 'PRIOR EXPLANATION' }] } });
    for (const marker of ['OBJECTIVE', 'COURSE', 'SOURCE_ONLY_FACT', 'CUSTOM REQUIREMENT', 'OVERRIDE', 'PRIOR TASK', 'PRIOR EXPLANATION',
      'header-opaque-0', 'Teacher heading 1', 'FULL OUTER RESPONSE JSON SCHEMA', 'ungraded reading resource', 'Bodies must remain nonempty'])
      expect(prompt).toContain(marker);
    for (const marker of ['SECRET_NATIVE_PATH', 'SECRET_X', 'SECRET_Y', 'SECRET_ALT', 'SECRET_FILE', 'SECRET_UUID', 'SECRET_LICENSE', 'SECRET_NATIVE_PARAMS'])
      expect(prompt).not.toContain(marker);
    expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(imageHotspotsDraftSchema({ slots }));
    const overridden = buildImageHotspotsGenerationPrompt({ template: { slots }, contentText: 'EXPLICIT EVIDENCE', previousQuestionsText: 'EXPLICIT HISTORY',
      questionConfig: { relevantContent: [{ content: 'IGNORED EVIDENCE' }], previousQuestions: [{ questionText: 'IGNORED HISTORY' }] } });
    expect(overridden).toContain('EXPLICIT EVIDENCE'); expect(overridden).toContain('EXPLICIT HISTORY');
    expect(overridden).not.toContain('IGNORED EVIDENCE'); expect(overridden).not.toContain('IGNORED HISTORY');
  });
  test('first-version semantic review receives exact trusted IDs/kinds/bounds and non-grading/media ownership guidance', () => {
    const context = imageHotspotsGenerationContract.reviewContext({ slots }), metadata = JSON.parse(context.split('\n')[1]);
    expect(metadata).toEqual(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, maxLength: IMAGE_HOTSPOTS_TEXT_LIMITS[slot.kind],
      minLength: slot.kind === 'header' ? 0 : 1 })));
    expect(context).toContain('at least one existing Text 1.1 body per admitted hotspot'); expect(context).toContain('owns all parent associations');
    expect(context).toContain('No image inspection'); expect(context).toContain('not demand model-authored proof');
    expect(context).not.toContain('params'); expect(context).not.toContain('Teacher reading');
    for (const slot of slots) expect(context).toContain(slot.id);
  });
  test('unregistered contract exposes the generic durable-hook interface and explicit per-library strategy version', async () => {
    const template = { slots }, normalized = normalizeImageHotspotsDraft(draft(), { slots });
    expect(imageHotspotsGenerationContract).toMatchObject({ type: 'image-hotspots', definition: IMAGE_HOTSPOTS_DEFINITION,
      strategyVersion: 'image-hotspots-owned-reading-template-v1', schemaName: 'image_hotspots_reading_text', maxDraftCharacters: 120000 });
    expect(imageHotspotsGenerationContract.schema(template)).toEqual(imageHotspotsDraftSchema({ slots }));
    expect(imageHotspotsGenerationContract.normalize(JSON.stringify(draft()), template)).toEqual(normalized);
    expect(imageHotspotsGenerationContract.patches(normalized)).toEqual(normalized.content.textPatches);
    expect(imageHotspotsGenerationContract.prompt({ template })).toContain('QUESTION TYPE: image-hotspots');
    const strategy = createImageHotspotsQuestionStrategy();
    expect(strategy.id).toBe(imageHotspotsGenerationContract.strategyVersion);
    expect(strategy.prompt({ template })).toContain(JSON.stringify(imageHotspotsDraftSchema({ slots })));
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft()), template })).toEqual(normalized);
    const context = { questionConfig: { questionType: 'image-hotspots', userId: 'owner', quizId: 'quiz', requestId: 'stable-request-id' },
      llmService: { mocked: true }, onStreamChunk: () => {}, streaming: true };
    expect(await strategy.generate(context)).toEqual({ success: true, context }); expect(generateOwnedMediaQuestion).toHaveBeenCalledWith(context);
    await expect(strategy.generate({ questionConfig: { questionType: 'agamotto' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    await expect(strategy.generate({})).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
  });
});

describe('Image Hotspots protected-request guard', () => {
  test.each(['Replace the background image.', 'Add another image.', 'Remove the second hotspot.', 'Add a new popup.', 'Add a text body.',
    'Delete a reading body.', 'Reorder all hotspots.', 'Move the hotspots.', 'Resize the image.', 'Change the image alt text.',
    'Change the coordinates.', 'Set the x coordinate.', 'Set the hotspot x coordinate.', 'Set the hotspot color to red.',
    'Adjust the coordinates.', 'Set the background image.', 'Change the icons.', 'Set the icon type.', 'Change the color.', 'Enable fullscreen.',
    'Change the licenses.', 'Update the authors.', 'Revise the settings.', 'Inspect these images.',
    'Do not change the text, but replace the image.', 'Keep images unchanged; change the coordinates.',
    '修改背景图片', '添加新热点', '删除第二个热点', '新增正文子项', '移动所有热点', '修改图片替代文本', '调整坐标', '修改图标', '开启全屏',
    '分析这些图片', '不要更换图片，然后调整位置'])
  ('rejects protected request: %s', instructions => expect(imageHotspotsRequestChangesProtectedFields(instructions)).toBe(true));
  test.each([undefined, '', 'Revise existing popup headers and reading descriptions using selected source facts.', 'Change hotspot text.',
    'Update the popup headers.', 'Remove the popup header.', 'Add a short description to each existing body.', 'Change the image description.',
    'Preserve images, child identities, coordinates, settings and licenses.', 'Do not replace images or change coordinates.',
    "Don't reorder hotspots; only revise reading text.", 'Avoid adding images and removing hotspots.',
    'Revise existing body text without changing the images.', '不要修改图片或调整位置，只更新描述', '修改热点标题和现有阅读文字', '保留背景和位置，修改现有描述'])
  ('permits bounded reading or explicit preservation: %s', instructions => expect(imageHotspotsRequestChangesProtectedFields(instructions)).toBe(false));
});
