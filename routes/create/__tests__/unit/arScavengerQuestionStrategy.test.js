import { expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { operationModel, verdict, owner, quizId, questionId } from '../fixtures/imagePairGenerationFixture.js';
import { readStudioLibraries } from '../../services/h5pStudioCatalog.js';
import { ArScavengerOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { AR_SCAVENGER_DEFINITION, AR_SCAVENGER_READING_REVIEW_SCOPE, extractArScavengerSlots } from '../../services/arScavengerActivityContracts.js';
import { deriveArScavengerScoringPolicy } from '../../services/arScavengerScoringPolicy.js';
import { createMemoryGameGenerator } from '../../services/memoryGameGenerationService.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { arScavengerGenerationContract as contract, createArScavengerQuestionStrategy,
  normalizeArScavengerQuestionContent, normalizeArScavengerQuestionDraft,
  arScavengerRequestChangesProtectedFields } from '../../services/arScavengerQuestionStrategy.js';

const clone = value => structuredClone(value), hash = value => createHash('sha256').update(value).digest('hex');
const libraries = readStudioLibraries();

// The receipt transport and immutable-version adapter are isolated doubles.
// Source admission, all real fixture bytes, protected merges, generic durable
// generator and independent semantic-review validation are production code.
async function fixture() {
  const source = arScavengerOwnedFixture();
  const admitted = await policy.admitOwnedTemplate({ document: source.source, libraries,
    readAsset: async name => source.files.get(name) });
  let index = 0;
  const template = { ...admitted, id: 'a'.repeat(24), title: source.source.metadata.title,
    library: source.source.library, digest: hash(JSON.stringify(source.source)),
    slots: extractArScavengerSlots(admitted.parameters, { idFactory: () => 'trusted-slot-' + index++ }) };
  const receipts = operationModel(), versions = new Map();
  const evidence = [{ content: 'SOURCEONLY_AR: Safety inspections identify hazards before work. Reporting hazards protects workers.',
    metadata: { materialId: '7'.repeat(24), materialName: 'Safety.pdf', sourceFile: 'Safety.pdf', chunkIndex: 0,
      pageNumber: 2, pageStart: 2, pageEnd: 2, section: 'Safety', sectionId: 'safety', relevanceScore: 0.95 } }];
  const draft = { questionText: 'Read the teacher marker activities using the course safety relationships.',
    explanation: 'The source explains why reporting hazards protects workers.', correctAnswer: null,
    content: { textPatches: template.slots.map((slot, i) => ({ slotId: slot.id,
      text: `Reading ${i + 1}: safety inspections identify hazards.\nReporting hazards protects workers. 中文 🌱` })) } };
  const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'offline-test', model: 'offline' })),
    streamCompletion: jest.fn(async (input, onChunk) => {
      const content = JSON.stringify(input.jsonSchema?.name === 'question_semantic_review' ? verdict : draft);
      onChunk?.(content); return { content, model: 'offline', usage: { promptTokens: 100, completionTokens: 30, totalTokens: 130 } };
    }) };
  const resolveTemplate = jest.fn(async (id, scope) => {
    if (id !== template.id || scope.owner !== owner || scope.quizId !== quizId)
      throw Object.assign(new Error('Owned AR template unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    return template;
  });
  const createActivity = jest.fn(async ({ templateVersionId, patches }) => {
    expect(templateVersionId).toBe(template.id);
    const parameters = policy.mergeExactPatches(template.parameters, template.slots, patches);
    const checked = await policy.admitOwnedTemplate({ document: { library: template.library,
      metadata: template.metadata, parameters }, libraries, readAsset: async name => source.files.get(name) });
    const version = { ...checked, id: 'b'.repeat(24), library: template.library };
    versions.set(version.id, version); return version;
  });
  const resolveActivity = jest.fn(async id => versions.get(id));
  const review = jest.fn(({ draft: question, ...context }) => reviewQuestionSemantics(question, context));
  const generator = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity,
    createActivity, review, contract, pending: new Map() });
  const config = { userId: owner, quizId, questionId, questionType: 'ar-scavenger',
    nativeTemplateVersionId: template.id, requestId: 'stable-ar-reading-request-123456',
    learningObjective: 'Explain how reporting hazards protects workers.', difficulty: 'moderate', relevantContent: evidence,
    customPrompt: 'Revise only the existing reading text. Preserve the teacher markers, patterns, model, child questions, answers and settings.',
    previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_AR_TASK', explanation: 'Prior course safety discussion.' }] };
  return { source, template, receipts, evidence, draft, llm, review, resolveTemplate, resolveActivity, createActivity, versions, config,
    run: (changes = {}, options = {}) => generator({ questionConfig: { ...config, ...changes }, llmService: llm, ...options }) };
}

