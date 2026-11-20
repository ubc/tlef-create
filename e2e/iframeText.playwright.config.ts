import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { iframeWorkflowRoot } from './support/iframeTextDiagnostics.mjs';

const runId = process.env.CREATE_IFRAME_UI_RUN_ID;
if (!/^[a-f0-9]{32}$/.test(runId || '') || process.env.CREATE_IFRAME_UI_EXECUTE !== 'approved') {
  throw new Error('IFRAME_UI_REVIEWED_EXECUTION_REQUIRED');
}
const root = iframeWorkflowRoot(import.meta.url);
const output = path.join(root, 'output/h5p-iframe-workflow', runId!);
export default defineConfig({
  testDir: '.', outputDir: path.join(output, 'browser'), fullyParallel: false, workers: 1, retries: 0, timeout: 420000,
  forbidOnly: true, reporter: [['list'], ['json', { outputFile: path.join(output, 'playwright.json') }]],
  use: { baseURL: 'http://localhost:8156', actionTimeout: 30000, navigationTimeout: 30000,
    trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },
  webServer: [
    { name: 'IFrame UI isolated API', command: 'node e2e/support/startIFrameTextBackend.mjs',
      cwd: root,
      url: 'http://localhost:8155/health', reuseExistingServer: false, timeout: 120000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 }, stdout: 'ignore', stderr: 'pipe' },
    { name: 'IFrame UI real frontend', command: 'VITE_API_URL=http://localhost:8156 node node_modules/vite/bin/vite.js build --config e2e/support/iframeText.vite.config.mts && VITE_API_URL=http://localhost:8156 node node_modules/vite/bin/vite.js preview --config e2e/support/iframeText.vite.config.mts --host localhost --port 8156 --strictPort',
      cwd: root,
      url: 'http://localhost:8156', reuseExistingServer: false, timeout: 120000, stdout: 'ignore', stderr: 'pipe' }
  ],
  projects: [
    { name: 'iframe-auth', testMatch: /iframeText\.auth\.setup\.ts/ },
    { name: 'iframe-chromium', testMatch: /iframe-text-ai-rag\.spec\.ts/, dependencies: ['iframe-auth'],
      use: { ...devices['Desktop Chrome'], storageState: path.join(output, 'auth.json') } }
  ]
});
