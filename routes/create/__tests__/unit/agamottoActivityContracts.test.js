import fs from 'node:fs/promises';
import { describe, expect, jest, test } from '@jest/globals';

const generateOwnedMediaQuestion = jest.fn(async context => ({ success: true, context }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion }));
const { AGAMOTTO_TYPE, AGAMOTTO_DEFINITION, AGAMOTTO_TEXT_LIMITS, isAgamottoType, normalizeAgamottoText,
  normalizeAgamottoTask, normalizeAgamottoExplanation, normalizeAgamottoContent, normalizeAgamottoVersionId,
  deriveAgamottoAnswer, normalizeAgamottoDraft, agamottoDraftSchema, buildAgamottoGenerationPrompt,
  createAgamottoQuestionStrategy, agamottoRequestChangesProtectedFields, agamottoGenerationContract }
  = await import('../../services/agamottoActivityContracts.js');

const versionId = '507f1f77bcf86cd799439014';
const inventory = (count = 2) => [{ id: 'heading-opaque', kind: 'title', path: ['title'], text: 'Earlier heading', maxLength: 120, label: 'Heading' },
  ...Array.from({ length: count }, (_, index) => [
    { id: `label-opaque-${index}`, kind: 'label', path: ['items', index, 'labelText'], text: `Earlier label ${index + 1}`, maxLength: 60, label: `Item ${index + 1} label` },
    { id: `reading-opaque-${index}`, kind: 'description', path: ['items', index, 'description'], text: `Earlier reading ${index + 1}`, maxLength: 2000, label: `Item ${index + 1} reading description` }
  ]).flat()];
const slots = inventory();
const draft = (trusted = slots) => ({ questionText: 'Read the source notes while exploring the saved image sequence.',
  explanation: 'The source reading explains energy and motion; the instructor verifies the actual images.',
  content: { textPatches: trusted.map(slot => ({ slotId: slot.id,
    text: slot.kind === 'title' ? 'Energy and motion' : slot.kind === 'label' ? 'Source note' : 'Energy supports the process described in the source.' })) } });
const rejected = action => { expect(action).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 })); };