test('accepted reading lane retains source-native scoring and standalone/Mixed eligibility', () => {
  expect(AR_SCAVENGER_DEFINITION).toMatchObject({ accepted: true, requiresNativeTemplate: true,
    scoringMode: 'source-native', containers: ['standalone', 'mixed-activity'] });
  expect(AR_SCAVENGER_DEFINITION.graded).toBeUndefined(); expect(policy.registered).toBe(true);
  expect(createArScavengerQuestionStrategy().id).toBe(contract.strategyVersion);
});

test.each([false, true])('generic durable generation revises every reading and preserves native scoring/assets; streaming=%s', async streaming => {
  const f = await fixture(), chunks = [], before = clone(f.source.source);
  const result = await f.run({}, { streaming, onStreamChunk: value => chunks.push(value) });
  expect(result.questionData).toMatchObject({ type: 'ar-scavenger', correctAnswer: null,
    content: { nativeActivityVersionId: 'b'.repeat(24) }, generationMetadata: { reviewSummary: { kind: 'semantic' } } });
  expect(Object.keys(result.questionData.content)).toEqual(['nativeActivityVersionId']);
  const version = f.versions.get(result.questionData.content.nativeActivityVersionId);
  expect(version.metadata).toEqual(before.metadata);
  expect(policy.stripProtected(version.parameters)).toEqual(policy.stripProtected(before.parameters));
  expect(policy.extractSlots(version.parameters).map(slot => slot.text)).toEqual(f.draft.content.textPatches.map(patch => patch.text));
  expect(deriveArScavengerScoringPolicy({ library: version.library, parameters: version.parameters }))
    .toEqual(deriveArScavengerScoringPolicy(before));
  for (const [name, bytes] of f.source.files) expect(version.files.get(name)).toEqual(bytes);
  expect(f.source.source).toEqual(before);
  expect(await f.run()).toEqual(result);
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  expect(f.resolveActivity).toHaveBeenCalledTimes(1); if (streaming) expect(chunks).toHaveLength(1);
});

test('both draft and reviewer receive current evidence, full original teacher keys, title, objective and history without file paths', async () => {
  const f = await fixture(); await f.run();
  const draft = f.llm.streamCompletion.mock.calls[0][0], review = f.llm.streamCompletion.mock.calls[1][0];
  expect(draft.jsonSchema.name).toBe('ar_scavenger_reading_text');
  expect(draft.jsonSchema.schema.required).toContain('correctAnswer');
  expect(draft.jsonSchema.schema.properties.correctAnswer).toEqual({ type: 'null' });
  expect(draft.prompt).toContain('SOURCEONLY_AR'); expect(draft.prompt).toContain('PRIOR_AR_TASK');
  expect(draft.prompt).toContain(f.config.learningObjective); expect(draft.prompt).toContain(f.template.metadata.title);
  for (const slot of f.template.slots) expect(draft.prompt).toContain(slot.id);
  for (const prompt of [draft.prompt, review.prompt]) {
    expect(prompt).toContain('Reporting hazards.'); expect(prompt).toContain('Ignoring hazards.');
    expect(prompt).toContain('Teacher feedback'); expect(prompt).toContain('source-derived');
    expect(prompt).not.toContain('patterns/placeholder-0.txt'); expect(prompt).not.toContain('models/triangle.glb');
    expect(prompt).not.toContain('base64');
    expect(prompt).toContain(AR_SCAVENGER_READING_REVIEW_SCOPE);
    expect(prompt).toContain('correctAnswer:null is required and does not make AR ungraded');
    expect(prompt).toContain('Do not demand a new root answer, learner response field or rubric');
  }
  expect(draft.prompt).toContain('No later activity or generation call fills missing reading details');
  expect(f.review.mock.calls[0][0].relevantContent).toEqual(f.evidence);
});

