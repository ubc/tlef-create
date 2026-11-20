import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@jest/globals';

const root = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const result = spawnSync(process.execPath, ['routes/create/__tests__/fixtures/runImageHotspotQuestionEditorTextRoundTrip.mjs'], {
  cwd: root, encoding: 'utf8', timeout: 90000, maxBuffer: 3 * 1024 * 1024, env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true' }
});
const report = result.status === 0 ? JSON.parse(result.stdout) : null;
test('real installed Text callbacks, raw Lumi enforcer and fresh editor reopening preserve admitted task/protected fields', () => {
  expect(result.error).toBeUndefined(); expect(result.status).toBe(0); expect(result.stderr).toBe('');
  expect(report).toMatchObject({ complete: true, failed: 0, actualVendorHashesUnchanged: true, providerCalls: 0, appServices: 0, DBQConnections: 0 });
  expect(report.cases.length).toBeGreaterThanOrEqual(35);
  for (const item of report.cases) {
    expect(item.error).toBeUndefined(); expect(item.passed).toBe(true);
    if (item.kind === 'roundtrip') expect(item).toMatchObject({ actualVendorTextConstructor: true,
      actualNativeValidation: true, actualLumiEnforcer: true, realChangeCallbacks: 16,
      reopenedAllFields: 8, editorSaveCycles: 2, inputMaximum: 255, fullProtectedParametersPreserved: true,
      fullSourceMetadataUnchanged: true });
    else expect(item.actualBoundaryChecked).toBe(true);
  }
});
