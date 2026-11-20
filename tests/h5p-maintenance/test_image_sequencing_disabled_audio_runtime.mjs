// Component-level execution of the exact candidate stopAudio body. JSDOM has
// no real media decoding; these delegation spies do not certify playback.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

assert.ok(process.argv[2], 'A disposable candidate directory is required');
const source = await fs.readFile(path.join(process.argv[2], 'scripts/h5p-image-sequencing.js'), 'utf8');
const body = source.match(/that\.stopAudio = function \(\) \{([\s\S]*?)\n    \};/);
assert.ok(body, 'Exact native stopAudio declaration is required');
const dom = new JSDOM('<!doctype html><body/>', { runScripts: 'outside-only', url: 'https://offline.invalid/' });
try {
  const w = dom.window;
  w.eval(await fs.readFile('routes/create/h5p-core/js/jquery.js', 'utf8'));
  const $ = w.H5P.jQuery;
  const wrapper = $('<div><div class="h5p-audio-inner"><button class="h5p-audio-minimal-button">Play</button></div><button class="copyright">Copyright</button></div>').appendTo(w.document.body);
  const emptyWrapper = $('<div class="unsupported">Native empty audio fallback</div>').appendTo(w.document.body);
  let stops = 0, activations = 0;
  wrapper.find('.h5p-audio-minimal-button')[0].addEventListener('click', () => activations++);
  const player = { sequencingCards: [
    { audio: { stop: () => stops++ }, $audio: wrapper },
    { audio: { stop: () => stops++ }, $audio: emptyWrapper },
    { audio: undefined, $audio: $('<div/>') }
  ] };
  w.Function('that', body[1])(player);
  assert.equal(stops, 2);
  const button = wrapper.find('.h5p-audio-minimal-button')[0];
  assert.equal(wrapper.find('.h5p-audio-inner').hasClass('audio-disabled'), true);
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute('aria-disabled'), 'true');
  button.click();
  assert.equal(activations, 0, 'Native disabled button click activation is blocked');
  button.focus();
  assert.notEqual(w.document.activeElement, button, 'Disabled button cannot receive focus');
  assert.equal(wrapper.find('.copyright')[0].disabled, false);
  assert.equal(emptyWrapper.find('button').length, 0);
  w.Function('that', body[1])(player);
  assert.equal(stops, 4, 'Repeated stop delegates without creating controls');
  assert.equal(wrapper.find('.h5p-audio-minimal-button').length, 1);
  process.stdout.write(JSON.stringify({
    qualification: 'Exact candidate stopAudio body with real JSDOM button/jQuery and explicit stop delegation spies; not native media playback or trusted input.',
    stopAudioDOMVerified: true, realMediaPlaybackCertified: false,
    sharedAudioChanged: false, newSolutionRetryResumeControlsExercised: false
  }));
} finally {
  dom.window.close();
}
