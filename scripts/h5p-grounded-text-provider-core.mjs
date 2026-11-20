// Service-level provider supplement. No application, persistence or provider is
// initialized by importing this module. Completion is supplied by the caller.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { source as iframeSource, objective as iframeObjective, normalInstruction as iframeNormal,
  nativeInstruction as iframeNative } from '../e2e/support/iframeTextFixture.mjs';
import { source as arSource, objective as arObjective, normalInstruction as arNormal,
  nativeInstruction as arNative } from '../e2e/support/arScavengerFixture.mjs';
import { arScavengerOwnedFixture } from '../routes/create/__tests__/fixtures/arScavengerOwnedFixture.js';

export const digest = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value)
  ? value : JSON.stringify(value)).digest('hex');
const copy = value => JSON.parse(JSON.stringify(value));
const fail = code => { throw Object.assign(new Error(code), { code }); };
const assert = (condition, code) => { if (!condition) fail(code); };
const owner = '111111111111111111111111', sessionId = '222222222222222222222222';
const objectiveId = '333333333333333333333333';
const materialIds = ['444444444444444444444444', '555555555555555555555555', '666666666666666666666666'];
const arReadingCoverageRequest = 'Across the combined saved reading slots, explicitly teach every supplied mapping: nira measures wind direction and is inspected at sunrise; vesta records temperature and is inspected at noon; loren logs rainfall and is inspected at sunset. Preserve the inspection order sunrise, noon, sunset. Explain arlen means ready, veska means wait and noren means stop. Retain the exact plain-text literal "中文 café". Put these details in the actual reading patches, not only the activity guidance or teacher notes.';

export function getGroundedProbeInputs(type) {
  assert(['iframe-embed', 'ar-scavenger'].includes(type), 'GROUNDED_PROVIDER_TYPE');
  const source = type === 'iframe-embed' ? iframeSource : arSource;
  return copy({ type, source, objective: type === 'iframe-embed' ? iframeObjective : arObjective,
    normalInstruction: type === 'iframe-embed' ? iframeNormal : arNormal + ' ' + arReadingCoverageRequest,
    nativeInstruction: type === 'iframe-embed' ? iframeNative : arNative + ' ' + arReadingCoverageRequest,
    evidence: [source.text, ...source.pdfPages, source.docx].map((content, index) => ({ content,
      metadata: { materialId: materialIds[index === 0 ? 0 : index === 3 ? 2 : 1],
        materialName: index === 0 ? 'Cedar text' : index === 3 ? 'Cedar.docx' : 'Cedar.pdf',
        sourceFile: index === 0 ? 'Cedar.txt' : index === 3 ? 'Cedar.docx' : 'Cedar.pdf',
        chunkIndex: index === 2 ? 1 : 0, ...(index === 1 || index === 2 ? { pageNumber: index,
          pageStart: index, pageEnd: index } : {}) }, score: 1 - index / 100 })) });
}

export function assertCompleteCedarText(value, type) {
  assert(typeof value === 'string' && value.length > 0, 'GROUNDED_PROVIDER_BODY');
  const lower = value.toLowerCase();
  assert(['nira', 'vesta', 'loren', 'wind', 'temperature', 'rainfall', 'sunrise', 'noon', 'sunset',
    'arlen', 'veska', 'noren', 'ready', 'wait', 'stop'].every(word => lower.includes(word))
    && !lower.includes('decoyqa'), 'GROUNDED_PROVIDER_FACTS');
  if (type === 'iframe-embed') assert(['中文 café 🧠', '2 < 3', '<script>plain text only</script>',
    'https://example.invalid/lesson'].every(literal => value.includes(literal)), 'GROUNDED_PROVIDER_LITERAL_TEXT');
  else assert(lower.includes('inspections') && lower.includes('hazards') && value.includes('中文 café'), 'GROUNDED_PROVIDER_AR_TOPICS');
}

async function runtime() {
  const [iframe, iframeNative, ar, arNative, arDocument, inventory, arContract, review, iframeDocument, catalog] = await Promise.all([
    import('../routes/create/services/iframeTextContracts.js'),
    import('../routes/create/services/authoring/iframeTextNativeAuthoring.js'),
    import('../routes/create/services/arScavengerQuestionStrategy.js'),
    import('../routes/create/services/authoring/arScavengerNativeAuthoring.js'),
    import('../routes/create/services/arScavengerDocumentService.js'),
    import('../routes/create/services/arScavengerStoreInventory.js'),
    import('../routes/create/services/arScavengerActivityContracts.js'),
    import('../routes/create/services/questionSemanticReview.js'),
    import('../routes/create/services/iframeTextDocumentService.js'),
    import('../routes/create/services/h5pStudioCatalog.js')
  ]);
  return { iframe, iframeNative, ar, arNative, arDocument, inventory, arContract, review, iframeDocument, catalog };
}

