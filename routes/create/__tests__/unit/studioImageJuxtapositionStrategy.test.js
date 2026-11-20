import { expect, jest, test } from '@jest/globals';
import { imageJuxtapositionOwnedFixture } from '../fixtures/imageJuxtapositionOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { ImageJuxtapositionOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { imageJuxtapositionAuthoringStrategy as strategy } from '../../services/studioImageJuxtapositionStrategy.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { isOwnedMediaActivityType } from '../../services/ownedMediaActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
const libraries = getStudioCatalog().libraries;
function fixture() {
  const value = imageJuxtapositionOwnedFixture(), template = { library: value.source.library,
    params: { params: value.source.parameters, metadata: value.source.metadata } };
  const slots = policy.extractSlots(value.source.parameters, { idFactory: () => 'comparison-description-slot' });
  return { ...value, template, slots };
}
const patches = text => ({ textPatches: [{ slotId: 'comparison-description-slot', text }] });
function contract(value) { return strategy.buildContract({ library: value.source.library, libraries,
  template: value.template, templateParameters: value.source.parameters }); }

test('registered comparison strategy requires a saved template and differs from the popup-reading strategy', () => {
  expect(isOwnedMediaActivityType('image-juxtaposition')).toBe(true);
  expect(studioAuthoringStrategies.resolve('H5P.ImageJuxtaposition 1.5').id).toBe(strategy.id);
  expect(studioAuthoringStrategies.resolve('H5P.ImageHotspots 1.10').id).not.toBe(strategy.id);
});
test('compact saved contract exposes only one description slot and a local missing-Dummy validation clone', () => {
  const value = fixture(), before = structuredClone(libraries.get(value.source.library).semantics), built = contract(value);
  expect(built.templatePromptData).toEqual({ textSlots: [{ slotId: value.slots[0].id, kind: 'description', existingText: value.slots[0].text }] });
  expect(built.paramsSchema.properties.textPatches.items.properties.text).toMatchObject({ minLength: 0, maxLength: 2000 });
  expect(built.normalizationLibraries).not.toBe(libraries);
  expect(libraries.get(value.source.library).semantics).toEqual(before);
  const text = JSON.stringify([built.templatePromptData, built.guidance]);
  for (const child of [value.source.parameters.imageBefore.imageBefore, value.source.parameters.imageAfter.imageAfter]) {
    expect(text).not.toContain(child.subContentId); expect(text).not.toContain(child.params.alt);
    expect(text).not.toContain(child.params.file.path);
  }
});
test('actual semantics and source restoration retain two identities, licenses, associations and zero slider start', () => {
  const value = fixture(), before = structuredClone(value.source), built = contract(value);
  const prepared = strategy.prepareParameters({ parameters: patches('Use the selected source to guide your comparison.\nReflect on explicit source facts: 4 < 5.'),
    template: value.template, title: 'Course reading' });
  const media = policy.validateSource(value.source, libraries).media;
  const copied = new Map([...media].map(([filename, file]) => [filename, { ...file, path: `copied/${filename}` }]));
  const normalized = normalizeStudioParameters(value.source.library, prepared, built.normalizationLibraries, copied);
  expect(normalized.imageBefore.imageBefore.subContentId).not.toBe(before.parameters.imageBefore.imageBefore.subContentId);
  const restored = strategy.postValidate({ parameters: normalized, template: value.template, trustedMedia: copied });
  const expected = structuredClone(prepared);
  for (const side of ['imageBefore', 'imageAfter']) expected[side][side].params.file.path = copied.get(before.parameters[side][side].params.file.path).path;
  expect(restored).toEqual(expected); expect(restored.behavior.startingPosition).toBe(0);
  expect(restored.a11y).toEqual(before.parameters.a11y); expect(restored.a11y).not.toHaveProperty('Dummy');
  expect(value.source).toEqual(before);
});
test.each(['absent', 'null', 'empty', 'html'])('an unchanged %s optional native description retains its exact presence after normalization', kind => {
  const value = fixture();
  if (kind === 'absent') delete value.source.parameters.taskDescription;
  if (kind === 'null') value.source.parameters.taskDescription = null;
  if (kind === 'empty') value.source.parameters.taskDescription = '';
  const built = contract(value), slots = policy.extractSlots(value.source.parameters, { idFactory: () => 'comparison-description-slot' });
  const prepared = strategy.prepareParameters({ parameters: patches(slots[0].text), template: value.template, title: 'Course reading' });
  const media = policy.validateSource(value.source, libraries).media;
  const normalized = normalizeStudioParameters(value.source.library, prepared, built.normalizationLibraries, media);
  expect(strategy.postValidate({ parameters: normalized, template: value.template, trustedMedia: media })).toEqual(value.source.parameters);
});
test('clearing the optional comparison description removes only that field', () => {
  const value = fixture(), expected = structuredClone(value.source.parameters); delete expected.taskDescription;
  expect(strategy.prepareParameters({ parameters: patches(''), template: value.template, title: 'Course reading' })).toEqual(expected);
});
test.each(['unknown', 'duplicate', 'html', 'url', 'long', 'media', 'native'])('rejects %s compact output before source mutation', kind => {
  const value = fixture(), before = structuredClone(value.source), draft = patches('Read the selected source.');
  if (kind === 'unknown') draft.textPatches[0].slotId = 'invented';
  if (kind === 'duplicate') draft.textPatches.push({ ...draft.textPatches[0] });
  if (kind === 'html') draft.textPatches[0].text = '<img src=x>';
  if (kind === 'url') draft.textPatches[0].text = 'https://untrusted.test';
  if (kind === 'long') draft.textPatches[0].text = 'a'.repeat(2001);
  if (kind === 'media') draft.textPatches[0].path = 'replacement.png';
  if (kind === 'native') draft.imageBefore = value.source.parameters.imageBefore;
  expect(() => strategy.prepareParameters({ parameters: draft, template: value.template, title: 'Course reading' })).toThrow();
  expect(value.source).toEqual(before);
});
test.each(['Inspect both images and explain their visual differences.', 'Swap before and after images.', 'Change the slider orientation.', 'Rewrite the teacher image labels.'])
('refuses protected request: %s', instructions => expect(() => strategy.validateRequest({ instructions })).toThrow());
test('allows comparison instructions for the learner without claiming AI inspection', () => {
  expect(() => strategy.validateRequest({ instructions: 'Rewrite task instructions to ask learners to compare both images using the selected course source.' })).not.toThrow();
});

