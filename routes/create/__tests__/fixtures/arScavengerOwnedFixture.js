// Synthetic unit fixture. These tiny files do not certify marker recognition.
export function arScavengerOwnedFixture() {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const files = new Map(), metadata = title => ({ title, license: 'CC0 1.0', authors: [{ name: 'Synthetic teacher', role: 'Author' }],
    changes: [{ author: 'Synthetic teacher', date: '16-10-26 12:00:00', log: 'Synthetic fixture' }], defaultLanguage: 'en' });
  const child = (library, params, index) => ({ library, params, subContentId: `21000000-0000-4000-8000-${String(index).padStart(12, '0')}`, metadata: metadata('Teacher child ' + index) });
  const question = index => child('H5P.SingleChoiceSet 1.11', {
    choices: [{ question: '<p>Which action protects workers?</p>', answers: ['Reporting hazards.', 'Ignoring hazards.'] }],
    overallFeedback: [{ from: 0, to: 100, feedback: 'Teacher feedback' }],
    behaviour: { autoContinue: false, soundEffectsEnabled: false, enableRetry: true, enableSolutionsButton: true, timeoutCorrect: 2000, timeoutWrong: 3000, passPercentage: 100 }
  }, index);
  const actions = [child('H5P.AdvancedText 1.1', { text: '<p>Safety inspections reduce risks. Teacher reading &amp; 中文.</p>' }, 1), question(2), question(3)];
  const markers = Array.from({ length: 4 }, (_, index) => {
    files.set(`images/marker-${index}.png`, Buffer.from(png));
    files.set(`patterns/placeholder-${index}.txt`, Buffer.from(Array(3072).fill(String(120 + index)).join(' ') + '\n'));
    return { markerImage: { path: `images/marker-${index}.png`, mime: 'image/png', width: 1, height: 1, copyright: { license: 'PD', version: 'CC0 1.0', title: 'Teacher marker ' + index } },
      markerPattern: { path: `patterns/placeholder-${index}.txt`, mime: 'text/plain' }, actionType: index === 3 ? 'model' : 'h5p',
      ...(index === 3 ? { model: { file: { path: 'models/triangle.glb', mime: 'model/gltf-binary' }, geometry: { scale: { scale: 100 }, rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } } } }
        : { interaction: { interaction: actions[index] } }) };
  });
  files.set('models/triangle.glb', arScavengerTriangleGLB());
  return { source: { library: 'H5P.ARScavenger 1.4', metadata: metadata('Teacher AR reading'), parameters: {
    showTitleScreen: true, titleScreen: { titleScreenIntroduction: '<p>Find the teacher markers.</p>' }, markers,
    showEndScreen: true, endScreen: { endScreenOutro: '<p>Review the safety relationships.</p>', overallFeedback: [{ from: 0, to: 100, feedback: '@score of @total' }] },
    behaviour: { enableRetry: true, enableSolutionsButton: true, overrideShowSolutionButton: 'useBehavioural', overrideRetryButton: 'useBehavioural', fallbackHeight: 400 },
    l10n: { start: 'Start', retry: 'Retry' }, a11y: { buttonQuit: 'Quit and show evaluation', buttonQuitDisabled: 'Complete the exercises', buttonSwitchViewAction: 'Switch to exercise', buttonSwitchViewCamera: 'Switch to camera', buttonSwitchViewDisabled: 'Unavailable' }
  } }, files };
}
export function arScavengerTriangleGLB() {
  const binary = Buffer.alloc(44);
  [-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0].forEach((value, index) => binary.writeFloatLE(value, index * 4));
  [0, 1, 2].forEach((value, index) => binary.writeUInt16LE(value, 36 + index * 2));
  const doc = { asset: { version: '2.0', generator: 'Synthetic CC0 unit fixture' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: 44 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 }, { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }] };
  const json = Buffer.from(JSON.stringify(doc)), length = Math.ceil(json.length / 4) * 4, padded = Buffer.alloc(length, 32);
  json.copy(padded);
  const result = Buffer.alloc(28 + length + binary.length);
  result.write('glTF'); result.writeUInt32LE(2, 4); result.writeUInt32LE(result.length, 8); result.writeUInt32LE(length, 12); result.write('JSON', 16); padded.copy(result, 20);
  result.writeUInt32LE(binary.length, 20 + length); result.write('BIN\0', 24 + length); binary.copy(result, 28 + length);
  return result;
}
