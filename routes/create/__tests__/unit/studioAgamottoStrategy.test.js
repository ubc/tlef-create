import { expect, jest, test } from '@jest/globals';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';
import { agamottoAuthoringStrategy as strategy } from '../../services/studioAgamottoStrategy.js';
import { extractAgamottoSlots } from '../../services/ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';

const catalog = getStudioCatalog(), library = 'H5P.Agamotto 1.6';
const source = () => {
  const fixture = agamottoOwnedFixture('alpha', 2);
  fixture.params.items[0].audio = [];
  return { library, params: { params: fixture.params, metadata: { ...fixture.metadata, title: fixture.title, defaultLanguage: 'zh' } } };
};
const patches = template => {
  let index = 0;
  return { textPatches: extractAgamottoSlots(template.params.params, { idFactory: () => `reading-slot-${++index}` })
    .map(slot => ({ slotId: slot.id, text: slot.kind === 'description' ? 'Auraleaf uses Auralux to produce Aurasap.' : slot.kind === 'title' ? 'Course reading' : 'Read the source' })) };
};
test('saved-template contract exposes all exact text slots and never grants native media or child identities', () => {
  expect(() => strategy.buildContract({ library, libraries: catalog.libraries }))
    .toThrow(expect.objectContaining({ code: 'H5P_AI_TEMPLATE_REQUIRED', status: 400 }));
  const template = source();
  const contract = strategy.buildContract({ library, libraries: catalog.libraries, template, templateParameters: template.params.params });
  expect(Object.keys(contract.paramsSchema.properties)).toEqual(['textPatches']);
  expect(contract.paramsSchema.properties.textPatches).toMatchObject({ minItems: 5, maxItems: 5 });
  expect(contract.guidance.join('\n')).not.toContain('images/view-1.png');
  expect(contract.guidance.join('\n')).not.toContain(template.params.params.items[0].image.params.alt);
});
test.each(['unknown', 'duplicate', 'missing', 'extra-media', 'native-items', 'html', 'url', 'long'])('refuses %s patches without changing the source', kind => {
  const template = source(), before = structuredClone(template), draft = patches(template);
  if (kind === 'unknown') draft.textPatches[0].slotId = 'unknown';
  if (kind === 'duplicate') draft.textPatches[1].slotId = draft.textPatches[0].slotId;
  if (kind === 'missing') draft.textPatches.pop();
  if (kind === 'extra-media') draft.textPatches[0].path = 'invented.png';
  if (kind === 'native-items') draft.items = [];
  if (kind === 'html') draft.textPatches[0].text = '<script>run()</script>';
  if (kind === 'url') draft.textPatches[0].text = 'https://invented.example';
  if (kind === 'long') draft.textPatches[0].text = 'x'.repeat(121);
  expect(() => strategy.prepareParameters({ parameters: draft, template, title: 'Reading revision' }))
    .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', status: 422 }));
  expect(template).toEqual(before);
});
test('actual Studio generation restores exact child identities, full metadata, empty audio and settings after validation', async () => {
  const template = source(), before = structuredClone(template);
  const complete = jest.fn().mockResolvedValue({ model: 'offline-agamotto-fixture', content: JSON.stringify({ title: 'Grounded reading', params: patches(template) }) });
  const result = await generateStudioActivity({ library, instructions: 'Revise only the existing reading descriptions and item labels from the selected source.',
    template, templateContentId: 'owned-agamotto', complete, catalog });
  expect(result.document.metadata).toEqual({ ...template.params.metadata, title: 'Grounded reading' });
  expect(result.document.parameters.behaviour).toEqual(template.params.params.behaviour);
  expect(result.document.parameters.a11y).toEqual(template.params.params.a11y);
  expect(result.document.parameters.items[0].audio).toEqual([]);
  for (const [index, item] of result.document.parameters.items.entries()) {
    const original = template.params.params.items[index].image;
    expect(item.image).toEqual({ ...original, params: { ...original.params,
      file: { ...original.params.file, path: result.trustedMedia.get(original.params.file.path).path } } });
    expect(item.description).toBe('<p>Auraleaf uses Auralux to produce Aurasap.</p>');
    expect(item.labelText).toBe('Read the source');
  }
  expect(template).toEqual(before);
  expect(complete).toHaveBeenCalledTimes(1);
});
test.each(['Replace the images.', 'Reorder the items.', 'Inspect the images.', 'Turn off labels.'])('protected request fails before completion: %s', instructions => {
  expect(() => strategy.validateRequest({ instructions })).toThrow(expect.objectContaining({ code: 'H5P_AI_INPUT', status: 400 }));
});
