// Material-image-only QA copy. Existing Audio/IFrame/AR harnesses are unchanged.
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { audioLocalWorkflowRoot as materialImageLocalWorkflowRoot } from './support/audioLocalDiagnostics.mjs';

const runId = process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID;
if (!/^[a-f0-9]{32}$/.test(runId || '') || process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_EXECUTE !== 'approved') {
  throw new Error('MATERIAL_IMAGE_LOCAL_UI_REVIEWED_EXECUTION_REQUIRED');
}
const root = materialImageLocalWorkflowRoot(import.meta.url);
const output = path.join(root, 'output/h5p-material-image-local-ui', runId!);
const frozen = JSON.parse(fs.readFileSync(path.join(output, 'frozen-input.json'), 'utf8'));
export default defineConfig({
  testDir: '.', outputDir: path.join(output, 'browser'), fullyParallel: false, workers: 1, retries: 0, timeout: 420000,
  forbidOnly: true, reporter: [['list'], ['json', { outputFile: path.join(output, 'playwright.json') }]],
  use: { baseURL: 'http://localhost:8152', actionTimeout: 30000, navigationTimeout: 30000,
    trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },
  webServer: [
    { name: 'MaterialImageLocal UI isolated API', command: 'node e2e/support/startMaterialImageLocalBackend.mjs',
      cwd: root,
      url: 'http://localhost:8151/health', reuseExistingServer: false, timeout: 120000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 }, stdout: 'ignore', stderr: 'pipe' },
    { name: 'MaterialImageLocal UI real frontend', command: 'VITE_API_URL=http://localhost:8152 node node_modules/vite/bin/vite.js build --config e2e/support/materialImageLocal.vite.config.mts && VITE_API_URL=http://localhost:8152 node node_modules/vite/bin/vite.js preview --config e2e/support/materialImageLocal.vite.config.mts --host localhost --port 8152 --strictPort',
      cwd: root,
      url: 'http://localhost:8152', reuseExistingServer: false, timeout: 120000, stdout: 'ignore', stderr: 'pipe' }
  ],
  projects: [
    { name: 'material-image-local-auth', testMatch: /materialImageLocal\.auth\.setup\.ts/ },
    { name: 'material-image-local-chromium', testMatch: /material-image-local-ai-rag\.spec\.ts/, dependencies: ['material-image-local-auth'],
      use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: frozen.browserTool.canonicalPath }, storageState: path.join(output, 'auth.json') } }
  ]
});
