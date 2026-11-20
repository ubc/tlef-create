// Offline package verification of already-reviewed synthetic live outputs.
// No model calls, credentials, database connection or application data writes.
import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { TEXT_LESSON_DEFINITIONS, normalizeTextLessonContent, deriveTextLessonAnswer } from '../routes/create/services/textLessonContracts.js';
import { buildNativeH5PDocument, createH5PPackage } from '../routes/create/services/h5pExportService.js';
import { normalizeStudioParameters, studioMediaPaths } from '../routes/create/services/h5pStudioSemantics.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { studioAuthoringStrategies } from '../routes/create/services/studioAuthoringStrategies.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../routes/create/services/questionReviewContract.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'output/h5p-ai-batch2/packages');
const assert = (value, code) => { if (!value) throw new Error(code); };
const runs = [];
for (const input of process.argv.slice(2)) {
  const resolved = path.resolve(input);
  assert(resolved.startsWith(path.join(root, 'output/h5p-live-material-')) && /^[a-f0-9]{32}$/.test(path.basename(resolved).slice('h5p-live-material-'.length)), 'SYNTHETIC_RUN_PATH_REQUIRED');
  const report = JSON.parse(await fs.readFile(path.join(resolved, 'report.json'), 'utf8'));
  assert(report.syntheticOnly && report.configuredProvider, 'SYNTHETIC_PROVIDER_REPORT_REQUIRED');
  runs.push({ directory: resolved, report });
}
assert(runs.length > 0, 'LIVE_OUTPUT_REQUIRED');
await fs.mkdir(directory, { recursive: true });
const catalog = getStudioCatalog();
const results = [];
for (const [type, definition] of Object.entries(TEXT_LESSON_DEFINITIONS)) {
  for (const scope of ['normal', 'native']) {
    const run = [...runs].reverse().find(item => item.report[scope]?.some(result => result.type === type && result.success));
    assert(run, `REVIEWED_${scope.toUpperCase()}_OUTPUT_MISSING`);
    const record = JSON.parse(await fs.readFile(path.join(run.directory, `${scope}-${type}.json`), 'utf8'));
    assert(QUESTION_REVIEW_VERDICT_FIELDS.every(field => record.reviewSummary?.checks?.[field] === true), 'REVIEW_VERDICT_MISSING');
    let question;
    if (scope === 'normal') {
      const content = normalizeTextLessonContent(type, record.content, { strict: false });
      assert(JSON.stringify(record.correctAnswer) === JSON.stringify(deriveTextLessonAnswer(type, content)), 'SAVED_KEY_CHANGED');
      question = { type, questionText: record.questionText, content, correctAnswer: record.correctAnswer, explanation: record.explanation };
    } else {
      question = { type, questionText: record.title, content: definition.sample };
    }
    const quiz = { name: question.questionText, questions: [question], settings: { targetFormat: 'standalone' } };
    const document = await buildNativeH5PDocument(quiz);
    if (scope === 'native') {
      assert(document.library === record.library, 'NATIVE_LIBRARY_CHANGED');
      document.parameters = normalizeStudioParameters(record.library, record.parameters, catalog.libraries);
      document.metadata.title = record.title;
    }
    assert(document.library === definition.library && studioMediaPaths(document.parameters).length === 0, 'WRONG_LIBRARY_OR_AUTHORED_MEDIA');
    await studioAuthoringStrategies.resolve(document.library).postValidate({ library: document.library, parameters: document.parameters,
      template: {}, trustedMedia: new Map(), libraries: catalog.libraries });
    const archivePath = path.join(directory, `${scope}-${type}.h5p`);
    await createH5PPackage(quiz, archivePath, { document });
    const archive = new AdmZip(archivePath);
    assert(JSON.stringify(JSON.parse(archive.readAsText('content/content.json'))) === JSON.stringify(document.parameters), 'ARCHIVE_PARAMETERS_CHANGED');
    assert(JSON.parse(archive.readAsText('h5p.json')).mainLibrary === definition.library.split(' ')[0], 'ARCHIVE_MAIN_LIBRARY_CHANGED');
    assert(!archive.getEntries().some(entry => /^content\/(?:images|audios|videos)\//.test(entry.entryName)), 'ARCHIVE_AUTHORED_MEDIA');
    let qrRuntimeSha256;
    if (type === 'kewar-code') {
      const runtimePath = 'H5P.KewArCode-1.2/dist/h5p-kewar-code.js';
      const bytes = archive.readFile(runtimePath);
      const installed = await fs.readFile(path.join(root, 'routes/create/h5p-libs', runtimePath));
      assert(bytes && bytes.equals(installed), 'QR_ARCHIVE_RUNTIME_CHANGED');
      assert(bytes.toString('utf8').includes('stringToBytes=a().stringToBytesFuncs["UTF-8"]'), 'QR_UTF8_RUNTIME_MISSING');
      qrRuntimeSha256 = createHash('sha256').update(bytes).digest('hex');
    }
    let declaredAssets = 0;
    for (const entry of archive.getEntries().filter(item => /^[^/]+\/library\.json$/.test(item.entryName))) {
      const metadata = JSON.parse(archive.readAsText(entry.entryName));
      const prefix = entry.entryName.slice(0, -'library.json'.length);
      for (const asset of [...(metadata.preloadedJs || []), ...(metadata.preloadedCss || [])]) {
        assert(archive.getEntry(`${prefix}${asset.path}`), 'DECLARED_RUNTIME_ASSET_MISSING');
        declaredAssets++;
      }
    }
    results.push({ type, scope, reviewedConfiguredProviderOutput: true, parametersValidated: true, media: 0, declaredAssets,
      archive: path.relative(root, archivePath), sourceRunId: run.report.runId,
      ...(qrRuntimeSha256 ? { qrRuntimeSha256, qrUtf8RuntimeIncluded: true } : {}) });
  }
}
const audit = { offline: true, additionalModelCalls: 0, success: results.length === 16, results };
await fs.writeFile(path.join(root, 'output/h5p-ai-batch2/package-audit.json'), JSON.stringify(audit, null, 2));
console.log(JSON.stringify({ success: audit.success, packages: results.length, additionalModelCalls: 0 }));
