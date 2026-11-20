import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = new URL('../../../../scripts/e2e-exit-cleanup.mjs', import.meta.url).href;

describe('E2E fatal failure cleanup', () => {
  test.each([
    ['uncaught exception', "setTimeout(() => { throw new Error('private failure detail'); }, 0);"],
    ['unhandled rejection', "setTimeout(() => { void Promise.reject(new Error('private failure detail')); }, 0);"],
  ])('%s waits for asynchronous cleanup and exits with failure', (_name, trigger) => {
    const source = `
      import { installFatalCleanupHandlers } from ${JSON.stringify(helper)};
      installFatalCleanupHandlers(async code => {
        await new Promise(resolve => setTimeout(resolve, 25));
        process.stdout.write('cleanup finished');
        process.exit(code);
      });
      ${trigger}
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
      encoding: 'utf8', timeout: 5000,
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('cleanup finished');
    expect(result.stderr).not.toContain('private failure detail');
  });
});
