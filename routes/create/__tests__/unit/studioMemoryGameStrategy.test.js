import { expect, jest, test } from '@jest/globals';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { memoryGameAuthoringStrategy as strategy } from '../../services/studioMemoryGameStrategy.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';

const catalog = getStudioCatalog(), library = 'H5P.MemoryGame 1.3';
const source = () => {
  const fixture = memoryGameOwnedFixture();
  fixture.params.behaviour = { useGrid: false, allowRetry: false, numCardsToUse: 2 };
  fixture.params.lookNFeel.themeColor = null;
  fixture.params.cards[0].audio = [];
  fixture.params.cards[1].matchAudio = [];
  return { library, params: { params: fixture.params, metadata: { ...fixture.metadata, title: fixture.title, defaultLanguage: 'zh' } } };
};
const patches = () => ({ cardDescriptions: [
  { cardId: 'card-2', description: 'Second source-grounded description.' },
  { cardId: 'card-1', description: 'First source-grounded description.' }
] });
const revised = template => { const params = structuredClone(template.params.params);
  params.cards[0].description = 'First source-grounded description.';
  params.cards[1].description = 'Second source-grounded description.';
  return params; };

test('requires a healthy saved template and exposes only an exact-count, exact-ID compact description schema', () => {
  expect(() => strategy.buildContract({ library, libraries: catalog.libraries })).toThrow(expect.objectContaining({ code: 'H5P_AI_TEMPLATE_REQUIRED', status: 400 }));
  const template = source();
  const contract = strategy.buildContract({ library, libraries: catalog.libraries, template, templateParameters: template.params.params });
  expect(contract.outputRepresentation).toBe('bounded-text-content');
  expect(Object.keys(contract.paramsSchema.properties)).toEqual(['cardDescriptions']);
  expect(contract.paramsSchema.additionalProperties).toBe(false);
  const rows = contract.paramsSchema.properties.cardDescriptions;
  expect(rows).toMatchObject({ minItems: 2, maxItems: 2, items: { additionalProperties: false,
    required: ['cardId', 'description'], properties: { cardId: { enum: ['card-1', 'card-2'] }, description: { minLength: 1, maxLength: 150 } } } });
  expect(contract.guidance.join('\n')).toContain('not verified image inspection');
});
test.each(['unknown-id', 'duplicate-id', 'missing-row', 'extra-row', 'image', 'native-cards', 'settings', 'alt-text', 'html', 'url', 'empty', 'long', 'surrogate'])('refuses a %s compact patch before changing teacher content', kind => {
  const template = source(), before = structuredClone(template), draft = patches();
  if (kind === 'unknown-id') draft.cardDescriptions[0].cardId = 'another-card';
  if (kind === 'duplicate-id') draft.cardDescriptions[0].cardId = 'card-1';
  if (kind === 'missing-row') draft.cardDescriptions.pop();
  if (kind === 'extra-row') draft.cardDescriptions.push({ cardId: 'card-3', description: 'Invented third card.' });
  if (kind === 'image') draft.cardDescriptions[0].image = { path: 'invented.png' };
  if (kind === 'native-cards') draft.cards = [];
  if (kind === 'settings') draft.behaviour = { allowRetry: true };
  if (kind === 'alt-text') draft.cardDescriptions[0].imageAlt = 'Invented visual interpretation';
  if (kind === 'html') draft.cardDescriptions[0].description = '<b>Unsupported</b>';
  if (kind === 'url') draft.cardDescriptions[0].description = 'https://synthetic.test';
  if (kind === 'empty') draft.cardDescriptions[0].description = '  ';
  if (kind === 'long') draft.cardDescriptions[0].description = 'x'.repeat(151);
  if (kind === 'surrogate') draft.cardDescriptions[0].description = '\uD800';
  expect(() => strategy.prepareParameters({ parameters: draft, template, title: 'Revised descriptions' })).toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', status: 422 }));
  expect(template).toEqual(before);
});
test('applies a reordered patch by ID while preserving teacher settings, licensing, alternatives and media relations', () => {
  const template = source(), before = structuredClone(template);
  const result = strategy.prepareParameters({ parameters: patches(), template, title: 'Description revision' });
  const expected = revised(template);
  // This intermediate value removes only empty optional audio fields for the
  // generic validator; the final post-validated document restores them.
  delete expected.cards[0].audio; delete expected.cards[1].matchAudio;
  expect(result).toEqual(expected);
  expect(template).toEqual(before);
  expect(result.cards[0].match.path).toBe('images/match.png');
  expect(result.cards[0].image.copyright).toEqual(template.params.params.cards[0].image.copyright);
  expect(template.params.metadata).toEqual(before.params.metadata);
});
test('post-validation restores teacher-owned settings dropped or defaulted by generic semantics and rewrites only trusted media paths', () => {
  const template = source(), prepared = strategy.prepareParameters({ parameters: patches(), template, title: 'Revision' });
  const trustedMedia = collectTemplateMedia(library, template.params.params, catalog.libraries, 'saved-owned-content');
  const normalized = normalizeStudioParameters(library, prepared, catalog.libraries, trustedMedia);
  normalized.behaviour.useGrid = true; normalized.behaviour.allowRetry = true;
  normalized.cards[0].image.path = 'forged-image.png';
  normalized.cards[0].image.copyright.license = 'forged';
  const result = strategy.postValidate({ parameters: normalized, template, trustedMedia });
  const expected = revised(template);
  expected.cards.forEach(card => { card.image.path = trustedMedia.get(card.image.path).path; card.match.path = trustedMedia.get(card.match.path).path; });
  expect(result).toEqual(expected);
  expect(result.l10n.labelInstructions).toBe(template.params.params.l10n.labelInstructions);
  expect(result.lookNFeel.themeColor).toBeNull();
  expect(result.cards[0].audio).toEqual([]); expect(result.cards[1].matchAudio).toEqual([]);
  expect(template.params.params.cards[0].image.path).toBe('images/card.png');
});
test.each([1, 3])('post-validation refuses a changed native pair count of %s', count => {
  const template = source(), parameters = revised(template);
  parameters.cards = Array.from({ length: count }, (_, index) => parameters.cards[index % 2]);
  expect(() => strategy.postValidate({ parameters, template, trustedMedia: new Map() }))
    .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', status: 422 }));
});
test('the actual Studio service publishes the restored native parameters and original metadata with only a revised title', async () => {
  const template = source(), before = structuredClone(template);
  const complete = jest.fn().mockResolvedValue({ model: 'offline-memory-fixture', content: JSON.stringify({ title: 'Grounded descriptions', params: patches() }) });
  const result = await generateStudioActivity({ library, instructions: 'Revise only card descriptions from the selected course source.',
    template, templateContentId: 'saved-owned-content', complete, catalog });
  const expected = revised(template);
  expected.cards.forEach(card => { card.image.path = result.trustedMedia.get(card.image.path).path; card.match.path = result.trustedMedia.get(card.match.path).path; });
  expect(result.document.parameters).toEqual(expected);
  expect(result.document.metadata).toEqual({ ...template.params.metadata, title: 'Grounded descriptions' });
  expect(template).toEqual(before);
  expect(complete).toHaveBeenCalledTimes(1);
});
test('native revision copies saved audio paths and copyright without changing audio or image associations', async () => {
  const template = source();
  template.params.params.cards[1].audio = [{ path: 'audio/teacher.wav', mime: 'audio/wav',
    copyright: { license: 'CC BY', licenseVersion: '4.0', author: 'Synthetic audio teacher' } }];
  template.params.params.cards[1].matchAudio = [{ path: 'audio/teacher-match.wav', mime: 'audio/wav',
    copyright: { license: 'CC BY-SA', licenseVersion: '4.0', author: 'Synthetic audio teacher' } }];
  const original = structuredClone(template);
  const complete = jest.fn().mockResolvedValue({ model: 'offline-memory-fixture', content: JSON.stringify({ title: 'Text revision', params: patches() }) });
  const result = await generateStudioActivity({ library, instructions: 'Revise only the existing card descriptions from the selected course source.',
    template, templateContentId: 'saved-audio-template', complete, catalog });
  for (const field of ['audio', 'matchAudio']) {
    const sourceFile = template.params.params.cards[1][field][0];
    expect(result.document.parameters.cards[1][field]).toEqual([{ ...sourceFile,
      path: result.trustedMedia.get(sourceFile.path).path }]);
  }
  expect(result.document.parameters.cards[1].imageAlt).toBe(template.params.params.cards[1].imageAlt);
  expect(result.document.parameters.cards[1].matchAlt).toBe(template.params.params.cards[1].matchAlt);
  expect(result.document.metadata).toEqual({ ...template.params.metadata, title: 'Text revision' });
  expect(template).toEqual(original);
  expect(complete).toHaveBeenCalledTimes(1);
});
test.each(['Replace the images.', 'Add one new card.', 'Change the matching pairs.', 'Turn off the retry setting.'])('rejects protected-field request before model completion: %s', async instructions => {
  expect(() => strategy.validateRequest({ instructions })).toThrow(expect.objectContaining({ code: 'H5P_AI_INPUT', status: 400 }));
  const complete = jest.fn();
  await expect(generateStudioActivity({ library, instructions, template: source(), templateContentId: 'saved-owned-content', complete, catalog }))
    .rejects.toMatchObject({ code: 'H5P_AI_INPUT', status: 400 });
  expect(complete).not.toHaveBeenCalled();
});
