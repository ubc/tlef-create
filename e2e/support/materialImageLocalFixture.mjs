// Synthetic local QA only. Imports never start an app, network or database.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { isDeepStrictEqual } from 'node:util';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';

const require = createRequire(import.meta.url);
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const sha = value => createHash('sha256').update(value).digest('hex');
export const requireFixture = (condition, code) => { if (!condition) throw Object.assign(new Error(code), { code }); };
export const caps = Object.freeze({ profile: 1, digest: 1, objectives: 1, requirements: 0, agent: 10,
  normalDraft: 1, normalReview: 1, nativeDraft: 1, nativeReview: 1, embedding: 64 });
export const objectiveText = 'Identify a requested region in an uploaded Lumen visual panel using its displayed arrangement.';
export const source = Object.freeze({
  text: 'Lumen visual panel lesson\nThis fictional course compares two coloured panels. The learner must inspect the actual panel pixels to identify a requested region. The source text does not state the colours or their positions.',
  pdfPages: ['Lumen left panel\nInspect the uploaded figure to identify its left region. The figure itself supplies the visual answer.'],
  docx: 'Lumen lower panel\nInspect the embedded figure to identify its lower region. The figure itself supplies the visual answer.'
});
export const normalInstruction = 'MATERIAL_IMAGE_UI_NORMAL. Create one single-answer Multiple Choice visual question from the selected uploaded PDF page. Ask which colour fills the left half of its panel. Require looking at the actual image. Use text options, exactly one answer, complete feedback and explanation. Do not create images or use a hand-authored H5P template.';
export const nativeInstruction = 'MATERIAL_IMAGE_UI_NATIVE. Create exactly one native H5P.MultiChoice 1.16 image-based question using the uploaded Lumen lower panel DOCX image. Ask which colour fills its lower half. The actual image is required to answer; use text options and exactly one correct answer with complete feedback. Use the selected Lumen materials and saved objective only. Show the material-image plan for explicit approval before generating. Do not create a new image or request a manual template.';
export const nativeTopicRequirement = Object.freeze({ value: 'Identify the colour filling the lower half of the Lumen lower panel image.',
  quote: 'Ask which colour fills its lower half.' });

