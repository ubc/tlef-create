import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const bundle = fs.readFileSync(new URL('../../h5p-libs/H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js', import.meta.url), 'utf8');
const calls = [...bundle.matchAll(/s\.setImage\(t\.params\.file\.path,(\{disableImageZooming:e\.media\.disableImageZooming[^}]+\})\)/g)];
assert.equal(calls.length, 1);
const sources = ['Plain header', 'A &amp; B', 'literal &amp;amp; and &amp;amp;amp;',
  '&quot;quoted&quot; and &#039;apostrophe&#039;', '中文 &amp; café e\u0301',
  'Math 2 &lt; 3 &amp; 4 &gt; 1', '&lt;em&gt;literal tags&lt;/em&gt;',
  '&amp;lt;img src=x onerror=alert(1)&amp;gt;', '&#38;amp; nested numeric',
  '&amp;#x4E2D; literal numeric reference', 'literal &amp;copy; and ©', '',
  '"Literal quotes" &amp; &#34;encoded quotes&#34;'];
const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
try {
  const context = dom.getInternalVMContext();
  const actualOptions = vm.runInContext(`(function(t,e){return (${calls[0][1]});})`, context);
  context.H5P = { EventDispatcher: function () { this.on = () => {}; }, jQuery: () => {}, JoubelUI: {} };
  vm.runInContext(fs.readFileSync(new URL('../../h5p-libs/H5P.Question-1.5/scripts/question.js', import.meta.url), 'utf8'), context);
  const question = new context.H5P.Question('header-regression');
  const originalMassage = question.massageAttributeOutput;
  const instanceFormatters = [...bundle.matchAll(/s\.massageAttributeOutput=(function\(t\)\{return t\}),s\.setImage/g)];
  assert.equal(instanceFormatters.length, 1);
  // This identity formatter is installed only on this MMC image-header
  // instance. Its options already contain single-decoded plain attributes.
  question.massageAttributeOutput = vm.runInContext(`(${instanceFormatters[0][1]})`, context);
  for (const source of sources) {
    const params = { file: { path: 'images/teacher.png' }, alt: source, title: source,
      expandImage: source, minimizeImage: source };
    const original = structuredClone(params);
    // Execute the actual bundle's argument expression and actual Question API.
    const options = actualOptions({ params }, { media: { disableImageZooming: true } });
    const expected = new dom.window.DOMParser().parseFromString(source, 'text/html').documentElement.textContent;
    assert.equal(question.massageAttributeOutput(options.alt), expected, source);
    assert.equal(question.massageAttributeOutput(options.title), expected, source);
    assert.equal(options.disableImageZooming, true);
    assert.equal(options.expandImage, expected); assert.equal(options.minimizeImage, expected);
    assert.deepEqual(params, original);
    if (source === 'literal &amp;amp; and &amp;amp;amp;') assert.notEqual(originalMassage(source), expected);
  }
  const params = { file: { path: 'images/teacher.png' } };
  const absent = actualOptions({ params }, { media: { disableImageZooming: false } });
  assert.equal(absent.alt, undefined); assert.equal(absent.title, undefined);
  assert.equal(Object.hasOwn(params, 'alt'), false); assert.equal(Object.hasOwn(params, 'title'), false);
  const unrelated = new context.H5P.Question('unrelated-regression');
  assert.equal(unrelated.massageAttributeOutput('literal &amp;amp;'), originalMassage('literal &amp;amp;'));
  assert.notEqual(unrelated.massageAttributeOutput('literal &amp;amp;'), 'literal &amp;');
  process.stdout.write(JSON.stringify({ success: true, cases: sources.length + 1, actualQuestionApi: true,
    actualBundleArgument: true, parametersUnchanged: true, unpatchedControlFailed: true, otherQuestionFormatterUnchanged: true }));
} finally { dom.window.close(); }