export async function createGroundedProbeARBaseline() {
  const r = await runtime(), fixture = arScavengerOwnedFixture();
  fixture.source.parameters.titleScreen.titleScreenIntroduction = '<p>Find the teacher markers. Review Cedar field safety.</p>';
  fixture.source.parameters.markers[0].interaction.interaction.params.text = '<p>Cedar field safety. Safety inspections reduce risks. Reporting hazards protects workers. Teacher reading &amp; 中文.</p>';
  for (const index of [1, 2]) fixture.source.parameters.markers[index].interaction.interaction.params.choices = [{
    question: `<p>Safety relationship ${index}?</p>`,
    answers: ['Reporting hazards protects workers.', 'Ignoring hazards protects workers.'] }];
  fixture.source.metadata.title = 'Cedar synthetic provider AR model';
  const admitted = await r.inventory.admitArScavengerStoreInventory({ document: fixture.source,
    libraries: r.catalog.getStudioCatalog().libraries, readAsset: async filename => fixture.files.get(filename) });
  const document = r.arDocument.buildArScavengerReferenceDocument({ ...fixture.source, typedAssets: admitted.typedAssets });
  const slots = r.arDocument.stableArNativeSlots(document.parameters);
  return { fixture, document, slots, template: { ...fixture.source, slots },
    protectedSHA256: r.arDocument.arNativeDigest(r.arContract.stripArScavengerWritableFields(document.parameters)),
    assetManifest: copy(document.packaging.arScavenger.assets) };
}

