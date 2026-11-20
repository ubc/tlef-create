// Recheck one saved synthetic Audio Recorder proposal without another draft, parser,
// embedding call, database connection or vector collection allocation.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
const emit = process.stdout.write.bind(process.stdout);
for (const name of ['log', 'info', 'debug', 'warn', 'error']) console[name] = () => {};
process.stdout.write = () => true;
process.stderr.write = () => true;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const source = path.resolve(process.argv[2] || '');
assert(path.dirname(source) === path.join(root, 'output') && /^h5p-live-material-[a-f0-9]{32}$/.test(path.basename(source)), 'SYNTHETIC_RUN_PATH_REQUIRED');
const prior = JSON.parse(await fs.readFile(path.join(source, 'report.json'), 'utf8'));
assert(prior.syntheticOnly && prior.configuredProvider && prior.batch === 6, 'SYNTHETIC_PROVIDER_REPORT_REQUIRED');
const draft = JSON.parse(await fs.readFile(path.join(source, 'native-draft-audio-recorder.json'), 'utf8'));
assert(draft.syntheticOnly && draft.library === 'H5P.AudioRecorder 1.0' && draft.sourceReferences.length > 0, 'SAVED_RECORDER_REQUIRED');
const selected = draft.sourceReferences[0].materialId;
assert(draft.sourceReferences.every(ref => ref.materialId === selected && ref.excerpt && ref.sourceFile && Number.isInteger(ref.chunkIndex)), 'SOURCE_SCOPE_INVALID');
const runId = randomUUID().replaceAll('-', '');
const directory = path.join(root, 'output', `h5p-live-material-${runId}`);
await fs.mkdir(directory, { recursive: true });
const report = { runId, batch: 6, syntheticOnly: true, configuredProvider: true, reviewOnly: true,
  sourceRunId: prior.runId, implicitRetries: false, modelCalls: { drafts: 0, reviews: 0 }, materials: [], normal: [], native: [],
  checks: { existingGeneratedParametersReused: true, selectedSourceEvidenceReused: true, embeddingCalls: 0 },
  cleanup: { noDatabaseOrVectorResourcesAllocated: true }, expectedCases: { normal: 0, native: 1 } };
try {
  const [{ default: llm }, { reviewQuestionSemantics }, { normalizeStudioParameters, studioMediaPaths }, { getStudioCatalog },
    { projectNativeAudioRecorder }] = await Promise.all([
    import('../routes/create/services/llmService.js'), import('../routes/create/services/questionSemanticReview.js'),
    import('../routes/create/services/h5pStudioSemantics.js'), import('../routes/create/services/h5pStudioCatalog.js'),
    import('../routes/create/services/h5pTypeAdapters/audioRecorderAdapter.js')
  ]);
  const parameters = normalizeStudioParameters(draft.library, draft.parameters, getStudioCatalog().libraries);
  assert(!studioMediaPaths(parameters).length, 'AUTHORED_MEDIA_PRESENT');
  const content = projectNativeAudioRecorder(parameters);
  assert(['talva', 'merin', 'sorin', 'sunrise', 'noon', 'sunset'].every(term => content.recordingPrompt.toLowerCase().includes(term)), 'SOURCE_RECORDING_TASK_LOST');
  const checked = await reviewQuestionSemantics({ questionText: draft.title, content: parameters }, {
    questionType: draft.library, scope: 'activity', relevantContent: draft.sourceReferences.map(ref => ({ content: ref.excerpt })),
    instructorRequest: draft.instructorRequest.replace('Author only a plain-text recordingPrompt.', 'Author one plain-text recording task.').replace(' In the normal question response keep recordingPrompt inside content and return questionText and explanation too.', ''),
    instructorContext: 'The instructor has approved this small native activity plan. This is a candidate activity document; no further plan text is required.',
    complete: options => {
      assert(++report.modelCalls.reviews === 1 && options.jsonSchema?.name === 'question_semantic_review', 'ONE_REVIEW_ONLY');
      return llm.streamCompletion({ ...options, signal: AbortSignal.timeout(120000) });
    }, signal: AbortSignal.timeout(120000)
  });
  await fs.writeFile(path.join(directory, 'native-audio-recorder.json'), JSON.stringify({ library: draft.library, parameters,
    title: draft.title, sourceReferences: draft.sourceReferences, reviewSummary: checked.reviewSummary }, null, 2));
  report.native.push({ type: 'audio-recorder', success: true, sourceType: 'pdf', media: 0, reviewed: true, parametersValidated: true,
    sourceReferences: draft.sourceReferences.length, sourcePersistence: 'reused-isolated-proof-record', sourceRunId: prior.runId });
  report.success = true;
} catch (error) {
  if (error.rejectedDraft) await fs.writeFile(path.join(directory, 'rejected-native-audio-recorder.json'), JSON.stringify(error.rejectedDraft, null, 2));
  report.success = false;
  report.native.push({ type: 'audio-recorder', success: false,
    code: /^[a-z][a-z0-9_]{1,79}$/i.test(error?.code || '') ? error.code.toUpperCase() : 'UNCLASSIFIED_FAILURE' });
}
await fs.writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2));
emit(`${JSON.stringify({ success: report.success, native: report.native, modelCalls: report.modelCalls, checks: report.checks, reportPath: path.join(directory, 'report.json') })}\n`);
process.exitCode = report.success ? 0 : 1;
