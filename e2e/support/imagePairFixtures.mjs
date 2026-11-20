import { decodeHTML } from 'entities';
import { imagePairOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imagePairOwnedFixture.js';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';

export function imagePairOwnedFixture({ retry = true, variant = 'alpha' } = {}) {
  if (typeof retry !== 'boolean' || !['alpha', 'beta'].includes(variant)) throw new Error('Choose a teacher pairing variant and canonical Retry boolean.');
  const { source, files } = backendFixture({ retry }), params = structuredClone(source.parameters), metadata = structuredClone(source.metadata);
  if (variant === 'beta') params.cards.reverse();
  const images = new Map([...files].map(([filename, bytes]) => [filename, Buffer.from(bytes)]));
  const pairs = params.cards.map((card, index) => ({ index, imageAlt: card.imageAlt, matchAlt: card.matchAlt,
    imagePath: card.image.path, matchPath: card.match.path, imageSHA: memoryFileSha(images.get(card.image.path)),
    matchSHA: memoryFileSha(images.get(card.match.path)) }));
  return { variant, library: source.library, nativeVersion: '1.4.0', title: `Teacher ${variant} image pairing`, metadata, params,
    images, pairs, childLibraries: [], readingText: decodeHTML(params.taskDescription),
    media: [...images].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    source: 'Teacher-created geometric PNGs and explicit original matching associations; no model images or vision.' };
}
export const createOwnedImagePairPackage = createOwnedImagePackage;
export const imagePairLumiPlainTaskText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// This narrow expected representation is verified against Lumi's real
// SemanticsEnforcer in imagePairPackage.test.mjs. Teacher source stays intact.
export function imagePairLumiSaveFixture(fixture) {
  const params = structuredClone(fixture.params), escape = value => value.replaceAll('&', '&amp;');
  // These fixtures contain literal plain ampersands/math, never pre-escaped
  // task entities. Actual enforcer receipts also cover the 2000-character
  // editor boundary with literal '<', '>' and quotes.
  params.taskDescription = imagePairLumiPlainTaskText(params.taskDescription);
  for (const card of params.cards) {
    card.imageAlt = escape(card.imageAlt);
    if (card.matchAlt !== undefined) card.matchAlt = escape(card.matchAlt);
  }
  for (const key of Object.keys(params.l10n)) params.l10n[key] = escape(params.l10n[key]);
  return { ...fixture, params };
}
