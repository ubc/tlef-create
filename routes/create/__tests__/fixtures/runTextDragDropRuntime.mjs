// Execute unmodified bundles/official core offline. Native placement API calls
// test scoring and feedback; JSDOM does not prove physical pointer geometry.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { renderNativeH5PPreview } from '../../services/h5pNativePreviewService.js';
import { buildTextDragDropNativeParameters } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { TEXT_DRAG_DROP_DEFINITION } from '../../services/textDragDropContracts.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const library = process.argv[2] || 'H5P.DragQuestion 1.14';
const minor = Number(library.split('.')[2]);
const geometryOnly = process.argv[3] === 'geometry';
const input = geometryOnly ? JSON.parse(fs.readFileSync(0, 'utf8')) : { content: TEXT_DRAG_DROP_DEFINITION.sample };
const parameters = buildTextDragDropNativeParameters(input.content, { library, ...(input.taskText ? { taskText: input.taskText } : {}) });
const document = { library, parameters, metadata: { title: 'Synthetic text drag-and-drop proof', mainLibrary: 'H5P.DragQuestion',
  preloadedDependencies: [{ machineName: 'H5P.DragQuestion', majorVersion: 1, minorVersion: minor }, { machineName: 'H5P.AdvancedText', majorVersion: 1, minorVersion: 1 }] } };
const html = await renderNativeH5PPreview(document), errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', error => errors.push(error.message));
virtualConsole.on('error', error => errors.push(String(error)));
const dom = new JSDOM(html, { url: 'http://localhost/offline-drag-proof', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
const { window } = dom;
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
try {
  for (const script of window.document.querySelectorAll('script')) {
    const source = script.getAttribute('src');
    if (source) {
      const pathname = new URL(source, window.location.href).pathname;
      const filename = pathname.replace('/api/create/h5p-preview/core', path.join(root, 'h5p-core')).replace('/api/create/h5p-preview/libs', path.join(root, 'h5p-libs'));
      window.eval(fs.readFileSync(filename, 'utf8'));
    } else window.eval(script.textContent);
  }
  await new Promise(resolve => window.setTimeout(resolve, 50));
  const instance = window.H5P.instances[0], scores = [], maxScore = instance.getMaxScore();
  if (geometryOnly) {
    process.stdout.write(JSON.stringify({ library, errors, maxScore,
      taskText: window.document.querySelector('.h5p-static')?.textContent,
      captionStyle: window.document.querySelector('.h5p-static')?.getAttribute('style'),
      nativeGeometry: instance.draggables.filter(Boolean).map(draggable => ({ text: draggable.elements[0].$.get(0).textContent,
        styleWidth: draggable.elements[0].$.get(0).style.width, styleHeight: draggable.elements[0].$.get(0).style.height })) }));
    window.close(); process.exit(0);
  }
  const place = correct => {
    for (let index = 1; index < instance.draggables.length; index++) {
      const draggable = instance.draggables[index];
      if (!draggable) continue;
      const correctZone = instance.correctDZs[index][0], zone = correct ? correctZone : (correctZone + 1) % instance.dropZones.length;
      draggable.addToDropZone(0, draggable.elements[0], zone);
    }
  };
  const tick = () => new Promise(resolve => window.setTimeout(resolve, 40));
  const button = text => [...window.document.querySelectorAll('button')].find(button => button.textContent.trim() === text);
  place(false); button('Check').click(); await tick(); scores.push(instance.getScore());
  const wrongText = window.document.querySelector('#h5p-native-preview').textContent;
  button('Retry').click(); await tick(); scores.push(instance.getScore());
  const afterReset = instance.draggables.filter(Boolean).every(draggable => draggable.elements.every(element => element.dropZone === undefined));
  const first = instance.draggables.find(Boolean);
  first.addToDropZone(0, first.elements[0], instance.correctDZs[first.id][0]);
  button('Check').click(); await tick(); scores.push(instance.getScore());
  button('Retry').click(); await tick(); scores.push(instance.getScore());
  place(true); button('Check').click(); await tick(); scores.push(instance.getScore());
  const correctText = window.document.querySelector('#h5p-native-preview').textContent;
  process.stdout.write(JSON.stringify({ library, errors, scores, maxScore, afterReset,
    draggables: instance.draggables.filter(Boolean).length, dropZones: instance.dropZones.length,
    mediaElements: window.document.querySelectorAll('#h5p-native-preview img,#h5p-native-preview audio,#h5p-native-preview video').length,
    nativeGeometry: instance.draggables.filter(Boolean).map(draggable => ({ width: draggable.width, height: draggable.height, styleWidth: draggable.elements[0].$.get(0).style.width, styleHeight: draggable.elements[0].$.get(0).style.height })),
    background: parameters.question.settings.background ?? null, wrongText, correctText }));
} catch (error) { process.stdout.write(JSON.stringify({ library, errors: [...errors, error.stack],
  buttons: [...window.document.querySelectorAll('button')].map(button => ({ text: button.textContent, class: button.className, id: button.id })),
  nativeButtons: Object.keys(window.H5P.instances[0]?.buttons || {}), text: window.document.querySelector('#h5p-native-preview')?.textContent })); }
finally { window.close(); }
