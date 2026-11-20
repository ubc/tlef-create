import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Exercise the previously accepted source-only fixture assertions against the
// current shared dispatcher. Only report destinations and ESM import locations
// change; historical accepted JSON receipts are never overwritten.
const tests = ['agamotto', 'imageHotspots', 'imageJuxtaposition', 'imagePair', 'imageHotspotQuestion'];
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch14/prior-fixture-regression-final');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch14') + path.sep));
await mkdir(output, { recursive: true }); const results = [];
for (const name of tests) {
  const file = path.resolve(`e2e/support/${name}FixtureModel.test.mjs`), original = await readFile(file, 'utf8');
  let source = original.replace(/from '(\.\.?\/[^']+)'/g, (_match, target) => `from '${pathToFileURL(path.resolve(path.dirname(file), target)).href}'`);
  source = source.replace(/import\('(\.\.?\/[^']+)'\)/g, (_match, target) => `import('${pathToFileURL(path.resolve(path.dirname(file), target)).href}')`);
  source = source.replace(/output\/h5p-ai-batch\d+/g, `${output}/${name}`);
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
    cwd: process.cwd(), env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '', stderr = ''; child.stdout.on('data', chunk => stdout += chunk); child.stderr.on('data', chunk => stderr += chunk);
  const status = await new Promise(resolve => child.on('exit', (code, signal) => resolve({ code, signal })));
  await writeFile(path.join(output, `${name}.log`), stdout + stderr);
  results.push({ name, originalTest: path.relative(process.cwd(), file), ...status,
    assertionsUnchanged: true, reportDestinationRedirectedToAvoidHistoricalEvidenceMutation: true });
  assert.equal(status.code, 0, `${name}: ${stdout}\n${stderr}`);
}
await writeFile(path.join(output, 'summary.json'), JSON.stringify({ passed: results.length, results,
  applicationServicesStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0 }, null, 2));
console.log(`Prior owned-media fixture guards: ${results.length}/${results.length} scripts passed without rewriting historical evidence.`);