function panel(vertical) {
  const { createCanvas } = require('@napi-rs/canvas');
  const canvas = createCanvas(320, 200), context = canvas.getContext('2d');
  context.fillStyle = vertical ? '#f59e0b' : '#008000'; context.fillRect(0, 0, vertical ? 320 : 160, vertical ? 100 : 200);
  context.fillStyle = vertical ? '#800080' : '#0000ff'; context.fillRect(vertical ? 0 : 160, vertical ? 100 : 0, vertical ? 320 : 160, vertical ? 100 : 200);
  return canvas.toBuffer('image/png');
}
export async function syntheticUploads() {
  const normalPanel = panel(false), nativePanel = panel(true);
  const pdf = new PDFDocument({ size: [400, 320], margin: 20,
    info: { Title: 'Synthetic Lumen left panel', CreationDate: new Date('2026-01-01T00:00:00Z'), ModDate: new Date('2026-01-01T00:00:00Z') } });
  const chunks = []; pdf.on('data', chunk => chunks.push(chunk));
  pdf.fontSize(10).text(source.pdfPages[0], 20, 20, { width: 360 }); pdf.image(normalPanel, 40, 90, { width: 320, height: 200 });
  const ended = once(pdf, 'end'); pdf.end(); await ended;
  const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const zip = new AdmZip();
  const add = (filename, value) => { zip.addFile(filename, Buffer.isBuffer(value) ? value : Buffer.from(value)); zip.getEntry(filename).header.time = new Date('2026-01-01T00:00:00Z'); };
  add('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  add('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  add('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/lower-panel.png"/></Relationships>');
  add('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body>'
    + source.docx.split('\n').map(text => `<w:p><w:r><w:t>${xml(text)}</w:t></w:r></w:p>`).join('')
    + '<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="Lumen lower panel" descr="A panel split into two coloured horizontal regions."/><a:graphic><a:graphicData><a:blip r:embed="rIdImage"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>');
  add('word/media/lower-panel.png', nativePanel);
  return [{ name: 'lumen-left-panel.pdf', mimeType: 'application/pdf', buffer: Buffer.concat(chunks) },
    { name: 'lumen-lower-panel.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: zip.toBuffer() }];
}
function option(text, isCorrect, explanation) { return { text, isCorrect, tip: 'Compare the requested region in the displayed panel.',
  chosenFeedback: isCorrect ? explanation : 'Inspect that region again before choosing.',
  notChosenFeedback: isCorrect ? 'This option matches the requested region.' : 'This option does not match that region.' }; }
export function visualDraft(lane) {
  const normal = lane === 'normal', correct = normal ? 'Green' : 'Purple';
  const explanation = normal ? 'The left half of the displayed panel is green; the right half is blue.'
    : 'The lower half of the displayed panel is purple; the upper half is orange.';
  return { questionText: normal ? 'Which colour fills the left half of the displayed panel?' : 'Which colour fills the lower half of the displayed panel?',
    options: ['Blue', correct, 'Orange'].map(text => option(text, text === correct, explanation)), correctAnswer: correct, explanation,
    alt: normal ? 'A rectangular panel divided into two coloured vertical regions.' : 'A rectangular panel divided into two coloured horizontal regions.' };
}
export function visualReviewedDraft(lane) {
  const { options, ...draft } = visualDraft(lane);
  return { ...draft, content: { options: options.map((option, index) => ({ ...option, order: index })), selectionMode: 'single' } };
}
// Compute a known fixture page without importing production services/models.
// Those modules snapshot environment configuration on first import, which must
// happen only after the isolated backend has configured its owned directories.
async function fixturePdfPixels(bytes) {
  const { createCanvas } = require('@napi-rs/canvas');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const packageRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false,
    useSystemFonts: false, disableFontFace: true, disableAutoFetch: true,
    standardFontDataUrl: `${path.join(packageRoot, 'standard_fonts')}${path.sep}`,
    cMapUrl: `${path.join(packageRoot, 'cmaps')}${path.sep}`, cMapPacked: true,
    maxImageSize: 16 * 1024 * 1024 });
  let document;
  try {
    document = await task.promise; requireFixture(document.numPages === 1, 'MATERIAL_IMAGE_FIXTURE_ONE_PAGE');
    const page = await document.getPage(1);
    try {
      const viewport = page.getViewport({ scale: 1 });
      requireFixture(viewport.width === 400 && viewport.height === 320, 'MATERIAL_IMAGE_FIXTURE_PAGE_SIZE');
      const canvas = createCanvas(400, 320);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#ffffff' }).promise;
      return { bytes: canvas.toBuffer('image/png'), width: 400, height: 320 };
    } finally { page.cleanup(); }
  } finally { if (document) await document.destroy(); else await task.destroy(); }
}
export async function loadMaterialImageLocalRun() {
  const uploads = await syntheticUploads();
  const image = await fixturePdfPixels(uploads[0].buffer);
  const native = panel(true);
  requireFixture(sha(image.bytes) !== sha(native), 'MATERIAL_IMAGE_FIXTURE_DISTINCT_IMAGES');
  return { mode: 'material-image-local-ui-fixture-v1', externalProviderRequests: 0, fixtureOnly: true,
    objective: { text: objectiveText }, uploads, pixelBytes: { normal: image.bytes, native }, samples: {
      normal: { imageSHA256: sha(image.bytes), bytes: image.bytes.length, width: image.width, height: image.height, draft: visualDraft('normal') },
      native: { imageSHA256: sha(native), bytes: native.length, width: 320, height: 200, draft: visualDraft('native') }
    } };
}

export function createMaterialImageLocalRouter(run) {
  const counts = Object.fromEntries(Object.keys(caps).map(key => [key, 0])), requests = [], violations = [];
  let firstPlanningScope;
  let firstPlanningTexts;
  const charge = (kind, input, extra = {}) => {
    requireFixture(Object.hasOwn(caps, kind) && ++counts[kind] <= caps[kind], 'MATERIAL_IMAGE_FIXTURE_DISPATCH_BUDGET');
    requests.push({ kind, inputSHA256: sha(JSON.stringify(input)), ...extra });
  };
  const sections = prompt => [...new Set(prompt.match(/\bM\d+-S\d+\b/gu) || [])];
  function completion(body) {
    requireFixture(body.model === 'gpt-4o-mini' && Array.isArray(body.messages) && body.messages.length <= 8
      && body.messages.every(message => typeof message.content === 'string'), 'MATERIAL_IMAGE_FIXTURE_TEXT_REQUEST');
    const prompt = body.messages.map(message => message.content).join('\n');
    requireFixture(prompt.length > 0 && prompt.length <= 200000, 'MATERIAL_IMAGE_FIXTURE_PROMPT_BOUND');
    let kind, payload, facts = {};
    if (prompt.startsWith('Analyze this deterministic course-material inventory')) {
      kind = 'profile'; payload = { clusters: [{ title: 'Lumen visual panels', role: 'concept', sectionIds: sections(prompt),
        keyConcepts: ['Visible regions', 'Panel arrangement'], assessableSkills: [objectiveText], assessmentSignals: [] }] };
    } else if (prompt.startsWith('Create an instructional digest from potentially noisy course material.')) {
      kind = 'digest'; payload = { materialQuality: 'structured', ignoredNoise: [], recommendedObjectiveCount: 1, instructionalTopics: [{
        topic: 'Lumen visual panels', sourceSectionIds: sections(prompt), subtopics: ['Visible region identification'],
        teachableConcepts: ['Inspect the actual diagram'], assessableSkills: [objectiveText], backgroundOnly: false }], coverageNotes: 'The panel answer requires its pixels.' };
    } else if (prompt.startsWith('You are an educational design expert helping instructors create learning objectives from course materials.')) {
      kind = 'objectives'; payload = { generationSummary: ['One objective describes the visual identification task.'], objectives: [{
        title: 'Identify panel regions', text: objectiveText, topic: 'Lumen visual panels', sourceOutlineSection: 'Lumen visual panels',
        sourceSectionIds: sections(prompt), subpoints: ['Identify the requested region in an actual panel.'], bloomLevel: 'understand', rationale: 'The attached panels support a visible-region question.' }] };
    } else if (prompt.startsWith('Assess whether an instructor brief is clear enough')) {
      requireFixture(false, 'MATERIAL_IMAGE_FIXTURE_UNEXPECTED_MODEL_REQUIREMENTS');
    } else if (prompt.includes('END OF TASK DATA. Respond with one action decision')) {
      kind = 'agent'; requireFixture(prompt.includes('MATERIAL_IMAGE_UI_NATIVE'), 'MATERIAL_IMAGE_FIXTURE_AGENT_SCOPE');
      const start = prompt.lastIndexOf('\n{"mode":'), end = prompt.indexOf('\nEND OF TASK DATA.', start), data = JSON.parse(prompt.slice(start + 1, end));
      requireFixture(data.courseScope === 'Only instructor-selected material and objective IDs' && data.selectedMaterialIds.length === 2
        && data.selectedObjectiveIds.length === 1 && data.buildAuthorized === true, 'MATERIAL_IMAGE_FIXTURE_NATIVE_SELECTED_SCOPE');
      requireFixture(Array.isArray(data.observations) && data.observations.every(item => item.result?.error !== true), 'MATERIAL_IMAGE_FIXTURE_NATIVE_TOOL_FAILED');
      const inventory = data.observations.filter(item => item.tool === 'read_material').map(item => item.result?.imageInventory || item.data?.imageInventory)
        .find(value => value?.images?.some(image => image.sha256 === run.samples.native.imageSHA256 && image.sourceKind === 'docx-embedded'));
      requireFixture(inventory?.status === 'ready' && inventory.pixelsRead === false && inventory.total === 1
        && inventory.images.length === 1 && /^mi_[a-f0-9]{32}$/u.test(inventory.images[0].imageId)
        && data.selectedMaterialIds.includes(inventory.images[0].materialId), 'MATERIAL_IMAGE_FIXTURE_NATIVE_IMAGE_INVENTORY');
      facts = { planningImageInventory: { status: inventory.status, pixelsRead: inventory.pixelsRead,
        imageId: inventory.images[0].imageId, imageSHA256: inventory.images[0].sha256, sourceKind: inventory.images[0].sourceKind },
        beforeAnyNativeVision: counts.nativeDraft === 0 && counts.nativeReview === 0 };
      requireFixture(facts.beforeAnyNativeVision, 'MATERIAL_IMAGE_FIXTURE_NATIVE_VISION_BEFORE_APPROVAL');
      const lookup = data.observations.filter(item => item.tool === 'list_activity_types').at(-1)?.result;
      if (lookup) requireFixture(Array.isArray(lookup.types) && Number.isInteger(lookup.total) && lookup.total > 0
        && (lookup.nextOffset === null || Number.isInteger(lookup.nextOffset) && lookup.nextOffset > 0), 'MATERIAL_IMAGE_FIXTURE_NATIVE_CAPABILITY_PAGE');
      const exactLookupAvailable = data.tools?.find(tool => tool.name === 'list_activity_types')?.arguments?.library;
      if (exactLookupAvailable) {
        const reads = data.observations.filter(item => item.tool === 'read_material'), scopeHash = reads[0]?.scopeHash;
        const logicalText = value => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
        requireFixture(/^[a-f0-9]{64}$/u.test(scopeHash || '') && reads.length === 2 && reads.every(row => row.scopeHash === scopeHash)
          && new Set(reads.map(row => row.result?.material?.id)).size === 2 && reads.every(row => data.selectedMaterialIds.includes(row.result?.material?.id)
            && typeof row.result?.text === 'string' && row.result.offset === 0 && row.result.nextOffset === null
            && row.result.totalCharacters === row.result.text.length)
          && ['text', 'docx'].every(type => reads.some(row => row.result?.material?.type === type
            && logicalText(row.result.text) === logicalText(source[type]))), 'MATERIAL_IMAGE_FIXTURE_NATIVE_CURRENT_SOURCE_READS');
        const sourceTexts = Object.fromEntries(reads.map(row => [row.result.material.id, row.result.text]));
        if (!firstPlanningTexts) firstPlanningTexts = sourceTexts;
        requireFixture(isDeepStrictEqual(sourceTexts, firstPlanningTexts), 'MATERIAL_IMAGE_FIXTURE_NATIVE_CURRENT_SOURCE_READS');
        firstPlanningScope ||= scopeHash;
        const checkedIndex = data.observations.findLastIndex(item => item.tool === 'check_requirements'), checked = data.observations[checkedIndex];
        const capabilityIndex = data.observations.findLastIndex(item => item.tool === 'list_activity_types'), capability = data.observations[capabilityIndex];
        facts = { ...facts, planningScopeHash: scopeHash, planningSourceMaterialIds: reads.map(row => row.result.material.id),
          planningSourceTextSHA256s: Object.fromEntries(Object.entries(sourceTexts).map(([id, text]) => [id, sha(text)])),
          planningFullSelectedText: true, planningRequirementCheckScopeHash: checked?.scopeHash || null,
          planningRequirementTopic: checked?.result?.fields?.topic || null, planningCapabilityScopeHash: capability?.scopeHash || null,
          planningRequirementCheckBeforeCapability: checkedIndex >= 0 && checkedIndex < capabilityIndex };
        if (counts.agent === 0) payload = { action: 'tool', tool: 'check_requirements', arguments: {} };
        else if (counts.agent === 1) {
          requireFixture(scopeHash === firstPlanningScope && checked?.scopeHash === scopeHash && !lookup,
            'MATERIAL_IMAGE_FIXTURE_NATIVE_INITIAL_REQUIREMENTS_CHECK');
          payload = { action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', container: 'standalone',
            library: 'H5P.MultiChoice 1.16', offset: 0, limit: 20 }, requirements: { topic: nativeTopicRequirement } };
        } else {
          requireFixture(counts.agent === 2 && scopeHash !== firstPlanningScope && checked?.scopeHash === scopeHash
            && checked.result.fields?.topic === nativeTopicRequirement.value && capability?.scopeHash === scopeHash
            && facts.planningRequirementCheckBeforeCapability, 'MATERIAL_IMAGE_FIXTURE_NATIVE_REFRESHED_SCOPE');
        }
      }
      if (!payload && lookup?.types?.some(item => item.library === 'H5P.MultiChoice 1.16' && item.mode === 'generate'
        && item.representation === 'native-h5p' && item.available === true && item.needsTemplate === false)) payload = {
        action: 'build_native_plan', library: 'H5P.MultiChoice 1.16', reply: 'Review the selected DOCX image before generation.', clarification: [] };
      else if (!payload) {
        requireFixture(!lookup || lookup.nextOffset !== null, 'MATERIAL_IMAGE_FIXTURE_NATIVE_CAPABILITY_NOT_FOUND');
        payload = { action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', container: 'standalone',
          ...(exactLookupAvailable ? { library: 'H5P.MultiChoice 1.16' } : {}), offset: lookup?.nextOffset ?? 0, limit: 20 } };
      }
    } else throw Object.assign(new Error('MATERIAL_IMAGE_FIXTURE_UNEXPECTED_TEXT_REQUEST'), { code: 'MATERIAL_IMAGE_FIXTURE_UNEXPECTED_TEXT_REQUEST' });
    charge(kind, body, facts); return payload;
  }
  function responses(body) {
    requireFixture(body.model === 'gpt-4o-mini' && body.store === false && body.stream === false && Array.isArray(body.input), 'MATERIAL_IMAGE_FIXTURE_RESPONSES_RECIPE');
    const parts = body.input.flatMap(message => message.content || []), pictures = parts.filter(part => part.type === 'input_image');
    requireFixture(pictures.length === 1 && pictures[0].detail === 'high' && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/u.test(pictures[0].image_url), 'MATERIAL_IMAGE_FIXTURE_INLINE_IMAGE_REQUIRED');
    const pixels = Buffer.from(pictures[0].image_url.split(',')[1], 'base64'), imageSHA256 = sha(pixels);
    const lane = ['normal', 'native'].find(name => imageSHA256 === run.samples[name].imageSHA256);
    requireFixture(lane && pixels.length === run.samples[lane].bytes, 'MATERIAL_IMAGE_FIXTURE_EXACT_PIXEL_SHA');
    const user = body.input.find(message => message.role === 'user'), prompt = user?.content?.find(part => part.type === 'input_text')?.text;
    requireFixture(typeof prompt === 'string' && prompt.includes(lane === 'normal' ? 'MATERIAL_IMAGE_UI_NORMAL' : 'MATERIAL_IMAGE_UI_NATIVE'), 'MATERIAL_IMAGE_FIXTURE_VISION_SCOPE');
    const task = JSON.parse(prompt.split('TASK DATA: ').at(-1));
    requireFixture(task.relevantContent?.length > 0 && task.image?.sourceReference?.materialImageSha256 === imageSHA256,
      'MATERIAL_IMAGE_FIXTURE_RAG_AND_IMAGE_REFERENCE');
    const schema = body.text?.format;
    requireFixture(schema?.type === 'json_schema' && schema.strict === true, 'MATERIAL_IMAGE_FIXTURE_STRICT_SCHEMA');
    let kind, payload;
    if (schema.name === 'material_image_single_choice') { kind = lane + 'Draft'; payload = run.samples[lane].draft; }
    else {
      requireFixture(schema.name === 'material_image_question_review' && counts[lane + 'Draft'] === 1
        && isDeepStrictEqual(task.draft, visualReviewedDraft(lane)), 'MATERIAL_IMAGE_FIXTURE_REVIEW_EXACT_DRAFT');
      const ids = schema.schema.properties.goalCoverage.items.properties.id.enum || [];
      requireFixture(JSON.stringify(ids) === JSON.stringify((task.requiredLearningGoals || []).map(goal => goal.id)), 'MATERIAL_IMAGE_FIXTURE_REVIEW_GOALS');
      kind = lane + 'Review'; payload = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
        feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true,
        imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true, issues: [], goalCoverage: ids.map(id => ({ id, isCovered: true })),
        optionFeedbackChecks: task.draft.content.options.map((_option, optionIndex) => ({ optionIndex, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true })) };
      requireFixture(schema.schema.properties.optionFeedbackChecks?.minItems === task.draft.content.options.length
        && schema.schema.properties.optionFeedbackChecks?.maxItems === task.draft.content.options.length
        && JSON.stringify(schema.schema.properties.optionFeedbackChecks?.items?.properties?.optionIndex?.enum) === JSON.stringify(task.draft.content.options.map((_option, index) => index)), 'MATERIAL_IMAGE_FIXTURE_REVIEW_OPTION_FEEDBACK_SCHEMA');
    }
    charge(kind, body, { imageSHA256, imageBytes: pixels.length, imageCount: 1, inlineOnly: true });
    return { id: 'material-image-local-' + kind, model: 'gpt-4o-mini', status: 'completed',
      output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(payload) }] }],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } };
  }
  function embedding(body) {
    requireFixture(body.model === 'text-embedding-3-small', 'MATERIAL_IMAGE_FIXTURE_EMBEDDING_MODEL');
    const values = Array.isArray(body.input) ? body.input : [body.input];
    requireFixture(values.length > 0 && values.length <= 32 && values.every(value => typeof value === 'string' && value.length > 0 && value.length <= 30000), 'MATERIAL_IMAGE_FIXTURE_EMBEDDING_INPUT');
    charge('embedding', body);
    return { object: 'list', data: values.map((value, index) => { const vector = new Array(1536).fill(0); vector[0] = 1;
      for (const word of value.toLowerCase().match(/[a-z]+/gu) || []) vector[1 + parseInt(sha(word).slice(0, 6), 16) % 1535] += 0.1;
      return { object: 'embedding', index, embedding: vector }; }), usage: { prompt_tokens: 1, total_tokens: 1 } };
  }
  return { completion, responses, embedding, counts, requests, violations, noteViolation: code => violations.push(code),
    proof: () => ({ fixtureOnly: true, fixtureMode: run.mode, realProviderAcceptance: false, externalProviderRequests: 0,
      counts: { ...counts }, requests: [...requests], violations: [...violations], samples: run.samples }) };
}

