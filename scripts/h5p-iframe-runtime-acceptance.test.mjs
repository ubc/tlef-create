import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parseIFrameRuntimeArguments, validateIFrameRuntimePlan, buildIFrameRuntimePlan, iframeRuntimeBody, readingEndReached } from './h5p-iframe-runtime-acceptance.mjs';

test('native TXT scrolling uses actual measured CSSOM even when its sandbox forbids RAF scripts', () => {
  assert.ok(readingEndReached({ top: 269, client: 1098, height: 1367 }));
  assert.ok(!readingEndReached({ top: 0, client: 1098, height: 1367 }));
  assert.ok(!readingEndReached({ top: 10, client: 1098, height: 1367 }));
  assert.ok(!readingEndReached({ top: 1, client: 1098, height: 1098 }));
});

test('default and explicit plan arguments cannot accidentally execute a browser', () => {
  assert.deepEqual(parseIFrameRuntimeArguments([]), { execute: false, planFile: null, writePlan: null });
  assert.deepEqual(parseIFrameRuntimeArguments(['--write-plan', '/tmp/owned-plan.json']), { execute: false, planFile: null, writePlan: '/tmp/owned-plan.json' });
  assert.deepEqual(parseIFrameRuntimeArguments(['--execute', '--plan', '/tmp/owned-plan.json']), { execute: true, planFile: '/tmp/owned-plan.json', writePlan: null });
});
for (const args of [ ['--execute'], ['--plan', 'x'], ['--execute', '--execute', '--plan', 'x'],
  ['--write-plan', 'x', '--execute', '--plan', 'y'], ['--unknown'], ['--write-plan'], ['--plan'] ]) {
  test('argument refusal before execution: ' + args.join(' '), () => assert.throws(() => parseIFrameRuntimeArguments(args), { code: 'IFRAME_RUNTIME_ARGUMENT' }));
}
test('default plan is import-safe and read-only with network, listeners, processes and file writes forbidden', () => {
  const preload = `import net from 'node:net';import http from 'node:http';import child from 'node:child_process';import fs from 'node:fs/promises';
  const fail=()=>{throw Error('READ_ONLY_PLAN_SIDE_EFFECT')};net.Socket.prototype.connect=fail;http.createServer=fail;child.spawn=fail;
  for(const key of ['writeFile','mkdir','mkdtemp','rm','rename','appendFile'])fs[key]=fail;
  const read=fs.readFile;fs.readFile=(file,...args)=>{if(String(file).split('/').some(x=>x==='.env'||x.startsWith('.env.')))throw Error('ENV_READ_FORBIDDEN');return read(file,...args)};`;
  const result = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload), 'scripts/h5p-iframe-runtime-acceptance.mjs'], { encoding: 'utf8', timeout: 20000, maxBuffer: 5 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr + result.stdout.slice(0, 500));
  const plan = validateIFrameRuntimePlan(JSON.parse(result.stdout));
  assert.equal(plan.resources.providerCalls, 0); assert.equal(plan.body, iframeRuntimeBody);
  assert.ok(Object.hasOwn(plan.sourceBindings, 'routes/create/services/h5pNativePreviewService.js'));
  assert.ok(Object.hasOwn(plan.sourceBindings, 'routes/create/h5p-libs/H5P.IFrameEmbed-1.0/iframe-embed.js'));
});
test('the reviewed plan refuses altered body, scope, resources, paths and provider/device permissions', async () => {
  const plan = await buildIFrameRuntimePlan();
  const changes = [p => { p.body += 'Changed'; }, p => { p.ids.owner = 'foreign'; }, p => { p.accepted = true; },
    p => { p.resources.providerCalls = 1; }, p => { p.resources.camera = true; }, p => { p.resources.microphone = true; },
    p => { p.sourceBindings['.env'] = 'a'.repeat(64); }, p => { p.sourceBindings['../outside'] = 'a'.repeat(64); },
    p => { p.sourceBindings['routes/create/anything'] = 'invalid'; }, p => { p.profiles.push('question-set'); }];
  for (const change of changes) { const altered = structuredClone(plan); change(altered); assert.throws(() => validateIFrameRuntimePlan(altered)); }
});
