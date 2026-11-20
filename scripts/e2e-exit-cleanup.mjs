// Fatal asynchronous failures bypass process.exit and signal handlers. Keep
// cleanup in the isolated E2E launcher, including failures in HTTP fixtures.
export function installFatalCleanupHandlers(cleanup) {
  process.on('uncaughtException', error => {
    console.error('E2E uncaught exception:', error?.name || 'Error');
    void cleanup(1);
  });
  process.on('unhandledRejection', () => {
    console.error('E2E unhandled rejection; removing the allocated test resources.');
    void cleanup(1);
  });
}