export function assertMaterialImageLocalSavedReceipts(saved, run) {
  const records = saved?.collections?.materialimagequestionreceipts;
  requireFixture(Array.isArray(records) && records.length === 2, 'MATERIAL_IMAGE_LOCAL_UI_TWO_SAVED_RECEIPTS');
  const result = [];
  for (const [lane, scopeKind] of [['normal', 'quiz'], ['native', 'authoring-session']]) {
    const receipt = records.find(record => record.scopeKind === scopeKind);
    requireFixture(receipt?.phase === 'completed' && receipt.image?.sha256 === run.samples[lane].imageSHA256
      && receipt.draftResponse?.imageSHA256s?.[0] === receipt.image.sha256 && receipt.reviewResponse?.imageSHA256s?.[0] === receipt.image.sha256
      && receipt.result?.reviewSummary?.imageSHA256 === receipt.image.sha256
      && receipt.result.reviewSummary.mediaInspection === 'vision-performed'
      && receipt.result.reviewSummary.policyVersion === 'material-image-vision-review-v2', 'MATERIAL_IMAGE_LOCAL_UI_RECEIPT_PIXEL_BINDING');
    const options = receipt.result.content.options, checks = receipt.result.reviewSummary.optionFeedbackChecks;
    requireFixture(Array.isArray(options) && Array.isArray(checks) && checks.length === options.length
      && checks.every((value, index) => value.optionIndex === index && value.chosenFeedbackIsConsistent === true
        && value.notChosenFeedbackIsConsistent === true), 'MATERIAL_IMAGE_LOCAL_UI_RECEIPT_FEEDBACK_CHECKS');
    result.push({ lane, scopeKind, receiptId: receipt._id, imageSHA256: receipt.image.sha256, completed: true });
  }
  return { completed: true, receipts: result, distinctImages: new Set(result.map(item => item.imageSHA256)).size === 2 };
}
