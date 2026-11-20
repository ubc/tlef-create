// Focused VM regression of actual stock/candidate IFrame functions; no browser or SDK host.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const root = process.cwd();
const candidatePath = path.resolve(process.argv[2] || 'routes/create/h5p-libs/H5P.IFrameEmbed-1.0/iframe-embed.js');
const patchPath = path.resolve(process.argv[3] || 'scripts/h5p/patches/iframe-local-txt-reading.py');
const candidate = await fs.readFile(candidatePath);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(candidate), '91413b4846d54ce94333fd942ee67a2751a0a695a6df5a30e86dee04995c5b6d');
const reverse = `from pathlib import Path
import sys,types,hashlib
p=Path(sys.argv[1]);m=types.ModuleType('iframe_reverse');m.__file__=str(p)
exec(compile(p.read_bytes(),str(p),'exec'),m.__dict__)
s=Path(sys.argv[2]).read_text()
for before,after in reversed(m.REPLACEMENTS):
 assert s.count(after)==1
 s=s.replace(after,before)
b=s.encode();assert hashlib.sha256(b).hexdigest()=='4f94726b78467c4a39f85fe42d7f954c4cb9b595ebdb8d6364da530d2a816e83'
sys.stdout.buffer.write(b)
`;
const reversed = spawnSync('python3', ['-c', reverse, patchPath, candidatePath], {
  cwd: root, env: { PATH: process.env.PATH, PYTHONDONTWRITEBYTECODE: '1' }, maxBuffer: 1024 * 1024
});
assert.equal(reversed.status, 0, reversed.stderr?.toString());
const stock = reversed.stdout;
assert.equal(sha(stock), '4f94726b78467c4a39f85fe42d7f954c4cb9b595ebdb8d6364da530d2a816e83');
const plain = value => JSON.parse(JSON.stringify(value));
function run(bytes, source, extra = {}) {
  const state = { frame: null, operations: [], events: [], windows: [], timers: [], listenerNames: [], parentWidth: 640 };
  const callbacks = [], listeners = {};
  function query(value, attributes) {
    if (value === '<iframe/>') {
      state.frame = { ...plain(attributes), css: plain(attributes.css) };
      state.operations.push(['create', plain(attributes)]);
      return {
        css(name, property) {
          const styles = typeof name === 'string' ? { [name]: property } : plain(name);
          Object.assign(state.frame.css, styles); state.operations.push(['css', styles]); return this;
        },
        parent() { return { width: () => state.parentWidth }; }
      };
    }
    if (value === '.h5p-enable-fullscreen') return { hide() { state.operations.push(['hide-fullscreen']); } };
    return { trigger(name) { state.events.push(name); } };
  }
  query.extend = (base, values) => Object.assign(base, values);
  const H5P = { jQuery: query, isFullscreen: false, getContentPath: id => '/content/' + id };
  const context = vm.createContext({ H5P, window: { addEventListener(name) { state.windows.push(name); } },
    DOMParser: class { parseFromString(value, type) { state.operations.push(['parse', value, type]); return { documentElement: { textContent: value } }; } },
    setTimeout(callback, delay) { callbacks.push(callback); state.timers.push(delay); } });
  vm.runInContext(bytes.toString(), context, { timeout: 1000 });
  H5P.IFrameEmbed.prototype.on = function (name, callback) { listeners[name] = callback; state.listenerNames.push(name); };
  const instance = new H5P.IFrameEmbed({ source, ...extra }, 'fixture');
  const wrapper = { html(value) { state.operations.push(['wrapper-html', value]); }, append() { state.operations.push(['wrapper-append']); } };
  instance.attach(wrapper);
  const attached = plain(state);
  instance.resize(); const ordinary = plain(state);
  H5P.isFullscreen = true; instance.resize(); const fullscreen = plain(state);
  H5P.isFullscreen = false; state.parentWidth = 200; instance.resize(); const minimum = plain(state);
  callbacks.forEach(callback => callback());
  return { attached, ordinary, fullscreen, minimum, final: plain(state) };
}
const cases = [];
function test(name, fn) { fn(); cases.push(name); }
const safe = ['lesson.txt', 'LESSON.TXT', 'readings/chapter-01.txt', 'media/version_1/notes.v2.txt', '.notes.txt', 'a'.repeat(496) + '.txt'];
for (const source of safe) test('safe local TXT receives only scrolling/background: ' + source.slice(0, 65), () => {
  const old = run(stock, source), next = run(candidate, source);
  assert.equal(next.attached.frame.scrolling, 'auto');
  assert.equal(next.attached.frame.css['background-color'], '#fff');
  assert.equal(next.attached.frame.src, old.attached.frame.src);
  for (const key of ['width', 'height', 'display']) assert.equal(next.attached.frame.css[key], old.attached.frame.css[key]);
  assert.deepEqual(next.attached.events, old.attached.events); assert.deepEqual(next.attached.windows, old.attached.windows);
  assert.deepEqual(next.attached.listenerNames, old.attached.listenerNames);
  for (const phase of ['ordinary', 'fullscreen', 'minimum']) {
    assert.equal(next[phase].frame.css.width, old[phase].frame.css.width);
    assert.equal(next[phase].frame.css.height, old[phase].frame.css.height);
    assert.equal(next[phase].frame.css['background-color'], '#fff');
  }
  assert.equal(next.fullscreen.frame.css.width, '100%'); assert.equal(next.fullscreen.frame.css.height, '100%');
  assert.equal(next.minimum.frame.css.width, '300px'); assert.equal(next.minimum.frame.css.height, '300px');
});
const unchanged = [
  'http://example.invalid/lesson.txt', 'https://example.invalid/lesson.txt', 'HTTPS://example.invalid/lesson.txt',
  ' http://example.invalid/lesson.txt ', 'http-notes.txt', 'HTTPnotes.txt', '//example.invalid/lesson.txt',
  'lesson.html', 'reading.pdf', 'lesson.txt?download=1', 'lesson.txt#end', '../lesson.txt', './lesson.txt',
  'readings/../lesson.txt', 'readings/./lesson.txt', 'readings//lesson.txt', '/lesson.txt', 'readings\\lesson.txt',
  '%2e%2e/lesson.txt', 'readings/%6c.txt', 'notes&amp;.txt', 'data:text/plain,lesson.txt', 'blob:lesson.txt',
  'file:lesson.txt', 'C:/lesson.txt', '课文.txt', ' lesson.txt', 'lesson.txt ', 'lesson.txt\n', 'lesson.txt\r',
  'readings/\u0000lesson.txt', 'a'.repeat(497) + '.txt', '', undefined
];
for (const source of unchanged) test('nonmatching source is stock-operation identical: ' + String(source).slice(0, 65), () => {
  const old = run(stock, source), next = run(candidate, source);
  assert.deepEqual(next, old); assert.equal(next.attached.frame.scrolling, 'no');
  assert.equal(Object.hasOwn(next.attached.frame.css, 'background-color'), false);
});
test('custom aspect ratio and min width remain unchanged for local TXT', () => {
  const extra = { width: '800px', height: '400px', minWidth: '250px' };
  const old = run(stock, 'lesson.txt', extra), next = run(candidate, 'lesson.txt', extra);
  for (const phase of ['ordinary', 'fullscreen', 'minimum']) {
    assert.equal(next[phase].frame.css.width, old[phase].frame.css.width);
    assert.equal(next[phase].frame.css.height, old[phase].frame.css.height);
  }
  assert.equal(next.ordinary.frame.css.height, '320px'); assert.equal(next.minimum.frame.css.height, '125px');
});
test('resizeSupported false retains hide timer and fixed size', () => {
  const old = run(stock, 'lesson.txt', { resizeSupported: false }), next = run(candidate, 'lesson.txt', { resizeSupported: false });
  assert.deepEqual(next.final.timers, [1]); assert.deepEqual(next.final.timers, old.final.timers);
  assert.deepEqual(next.final.listenerNames, old.final.listenerNames);
  assert.equal(next.final.frame.css.width, old.final.frame.css.width); assert.equal(next.final.frame.css.height, old.final.frame.css.height);
  assert.deepEqual(next.final.operations.at(-1), ['hide-fullscreen']);
  assert.equal(next.fullscreen.frame.css['background-color'], '#fff');
});
test('patch version, semantics, and source bytes are outside this runtime transform', () => {
  assert.ok(!candidate.toString().includes('exitFullscreen('));
  assert.ok(candidate.toString().includes("iFrameSource = encodeURI(iFrameSource);"));
  assert.ok(candidate.toString().includes("iFrameSource = H5P.getContentPath(contentId) + '/' + options.source;"));
});
console.log(JSON.stringify({ passed: cases.length, cases, stockSHA256: sha(stock), candidateSHA256: sha(candidate),
  browserExecutions: 0, qualification: 'Pure VM regression of actual runtime operations and resize branches. No painted readability, native exit, browser or workflow acceptance.' }, null, 2));
