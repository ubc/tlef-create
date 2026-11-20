import { expect, jest, test } from '@jest/globals';
import { imageHotspotsOwnedFixture } from '../fixtures/imageHotspotsOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { ImageHotspotsOwnedTemplatePolicy } from '../../services/ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { imageHotspotsAuthoringStrategy as strategy } from '../../services/studioImageHotspotsStrategy.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';

const libraries = getStudioCatalog().libraries;
function fixture() {
  const value = imageHotspotsOwnedFixture();
  const template = { library: value.source.library, params: { params: value.source.parameters, metadata: value.source.metadata } };
  const slots = ImageHotspotsOwnedTemplatePolicy.extractSlots(value.source.parameters,
    { idFactory: (() => { let index = 0; return () => `popup-slot-${++index}`; })() });
  return { ...value, template, slots };
}
function patches(value, same = false) {
  return { textPatches: value.slots.map(slot => ({ slotId: slot.id,
    text: same ? slot.text : slot.kind === 'header' ? 'Course reading' : 'Source facts: 4 < 5.\nRead the saved popup.' })) };
}

test('saved template is mandatory and its compact schema exposes only exact popup text IDs', () => {
  const value = fixture();
  expect(() => strategy.buildContract({ library: value.source.library, libraries })).toThrow('Save an owned Image Hotspots');
  const contract = strategy.buildContract({ library: value.source.library, libraries, template: value.template,
    templateParameters: value.source.parameters });
  expect(contract.outputSchema.name).toBe('studio_image_hotspots_reading_text');
  expect(Object.keys(contract.paramsSchema.properties)).toEqual(['textPatches']);
  const variants = contract.paramsSchema.properties.textPatches.items.anyOf;
  expect(variants.flatMap(item => item.properties.slotId.enum).sort()).toEqual(value.slots.map(slot => slot.id).sort());
  expect(variants.map(item => item.properties.text.maxLength)).toEqual([120, 2000]);
  const guidance = contract.guidance.join('\n');
  for (const filename of value.files.keys()) expect(guidance).not.toContain(filename);
  for (const hotspot of value.source.parameters.hotspots) for (const child of hotspot.content) {
    expect(guidance).not.toContain(child.subContentId);
    if (child.library === 'H5P.Image 1.1') expect(guidance).not.toContain(child.params.alt);
  }
  expect(value.slots.map(slot => slot.kind)).toEqual(['header', 'body', 'header', 'body']);
});

test('existing unsupported uploaded image icon is rejected before a compact AI contract is issued', () => {
  const value = fixture(); value.source.parameters.iconType = 'image';
  expect(() => strategy.buildContract({ library: value.source.library, libraries, template: value.template,
    templateParameters: value.source.parameters })).toThrow();
});

test('native semantics validation followed by post-validation restores every original child identity, metadata and protected coordinate', () => {
  const value = fixture(), original = structuredClone(value.source.parameters);
  const prepared = strategy.prepareParameters({ parameters: patches(value), template: value.template, title: 'Source reading' });
  const media = ImageHotspotsOwnedTemplatePolicy.validateSource(value.source, libraries).media;
  const copiedMedia = new Map([...media].map(([filename, file]) => [filename, { ...file, path: `copied/${filename}` }]));
  const normalized = normalizeStudioParameters(value.source.library, prepared, libraries, copiedMedia);
  expect(normalized.hotspots[0].content[0].subContentId).not.toBe(original.hotspots[0].content[0].subContentId);
  expect(normalized.hotspots[0].content[0].metadata.license).toBe('U');
  const restored = strategy.postValidate({ parameters: normalized, template: value.template, trustedMedia: copiedMedia });
  const expected = structuredClone(prepared);
  expected.image.path = copiedMedia.get(original.image.path).path;
  expected.hotspots[0].content[1].params.file.path = copiedMedia.get(original.hotspots[0].content[1].params.file.path).path;
  expect(restored).toEqual(expected);
  expect(restored.hotspots[1].position).toEqual({ x: 0, y: 0, legacyPositioning: false });
  for (const [index, hotspot] of restored.hotspots.entries()) for (const [childIndex, child] of hotspot.content.entries()) {
    const sourceChild = original.hotspots[index].content[childIndex];
    expect(child.subContentId).toBe(sourceChild.subContentId);
    expect(child.metadata).toEqual(sourceChild.metadata);
  }
  expect(restored.hotspots[0].content[0].params.text).toBe('<p>Source facts: 4 &lt; 5.<br>Read the saved popup.</p>');
  expect(value.source.parameters).toEqual(original);
});

