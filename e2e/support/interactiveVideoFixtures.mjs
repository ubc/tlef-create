import { createHash } from 'node:crypto';
import { interactiveVideoPackageFixture } from '../../routes/create/__tests__/fixtures/interactiveVideoPackageFixture.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';
import { interactiveVideoFixturePlainText, interactiveVideoReadingTextFixture } from '../../scripts/e2e-interactive-video-model.mjs';

export const interactiveVideoSha = bytes => createHash('sha256').update(bytes).digest('hex');
export const interactiveVideoHTML = text => '<p>' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\r\n','\n').replaceAll('\r','\n').replaceAll('\n','<br />') + '</p>';
export function interactiveVideoSelectedLibraries(parameters) {
  const selected = new Set();
  const walk = value => { if (Array.isArray(value)) { value.forEach(walk); return; } if (!value || typeof value !== 'object') return;
    if (typeof value.library === 'string' && value.params && typeof value.params === 'object') selected.add(value.library);
    for (const [key, child] of Object.entries(value)) if (key !== 'metadata' && key !== 'copyright') walk(child);
  }; walk(parameters); return [...selected];
}
export function interactiveVideoOwnedFixture({ profile = 'graded', variant = 'alpha' } = {}) {
  if (!['alpha','beta'].includes(variant)) throw new TypeError('Choose an explicit teacher fixture variant.');
  const source = interactiveVideoPackageFixture({ profile }), params = structuredClone(source.parameters), metadata = structuredClone(source.metadata);
  const files = new Map([...source.files].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  metadata.title = metadata.extraTitle = `Teacher ${variant} safety interactive video (${profile})`;
  if (variant === 'beta') {
    const image = agamottoOwnedFixture('beta', 2), bytes = image.images.get(image.params.items[0].image.params.file.path);
    // Every usage of the same declared poster path retains its source binding;
    // only this independent teacher snapshot supplies different licensed bytes.
    files.set(params.interactiveVideo.video.startScreenOptions.poster.path, Buffer.from(bytes));
  }
  return { profile, variant, library: source.library, nativeVersion: source.exactVersion, title: metadata.title, params, metadata, files, images: files,
    childLibraries: interactiveVideoSelectedLibraries(params), media: [...files].map(([filename, bytes]) => ({ filename, bytes: bytes.length, sha256: interactiveVideoSha(bytes) })),
    readingSlots: structuredClone(source.readingSlots), expectations: structuredClone(source.expectations),
    qualification: 'Licensed synthetic 1.5-second video, poster and VTT; preserved teacher questions and timing. Native source-dependent submission scoring requires actual runtime proof, not authored model flags.' };
}
export function interactiveVideoSlotRecords(fixture) {
  return fixture.params.interactiveVideo.assets.interactions.flatMap((item, index) => item.action.library === 'H5P.Text 1.1'
    ? [{ path: ['interactiveVideo','assets','interactions',index,'action','params','text'], kind: 'body', text: interactiveVideoFixturePlainText(item.action.params.text), childId: item.action.subContentId }] : []);
}
export function interactiveVideoGroundedFixture(glossary, options = {}) {
  const fixture = interactiveVideoOwnedFixture(options);
  fixture.grounded = structuredClone(glossary); fixture.originalReadingSlots = interactiveVideoSlotRecords(fixture);
  interactiveVideoSlotRecords(fixture).forEach((slot, index) => { let node = fixture.params; for (const key of slot.path.slice(0, -1)) node = node[key]; node[slot.path.at(-1)] = interactiveVideoHTML(interactiveVideoReadingTextFixture(glossary, slot.text, index)); });
  return fixture;
}
export async function createOwnedInteractiveVideoPackage(fixture) {
  const { createOwnedInteractiveVideoPackage: build } = await import('../../scripts/h5p-interactive-video-source-package.mjs');
  return build(fixture);
}
// Private/AI saves get no human-form default or markup exemption.
export const interactiveVideoLumiSaveFixture = fixture => ({ ...fixture, params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) });
