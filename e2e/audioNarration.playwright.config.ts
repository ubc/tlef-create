import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const runId = process.env.CREATE_AUDIO_UI_RUN_ID;
if (!/^[a-f0-9]{32}$/.test(runId || '') || process.env.CREATE_AUDIO_UI_EXECUTE !== 'approved') {
  throw new Error('AUDIO_UI_REVIEWED_EXECUTION_REQUIRED');
}
const output = path.resolve('output/h5p-audio-ui', runId!);
export default defineConfig({
  testDir: '.', outputDir: path.join(output, 'browser'), fullyParallel: false, workers: 1, retries: 0, timeout: 300000,
  forbidOnly: true, reporter: [['list'], ['json', { outputFile: path.join(output, 'playwright.json') }]],
  use: { baseURL: 'http://localhost:8152', trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },
  webServer: [
    { name: 'Audio UI isolated API', command: 'node e2e/support/startAudioNarrationBackend.mjs',
      url: 'http://localhost:8151/health', reuseExistingServer: false, timeout: 120000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 }, stdout: 'ignore', stderr: 'pipe' },
    { name: 'Audio UI real frontend', command: 'VITE_API_URL=http://localhost:8151 node node_modules/vite/bin/vite.js build --config e2e/support/audioNarration.vite.config.mts && VITE_API_URL=http://localhost:8151 node node_modules/vite/bin/vite.js preview --config e2e/support/audioNarration.vite.config.mts --host localhost --port 8152 --strictPort',
      url: 'http://localhost:8152', reuseExistingServer: false, timeout: 120000, stdout: 'ignore', stderr: 'pipe' }
  ],
  projects: [
    { name: 'audio-auth', testMatch: /audioNarration\.auth\.setup\.ts/ },
    { name: 'audio-chromium', testMatch: /audio-narration-ai-rag\.spec\.ts/, dependencies: ['audio-auth'],
      use: { ...devices['Desktop Chrome'], storageState: path.join(output, 'auth.json') } }
  ]
});
