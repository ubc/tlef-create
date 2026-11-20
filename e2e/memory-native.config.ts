import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: '.', testMatch: 'memory-native-runtime.spec.ts', outputDir: '../test-results/memory-native-runtime',
  workers: 1, fullyParallel: false, reporter: [['line']], use: { ...devices['Desktop Chrome'], screenshot: 'only-on-failure' } });
