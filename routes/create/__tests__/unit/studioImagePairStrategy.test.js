import { expect, jest, test } from '@jest/globals';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { ImagePairOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';
import { imagePairAuthoringStrategy as strategy } from '../../services/studioImagePairStrategy.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
const catalog = getStudioCatalog(), libraries = catalog.libraries;
const patches = text => ({ textPatches: [{ slotId: 'pair-task-description-slot', text }] });
function fixture(retry = true) {
  const value = imagePairOwnedFixture({ retry });
  return { ...value, template: { library: value.source.library, params: { params: value.source.parameters, metadata: value.source.metadata } } };
}
const contract = value => strategy.buildContract({ library: value.source.library, libraries,
  template: value.template, templateParameters: value.source.parameters });

test('native Pair strategy exposes one required plain task slot without the private pairing key or settings', () => {
  const value = fixture(), built = contract(value);
  expect(studioAuthoringStrategies.resolve(value.source.library).id).toBe(strategy.id);
  expect(catalog.types.find(type => type.library === value.source.library)).toMatchObject({ mode: 'template', category: 'Media activities' });
  expect(built.paramsSchema.properties.textPatches.items.properties.text).toMatchObject({ minLength: 1, maxLength: 2000 });
  expect(built.templatePromptData).toEqual({ textSlots: [{ slotId: 'pair-task-description-slot', kind: 'description',
    existingText: value.source.parameters.taskDescription }] });
  const prompt = JSON.stringify([built.templatePromptData, built.guidance]);
  for (const card of value.source.parameters.cards) for (const key of ['image', 'match', 'imageAlt', 'matchAlt']) {
    expect(prompt).not.toContain(typeof card[key] === 'string' ? card[key] : card[key].path);
  }
  expect(prompt).not.toContain('Teacher Check'); expect(prompt).not.toContain('"behaviour"');
});
test.each([true, false])('actual native semantics and restoration preserve boolean retry=%s, flat files and pairing answers', retry => {
  const value = fixture(retry), before = structuredClone(value.source), built = contract(value);
  const prepared = strategy.prepareParameters({ parameters: patches('Read source facts & match the teacher images.\nExplain: 4 < 5.'),
    template: value.template, title: 'Source-guided matching' });
  expect(prepared.taskDescription).toBe('Read source facts &amp; match the teacher images. Explain: 4 &lt; 5.');
  expect(prepared.taskDescription).not.toMatch(/<p>|<br/);
  const media = policy.validateSource(value.source, libraries).media;
  const copied = new Map([...media].map(([filename, file]) => [filename, { ...file, path: `copied/${filename}` }]));
  const normalized = normalizeStudioParameters(value.source.library, prepared, libraries, copied);
  const restored = strategy.postValidate({ parameters: normalized, template: value.template, trustedMedia: copied });
  const expected = structuredClone(prepared);
  for (const card of expected.cards) for (const field of ['image', 'match']) card[field].path = copied.get(card[field].path).path;
  expect(restored).toEqual(expected); expect(restored.behaviour).toBe(retry);
  expect(restored.cards.every(card => !('library' in card) && !('subContentId' in card))).toBe(true);
  expect(value.source).toEqual(before); expect(built).not.toHaveProperty('normalizationLibraries');
});
test('a no-op retains the original plain-text representation rather than introducing HTML', () => {
  const value = fixture(), prepared = strategy.prepareParameters({ parameters: patches(value.source.parameters.taskDescription),
    template: value.template, title: 'Same task' });
  const media = policy.validateSource(value.source, libraries).media;
  expect(strategy.postValidate({ parameters: normalizeStudioParameters(value.source.library, prepared, libraries, media),
    template: value.template, trustedMedia: media })).toEqual(value.source.parameters);
});
test.each(['empty', 'unknown', 'duplicate', 'html', 'url', 'long', 'media', 'native', 'settings'])('rejects %s compact output before source mutation', kind => {
  const value = fixture(), before = structuredClone(value.source), draft = patches('Read the selected source and match teacher images.');
  if (kind === 'empty') draft.textPatches[0].text = '';
  if (kind === 'unknown') draft.textPatches[0].slotId = 'invented';
  if (kind === 'duplicate') draft.textPatches.push({ ...draft.textPatches[0] });
  if (kind === 'html') draft.textPatches[0].text = '<img src=x>';
  if (kind === 'url') draft.textPatches[0].text = 'https://untrusted.test';
  if (kind === 'long') draft.textPatches[0].text = 'a'.repeat(2001);
  if (kind === 'media') draft.textPatches[0].path = 'replacement.png';
  if (kind === 'native') draft.cards = value.source.parameters.cards;
  if (kind === 'settings') draft.behaviour = false;
  expect(() => strategy.prepareParameters({ parameters: draft, template: value.template, title: 'Course task' })).toThrow();
  expect(value.source).toEqual(before);
});
test.each(['Inspect the pictures and infer which images match.', 'Replace the matching answers.', 'Reorder the image pairs.', 'Disable retry.', 'Rewrite the alternative text.'])
('refuses protected request: %s', instructions => expect(() => strategy.validateRequest({ instructions })).toThrow());
test('learner matching instructions are allowed without AI visual inspection', () => {
  expect(() => strategy.validateRequest({ instructions: 'Rewrite task instructions to ask learners to match the teacher-selected images using the selected source. Preserve the existing pairs and settings.' })).not.toThrow();
});
test.each([true, false])('actual native pipeline restores teacher metadata and flat pair files with retry=%s', async retry => {
  const value = fixture(retry), before = structuredClone(value.source);
  const complete = jest.fn().mockResolvedValue({ model: 'offline-pair-fixture', content: JSON.stringify({ title: 'Source-guided pairing',
    params: patches('Use the selected source facts to guide matching of the teacher-selected images.') }) });
  const result = await generateStudioActivity({ library: value.source.library,
    instructions: 'Revise the task instructions using the course source. Preserve the teacher image pairs and retry settings.',
    template: value.template, templateContentId: 'owned-pair', complete, catalog });
  const expected = strategy.prepareParameters({ parameters: patches('Use the selected source facts to guide matching of the teacher-selected images.'),
    template: value.template, title: 'Source-guided pairing' });
  for (const card of expected.cards) for (const field of ['image', 'match']) card[field].path = result.trustedMedia.get(card[field].path).path;
  expect(result.document.parameters).toEqual(expected);
  expect(result.document.metadata).toEqual({ ...before.metadata, title: 'Source-guided pairing' });
  expect(result.provenance).toMatchObject({ strategyId: strategy.id, attempts: 1 });
  expect(complete).toHaveBeenCalledTimes(1); expect(value.source).toEqual(before);
  const prompt = complete.mock.calls[0][0].prompt;
  for (const card of before.parameters.cards) { expect(prompt).not.toContain(card.image.path); expect(prompt).not.toContain(card.matchAlt); }
  expect(prompt).toContain('pair-task-description-slot');
});
test.each(['missing-template', 'change-answers', 'inspect-images'])('native preflight rejects %s before completion', async kind => {
  const value = fixture(), complete = jest.fn();
  await expect(generateStudioActivity({ library: value.source.library,
    instructions: kind === 'change-answers' ? 'Replace the matching answers.' : kind === 'inspect-images' ? 'Inspect the pictures and infer matching answers.' : 'Revise task instructions.',
    template: kind === 'missing-template' ? undefined : value.template, templateContentId: 'owned-pair', complete, catalog })).rejects.toMatchObject({ status: 400 });
  expect(complete).not.toHaveBeenCalled();
});