describe('Agamotto immutable-template reading contract', () => {
  test('definition exposes only supported formats and separates reading completion from a graded question', () => {
    expect(AGAMOTTO_TYPE).toBe('agamotto'); expect(isAgamottoType('agamotto')).toBe(true); expect(isAgamottoType('memory-game')).toBe(false);
    expect(AGAMOTTO_DEFINITION).toMatchObject({ library: 'H5P.Agamotto 1.6', purpose: 'support', graded: false, requiresNativeTemplate: true,
      containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(AGAMOTTO_DEFINITION.containers).not.toContain('question-set'); expect(deriveAgamottoAnswer()).toBeNull();
    expect(AGAMOTTO_DEFINITION.review).toContain('learner viewed every image');
    expect(AGAMOTTO_DEFINITION.review).toContain('not that a scored answer was checked');
  });
  test('stored content remains a reference only, normalizing hex case without admitting model-native content', () => {
    expect(normalizeAgamottoContent({ nativeActivityVersionId: versionId.toUpperCase() })).toEqual({ nativeActivityVersionId: versionId });
    expect(normalizeAgamottoVersionId(versionId)).toBe(versionId);
  });
  test.each([undefined, null, [], {}, { nativeActivityVersionId: 123 }, { nativeActivityVersionId: ` ${versionId}` },
    { nativeActivityVersionId: 'short' }, { nativeActivityVersionId: 'G'.repeat(24) },
    { nativeActivityVersionId: versionId, nativeTemplateVersionId: versionId }, { nativeActivityVersionId: versionId, items: [] },
    { nativeActivityVersionId: versionId, image: { path: 'images/real.png' } }, { nativeActivityVersionId: versionId, textPatches: [] }])
  ('refuses unsafe or mixed persisted content %#', content => { rejected(() => normalizeAgamottoContent(content)); });
  test('hydrated reads permit only exact harmless schema defaults; nonempty/unknown fields still fail', () => {
    expect(normalizeAgamottoContent({ nativeActivityVersionId: versionId, cards: [], items: [], dropPairs: [], selectionMode: 'single' }, { strict: false }))
      .toEqual({ nativeActivityVersionId: versionId });
    for (const extra of [{ cards: [{ description: 'invented' }] }, { unknown: [] }, { image: [] }, { selectionMode: 'multiple' }]) {
      rejected(() => normalizeAgamottoContent({ nativeActivityVersionId: versionId, ...extra }, { strict: false }));
    }
  });
  test('manual task/explanation are bounded NFC text; optional explanation can be absent or cleared', () => {
    expect(normalizeAgamottoTask('  Cafe\u0301 能量  ')).toBe('Café 能量');
    expect(normalizeAgamottoExplanation(undefined)).toBeUndefined(); expect(normalizeAgamottoExplanation(' \n ')).toBe('');
    expect(normalizeAgamottoTask('T'.repeat(2000))).toHaveLength(2000);
    expect(normalizeAgamottoExplanation('E'.repeat(5000))).toHaveLength(5000);
    rejected(() => normalizeAgamottoTask('T'.repeat(2001))); rejected(() => normalizeAgamottoExplanation('E'.repeat(5001)));
    expect(normalizeAgamottoText('A & B < C')).toBe('A & B < C');
  });
  test.each(['', 42, null, '<img src="x">', '<script>alert(1)</script>', 'Read https://example.test', 'www.example.test',
    'javascript:alert(1)', 'data:image/png;base64,x', 'file:/private/example', 'blob:example', 'mailto:author@example.test', '\uD800', '\uDC00', 'Read\u0000text'])
  ('refuses invalid plain task %#', text => { rejected(() => normalizeAgamottoTask(text)); });
  test('NFC expansion cannot produce a normalized value beyond the declared limit', () => {
    rejected(() => normalizeAgamottoText('\u0344', { max: 1 }));
  });
  test('exact patch IDs are canonicalized to trusted order without mutating input or trusted paths', () => {
    const input = draft(); input.content.textPatches.reverse(); input.correctAnswer = null;
    const before = JSON.stringify(input), trustedBefore = JSON.stringify(slots);
    const result = normalizeAgamottoDraft(JSON.stringify(input), { slots });
    expect(result).toEqual({ ...draft(), correctAnswer: null });
    expect(JSON.stringify(input)).toBe(before); expect(JSON.stringify(slots)).toBe(trustedBefore);
    expect(result.content.textPatches.every(patch => Object.keys(patch).join(',') === 'slotId,text')).toBe(true);
  });
  test('native optional heading/labels/descriptions may all be cleared without fabricating answers', () => {
    const input = draft(); input.content.textPatches.forEach(patch => { patch.text = ' \n '; });
    const result = normalizeAgamottoDraft(input, { slots });
    expect(result.content.textPatches.every(patch => patch.text === '')).toBe(true); expect(result.correctAnswer).toBeNull();
  });
  test.each([
    value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: ['fake'] }),
    value => ({ ...value, correctAnswer: false }), value => ({ ...value, correctFlags: [] }),
    value => ({ ...value, content: { nativeActivityVersionId: versionId } }),
    value => ({ ...value, content: { ...value.content, images: [] } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.slice(1) } }),
    value => ({ ...value, content: { textPatches: [...value.content.textPatches, value.content.textPatches[0]] } }),
    value => ({ ...value, content: { textPatches: [value.content.textPatches[0], ...value.content.textPatches.slice(0, -1)] } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, slotId: 'foreign-opaque' }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, slotId: 1 }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, kind: 'title' }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, path: ['items', 1, 'image'] }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, nativeTemplateVersionId: versionId }) } }),
    value => ({ ...value, content: { textPatches: value.content.textPatches.map((patch, index) => index ? patch : { ...patch, imageAlt: 'changed' }) } })
  ])('refuses flattened/native/missing/duplicate/foreign or authority-bearing drafts %#', change => {
    rejected(() => normalizeAgamottoDraft(change(draft()), { slots }));
  });
  test.each(['not JSON', '{', '[]', '{}', 'null'])('unreadable response errors keep the private-content 400 contract %#', response => {
    rejected(() => normalizeAgamottoDraft(response, { slots }));
  });
  test.each(['title', 'label', 'description'])('schema and normalized %s enforce the same fixed kind bound', kind => {
    const bound = AGAMOTTO_TEXT_LIMITS[kind], index = slots.findIndex(slot => slot.kind === kind), input = draft();
    input.content.textPatches[index].text = '中'.repeat(bound);
    expect(normalizeAgamottoDraft(input, { slots }).content.textPatches[index].text).toHaveLength(bound);
    input.content.textPatches[index].text += '中'; rejected(() => normalizeAgamottoDraft(input, { slots }));
    const inflatedInventory = slots.map(slot => ({ ...slot, maxLength: 999999 }));
    const variants = agamottoDraftSchema({ slots: inflatedInventory }).properties.content.properties.textPatches.items.anyOf;
    expect(variants.find(variant => variant.properties.slotId.enum.includes(slots[index].id)).properties.text)
      .toEqual({ type: 'string', minLength: 0, maxLength: bound });
  });
  test.each([undefined, null, [], inventory(1), inventory(51), [slots[0], ...slots],
    slots.map((slot, index) => index ? slot : { ...slot, kind: 'image' }),
    slots.map((slot, index) => index ? slot : { ...slot, id: '' }),
    slots.map((slot, index) => index ? slot : { ...slot, id: ' leading' }),
    slots.map((slot, index) => index ? slot : { ...slot, id: '\uD800' }),
    slots.map((slot, index) => index === 1 ? { ...slot, kind: 'description' } : slot)])
  ('refuses incomplete, unsafe or out-of-range trusted inventories %#', invalidSlots => {
    rejected(() => agamottoDraftSchema({ slots: invalidSlots }));
  });
  test('installed minimum/maximum items produce a fixed schema with all three kind-specific ID enums', async () => {
    const semantics = JSON.parse(await fs.readFile(new URL('../../h5p-libs/H5P.Agamotto-1.6/semantics.json', import.meta.url), 'utf8'));
    const items = semantics.find(field => field.name === 'items'); expect(items).toMatchObject({ min: 2, max: 50 });
    const result = agamottoDraftSchema({ slots: inventory(items.max) }), patches = result.properties.content.properties.textPatches;
    expect(result.required).toEqual(['questionText', 'explanation', 'content']); expect(result.additionalProperties).toBe(false);
    expect(patches).toMatchObject({ minItems: 101, maxItems: 101 });
    expect(patches.items.anyOf.map(variant => variant.properties.slotId.enum.length)).toEqual([1, 50, 50]);
    for (const variant of patches.items.anyOf) expect(variant).toMatchObject({ additionalProperties: false, required: ['slotId', 'text'] });
    expect(normalizeAgamottoDraft(draft(inventory(50)), { slots: inventory(50) }).content.textPatches).toHaveLength(101);
  });
  test('AI requires a nonempty explanation even though manual explanations can be cleared', () => {
    for (const explanation of [undefined, '', ' ', 'E'.repeat(5001)]) {
      rejected(() => normalizeAgamottoDraft({ ...draft(), explanation }, { slots }));
    }
  });
  test('generation prompt preserves evidence/instructor/history but excludes private paths, native identities and image metadata', () => {
    const privateSlots = slots.map(slot => ({ ...slot, path: ['secret-native-path'], imageAlt: 'SECRET_ALT',
      file: 'SECRET_FILE', subContentId: 'SECRET_UUID', metadata: { license: 'SECRET_METADATA' } }));
    const prompt = buildAgamottoGenerationPrompt({ template: { slots: privateSlots, params: { file: 'SECRET_NATIVE_PARAMS' } },
      questionConfig: { learningObjective: { text: 'OBJECTIVE' }, courseContext: 'COURSE', relevantContent: { chunks: [{ text: 'SOURCE EVIDENCE' }] },
        customPrompt: 'CUSTOM REQUIREMENT', instructorPrompt: 'OVERRIDE', previousQuestions: [{ type: 'essay', questionText: 'PRIOR TASK', explanation: 'PRIOR EXPLANATION' }] } });
    for (const marker of ['OBJECTIVE', 'COURSE', 'SOURCE EVIDENCE', 'CUSTOM REQUIREMENT', 'OVERRIDE', 'PRIOR TASK', 'PRIOR EXPLANATION',
      'heading-opaque', 'Earlier heading', 'FULL OUTER RESPONSE JSON SCHEMA', 'Never infer unseen visual details', 'ungraded reading resource']) expect(prompt).toContain(marker);
    for (const secret of ['secret-native-path', 'SECRET_ALT', 'SECRET_FILE', 'SECRET_UUID', 'SECRET_METADATA', 'SECRET_NATIVE_PARAMS']) expect(prompt).not.toContain(secret);
    expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(agamottoDraftSchema({ slots }));
    const overridden = buildAgamottoGenerationPrompt({ template: { slots }, contentText: 'EXPLICIT EVIDENCE', previousQuestionsText: 'EXPLICIT HISTORY',
      questionConfig: { relevantContent: [{ content: 'IGNORED FALLBACK' }], previousQuestions: [{ questionText: 'IGNORED HISTORY' }] } });
    expect(overridden).toContain('EXPLICIT EVIDENCE'); expect(overridden).toContain('EXPLICIT HISTORY');
    expect(overridden).not.toContain('IGNORED FALLBACK'); expect(overridden).not.toContain('IGNORED HISTORY');
  });
  test('generation contract provides the shared durable generator interface and bounded response cap', () => {
    const template = { slots }, normalized = normalizeAgamottoDraft(draft(), { slots });
    expect(agamottoGenerationContract).toMatchObject({ type: 'agamotto', definition: AGAMOTTO_DEFINITION,
      strategyVersion: 'agamotto-owned-reading-template-v2', schemaName: 'agamotto_reading_text', maxDraftCharacters: 120000 });
    expect(agamottoGenerationContract.schema(template)).toEqual(agamottoDraftSchema({ slots }));
    expect(agamottoGenerationContract.normalize(JSON.stringify(draft()), template)).toEqual(normalized);
    expect(agamottoGenerationContract.patches(normalized)).toEqual(normalized.content.textPatches);
    expect(agamottoGenerationContract.prompt({ template })).toContain('QUESTION TYPE: agamotto');
    expect(agamottoGenerationContract.changesProtected('Replace the images.')).toBe(true);
  });
  test('question strategy synchronously prompts/parses then delegates the exact async context to the generic hook', async () => {
    const strategy = createAgamottoQuestionStrategy();
    expect(strategy.id).toBe(agamottoGenerationContract.strategyVersion);
    expect(strategy.prompt({ template: { slots } })).toContain(JSON.stringify(agamottoDraftSchema({ slots })));
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft()), template: { slots } })).toEqual({ ...draft(), correctAnswer: null });
    const context = { questionConfig: { questionType: 'agamotto', userId: 'owner', quizId: 'quiz', requestId: 'stable-request-id' },
      llmService: { mocked: true }, onStreamChunk: () => {}, streaming: true };
    expect(await strategy.generate(context)).toEqual({ success: true, context });
    expect(generateOwnedMediaQuestion).toHaveBeenCalledWith(context);
    await expect(strategy.generate({ questionConfig: { questionType: 'memory-game' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    await expect(strategy.generate({})).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
  });
});

