import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';

const root = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const execution = spawnSync(process.execPath, ['routes/create/__tests__/fixtures/runAudioDictationEditorTextRoundTrip.mjs'], {
  cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true' }
});
const report = execution.stdout ? JSON.parse(execution.stdout) : null;
if (report) {
  const bytes = `${JSON.stringify(report, null, 2)}\n`;
  const digest = createHash('sha256').update(bytes).digest('hex');
  const filename = path.join(root, `output/h5p-ai-batch15/editor-roundtrip-proof-${digest}.json`);
  // Keep earlier source-bound form evidence when a later regression reruns.
  if (fs.existsSync(filename)) expect(fs.readFileSync(filename, 'utf8')).toBe(bytes);
  else fs.writeFileSync(filename, bytes, { flag: 'wx' });
}
test('actual Dictation whole native forms, raw Lumi and FileStorage finish with unchanged native source hashes', () => {
  expect(execution.error).toBeUndefined(); expect(execution.status).toBe(0); expect(execution.stderr).toBe('');
  expect(report).toMatchObject({ complete: true, passed: 50, failed: 0, actualVendorHashesUnchanged: true,
    temporaryStorageRemoved: true, applicationServices: 0, DBQConnections: 0, providerCalls: 0, realNetworkCalls: 0,
    actualAudioPlayback: false, CKEditorFocusEditingClaimed: false });
  expect(report.sourceAdmissionFindings).toEqual([]);
  expect(report.beforeHashes).toEqual(report.afterHashes); expect(report.cases).toHaveLength(50);
});
test.each(report?.cases || [{ name: 'actual runner did not return cases', passed: false }])('$name', item => {
  expect(item.passed).toBe(true); expect(item.error).toBeUndefined();
  if (item.cycles === 2 && item.actualFileStorage) {
    expect(item).toMatchObject({ actualCompleteNativeForm: true, actualText: true, actualHtml: true, actualAV: true,
      actualRawLumiEnforcer: true, transcriptVisibleLength: 1000, wordSeparator: ' ', allProtectedParametersMetadataAndBytesPreserved: true });
    expect(item.callbacks).toBeGreaterThan(90);
    if (item.name === '1000ampersands') expect(item.transcriptSerializedLength).toBe(5000);
  }
  if (item.name.startsWith('actual task HTML palette')) expect(item.exact).toBe(true);
  if (item.optionalKind) expect(item.exact).toBe(true);
  if (item.initialEmptyNativeListEditor) expect(item).toMatchObject({ reopenedNativeRangeList: true,
    explicitEmptyPreservedCycles: 2, actualAddRangeClick: true, actualNumberAndFeedbackChanges: true, teacherAddedRangeRetained: true });
  if (item.constructorCopyrightPreserved) expect(item.savedCopyrights).toEqual(item.originalCopyrights);
  if (item.deliberateNativeCopyrightMethod) expect(item).toMatchObject({ nativeExplicitEditSynchronizesEncodings: true, noSilentRestoration: true });
  if (item.actualSiblingNativeLibraryConstructors) expect(item.qualification).toContain('not an official container allowlist claim');
  if (item.nativeBookkeepingOnly) expect(item.AIPrivateAbsenceWaiver).toBe(false);
});
