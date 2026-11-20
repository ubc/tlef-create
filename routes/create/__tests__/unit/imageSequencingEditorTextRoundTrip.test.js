import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';

const root = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const run = spawnSync(process.execPath, ['routes/create/__tests__/fixtures/runImageSequencingEditorTextRoundTrip.mjs'], {
  cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true' }
});
const report = run.stdout ? JSON.parse(run.stdout) : null;
if (report) {
  const bytes = `${JSON.stringify(report, null, 2)}\n`, digest = createHash('sha256').update(bytes).digest('hex');
  const directory = path.join(root, 'output/h5p-ai-batch16'); fs.mkdirSync(directory, { recursive: true });
  const filename = path.join(directory, `editor-roundtrip-proof-${digest}.json`);
  if (fs.existsSync(filename)) expect(fs.readFileSync(filename, 'utf8')).toBe(bytes);
  else fs.writeFileSync(filename, bytes, { flag: 'wx' });
}
test('actual whole native forms, raw SDK and FileStorage complete without shared source changes', () => {
  expect(run.error).toBeUndefined(); expect(run.status).toBe(0); expect(run.stderr).toBe('');
  expect(report).toMatchObject({ complete: true, failed: 0, actualVendorHashesUnchanged: true,
    temporaryStorageRemoved: true, applicationServices: 0, DBQConnections: 0, providerCalls: 0,
    realNetworkCalls: 0, actualAudioPlayback: false });
  expect(report.passed).toBe(44); expect(report.cases).toHaveLength(44); expect(report.afterHashes).toEqual(report.beforeHashes);
});
test.each(report?.cases || [{ name: 'runner returned no cases', passed: false }])('$name', item => {
  expect(item.passed).toBe(true); expect(item.error).toBeUndefined();
  if (item.allProtectedParametersMetadataAndBytesPreserved) expect(item).toMatchObject({
    actualCompleteNativeForm: true, actualText: true, actualImage: true, actualRawLumiEnforcer: true, actualFileStorage: true, cycles: 2
  });
  if (item.name.startsWith('full2000task')) expect(item.taskVisibleLength).toBe(2000);
  if (item.actualH5PEditorSave) expect(item).toMatchObject({ actualRawSemanticsEnforcer: true,
    actualFileStorage: true, allTeacherImageAndAudioBytesPreserved: true, noServerLimitInstalled: true });
  if (item.requiresSourceAdmissionBeforeAI) expect(item.noSilentHelperLineBreakRepair).toBe(true);
  if (item.actualSiblingLibraryConstructors) expect(item.qualification).toContain('not an official supported container');
});