describe('Agamotto protected-instructor request guard', () => {
  test.each(['Replace the images.', 'Add another image.', 'Delete the second item.', 'Reorder all images.', 'Move the images.',
    'Make the images brighter.', 'Change the image alt text.', 'Update the image hover title.', 'Change hover titles.', 'Revise the settings.',
    'Change the licenses.', 'Change the alt text descriptions.', 'Change settings text.', 'Update the author text.',
    'Change the image count.', 'Set the start image to 2.', 'Increase the number of items.', 'Adjust the slider settings.',
    'Enable labels.', 'Turn labels off.', 'Change the display labels setting.', 'Disable snap slider.', 'Inspect these images.',
    'Do not change descriptions, but replace the images.', 'Keep the images unchanged; change the settings.',
    '修改图片替代文本', '添加新图片', '删除第二个项目', '调整布局', '重新排序所有图片', '关闭标签显示', '分析这些图片',
    '不要修改描述，然后更换图片'])
  ('refuses protected media/order/settings/vision request: %s', instructions => {
    expect(agamottoRequestChangesProtectedFields(instructions)).toBe(true);
  });
  test.each([undefined, '', 'Revise the heading, existing labels and reading descriptions from the source.',
    'Change the image description.', 'Update the item labels.', 'Remove item descriptions.', 'Add a short reading label.',
    'Preserve images, order, alt text, settings and licenses.', 'Do not replace images or change settings.',
    "Don't reorder images; only revise the descriptions.", 'Avoid adding images and removing items.',
    'Revise the descriptions without changing the images.', '不要修改图片或调整设置，只更新描述', '修改图片描述和标签', '删除项目说明',
    '保留图片和顺序，修改现有阅读文字'])
  ('permits reading edits and explicit preservation: %s', instructions => {
    expect(agamottoRequestChangesProtectedFields(instructions)).toBe(false);
  });
});
