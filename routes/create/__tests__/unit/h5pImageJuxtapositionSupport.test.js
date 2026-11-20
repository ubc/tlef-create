import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@jest/globals';
import { imageJuxtapositionAccessibilitySupportScript, installImageJuxtapositionAccessibilitySupport } from '../../services/h5pImageJuxtapositionSupport.js';
import { renderPlayerPage } from '../../services/lumiService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
async function runNative({ support = true, saved = true, orientation = 'vertical', literalAlt = false } = {}) {
  const original = imageJuxtapositionOwnedFixture({ orientation });
  if (literalAlt) original.params.imageAfter.imageAfter.params.alt = 'Teacher literal &amp; alt';
  const source = saved ? imageJuxtapositionLumiSaveFixture(original) : original;
  const before = JSON.stringify(source.params), errors = [], events = [];
  const html = await renderNativeH5PPreview({ library: source.library, parameters: source.params,
    metadata: { ...source.metadata, preloadedDependencies: [
      { machineName: 'H5P.ImageJuxtaposition', majorVersion: '1', minorVersion: '5' },
      { machineName: 'H5P.Image', majorVersion: '1', minorVersion: '1' }
    ] } }, { contentId: 'juxtaposition-a11y-unit' });
  const console = new VirtualConsole(); console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, { url: 'http://localhost/offline-comparison', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
  const { window } = dom;
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.scrollTo = () => {}; window.HTMLElement.prototype.scrollIntoView = () => {};
  try {
    for (const script of window.document.querySelectorAll('script')) {
      const src = script.getAttribute('src');
      if (src) {
        const filename = new URL(src, window.location.href).pathname.replace('/api/create/h5p-preview/core', path.join(root, 'h5p-core'))
          .replace('/api/create/h5p-preview/libs', path.join(root, 'h5p-libs'));
        window.eval(fs.readFileSync(filename, 'utf8'));
      } else if (support || !script.textContent.includes('installImageJuxtapositionAccessibilitySupport')) window.eval(script.textContent);
    }
    await new Promise(resolve => window.setTimeout(resolve, 60));
    const instance = window.H5P.instances[0];
    window.H5P.externalDispatcher.on('xAPI', event => events.push(event.data));
    // JSDOM does not decode images. Supply decoded dimensions at the browser
    // boundary and emit DOM load events; the native slider and key handlers run.
    for (const image of window.document.querySelectorAll('.h5p-image-juxtaposition-image img')) {
      Object.defineProperties(image, { naturalWidth: { value: 128 }, naturalHeight: { value: 128 } });
      image.dispatchEvent(new window.Event('load'));
    }
    const separator = window.document.querySelector('[role="separator"]');
    const tick = () => new Promise(resolve => window.setTimeout(resolve, 35));
    await tick();
    const initial = separator.getAttribute('aria-label');
    separator.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', keyCode: 35, which: 35, bubbles: true })); await tick();
    const end = separator.getAttribute('aria-label');
    separator.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', keyCode: 36, which: 36, bubbles: true })); await tick();
    const home = separator.getAttribute('aria-label');
    window.eval(imageJuxtapositionAccessibilitySupportScript(source.library));
    return { initial, end, home, labels: [...window.document.querySelectorAll('.h5p-image-juxtaposition-label')].map(node => node.textContent),
      beforeLabel: original.params.imageBefore.labelBefore, afterLabel: original.params.imageAfter.labelAfter,
      afterAlt: original.params.imageAfter.imageAfter.params.alt,
      sourceUnchanged: JSON.stringify(source.params) === before,
      nativeLabels: [instance.params.imageBefore.labelBefore, instance.params.imageAfter.labelAfter],
      expectedNativeLabels: [source.params.imageBefore.labelBefore, source.params.imageAfter.labelAfter],
      nativeInstance: instance instanceof window.H5P.ImageJuxtaposition, score: typeof instance.getScore,
      maxScore: typeof instance.getMaxScore, events, errors };
  } finally { window.close(); }
}
function nativeCase(options) {
  const source = `import fs from 'node:fs'; import path from 'node:path'; import { JSDOM, VirtualConsole } from 'jsdom';
    import { renderNativeH5PPreview } from ${JSON.stringify(path.join(root, 'services/h5pNativePreviewService.js'))};
    import { imageJuxtapositionAccessibilitySupportScript } from ${JSON.stringify(path.join(root, 'services/h5pImageJuxtapositionSupport.js'))};
    import { imageJuxtapositionOwnedFixture, imageJuxtapositionLumiSaveFixture } from ${JSON.stringify(path.resolve(root, '../../e2e/support/imageJuxtapositionFixtures.mjs'))};
    const root=${JSON.stringify(root)}; ${runNative.toString()}
    process.stdout.write(JSON.stringify(await runNative(${JSON.stringify(options)})));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', source], {
    cwd: path.resolve(root, '../..'), encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '', RAG_SKIP_AUTO_INIT: 'true' }, timeout: 20000
  }));
}
test('unmodified native runtime reproduces saved label entities in the accessible name while visible labels are correct', () => {
  const result = nativeCase({ support: false });
  expect(result.labels).toEqual([result.beforeLabel, result.afterLabel]);
  expect(result.initial).toContain('&amp;'); expect(result.end).toContain('&amp;');
  expect(result.sourceUnchanged).toBe(true); expect(result.errors).toEqual([]);
});
test.each(['horizontal', 'vertical'])('%s native keyboard navigation reads the original visible labels after Lumi save without source or grading changes', orientation => {
  const result = nativeCase({ orientation });
  expect(result.initial).toContain(result.afterLabel); expect(result.initial).toContain('100 % visible');
  expect(result.end).toContain(result.beforeLabel); expect(result.end).toContain('100 % visible');
  expect(result.home).toBe(result.initial); expect(result.initial).not.toContain('&amp;');
  expect(result.nativeLabels).toEqual(result.expectedNativeLabels);
  expect(result).toMatchObject({ sourceUnchanged: true, nativeInstance: true, score: 'undefined', maxScore: 'undefined', events: [], errors: [] });
});
test('normal raw labels remain exact and a literal entity in teacher alt text is not decoded', () => {
  const normal = nativeCase({ saved: false }); expect(normal.initial).toContain(normal.afterLabel);
  const literal = nativeCase({ literalAlt: true });
  expect(literal.initial).toContain(literal.afterLabel); expect(literal.initial).toContain('Teacher literal &amp; alt');
  expect(literal.sourceUnchanged).toBe(true); expect(literal.events).toEqual([]);
});
test('Lumi installs the exact-version support after library assets and before initialization without granting privileges', () => {
  const asset = '/api/create/h5p/libraries/H5P.ImageJuxtaposition-1.5/dist/h5p-image-juxtaposition.js';
  const model = library => ({ contentId: 'comparison', scripts: [asset], styles: [], integration: { contents: { comparison: { library, jsonContent: '{}' } } } });
  const html = renderPlayerPage(model('H5P.ImageJuxtaposition 1.5'));
  expect(html.indexOf('installImageJuxtapositionAccessibilitySupport')).toBeGreaterThan(html.indexOf(`src="${asset}"`));
  expect(html.indexOf('installImageJuxtapositionAccessibilitySupport')).toBeLessThan(html.indexOf('<body>'));
  expect(renderPlayerPage(model('H5P.ImageJuxtaposition 1.6'))).not.toContain('installImageJuxtapositionAccessibilitySupport');
  expect(imageJuxtapositionAccessibilitySupportScript('H5P.ImageJuxtaposition 1.5 trailing')).toBe('');
  expect(installImageJuxtapositionAccessibilitySupport.toString()).not.toMatch(/postMessage|fetch\(|getScore|setAriaControls|setAriaValueText\(/);
  expect(html).not.toMatch(/allow-same-origin|allow-top-navigation/);
});