test('actual native Studio pipeline uses the dedicated saved-template projection and restores all protected fields/root metadata', async () => {
  const value = fixture(), before = structuredClone(value.source), catalog = getStudioCatalog();
  expect(catalog.types.find(type => type.library === value.source.library)).toMatchObject({ mode: 'template', category: 'Media activities' });
  const complete = jest.fn().mockResolvedValue({ model: 'offline-comparison-fixture', content: JSON.stringify({ title: 'Source-guided comparison',
    params: patches('Use the source relationships to guide your comparison of the teacher-selected pictures.') }) });
  const result = await generateStudioActivity({ library: value.source.library,
    instructions: 'Revise the existing comparison instructions using the selected course source. Preserve both images and labels.',
    template: value.template, templateContentId: 'owned-comparison', complete, catalog });
  expect(result.document.metadata).toEqual({ ...before.metadata, title: 'Source-guided comparison' });
  expect(result.provenance).toMatchObject({ strategyId: strategy.id, attempts: 1 });
  const expected = strategy.prepareParameters({ parameters: patches('Use the source relationships to guide your comparison of the teacher-selected pictures.'),
    template: value.template, title: 'Source-guided comparison' });
  for (const side of ['imageBefore', 'imageAfter']) expected[side][side].params.file.path = result.trustedMedia.get(before.parameters[side][side].params.file.path).path;
  expect(result.document.parameters).toEqual(expected); expect(result.document.parameters.a11y).not.toHaveProperty('Dummy');
  expect(complete).toHaveBeenCalledTimes(1); expect(value.source).toEqual(before);
  const prompt = complete.mock.calls[0][0].prompt;
  for (const child of [before.parameters.imageBefore.imageBefore, before.parameters.imageAfter.imageAfter]) {
    expect(prompt).not.toContain(child.params.file.path); expect(prompt).not.toContain(child.params.alt); expect(prompt).not.toContain(child.subContentId);
  }
  expect(prompt).toContain('comparison-description-slot');
});

test.each(['missing-template', 'rewrite-labels', 'inspect-images'])('actual native preflight rejects %s before any completion', async kind => {
  const value = fixture(), complete = jest.fn();
  const instructions = kind === 'rewrite-labels' ? 'Rewrite the teacher image labels.' : kind === 'inspect-images'
    ? 'Inspect both images and identify visual differences.' : 'Revise the existing comparison instructions using the course source.';
  await expect(generateStudioActivity({ library: value.source.library, instructions,
    template: kind === 'missing-template' ? undefined : value.template, templateContentId: 'owned-comparison',
    complete, catalog: getStudioCatalog() })).rejects.toMatchObject({ status: 400 });
  expect(complete).not.toHaveBeenCalled();
});
