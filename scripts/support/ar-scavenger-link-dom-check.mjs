// Local DOM regression only: no resource loader, listener, browser or network.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { arScavengerLinkSupportScript } from '../../routes/create/services/arScavengerLinkSupport.js';
const [mode, rawURLs, rawParams] = process.argv.slice(2);
assert.ok(['immediate', 'lazy', '_blank', 'named-window'].includes(mode));
const approvedURLs = JSON.parse(rawURLs), parameters = JSON.parse(rawParams), before = structuredClone(parameters);
const dom = new JSDOM('<!doctype html><div id="actions"></div>', { url: 'https://create.example.test/player', runScripts: 'outside-only' });
const observers = [];
try {
  const { window } = dom;
  const NativeObserver = window.MutationObserver;
  window.MutationObserver = class extends NativeObserver { constructor(callback) { super(callback); observers.push(this); } };
  window.eval(await fs.readFile(new URL('../../routes/create/h5p-core/js/jquery.js', import.meta.url), 'utf8'));
  window.eval(arScavengerLinkSupportScript(approvedURLs));
  window.eval(await fs.readFile(new URL('../../routes/create/h5p-libs/H5P.Link-1.3/link.js', import.meta.url), 'utf8'));
  const child = new window.H5P.Link(parameters); child.attach(window.H5P.jQuery('#actions'));
  const anchor = window.document.querySelector('a');
  let observed;
  if (mode === 'immediate') {
    anchor.addEventListener('click', event => { observed = { rel: anchor.rel, policy: anchor.getAttribute('referrerpolicy'), href: anchor.href,
      target: anchor.target, text: anchor.textContent }; event.preventDefault(); });
    anchor.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.deepEqual(observed, { rel: 'noopener noreferrer', policy: 'no-referrer', href: approvedURLs[0], target: '_blank', text: 'Teacher resource & 中文' });
    assert.deepEqual(parameters, before); assert.equal(child.getUrl(), parameters.linkWidget.url);
  } else if (mode === 'lazy') {
    await Promise.resolve(); assert.equal(anchor.rel, 'noopener noreferrer'); assert.equal(anchor.getAttribute('referrerpolicy'), 'no-referrer');
    anchor.setAttribute('rel', 'opener'); anchor.removeAttribute('referrerpolicy');
    await Promise.resolve(); assert.equal(anchor.rel, 'noopener noreferrer'); assert.equal(anchor.getAttribute('referrerpolicy'), 'no-referrer');
  } else {
    anchor.href = 'https://outside.example.test/'; anchor.target = mode;
    let called = false; anchor.addEventListener('auxclick', () => { called = true; });
    assert.equal(anchor.dispatchEvent(new window.MouseEvent('auxclick', { bubbles: true, cancelable: true })), false);
    assert.equal(called, false);
  }
  process.stdout.write(JSON.stringify({ passed: true, mode, ...(observed ? { observed } : {}) }));
} finally { observers.forEach(observer => observer.disconnect()); dom.window.close(); }