// This probe supplies real production contracts and a deterministic immutable
// source guard. It never claims an application lease, DB owner or saved version.
export async function runGroundedTextContractProbe({ type, complete, write = async () => {}, signal,
  completionEvidence = 'injected-contract-test' } = {}) {
  assert(typeof complete === 'function', 'GROUNDED_PROVIDER_COMPLETION_REQUIRED');
  assert(['injected-contract-test', 'real-provider'].includes(completionEvidence), 'GROUNDED_PROVIDER_EVIDENCE_KIND');
  const inputs = getGroundedProbeInputs(type), r = await runtime(), originalInputSHA256 = digest(inputs);
  assert(inputs.evidence.map(chunk => chunk.content).join('\n\n').length <= 16000, 'GROUNDED_PROVIDER_EVIDENCE_LIMIT');
  const fresh = async () => { signal?.throwIfAborted(); assert(digest(inputs) === originalInputSHA256, 'GROUNDED_PROVIDER_SOURCE_CHANGED'); };
  const context = { sources: inputs.evidence.map(chunk => ({ ...chunk.metadata, excerpt: chunk.content })),
    objectives: [{ id: objectiveId, text: inputs.objective }] };
  const session = { _id: sessionId, owner };
  const result = { type, serviceLevelOnly: true, completionEvidence,
    fixtureModelUsed: completionEvidence !== 'real-provider', savedApplicationFlowVerified: false,
    inputSHA256: originalInputSHA256, normal: null, native: null };
  await fresh();
  if (type === 'iframe-embed') {
    const strategy = r.iframe.createIFrameTextQuestionStrategy();
    const config = { learningObjective: inputs.objective, customPrompt: inputs.normalInstruction,
      relevantContent: inputs.evidence, difficulty: 'moderate' };
    const response = await complete('normal', 'draft', { prompt: strategy.buildPrompt(config),
      temperature: 0.2, maxTokens: 4000, jsonMode: true, signal });
    const draft = r.iframe.normalizeIFrameTextDraft(response.content), exact = copy(draft);
    await write('normal-actual-draft.json', draft);
    const checked = await r.review.reviewQuestionSemantics(copy(draft), { questionType: type,
      relevantContent: inputs.evidence, instructorRequest: inputs.normalInstruction,
      instructorContext: [inputs.objective, inputs.normalInstruction].join('\n\n'), signal,
      complete: options => complete('normal', 'review', options) });
    const normalized = r.iframe.normalizeIFrameTextDraft({ questionText: checked.questionText, content: checked.content,
      correctAnswer: checked.correctAnswer, explanation: checked.explanation });
    assert(isDeepStrictEqual(normalized, exact), 'GROUNDED_PROVIDER_REVIEW_CHANGED_DRAFT');
    assertCompleteCedarText(normalized.content.readingText, type);
    const document = r.iframeDocument.buildIFrameTextDocument({ content: normalized.content });
    result.normal = { question: normalized, reviewSummary: checked.reviewSummary, document };
    await write('normal-accepted-contract.json', result.normal);
    result.native = await r.iframeNative.createIFrameTextNativeAuthoring()({ session,
      plan: { library: 'H5P.IFrameEmbed 1.0', kind: 'initial', instructions: inputs.nativeInstruction }, context,
      completeDraft: options => complete('native', 'draft', options),
      completeReview: options => complete('native', 'review', options), fresh, signal });
    assertCompleteCedarText(result.native.iframeText.questionData.content.readingText, type);
    for (const [scope, document] of [['normal', result.normal.document], ['native', result.native.document]]) {
      const materialized = r.iframeDocument.materializeIFrameTextDocument(document);
      const asset = materialized.packaging.textAssets[0];
      assert(digest(asset.bytes) === document.packaging.iframeText.sha256
        && asset.bytes.toString('utf8') === '\ufeff' + document.packaging.iframeText.readingText, 'GROUNDED_PROVIDER_TXT_BYTES_CHANGED');
      await write(`${scope}-materialized-asset.json`, { fileSHA256: document.packaging.iframeText.sha256,
        textSHA256: document.packaging.iframeText.textSHA256, literalText: document.packaging.iframeText.readingText,
        byteLength: asset.bytes.length, materializationVerified: true });
    }
  } else {
    const baseline = await createGroundedProbeARBaseline(), contract = r.ar.arScavengerGenerationContract;
    assert(!contract.changesProtected(inputs.normalInstruction), 'GROUNDED_PROVIDER_AR_PROTECTED_REQUEST');
    await write('ar-synthetic-baseline.json', { document: baseline.document, protectedSHA256: baseline.protectedSHA256,
      assetManifest: baseline.assetManifest, markerRecognitionCertified: false });
    const sourceDigest = r.arDocument.arNativeDigest(baseline.document);
    const freshAR = async () => { await fresh(); assert(r.arDocument.arNativeDigest(baseline.document) === sourceDigest,
      'GROUNDED_PROVIDER_SOURCE_CHANGED'); };
    const config = { learningObjective: inputs.objective, customPrompt: inputs.normalInstruction, relevantContent: inputs.evidence };
    const response = await complete('normal', 'draft', { prompt: contract.prompt({ template: baseline.template, questionConfig: config }),
      temperature: 0.2, maxTokens: 4000, jsonMode: true,
      jsonSchema: { name: contract.schemaName, schema: contract.schema(baseline.template) }, signal });
    const draft = contract.normalize(response.content, baseline.template), exact = copy(draft);
    await write('normal-actual-draft.json', draft);
    const checked = await r.review.reviewQuestionSemantics(copy(draft), { questionType: type, relevantContent: inputs.evidence,
      instructorRequest: inputs.normalInstruction, instructorContext: [contract.reviewContext(baseline.template),
        inputs.objective, inputs.normalInstruction, contract.definition.review].join('\n\n'), signal,
      complete: options => complete('normal', 'review', options) });
    const normalized = contract.normalize({ questionText: checked.questionText, content: checked.content,
      correctAnswer: checked.correctAnswer, explanation: checked.explanation }, baseline.template);
    assert(isDeepStrictEqual(normalized, exact), 'GROUNDED_PROVIDER_REVIEW_CHANGED_DRAFT');
    assertCompleteCedarText(normalized.content.textPatches.map(patch => patch.text).join('\n\n'), type);
    const parameters = r.arContract.mergeArScavengerExactPatches(baseline.document.parameters, baseline.slots, normalized.content.textPatches);
    result.normal = { question: normalized, reviewSummary: checked.reviewSummary,
      document: r.arDocument.buildArScavengerReferenceDocument({ parameters, metadata: baseline.document.metadata,
        typedAssets: baseline.assetManifest }) };
    await write('normal-accepted-contract.json', result.normal);
    const revisionSource = { baseVersionId: '777777777777777777777777', fingerprint: sourceDigest,
      sourceContentId: 'synthetic-ar-source', document: baseline.document };
    result.native = await r.arNative.createArScavengerNativeAuthoring()({ session, context,
      plan: { library: 'H5P.ARScavenger 1.4', kind: 'revision', instructions: inputs.nativeInstruction,
        baseVersionId: revisionSource.baseVersionId, arScavengerSourceFingerprint: sourceDigest,
        templateContentId: revisionSource.sourceContentId }, revisionSource,
      completeDraft: options => complete('native', 'draft', options),
      completeReview: options => complete('native', 'review', options), fresh: freshAR, signal });
    assertCompleteCedarText(result.native.arScavenger.questionData.content.textPatches.map(patch => patch.text).join('\n\n'), type);
    for (const [scope, document] of [['normal', result.normal.document], ['native', result.native.document]]) {
      assert(r.arDocument.arNativeDigest(r.arContract.stripArScavengerWritableFields(document.parameters)) === baseline.protectedSHA256
        && isDeepStrictEqual(document.metadata, baseline.document.metadata)
        && isDeepStrictEqual(document.packaging.arScavenger.assets, baseline.assetManifest), 'GROUNDED_PROVIDER_AR_PROTECTED_CHANGED');
      const materialized = await r.arDocument.materializeArScavengerDocument(document, { readAsset: async filename => baseline.fixture.files.get(filename) });
      assert(materialized.packaging.arAssets.every(asset => digest(asset.bytes) === asset.sha256), 'GROUNDED_PROVIDER_AR_BYTES_CHANGED');
      await write(`${scope}-materialized-assets.json`, { protectedSHA256: baseline.protectedSHA256,
        assetManifest: baseline.assetManifest, allOriginalBytesVerified: true });
    }
  }
  await fresh(); await write('native-accepted-contract.json', result.native);
  return result;
}