test('unchanged text preserves the exact teacher HTML and optional headers can be cleared without clearing required Text bodies', () => {
  const value = fixture();
  expect(strategy.prepareParameters({ parameters: patches(value, true), template: value.template, title: 'Source reading' }))
    .toEqual(value.source.parameters);
  const revision = patches(value, true); revision.textPatches[0].text = '';
  const prepared = strategy.prepareParameters({ parameters: revision, template: value.template, title: 'Source reading' });
  expect(prepared.hotspots[0]).not.toHaveProperty('header');
  expect(prepared.hotspots[0].content).toEqual(value.source.parameters.hotspots[0].content);
});

test.each(['blank-body', 'unknown-slot', 'duplicate-slot', 'coordinates', 'native-content', 'html', 'url'])('compact draft rejects %s without changing teacher content', kind => {
  const value = fixture(), original = structuredClone(value.source.parameters), revision = patches(value);
  if (kind === 'blank-body') revision.textPatches[1].text = '';
  if (kind === 'unknown-slot') revision.textPatches[0].slotId = 'invented';
  if (kind === 'duplicate-slot') revision.textPatches[1].slotId = revision.textPatches[0].slotId;
  if (kind === 'coordinates') revision.textPatches[0].position = { x: 10, y: 10 };
  if (kind === 'native-content') revision.hotspots = value.source.parameters.hotspots;
  if (kind === 'html') revision.textPatches[1].text = '<img src=x>';
  if (kind === 'url') revision.textPatches[1].text = 'https://untrusted.example';
  expect(() => strategy.prepareParameters({ parameters: revision, template: value.template, title: 'Source reading' })).toThrow();
  expect(value.source.parameters).toEqual(original);
});

test('post-validation refuses changed hotspot count instead of losing a teacher popup', () => {
  const value = fixture(), parameters = structuredClone(value.source.parameters); parameters.hotspots.pop();
  expect(() => strategy.postValidate({ parameters, template: value.template, trustedMedia: new Map() })).toThrow('count or library changed');
});

test('request preflight refuses moving image regions and permits the existing popup reading revision', () => {
  expect(() => strategy.validateRequest({ instructions: 'Move the hotspots to different coordinates.' })).toThrow();
  expect(() => strategy.validateRequest({ instructions: 'Revise the existing popup reading text. Do not change images or coordinates.' })).not.toThrow();
});

test('the actual Studio pipeline preserves root licensing, child identities, geometry and two copied media files', async () => {
  const value = fixture(), before = structuredClone(value.source);
  const complete = jest.fn().mockResolvedValue({ model: 'offline-hotspots-fixture',
    content: JSON.stringify({ title: 'Grounded popup reading', params: patches(value) }) });
  const result = await generateStudioActivity({ library: value.source.library,
    instructions: 'Revise the existing popup reading text from the selected source. Preserve images and coordinates.',
    template: value.template, templateContentId: 'owned-hotspots', complete, catalog: getStudioCatalog() });
  expect(result.document.metadata).toEqual({ ...before.metadata, title: 'Grounded popup reading' });
  expect(result.provenance).toMatchObject({ strategyId: strategy.id, attempts: 1 });
  expect(result.trustedMedia.size).toBe(2);
  const expected = strategy.prepareParameters({ parameters: patches(value), template: value.template, title: 'Grounded popup reading' });
  expected.image.path = result.trustedMedia.get(before.parameters.image.path).path;
  expected.hotspots[0].content[1].params.file.path = result.trustedMedia.get(before.parameters.hotspots[0].content[1].params.file.path).path;
  expect(result.document.parameters).toEqual(expected);
  expect(result.document.parameters.hotspots[1].position).toEqual({ x: 0, y: 0, legacyPositioning: false });
  expect(value.source).toEqual(before);
  expect(complete).toHaveBeenCalledTimes(1);
  const prompt = complete.mock.calls[0][0].prompt;
  for (const file of value.files.keys()) expect(prompt).not.toContain(file);
  for (const hotspot of before.parameters.hotspots) for (const child of hotspot.content) {
    expect(prompt).not.toContain(child.subContentId);
    if (child.library === 'H5P.Image 1.1') expect(prompt).not.toContain(child.params.alt);
  }
});

test.each(['missing-template', 'uploaded-icon', 'move-coordinates', 'inspect-image'])('full Studio preflight rejects %s before any completion', async kind => {
  const value = fixture(), complete = jest.fn();
  let instructions = 'Revise the existing popup reading text from selected course evidence.';
  if (kind === 'uploaded-icon') value.source.parameters.iconType = 'image';
  if (kind === 'move-coordinates') instructions = 'Move the hotspots to new coordinates.';
  if (kind === 'inspect-image') instructions = 'Inspect the image and identify what is shown.';
  await expect(generateStudioActivity({ library: value.source.library, instructions,
    template: kind === 'missing-template' ? undefined : value.template, templateContentId: 'owned-hotspots',
    complete, catalog: getStudioCatalog() })).rejects.toMatchObject({ status: 400 });
  expect(complete).not.toHaveBeenCalled();
});
