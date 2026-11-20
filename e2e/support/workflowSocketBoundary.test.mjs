import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { createRequire } from 'node:module';
import { installWorkflowSocketBoundary, workflowSocketTarget } from './workflowSocketBoundary.mjs';

const fixturePort = 54321;
const denied = { code: 'WORKFLOW_SOCKET_DESTINATION_DENIED', message: 'WORKFLOW_SOCKET_DESTINATION_DENIED' };
function withZeroSockets(run) {
  const original = net.Socket.prototype.connect, calls = [];
  const stopped = Object.assign(new Error('PURE_TRANSPORT_STOP'), { code: 'PURE_TRANSPORT_STOP' });
  net.Socket.prototype.connect = function (...args) { calls.push({ receiver: this, args }); throw stopped; };
  return Promise.resolve().then(() => run({ calls, stopped })).finally(() => { net.Socket.prototype.connect = original; });
}

test('actual Node normalized TCP overloads and loopback IPv6/mapped forms have exact targets', () => {
  const cases = [
    [[{ host: '127.0.0.1', port: fixturePort, path: null }], '127.0.0.1'],
    [[fixturePort, 'localhost'], 'localhost'], [['54321', '127.0.0.1'], '127.0.0.1'],
    [[{ host: '[::1]', port: '54321' }], '::1'], [[{ host: '0:0:0:0:0:0:0:1', port: fixturePort }], '::1'],
    [[{ host: '::ffff:127.0.0.1', port: fixturePort }], '127.0.0.1'],
    [[{ host: '[::ffff:7f00:1]', port: fixturePort }], '127.0.0.1']
  ];
  for (const [args, host] of cases) {
    assert.deepEqual(workflowSocketTarget(args), { host, port: fixturePort });
    assert.deepEqual(workflowSocketTarget([net._normalizeArgs(args)]), { host, port: fixturePort });
  }
});
test('Unix sockets, foreign IPs/hosts, malformed ports and inherited file handles fail closed', () => {
  for (const args of [
    ['/private/tmp/foreign.sock'], [net._normalizeArgs(['/private/tmp/foreign.sock'])],
    [{ host: '127.0.0.1', port: fixturePort, path: '' }], [{ host: '127.0.0.1', port: fixturePort, path: '/private/tmp/foreign.sock' }],
    [{ host: '127.0.0.2', port: fixturePort }], [{ host: 'example.com', port: fixturePort }],
    [{ host: '127.0.0.1.example.com', port: fixturePort }], [{ host: '::ffff:192.0.2.1', port: fixturePort }],
    [{ host: 'localhost.', port: fixturePort }], [{ host: ' localhost', port: fixturePort }],
    [{ host: '127.0.0.1', port: '54321/anything' }], [{ host: '127.0.0.1', port: true }],
    [{ host: '127.0.0.1', port: 0 }], [{ host: '127.0.0.1', port: 65536 }],
    [{ host: '127.0.0.1', port: fixturePort, fd: 7 }], [{ host: '127.0.0.1', port: fixturePort, handle: {} }], [[[]]]
  ]) assert.equal(workflowSocketTarget(args), null);
});
test('only the three fixed QA profiles and a distinct ephemeral fixture port are configurable', () => {
  for (const scope of [undefined, null, [], {}, { profile: 'other', fixturePort }, { profile: 'iframe', fixturePort: '54321' },
    { profile: 'iframe', fixturePort, allowedPorts: [443] }, { profile: { toString() { throw Error('MUST_NOT_COERCE'); } }, fixturePort },
    ...[0, 1024, 65536, 8051, 8092, 8151, 8152, 8155, 8156, 8165, 8166, 27017, 6333].map(port => ({ profile: 'ar', fixturePort: port }))]) {
    assert.throws(() => installWorkflowSocketBoundary(scope), { code: 'WORKFLOW_SOCKET_SCOPE_INVALID' });
  }
});
test('admission preserves native receiver/arguments/return exceptions and rejects other profile ports before transport', () => withZeroSockets(({ calls, stopped }) => {
  const serverListen = http.Server.prototype.listen;
  for (const profile of ['iframe', 'ar', 'audio']) {
    const boundary = installWorkflowSocketBoundary({ profile, fixturePort });
    try {
      const profiles = { iframe: [8155, 8156], ar: [8165, 8166], audio: [8151, 8152] };
      const appPorts = profiles[profile];
      const foreignPorts = Object.entries(profiles).filter(([key]) => key !== profile).flatMap(([, ports]) => ports);
      for (const port of [27017, 6333, fixturePort, ...appPorts]) {
        const socket = new net.Socket(), options = { host: '127.0.0.1', port, path: null };
        assert.throws(() => socket.connect(options), error => error === stopped);
        assert.equal(calls.at(-1).receiver, socket); assert.equal(calls.at(-1).args[0], options); socket.destroy();
      }
      const before = calls.length;
      for (const port of [8051, 8092, 6122, 11434, ...foreignPorts]) {
        const socket = new net.Socket(); assert.throws(() => socket.connect({ host: 'localhost', port }), denied); socket.destroy();
      }
      assert.equal(calls.length, before);
      assert.equal(boundary.proof().connectCallsAdmitted, 5); assert.equal(boundary.proof().connectCallsDenied, 8);
      assert.throws(() => installWorkflowSocketBoundary({ profile, fixturePort }), { code: 'WORKFLOW_SOCKET_ALREADY_INSTALLED' });
      assert.equal(http.Server.prototype.listen, serverListen);
    } finally { boundary.restore(); boundary.restore(); }
    assert.equal(boundary.proof().restored, true);
  }
}));
test('the exact native connection result is returned without creating a real socket', () => {
  const original = net.Socket.prototype.connect, result = {}, receiver = {};
  let called = false, boundary;
  try {
    net.Socket.prototype.connect = function (...args) { called = true; assert.equal(this, receiver);
      assert.equal(args[0].port, fixturePort); return result; };
    boundary = installWorkflowSocketBoundary({ profile: 'ar', fixturePort });
    assert.equal(net.Socket.prototype.connect.call(receiver, { host: '127.0.0.1', port: fixturePort }), result);
    assert.equal(called, true);
  } finally { boundary?.restore(); net.Socket.prototype.connect = original; }
});
test('localhost lookup preserves legitimate addresses and denies a custom lookup escape before connection', () => withZeroSockets(({ calls }) => {
  const violations = [], boundary = installWorkflowSocketBoundary({ profile: 'ar', fixturePort, onViolation: code => violations.push(code) });
  try {
    for (const answer of ['127.0.0.1', '::1', '::ffff:127.0.0.1', [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }],
      '192.0.2.1', 'example.com', [{ address: '127.0.0.1', family: 4 }, { address: '192.0.2.1', family: 4 }], []]) {
      const socket = new net.Socket();
      assert.throws(() => socket.connect({ host: 'localhost', port: fixturePort,
        lookup(host, options, callback) { assert.equal(host, 'localhost'); callback(null, answer, 4); } }), { code: 'PURE_TRANSPORT_STOP' });
      const options = calls.at(-1).args[0]; let received;
      options.lookup('localhost', { all: Array.isArray(answer) }, (...args) => { received = args; });
      if (typeof answer === 'string' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(answer) || Array.isArray(answer) && answer.length === 2 && answer[1].address === '::1') {
        assert.deepEqual(received, [null, answer, 4]);
      } else assert.equal(received[0].code, 'WORKFLOW_SOCKET_LOOKUP_DENIED');
      socket.destroy();
    }
    const callback = () => {}, normalized = net._normalizeArgs([{ host: 'localhost', port: fixturePort }, callback]);
    const socket = new net.Socket(); assert.throws(() => socket.connect(normalized), { code: 'PURE_TRANSPORT_STOP' });
    assert.equal(calls.at(-1).args[0].port, fixturePort); assert.equal(calls.at(-1).args[0].host, 'localhost');
    assert.equal(typeof calls.at(-1).args[0].lookup, 'function'); assert.equal(calls.at(-1).args[1], callback); socket.destroy();
    for (const host of ['[::1]', '0:0:0:0:0:0:0:1', '[::ffff:127.0.0.1]']) {
      const socket = new net.Socket(); assert.throws(() => socket.connect({ host, port: fixturePort,
        lookup() { throw Error('LITERAL_IP_MUST_NOT_RESOLVE'); } }), { code: 'PURE_TRANSPORT_STOP' });
      assert.equal(calls.at(-1).args[0].host, host.includes('ffff') ? '127.0.0.1' : '::1'); socket.destroy();
    }
    assert.equal(boundary.proof().lookupResultsDenied, 4); assert.deepEqual(violations, Array(4).fill('WORKFLOW_SOCKET_LOOKUP_DENIED'));
  } finally { boundary.restore(); }
}));
test('real HTTP, HTTPS, direct TLS and installed Axios paths cannot bypass the same socket boundary (zero actual sockets)', { timeout: 5000 }, () => withZeroSockets(async ({ calls }) => {
  const violations = [], boundary = installWorkflowSocketBoundary({ profile: 'iframe', fixturePort, onViolation: code => violations.push(code) });
  const expectRequestFailure = (transport, url, expectedCode) => new Promise((resolve, reject) => {
    let request;
    try { request = transport.get(url, { agent: false }); }
    catch (error) { try { assert.equal(error.code, expectedCode); resolve(); } catch (failure) { reject(failure); } return; }
    request.on('error', error => { try { assert.equal(error.code, expectedCode); resolve(); } catch (failure) { reject(failure); } });
  });
  try {
    for (const transport of [http, https]) {
      const scheme = transport === http ? 'http:' : 'https:';
      await expectRequestFailure(transport, scheme + '//127.0.0.1:' + fixturePort + '/owned', 'PURE_TRANSPORT_STOP');
      await expectRequestFailure(transport, scheme + '//example.com:443/not-owned', denied.code);
      await expectRequestFailure(transport, scheme + '//127.0.0.1:8051/not-owned', denied.code);
    }
    assert.throws(() => tls.connect({ host: 'example.com', port: 443 }), denied);
    assert.throws(() => tls.connect({ host: '127.0.0.1', port: fixturePort }), { code: 'PURE_TRANSPORT_STOP' });
    const require = createRequire(import.meta.url), axios = require('axios');
    await assert.rejects(axios.get('https://example.com/hub', { proxy: false, timeout: 1000 }), { code: denied.code });
    await assert.rejects(axios.get('http://127.0.0.1:' + fixturePort + '/owned', { proxy: false, timeout: 1000 }), { code: 'PURE_TRANSPORT_STOP' });
    assert.equal(calls.length, 4); assert.equal(violations.length, 6);
    assert.ok(violations.every(code => code === denied.code));
    assert.equal(JSON.stringify(boundary.proof()).includes('example.com'), false);
  } finally { boundary.restore(); }
}));
test('fixed denial survives throwing diagnostics and restores only its own exact wrapper', () => withZeroSockets(({ calls }) => {
  const before = net.Socket.prototype.connect, boundary = installWorkflowSocketBoundary({ profile: 'iframe', fixturePort,
    onViolation() { throw Error('PRIVATE_DIAGNOSTIC_MUST_NOT_ESCAPE'); } });
  const guarded = net.Socket.prototype.connect, socket = new net.Socket();
  try {
    assert.throws(() => socket.connect({ host: 'example.com', port: fixturePort }), denied); assert.equal(calls.length, 0);
    net.Socket.prototype.connect = () => {};
    assert.throws(() => boundary.restore(), { code: 'WORKFLOW_SOCKET_RESTORE_CONFLICT' });
    net.Socket.prototype.connect = guarded; boundary.restore(); assert.equal(net.Socket.prototype.connect, before);
  } finally { net.Socket.prototype.connect = guarded; boundary.restore(); socket.destroy(); }
}));