test('v2 policy cannot reuse a completed v1 operation or buy a replacement at the same request ID', async () => {
  const f = await fixture();
  expect(contract.strategyVersion).toBe('ar-scavenger-owned-reading-v2');
  const old = createMemoryGameGenerator({ Model: f.receipts.Model, resolveTemplate: f.resolveTemplate,
    resolveActivity: f.resolveActivity, createActivity: f.createActivity, review: f.review,
    contract: { ...contract, strategyVersion: 'ar-scavenger-owned-reading-v1' }, pending: new Map() });
  await old({ questionConfig: f.config, llmService: f.llm });
  const before = clone(f.receipts.rows);
  await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
  expect(f.receipts.rows).toEqual(before); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  expect(f.createActivity).toHaveBeenCalledTimes(1);
});

test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'])(
  'false%s verdict remains a durable rejection without an activity or paid replay', async field => {
    const f = await fixture();
    f.llm.streamCompletion.mockImplementation(async input => ({ model: 'offline', content: JSON.stringify(
      input.jsonSchema?.name === 'question_semantic_review' ? { ...verdict, [field]: false, issues: ['Synthetic rejection.'] } : f.draft) }));
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    expect(f.createActivity).not.toHaveBeenCalled();
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });

test.each(['Replace the marker pattern.', 'Add another marker.', 'Change the child answers.', 'Move the model.',
  'Disable retry.', 'Describe the image.', '生成模型', '修改评分'])(
  'protected request is refused before a receipt or model call: %s', async customPrompt => {
    const f = await fixture();
    await expect(f.run({ customPrompt, instructorPrompt: customPrompt })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST' });
    expect(f.receipts.rows).toHaveLength(0); expect(f.llm.streamCompletion).not.toHaveBeenCalled();
  });

test.each(['Revise marker reading text.', 'Do not change the child questions.', 'Never replace the model.',
  '不要修改评分', '重写标记阅读文字，保留模型。'])(
  'text-only instruction and explicit protected-field prohibition remain allowed: %s', instructions => {
    expect(arScavengerRequestChangesProtectedFields(instructions)).toBe(false);
  });

test('oversized assembled reviewer context or evidence fails before any receipt/model call without truncating source', async () => {
  for (const changes of [{ courseContext: 'x'.repeat(16000) }, { relevantContent: [{ content: 'x'.repeat(16001) }] }]) {
    const f = await fixture(), before = clone(f.template.parameters);
    await expect(f.run(changes)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' });
    expect(f.receipts.rows).toHaveLength(0); expect(f.llm.streamCompletion).not.toHaveBeenCalled();
    expect(f.template.parameters).toEqual(before);
  }
});

test('forged inventory, paths, keys or native parameters never become an authored activity', async () => {
  const f = await fixture();
  expect(() => contract.schema({ ...f.template, slots: f.template.slots.slice(1) })).toThrow();
  const cases = [
    { ...f.draft, correctAnswer: 'invented' },
    { ...f.draft, rubric: 'Invented new learner assessment' },
    { ...f.draft, content: { ...f.draft.content, parameters: f.template.parameters } },
    { ...f.draft, content: { textPatches: f.draft.content.textPatches.map((p, i) => i ? p : { ...p, slotId: 'foreign' }) } },
    { ...f.draft, content: { textPatches: f.draft.content.textPatches.map((p, i) => i ? p : { ...p, path: ['markers'] }) } }
  ];
  for (const draft of cases) expect(() => normalizeArScavengerQuestionDraft(JSON.stringify(draft), f.template)).toThrow();
});

test('stored reference allows only harmless existing defaults; raw writes cannot smuggle native content', () => {
  const reference = { nativeActivityVersionId: 'a'.repeat(24) };
  expect(normalizeArScavengerQuestionContent({ ...reference, cards: [], selectionMode: 'single' }, { strict: false })).toEqual(reference);
  for (const value of [{ ...reference, cards: [] }, { ...reference, parameters: {} }, { ...reference, narrationText: 'forged' }])
    expect(() => normalizeArScavengerQuestionContent(value)).toThrow();
  expect(() => normalizeArScavengerQuestionContent({ ...reference, cards: ['not empty'] }, { strict: false })).toThrow();
});

test('changed evidence conflicts with completed replay and uncertain draft outcomes never repurchase', async () => {
  const f = await fixture(); await f.run();
  await expect(f.run({ relevantContent: [{ content: 'Changed source.' }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
  expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  const unknown = await fixture(); unknown.llm.streamCompletion.mockRejectedValue(new Error('Synthetic interrupted transport.'));
  await expect(unknown.run()).rejects.toThrow('Synthetic interrupted');
  await expect(unknown.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN' });
  expect(unknown.llm.streamCompletion).toHaveBeenCalledTimes(1); expect(unknown.createActivity).not.toHaveBeenCalled();
});

test('aborted or foreign owned scope never dispatches a model request', async () => {
  const f = await fixture(), controller = new AbortController(); controller.abort();
  await expect(f.run({ signal: controller.signal })).rejects.toBeDefined();
  await expect(f.run({ userId: '9'.repeat(24) })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
  expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0);
});

test('generated reading survives real offline SDK import/Save/reopen/export/reimport with exact protected assets', async () => {
  const f = await fixture(), result = await f.run(), version = f.versions.get(result.questionData.content.nativeActivityVersionId);
  const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-reading-sdk-unit-'));
  const actor = { id: 'synthetic-ar-reading-owner', name: 'Synthetic teacher', type: 'local' };
  try {
    const storage = new H5P.fsImplementations.FileContentStorage(path.join(temp, 'content'));
    const config = new H5P.H5PConfig(); config.sendUsageStatistics = false;
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
      new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../../h5p-libs/', import.meta.url))), storage,
      new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(temp, 'temp')), undefined, undefined,
      { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
    const metadata = { ...clone(version.metadata), mainLibrary: 'H5P.ARScavenger', language: 'en', embedTypes: ['iframe'],
      preloadedDependencies: [{ machineName: 'H5P.ARScavenger', majorVersion: 1, minorVersion: 4 },
        { machineName: 'H5P.AdvancedText', majorVersion: 1, minorVersion: 1 }, { machineName: 'H5P.SingleChoiceSet', majorVersion: 1, minorVersion: 11 }] };
    const zip = new AdmZip(); zip.addFile('h5p.json', Buffer.from(JSON.stringify(metadata)));
    zip.addFile('content/content.json', Buffer.from(JSON.stringify(version.parameters)));
    for (const [name, bytes] of version.files) zip.addFile('content/' + name, bytes);
    const sourcePackage = path.join(temp, 'generated.h5p'); await fs.writeFile(sourcePackage, zip.toBuffer());
    const imported = await editor.packageImporter.addPackageLibrariesAndContent(sourcePackage, actor);
    const saved = await editor.saveOrUpdateContentReturnMetaData(imported.id, clone(version.parameters), metadata, version.library, actor);
    const reopened = await editor.getContent(saved.id, actor);
    expect(reopened.params.params).toEqual(version.parameters);
    for (const [key, value] of Object.entries(version.metadata)) expect(reopened.params.metadata[key]).toEqual(value);
    const chunks = [], stream = new PassThrough(); stream.on('data', chunk => chunks.push(chunk));
    const done = finished(stream); await editor.exportContent(saved.id, stream, actor); await done;
    const exported = Buffer.concat(chunks), finalZip = new AdmZip(exported);
    expect(JSON.parse(finalZip.readAsText('content/content.json'))).toEqual(version.parameters);
    for (const [name, bytes] of version.files) expect(hash(finalZip.readFile('content/' + name))).toBe(hash(bytes));
    const finalPackage = path.join(temp, 'exported.h5p'); await fs.writeFile(finalPackage, exported);
    const again = await editor.packageImporter.addPackageLibrariesAndContent(finalPackage, actor);
    expect(await storage.getParameters(again.id, actor)).toEqual(version.parameters);
    for (const [name, bytes] of version.files) {
      const source = await storage.getFileStream(again.id, name, actor), parts = [];
      for await (const chunk of source) parts.push(chunk);
      expect(Buffer.concat(parts)).toEqual(bytes);
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
}, 30000);
