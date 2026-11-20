import { expect, test } from '@jest/globals';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const directory = new URL('../../h5p-libs/H5P.MultiMediaChoice-0.3/', import.meta.url);
const bundle = fs.readFileSync(new URL('dist/h5p-multi-media-choice.js', directory), 'utf8');
test('actual installed header call and Question API preserve all 14 native plain-text/absence cases without mutating params', () => {
  const result = JSON.parse(execFileSync(process.execPath,
    [fileURLToPath(new URL('../fixtures/runMultimediaChoiceHeaderAttributes.mjs', import.meta.url))], { encoding: 'utf8' }));
  expect(result).toEqual({ success: true, cases: 14, actualQuestionApi: true, actualBundleArgument: true,
    parametersUnchanged: true, unpatchedControlFailed: true, otherQuestionFormatterUnchanged: true });
});

test('optional absence is preserved and provenance names the exact local asset/version', () => {
  const descriptor = JSON.parse(fs.readFileSync(new URL('library.json', directory)));
  expect(descriptor).toMatchObject({ machineName: 'H5P.MultiMediaChoice', majorVersion: 0, minorVersion: 3, patchVersion: 44 });
  const manifest = JSON.parse(fs.readFileSync(new URL('../../config/h5p-runtime-manifest.json', import.meta.url)));
  const record = manifest.patches.find(entry => entry.path === 'h5p-libs/H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js');
  expect(record.sourceAssetSha256).toBe('30736b38b436fe9424920bc7a21e25a14a8a8603933bafddd329ad2cb972d466');
  expect(record.installedAssetSha256).toBe(createHash('sha256').update(bundle).digest('hex'));
  expect(record.reviewedUpstreamCandidate.applied).toBe(false);
});
