import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import { audioDictationOwnedFixture, audioDictationBodyHTML, audioDictationPlainBody, audioDictationSha } from './audioDictationFixtures.mjs';
import { AudioDictationOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';

assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
assert.ok(process.argv[2], 'Choose a fresh report file.');
const report = path.resolve(process.argv[2]);
assert.ok(report.startsWith(path.resolve('output/h5p-ai-batch15') + path.sep));
await assert.rejects(fs.access(report), { code: 'ENOENT' });
const Enforcer = EnforcerModule.default || EnforcerModule;
const enforcer = new Enforcer({});
const semanticsPath = 'routes/create/h5p-libs/H5P.Dictation-1.3/semantics.json';
const semanticsBytes = await fs.readFile(semanticsPath);
const field = JSON.parse(semanticsBytes).find(entry => entry.name === 'taskDescription');
const fixture = await audioDictationOwnedFixture();
const before = JSON.stringify({ parameters: fixture.params, metadata: fixture.metadata });
const hashes = [...fixture.files].map(([filename, bytes]) => [filename, audioDictationSha(bytes)]);
const slots = AudioDictationOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'fixture-instruction-slot' });
const boundaryTail = '\nKeep "quotes", Alice\'s words, literal &amp; and &quot;, 2 < 3 & 4 > 2 中文.';
const cases = [
  ['quotes-apostrophe', 'The "speaker" uses Alice\'s words.'],
  ['math-ampersand', 'Compare 2 < 3 & 4 > 2.'],
  ['literal-entity-words', 'Keep literal &amp;, &quot;, &#34; and &apos; tokens.'],
  ['unicode-newline', '教师说“早上好” 👩🏽‍🏫\nWrite the same listening task.'],
  ['CRLF-and-CR', 'First line.\r\nSecond line.\rThird line.'],
  ['visible-2000-boundary', 'Preserve the same teacher listening task.'.padEnd(2000 - boundaryTail.length, '.') + boundaryTail]
];
const results = [];
for (const [name, text] of cases) {
  const expected = audioDictationBodyHTML(text);
  const merged = AudioDictationOwnedTemplatePolicy.mergeExactPatches(fixture.params, slots, [{ slotId: slots[0].id, text }]);
  assert.equal(merged.taskDescription, expected);
  const literalPlain = text.replace(/\r\n?/g, '\n');
  assert.equal(audioDictationPlainBody(expected), literalPlain);
  let stored = expected;
  for (let cycle = 1; cycle <= 2; cycle++) {
    const parent = { taskDescription: stored };
    enforcer.enforceTextSemantics(field, stored, parent, []);
    assert.equal(parent.taskDescription, expected, `${name}: actual raw Lumi cycle ${cycle} is byte-stable`);
    stored = parent.taskDescription;
  }
  assert.deepEqual(AudioDictationOwnedTemplatePolicy.stripProtected(merged), AudioDictationOwnedTemplatePolicy.stripProtected(fixture.params));
  assert.equal(JSON.stringify({ parameters: fixture.params, metadata: fixture.metadata }), before);
  assert.deepEqual([...fixture.files].map(([filename, bytes]) => [filename, audioDictationSha(bytes)]), hashes);
  results.push({ name, visibleCharacters: literalPlain.length, exactProductionMergerMatchesIndependentFixture: true,
    actualRawLumiCycles: 2, sourceParametersMetadataAndMediaUnchanged: true });
}
assert.equal(audioDictationBodyHTML('"quote" and Alice\'s & < >\nNext'), '<div>"quote" and Alice\'s &amp; &lt; &gt;<br />Next</div>');
await fs.mkdir(path.dirname(report), { recursive: true });
await fs.writeFile(report, JSON.stringify({ complete: true, cases: results.length, results,
  primarySemanticsSHA256: audioDictationSha(semanticsBytes),
  sourceFixtureTaskDescription: fixture.params.taskDescription,
  teacherProtectedTextWasNotNormalized: true, authoredAudioOrTranscriptChanges: false,
  applicationsDBQNetworkAndProviders: 0,
  qualification: 'Actual pinned HTML enforcer and production text merger; no editor UI, audio playback or application acceptance claim.' }, null, 2));
console.log(`Dictation task body: ${results.length} cases, two actual raw Lumi cycles each, source unchanged.`);
