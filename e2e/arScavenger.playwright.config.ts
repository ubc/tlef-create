import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const iframeWorkflowRoot = (url: string) => path.resolve(path.dirname(fileURLToPath(url)), '..');

const runId = process.env.CREATE_AR_UI_RUN_ID;
if (!/^[a-f0-9]{32}$/.test(runId || '') || process.env.CREATE_AR_UI_EXECUTE !== 'approved') {
  throw new Error('AR_UI_REVIEWED_EXECUTION_REQUIRED');
}
const camera = process.env.CREATE_AR_UI_CAMERA;
if (!camera || fs.realpathSync(camera) !== camera || !fs.lstatSync(camera).isFile() || fs.lstatSync(camera).isSymbolicLink()) throw Error('AR_UI_MANDATORY_REGULAR_CAMERA');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.lstatSync(chrome).isFile()) throw Error('AR_UI_INSTALLED_CHROME_REQUIRED');
const root = iframeWorkflowRoot(import.meta.url);
const output = path.join(root, 'output/h5p-ar-workflow', runId!);
const frozen = JSON.parse(fs.readFileSync(path.join(output, 'frozen-input.json'), 'utf8'));
if (frozen.binaries.chrome.path !== chrome || createHash('sha256').update(fs.readFileSync(chrome)).digest('hex') !== frozen.binaries.chrome.sha256) throw Error('AR_UI_CHROME_BINDING_CHANGED');
export default defineConfig({
  testDir: '.', outputDir: path.join(output, 'browser'), fullyParallel: false, workers: 1, retries: 0, timeout: 600000,
  forbidOnly: true, reporter: [['list'], ['json', { outputFile: path.join(output, 'playwright.json') }]],
  use: { actionTimeout: 30000, navigationTimeout: 30000, launchOptions: { executablePath: chrome, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + camera, '--disable-audio-input', '--mute-audio', '--disable-background-networking', '--disable-component-update', '--no-first-run'] }, baseURL: 'http://localhost:8166', trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },
  webServer: [
    { name: 'AR UI isolated API', command: 'node e2e/support/startARScavengerBackend.mjs',
      cwd: root,
      url: 'http://localhost:8165/health', reuseExistingServer: false, timeout: 120000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 }, stdout: 'ignore', stderr: 'pipe' },
    { name: 'AR UI real frontend', command: 'VITE_API_URL=http://localhost:8166 node node_modules/vite/bin/vite.js build --config e2e/support/arScavenger.vite.config.mts && VITE_API_URL=http://localhost:8166 node node_modules/vite/bin/vite.js preview --config e2e/support/arScavenger.vite.config.mts --host localhost --port 8166 --strictPort',
      cwd: root,
      url: 'http://localhost:8166', reuseExistingServer: false, timeout: 120000, stdout: 'ignore', stderr: 'pipe' }
  ],
  projects: [
    { name: 'ar-auth', testMatch: /arScavenger\.auth\.setup\.ts/ },
    { name: 'ar-chrome', testMatch: /ar-scavenger-ai-rag\.spec\.ts/, dependencies: ['ar-auth'],
      use: { ...devices['Desktop Chrome'], storageState: path.join(output, 'auth.json') } }
  ]
});
