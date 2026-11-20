import { test, expect } from '@playwright/test';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { memoryGameOwnedFixture } from './support/memoryGameFixtures.mjs';
import { playOwnedMemoryGame } from './support/memoryGamePlayback';

// Asset-only native probe: no application server, model, Mongo or Qdrant writes.
test('unmodified Memory1.3.29: owned PNG pointer mismatch/match, Reset and native keyboard completion', async ({ page, request }) => {
  test.setTimeout(90000);
  const { renderNativeH5PPreview } = await import('../routes/create/services/h5pNativePreviewService.js');
  const fixture = memoryGameOwnedFixture('alpha');
  const document = { library: fixture.library, parameters: fixture.params, metadata: { title: fixture.title, mainLibrary: 'H5P.MemoryGame', language: 'en',
    preloadedDependencies: [{ machineName: 'H5P.MemoryGame', majorVersion: 1, minorVersion: 3 }] } };
  const html = await renderNativeH5PPreview(document, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: '/content', contentId: 'preview-container' });
  const libraries = path.resolve('routes/create/h5p-libs'), core = path.resolve('routes/create/h5p-core'), errors: string[] = [];
  const server = http.createServer(async (req, res) => {
    try { const pathname = new URL(req.url!, 'http://localhost').pathname;
      res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      if (pathname === '/favicon.ico') { res.statusCode = 204; res.end(); return; }
      if (pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<iframe title="Memory native probe" sandbox="allow-scripts" src="/player" style="width:100%;height:800px;border:0"></iframe>'); return; }
      if (pathname === '/player') { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
      if (pathname.startsWith('/content/')) { const file = fixture.images.get(pathname.slice('/content/'.length)); if (!file) { res.statusCode = 404; res.end(); return; } res.setHeader('Content-Type', 'image/png'); res.end(file); return; }
      const root = pathname.startsWith('/libs/') ? libraries : pathname.startsWith('/core/') ? core : null;
      if (!root) { res.statusCode = 404; res.end(); return; }
      const file = path.resolve(root, decodeURIComponent(pathname.slice(6)));
      if (!file.startsWith(root + path.sep)) { res.statusCode = 404; res.end(); return; }
      res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.statusCode = 404; res.end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as any).port}/`);
    const frame = page.frameLocator('iframe[title="Memory native probe"]');
    await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(await frame.locator('body').evaluate(() => window.origin)).toBe('null');
    await playOwnedMemoryGame(page, frame, request, fixture);
    expect(errors).toEqual([]);
    await test.info().attach('native-memory-version', { body: await readFile(path.join(libraries, 'H5P.MemoryGame-1.3/library.json')), contentType: 'application/json' });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
