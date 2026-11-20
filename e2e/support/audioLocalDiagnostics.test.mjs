// Audio-only QA copy; original IFrame/AR sources are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { audioLocalWorkflowRoot, createBoundedDiagnosticCapture, firstPlaywrightFailure, safeStartupFailure,
  safeBrowserRequestFailure } from './audioLocalDiagnostics.mjs';

test('both actual webServer entries explicitly resolve root-relative commands from the repository root', async () => {
  const configURL = new URL('../audioLocal.playwright.config.ts', import.meta.url), root = audioLocalWorkflowRoot(configURL);
  const source = await fs.readFile(configURL, 'utf8'), ast = ts.createSourceFile('config.ts', source, ts.ScriptTarget.Latest, true);
  const entries = [];
  function walk(node) { if (ts.isPropertyAssignment(node) && node.name.getText(ast) === 'webServer') entries.push(...node.initializer.elements);
    ts.forEachChild(node, walk); }
  walk(ast); assert.equal(entries.length, 2); assert.match(source, /const root = audioLocalWorkflowRoot\(import\.meta\.url\)/u);
  for (const entry of entries) {
    const properties = Object.fromEntries(entry.properties.filter(ts.isPropertyAssignment).map(property => [property.name.getText(ast), property.initializer]));
    assert.equal(properties.cwd?.getText(ast), 'root');
    const command = properties.command.text;
    assert.equal(typeof command, 'string');
    for (const relative of [...command.matchAll(/(?:node\s+|--config\s+)([^\s;&]+)/gu)].map(match => match[1])) await fs.access(path.join(root, relative));
  }
  await assert.rejects(fs.access(path.join(root, 'e2e/e2e/support/startAudioLocalBackend.mjs')), { code: 'ENOENT' });
});
test('actual frontend builds the sameorigin API URL through the real preview proxy, and browser readiness precedes material entry', async () => {
  const config = await fs.readFile(new URL('../audioLocal.playwright.config.ts', import.meta.url), 'utf8');
  assert.equal([...config.matchAll(/VITE_API_URL=http:\/\/localhost:8152/gu)].length, 2);
  assert.doesNotMatch(config, /VITE_API_URL=http:\/\/localhost:8151/u);
  const vite = await fs.readFile(new URL('./audioLocal.vite.config.mts', import.meta.url), 'utf8');
  assert.match(vite, /'\/api'/u); assert.match(vite, /target: 'http:\/\/localhost:8151'/u);
  const spec = await fs.readFile(new URL('../audio-local-ai-rag.spec.ts', import.meta.url), 'utf8');
  const gate = spec.indexOf("test.step('Actual browser authentication and course readiness'");
  assert(gate > 0); assert(gate < spec.indexOf("name: 'Add Text', exact: true }).click()"));
  assert.match(spec, /response\.url\(\) === 'http:\/\/localhost:8152\/api\/create\/auth\/me'/u);
  assert.match(spec, /authenticated: true, user: \{ cwlId: 'audio-local-ui-admin' \}/u);
  assert.match(spec, /timeout: 20000/u); assert.match(spec, /browser-readiness\.json/u);
});
test('browser request diagnostics retain fixed destination/method/code only, never query credentials or arbitrary error text', () => {
  assert.deepEqual(safeBrowserRequestFailure({ url: 'http://localhost:8152/api/create/auth/me?token=PRIVATE', method: 'GET', errorText: 'net::ERR_FAILED' }),
    { destination: 'browser-auth', method: 'GET', code: 'net::ERR_FAILED' });
  const unsafe = safeBrowserRequestFailure({ url: 'https://PRIVATE.invalid/?cookie=PRIVATE', method: 'PRIVATE', errorText: 'PRIVATE' });
  assert.deepEqual(unsafe, { destination: 'unrecognized', method: 'unknown', code: 'BROWSER_REQUEST_FAILED' });
  assert.doesNotMatch(JSON.stringify(unsafe), /PRIVATE/u);
});
test('actual Standalone manual count is set with trusted input before autosave/mode switch and the AI panel is positively gated', async () => {
  const source = await fs.readFile(new URL('../audio-local-ai-rag.spec.ts', import.meta.url), 'utf8');
  const start = source.indexOf("test.step('Standalone count and actual AI Auto Mode readiness'");
  assert(start > 0);
  const step = source.slice(start, source.indexOf("await page.getByRole('checkbox'", source.indexOf('}, { timeout: 20000 });', start)));
  assert.match(step, /page\.locator\('\.plan-col-count input\.count-input'\)/u);
  assert.match(step, /expect\(manualCount\)\.toHaveCount\(1\)/u);
  const fill = step.indexOf("manualCount.fill('1')"), keyboard = step.indexOf("manualCount.press('Tab')"),
    mode = step.indexOf("name: 'AI Auto Mode'"), config = step.indexOf("name: 'Let CREATE recommend the quiz length based on LO complexity and materials'");
  assert(fill > 0 && fill < keyboard && keyboard < mode && mode < config);
  assert.match(step, /toBeEnabled\(\{ timeout: 15000 \}\)/u);
  assert.match(step, /\}, \{ timeout: 20000 \}\)/u);
  assert(source.indexOf("}).uncheck();", start) > start + config);
});
test('backend socket admission precedes Mongo/app and stays through asynchronous cleanup before synchronous final restore/proof/exit', async () => {
  const source = await fs.readFile(new URL('./startAudioLocalBackend.mjs', import.meta.url), 'utf8');
  const fixture = source.indexOf('fixture = await startAudioLocalFixtureServer(run)'),
    socket = source.indexOf('socketBoundary = installWorkflowSocketBoundary'),
    fetchGuard = source.indexOf('boundary = installAudioLocalLoopbackBoundary'),
    client = source.indexOf('client = new mongoose.mongo.MongoClient'), app = source.indexOf('appImportStarted = true');
  assert(fixture > 0 && fixture < socket && socket < fetchGuard && fetchGuard < client && client < app);
  assert.match(source, /profile: 'audio', fixturePort: Number\(new URL\(fixture\.origin\)\.port\)/u);
  assert.match(source, /onViolation: code => fixture\.noteViolation\(code\)/u);
  const finalClose = source.indexOf('await bounded(fixture?.close()'), restore = source.indexOf('boundary?.restore(); socketBoundary?.restore()'),
    finalWrite = source.indexOf("writeFileSync(path.join(output, 'fixture-proof.json')"), exit = source.indexOf('originalExit(requestedExit)');
  assert(finalClose > 0 && finalClose < restore && restore < finalWrite && finalWrite < exit);
  assert.doesNotMatch(source.slice(restore, exit), /\bawait\b/u);
  assert.match(source, /'fixture-proof-before-close\.json'/u);
  assert.match(source, /socketProof\.connectCallsDenied !== 0 \|\| socketProof\.lookupResultsDenied !== 0/u);
  const runner = await fs.readFile(new URL('../audioLocal.plan.mjs', import.meta.url), 'utf8');
  for (const path of ['e2e/support/workflowSocketBoundary.mjs', 'e2e/support/workflowSocketBoundary.test.mjs']) assert(runner.includes("'" + path + "'"));
  assert.match(runner, /assertAudioLocalSocketProof\(proof\.socketBoundary, lifecycle\.fixturePort\)/u);
});
test('startup diagnostics preserve module failure across chunks while omitting auth/configuration and body output', () => {
  const capture = createBoundedDiagnosticCapture();
  capture.push(Buffer.from('[AudioLocal UI isolated API] node:internal/modules/cjs/loader:1386\n[AudioLocal UI isolated API] Error: Cannot find mod'));
  capture.push(Buffer.from('ule /repo/e2e/e2e/support/startAudioLocalBackend.mjs\n[AudioLocal UI isolated API]     at internal/main.js:2\n[AudioLocal UI real frontend] Error: bounded frontend failure\nAuthorization: Bearer private\nCookie: connect.sid=private\nAPI_KEY=private\nTeacher private excerpt\n'));
  const result = capture.finish(); assert.match(result.text, /Cannot find module \/repo\/e2e\/e2e\/support/);
  assert.match(result.text, /at internal\/main.js:2/); assert.doesNotMatch(result.text, /private|Teacher/);
  assert.match(result.text, /node:internal\/modules\/cjs\/loader:1386/); assert.match(result.text, /bounded frontend failure/);
  assert(result.omittedLines >= 1); assert.equal(result.redactedInfrastructureOnly, true);
});
test('oversized and unterminated child output has a fixed memory/output bound', () => {
  const capture = createBoundedDiagnosticCapture({ maximumBytes: 128, maximumLineCharacters: 32 });
  capture.push('x'.repeat(100000) + '\n' + 'Error: bounded\n'.repeat(100));
  const result = capture.finish(); assert(result.bytes <= 128); assert(Buffer.byteLength(result.text) <= 128); assert.equal(result.truncated, true);
});
test('the actual startup error takes precedence over absent fixture/process cleanup evidence', () => {
  assert.deepEqual(firstPlaywrightFailure({ errors: [{ message: 'Error: Process from config.webServer was not able to start. Exit code: 1' }], suites: [] }),
    { code: 'AUDIO_LOCAL_UI_WEB_SERVER_STARTUP', message: 'Error: Process from config.webServer was not able to start. Exit code: 1' });
  assert.equal(firstPlaywrightFailure({ errors: [], suites: [{ specs: [{ title: 'actual UI', tests: [{ results: [{ status: 'failed', error: { message: 'Error: expect(locator).toBeVisible()\nExpected private body' } }] }] }] }] }).code,
    'AUDIO_LOCAL_UI_TEST_FAILED');
  assert.equal(firstPlaywrightFailure({ errors: [], suites: [] }), null);
});
test('startup stage and public status survive while arbitrary dependency message/code/cause stays private', () => {
  const privateMarker = 'PRIVATE_STARTUP_DEPENDENCY_BODY';
  assert.deepEqual(safeStartupFailure({ stage: 'baseline_qdrant_first', httpStatus: 401,
    error: Object.assign(new Error(privateMarker), { code: 'AUDIO_LOCAL_UI_BASELINE_VECTOR', cause: privateMarker }) }),
    { stage: 'baseline_qdrant_first', code: 'AUDIO_LOCAL_UI_BASELINE_VECTOR', httpStatus: 401 });
  const receipt = safeStartupFailure({ stage: 'mongo_connect', error: Object.assign(new Error(privateMarker), { code: privateMarker, name: privateMarker }) });
  assert.doesNotMatch(JSON.stringify(receipt), /PRIVATE/);
  assert.deepEqual(safeStartupFailure({ stage: 'mongo_connect', error: { name: 'MongoServerError', code: 13, message: privateMarker } }),
    { stage: 'mongo_connect', code: 'AUDIO_LOCAL_UI_STARTUP_UNAVAILABLE', mongoCode: 13 });
});
