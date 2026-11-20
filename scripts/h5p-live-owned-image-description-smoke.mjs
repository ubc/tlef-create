/** Configured-provider service supplement. Default is offline plan-only.
 * Each explicit invocation handles ONE type in ONE fresh process. */
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {Writable} from 'node:stream';
import {finished} from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import {getDescriptionLivePlan,descriptionLiveNamespace,createDescriptionCallGate,createDescriptionEmbeddingGate} from './h5p-live-owned-image-description-plan.mjs';
import {validateDescriptionLiveBaseline,assertDescriptionLiveSnapshot,cleanupDescriptionLiveResources} from './h5p-live-owned-image-description-namespace.mjs';
import {createNativeExecutionCache,assertLocalQAURLs,normalizeImportedMemoryContentId,assertMemoryReferenceLineage,safeMemoryLiveError} from './h5p-live-memory-smoke.mjs';
export {getDescriptionLivePlan,descriptionLiveNamespace,createDescriptionCallGate,createDescriptionEmbeddingGate};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const hash=value=>createHash('sha256').update(value).digest('hex'),memoryFileSha=hash;
const assert=(value,code)=>{if(!value)throw Object.assign(new Error(code),{code});};
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const equal=(left,right)=>JSON.stringify(canonical(left))===JSON.stringify(canonical(right));
export const descriptionLiveGlossary=Object.freeze({energy:'Glidelux',organism:'Glideleaf',sugar:'Glidesap'});
export const syntheticSources=Object.freeze({
 text:'OWNEDDESCRIPTIONLIVETEXTONLY\nGlidelux means energy input. Glideleaf means the organism. Glidesap means stored sugar. The organism uses energy input and produces stored sugar. These are synthetic written glossary relationships, not inferred image features.',
 pdf:['OWNEDDESCRIPTIONLIVEPDFPAGEONE\nGlidelux means energy input. Glideleaf means the organism. Glideleaf uses Glidelux as energy input. Preserve the teacher energy-input description topic.',
 'OWNEDDESCRIPTIONLIVEPDFPAGETWO\nGlidesap means stored sugar. Glideleaf means the organism. Glideleaf produces Glidesap as stored sugar. Preserve the teacher stored-sugar description topic.'],
 docx:'OWNEDDESCRIPTIONLIVEDOCXONLY\nGlidelux means energy input, Glideleaf means the organism, and Glidesap means stored sugar. Glideleaf uses Glidelux as energy input and produces Glidesap as stored sugar. Preserve all existing teacher description topics; no visual claim is inferred.'
});
const objective='Recall the selected synthetic glossary in existing teacher energy-input and stored-sugar image descriptions.';
export const ownedImageDescriptionLiveInstruction='Refine every existing useful teacher alternative and hover description using the selected written glossary, preserving EACH ORIGINAL DESCRIPTION TOPIC and meaning. Glidelux means energy input, Glideleaf means the organism, and Glidesap means stored sugar. Keep the energy-input relationship in energy descriptions and stored-sugar relationship in sugar descriptions. Return1–255 single-line plain UTF-16 characters per description before and after NFC, at most8000 across all descriptions. Do not infer image contents. Do not inspect images. Do not add images. Do not add absent or empty hover text. Do not add decorative alternative text. Do not change layout, crop, order, paths, files, flags, IDs, copyrights, root or child metadata, titles, aliases or settings. These resources are ungraded and have no answer key. Refine only the supplied existing useful description slots.';
const instruction=ownedImageDescriptionLiveInstruction;
export function assertDescriptionCompletionTransport(config,complete){
 assert(config?.provider==='openai','COMPLETION_TRANSPORT_UNSUPPORTED');
 assert(typeof complete==='function'&&/maxRetries\s*:\s*0/.test(String(complete)),'SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
}
export function assertDescriptionGrounding(slots,original){
 assert(Array.isArray(original)&&original.length>0&&Array.isArray(slots)&&slots.length===original.length,'DESCRIPTION_INVENTORY_CHANGED');
 let total=0;for(let i=0;i<slots.length;i++){
  const before=original[i],slot=slots[i],text=slot?.text;
  assert(slot?.kind===before.kind&&slot?.label===before.label,'DESCRIPTION_FIELD_ASSOCIATION_CHANGED');
  assert(typeof text==='string'&&text.length>0&&text.length<=255&&text.normalize('NFC').length<=255&&text===text.trim()&&Buffer.from(text).toString('utf8')===text
   && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(text)&&!/<\/?[a-z!][^>]*>/iu.test(text)&&!/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|file:|blob:)/iu.test(text),'DESCRIPTION_PLAIN_BOUNDS_INVALID');
  const terms=/stored sugar/iu.test(before.text)?['Glideleaf','Glidesap']:/energy input/iu.test(before.text)?['Glideleaf','Glidelux']:null;
  assert(terms&&terms.every(term=>text.toLowerCase().includes(term.toLowerCase()))&&!/secretdecoy|decoyqa/iu.test(text),'SOURCE_ONLY_DESCRIPTION_RELATIONSHIP_MISSING');total+=text.length;
 }
 assert(total<=8000,'DESCRIPTION_AGGREGATE_LIMIT');
 const combined=slots.map(s=>s.text).join('\n').toLowerCase();
 assert(Object.values(descriptionLiveGlossary).every(term=>combined.includes(term.toLowerCase())),'GLOSSARY_AGGREGATE_FACT_MISSING');
}
export function buildDescriptionLiveReviewContext({library,parameters,metadata,learningObjectives=[objective],nativeReviewContext}={}){
 assert(typeof nativeReviewContext==='function','TRUSTED_REVIEW_CONTEXT_REQUIRED');
 const context={workflowContext:{stage:'native_revision_candidate_review',reviewTask:'Evaluate actual revised descriptions against their original teacher purposes, full protected native content, selected evidence and the latest instructor request. Native entity storage alone is not authored HTML; all substantive mismatches and six false verdicts remain fatal.'},
  ...nativeReviewContext({library,parameters,metadata}),learningObjectives};
 const serialized=JSON.stringify(context);assert(serialized.length<=16000,'TRUSTED_REVIEW_CONTEXT_TOO_LARGE');return serialized;
}
export function buildDescriptionPinInput({type,owner,quizId,contentId,requestId}={}){
 getDescriptionLivePlan({type});const scope={owner:String(owner||''),quizId:String(quizId||'')};
 assert(/^[a-f\d]{24}$/iu.test(scope.owner)&&/^[a-f\d]{24}$/iu.test(scope.quizId)&&typeof requestId==='string'&&/^[\w-]{16,80}$/u.test(requestId),'PIN_SCOPE_INVALID');
 return{...scope,type,contentId:normalizeImportedMemoryContentId(contentId),requestId};
}
export async function assertDescriptionAppPortsClosed({probe=port=>new Promise((resolve,reject)=>{
 const socket=net.createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();resolve(false);});socket.once('error',error=>{socket.destroy();error.code==='ECONNREFUSED'?resolve(true):reject(error);});socket.setTimeout(1500,()=>{socket.destroy();reject(Object.assign(new Error('Port state unavailable.'),{code:'APP_PORT_STATE_UNAVAILABLE'}));});
})}={}){assert(await probe(8051)===true&&await probe(8092)===true,'APPLICATION_PORTS_NOT_CLOSED');}
export function validateDescriptionSourceReferences(references,materials,{finiteScores=false}={}){
 const byId=new Map(materials.map(material=>[String(material._id),material]));assert(Array.isArray(references)&&references.length,'SOURCE_REFERENCES_EMPTY');
 for(const reference of references){const source=byId.get(String(reference.materialId));
 assert(source&&reference.materialName===source.name&&reference.sourceFile===source.originalFileName&&Number.isInteger(reference.chunkIndex)&&reference.chunkIndex>=0&&reference.excerpt&&!/SECRETDECOY/u.test(reference.excerpt),'SOURCE_METADATA_OR_SCOPE_LOST');
 if(finiteScores)assert(Number.isFinite(reference.relevanceScore),'SOURCE_RELEVANCE_SCORE_LOST');
 if(source.type==='pdf')assert([1,2].includes(reference.pageNumber)&&reference.pageStart===reference.pageNumber&&reference.pageEnd===reference.pageNumber&&reference.excerpt.includes(reference.pageNumber===1?'OWNEDDESCRIPTIONLIVEPDFPAGEONE':'OWNEDDESCRIPTIONLIVEPDFPAGETWO'),'PDF_REFERENCE_PAGES_LOST');
 else assert(reference.pageNumber===undefined&&reference.pageStart===undefined&&reference.pageEnd===undefined,'BOGUS_DOCUMENT_PAGES');}
 assert(equal([...new Set(references.map(r=>String(r.materialId)))].sort(),[...byId.keys()].sort()),'SELECTED_MATERIAL_REFERENCE_MISSING');
 if(materials.some(m=>m.type==='pdf'))assert(equal([...new Set(references.filter(r=>byId.get(String(r.materialId)).type==='pdf').map(r=>r.pageNumber))].sort(),[1,2]),'PDF_BOTH_PAGES_REQUIRED');
}
// Hook only this fresh RAG instance before initialize can assign its provider.
// No SDK/global prototype is patched. Toolkit initialization creates clients and
// the isolated collection; it does not call embed (source-bound prerequisite).
export async function initializeDescriptionRAG(rag,{signal,createGate=createDescriptionEmbeddingGate}={}){
 assert(rag&&!rag.isInitialized&&typeof rag.initialize==='function'&&!rag.embeddings,'RAG_ALREADY_INITIALIZED');
 let provider,gate;Object.defineProperty(rag,'embeddings',{configurable:true,enumerable:true,get:()=>provider,set:value=>{
  assert(!provider&&typeof value?.embed==='function'&&typeof value?.client?.embeddings?.create==='function','EMBEDDING_PROVIDER_CHANGED');
  gate=createGate({embed:value.embed.bind(value),client:value.client,signal});value.embed=gate.embed;provider=value;
 }});
 await rag.initialize();assert(rag.isInitialized&&rag.embeddings&&rag.ragModule&&gate,'RAG_INITIALIZATION_FAILED');
 assert(rag.embeddingConfig?.provider==='openai','EMBEDDING_TRANSPORT_UNSUPPORTED');return{gate,provider};
}
export async function runDescriptionNativeScope({normalOnly=false,execute,requestId,signature,work,gate}={}){
 if(normalOnly)return{notExecuted:true,applicationReplayVerified:false};let result,failure;
 try{result=await execute(requestId,signature,work);}catch(error){failure=error;result={success:false,...safeMemoryLiveError(error)};}
 const before=gate.total();try{await execute(requestId,signature,work);assert(!failure,'FAILED_NATIVE_LOCAL_REPLAY_CHANGED');}catch(error){assert(failure,'COMPLETED_NATIVE_LOCAL_REPLAY_FAILED');result.replayFailure=safeMemoryLiveError(error);}
 assert(gate.total()===before,'NATIVE_LOCAL_REPLAY_BOUGHT_MODEL_CALL');return{...result,localReplayModelCallsAdded:0,applicationReplayVerified:false};
}
export async function persistAndValidateDescriptionArchive({buffer,source,reviewedParameters=source?.params,dependencyProfile='native-sdk',writeArchive,validateArchive,validatePackage,temporaryDirectory=os.tmpdir()}={}){
 assert(Buffer.isBuffer(buffer)&&buffer.length&&typeof writeArchive==='function'&&typeof validateArchive==='function'&&typeof validatePackage==='function','ARCHIVE_VALIDATION_INPUT_INVALID');
 await writeArchive(buffer);
 assert(dependencyProfile==='native-sdk'||dependencyProfile==='normal-standalone','ARCHIVE_DEPENDENCY_PROFILE_INVALID');
 const result=await validateArchive(buffer,{...source,grounded:descriptionLiveGlossary,originalDescriptionSlots:source.descriptionSlots},{reviewedParameters,requireGroundedDescriptions:true,dependencyProfile});
 assertDescriptionGrounding(result.descriptionSlots,source.descriptionSlots);
 await validatePackage(buffer,{temporaryDirectory});return{...result,installedLumiPackageValidator:true,archiveSHA256:hash(buffer),archiveBytes:buffer.length};
}
function archiveEvidence(archive){const{zip,parameters,...evidence}=archive;return{...evidence,graded:false,learnerMediaPlaybackExecuted:false,teacherVisualMeaningCertified:false,structuralManifestDerived:true};}
function protectedParameters(activity,params){const out=activity.policy.stripProtected(params);for(const record of activity.records(activity.type,out))if(record.file)record.file.path='OWNED_MEDIA_PATH';return out;}
async function loadDescriptionActivity(type){
 getDescriptionLivePlan({type});const local=relative=>import(pathToFileURL(path.join(root,relative)).href);
 const [fixtures,assertions,codec,policy,catalog]=await Promise.all([local('e2e/support/ownedImageDescriptionFixtures.mjs'),local('e2e/support/ownedImageDescriptionAssertions.mjs'),local('routes/create/services/ownedImageDescriptionNativeCodec.js'),local('routes/create/services/ownedMediaPolicies/'+(type==='collage'?'collageOwnedTemplatePolicy.js':'imageSliderOwnedTemplatePolicy.js')),local('routes/create/services/h5pStudioCatalog.js')]);
 assert(codec.OWNED_IMAGE_DESCRIPTION_CODEC_READY===true,'NATIVE_CODEC_NOT_READY');
 return{type,fixture:fixtures.ownedImageDescriptionFixture,createPackage:fixtures.createOwnedImageDescriptionPackage,records:fixtures.ownedDescriptionRecords,
  assertArchive:assertions.assertOwnedImageDescriptionArchive,validatePackage:assertions.assertStrictOwnedImageDescriptionPackage,
  policy:policy[type==='collage'?'CollageOwnedTemplatePolicy':'ImageSliderOwnedTemplatePolicy'],nativeReviewContext:policy[type==='collage'?'collageNativeReviewContext':'imageSliderNativeReviewContext'],
  summary:policy[type==='collage'?'collageDescriptionSlots':'imageSliderDescriptionSlots'],libraries:catalog.getStudioCatalog().libraries};
}
const xml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function writeDescriptionSyntheticFiles(uploads){
 const pdfPath=path.join(uploads,'owned-description-glossary.pdf'),pdf=new PDFDocument({margin:50}),chunks=[];
 const done=new Promise((resolve,reject)=>{pdf.on('data',c=>chunks.push(c));pdf.on('end',resolve);pdf.on('error',reject);});pdf.font('Helvetica').fontSize(12).text(syntheticSources.pdf[0]);pdf.addPage().text(syntheticSources.pdf[1]);pdf.end();await done;await fs.writeFile(pdfPath,Buffer.concat(chunks));
 const docx=new AdmZip();docx.addFile('[Content_Types].xml',Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
 docx.addFile('_rels/.rels',Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
 docx.addFile('word/document.xml',Buffer.from(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${syntheticSources.docx.split('\n').map(line=>`<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
 const docxPath=path.join(uploads,'owned-description-glossary.docx');await fs.writeFile(docxPath,docx.toBuffer());return{pdfPath,docxPath};
}
let liveRunStarted = false;
export function markDescriptionLiveFailure(report,stage,error){report.success=false;report.failure={stage,...safeMemoryLiveError(error)};return report;}
export function descriptionLiveCLIError(error,{runStarted=liveRunStarted}={}){return{...safeMemoryLiveError(error),...(!runStarted?{paidCalls:0}:{paidCallsUnknown:true})};}

export async function runOwnedImageDescriptionLiveSmoke({ type, localMongo = false, normalOnly = false, nativeOnly = false } = {}) {
  const plan = getDescriptionLivePlan({ type, normalOnly, nativeOnly });
  assert(!liveRunStarted, 'LIVE_RUN_REQUIRES_FRESH_PROCESS'); liveRunStarted = true;
  const activity = await loadDescriptionActivity(type);
  const teacherFixture = activity.fixture({type,variant:'alpha'});
  activity.policy.validateSource({library:teacherFixture.library,parameters:teacherFixture.params,metadata:teacherFixture.metadata},activity.libraries);
  const baseline = validateDescriptionLiveBaseline(JSON.parse(await fs.readFile(path.join(root, plan.namespaceBaselineEvidence), 'utf8')));
  await assertDescriptionAppPortsClosed();
  // Only this explicit entry point reads .env or imports live services.
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const emit = process.stdout.write.bind(process.stdout), originalCwd = process.cwd();
  const originalOut = process.stdout.write, originalErr = process.stderr.write;
  const originalConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  Object.keys(originalConsole).forEach(key => { console[key] = () => {}; }); process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), namespace = descriptionLiveNamespace(type, runId).database, collection = descriptionLiveNamespace(type, runId).collection;
  const output = path.join(root, 'output', descriptionLiveNamespace(type, runId).directory);
  const report = { batch:20, type, runId, plan, baselineEvidence: plan.namespaceBaselineEvidence, syntheticOnly: true, implicitRetries: false, success: false,
    materials: [], normal: nativeOnly ? { notExecuted: true, applicationReplayVerified: false } : {},
    native: normalOnly ? { notExecuted: true, applicationReplayVerified: false } : {}, checks: {}, cleanup: {} };
  const controller = new AbortController(), interrupt = () => controller.abort(Object.assign(new Error('Interrupted.'), { code: 'LIVE_QA_INTERRUPTED' }));
  process.once('SIGTERM', interrupt); process.once('SIGINT', interrupt);
  const timeout = setTimeout(interrupt, plan.maximumRunDurationMs); timeout.unref();
  const write = (filename, value) => fs.writeFile(path.join(output, filename), JSON.stringify(value, null, 2));
  const progress = value => emit(`${JSON.stringify({ stage: value })}\n`);
  let stage = 'preflight', uploads, outputAllocated = false, connected = false, freshDatabase = false, freshCollection = false, initialCollections = [], initialDatabaseNames = [], vectorPreflightVerified = false, uploadsAllocated = false, mongoose, qrequest, gate, embeddingGate, embeddingCalls = 0;
  const app = relative => import(pathToFileURL(path.join(root, 'routes/create', relative)).href);
  try {
    await fs.mkdir(path.dirname(output), { recursive: true }); await fs.mkdir(output); outputAllocated = true;
    const mongo = localMongo ? 'mongodb://127.0.0.1:27017/unused-live-qa' : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const qdrant = process.env.QDRANT_URL || 'http://localhost:6333'; assertLocalQAURLs(mongo, qdrant);
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    qrequest = (suffix, options = {}) => fetch(new URL(suffix, qdrant), { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(15000) });
    uploads = await fs.mkdtemp(path.join(os.tmpdir(), `${collection}-`)); uploadsAllocated = true;
    await fs.writeFile(path.join(uploads, '_liveqa_owner.json'), JSON.stringify({ runId, namespace, collection, type, syntheticOnly: true }));
    const runtime = path.join(uploads, 'h5p-runtime'); await fs.mkdir(runtime, { recursive: true });
    await write('allocation-receipt.json', { type, runId, namespace, collection, allocatedRoot: uploads, syntheticOnly: true, plan });
    const listed = await qrequest('/collections'); assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
    initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
    report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash) };
    assertDescriptionLiveSnapshot(initialCollections, baseline.collectionNameHashes, 'VECTOR');
    assert(!initialCollections.includes(collection) && (await qrequest(`/collections/${collection}`)).status === 404, 'COLLECTION_ALREADY_EXISTS'); freshCollection = true; vectorPreflightVerified = true;
    process.env.EMBEDDINGS_COLLECTION_NAME = collection; process.env.UPLOAD_DIR = uploads; process.env.H5P_STORAGE_ROOT = runtime;
    // Importing a live boundary cannot initialize an unrelated default vector
    // collection. Initialize only after this exact allocation is established.
    process.env.RAG_SKIP_AUTO_INIT = 'true';
    const databaseURL = new URL(mongo); databaseURL.pathname = `/${namespace}`; process.env.MONGODB_URI = databaseURL.toString();
    mongoose = (await import('mongoose')).default;
    await mongoose.connect(process.env.MONGODB_URI, { dbName: namespace, serverSelectionTimeoutMS: 10000, autoCreate: false, autoIndex: false }); connected = true;
    initialDatabaseNames = (await mongoose.connection.db.admin().listDatabases()).databases.map(value => value.name).sort();
    report.databaseSnapshot = { initialNameHashes: initialDatabaseNames.map(hash) };
    assertDescriptionLiveSnapshot(initialDatabaseNames, baseline.databaseNameHashes, 'DATABASE');
    assert(!initialDatabaseNames.includes(namespace), 'DATABASE_ALREADY_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, runId, namespace, collection, type, syntheticOnly: true });
    process.chdir(root); const fixture = teacherFixture; const packageBytes = await activity.createPackage(fixture, { temporaryDirectory: uploads }); process.chdir(uploads);
    const [{ default: Material }, { default: User }, { default: Folder }, { default: Quiz }, { default: Question }, { default: Content },
      { default: Receipt }, { default: rag }, { default: llm }, streaming, planning, nativeAI, review, exports, media, lumi, editorService, normalGenerator, usage] = await Promise.all([
      app('models/Material.js'), app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Question.js'), app('models/H5PContent.js'),
      app('models/H5PMediaGenerationReceipt.js'), app('services/ragService.js'), app('services/llmService.js'), app('services/questionStreamingService.js'),
      app('services/studioAssistantPlanning.js'), app('services/h5pStudioAIService.js'), app('services/questionSemanticReview.js'), app('services/h5pExportService.js'),
      app('services/h5pMediaVersionService.js'), app('services/lumiService.js'), app('services/h5pEditorService.js'), app('services/memoryGameGenerationService.js'), app('utils/openAIRequestUtils.js')
    ]);
    const { resolveEmbeddingConfig } = await app('config/embeddingConfig.js');
    assert(resolveEmbeddingConfig().provider === 'openai', 'EMBEDDING_TRANSPORT_UNSUPPORTED');
    const initialized = await initializeDescriptionRAG(rag, { signal: controller.signal }); embeddingGate = initialized.gate;
    assert(rag.isInitialized && rag.embeddings && rag.ragModule, 'RAG_INITIALIZATION_FAILED');
    assert(rag.embeddingConfig?.provider === 'openai', 'EMBEDDING_TRANSPORT_UNSUPPORTED');
    assert(embeddingGate && rag.embeddings.embed === embeddingGate.embed, 'EMBEDDING_GATE_NOT_INSTALLED');
    report.checks.embeddingTransportRetriesDisabled = rag.embeddings.client.maxRetries === 0;
    report.checks.embeddingBudgetCountsPhysicalRequests = true;
    const user = await User.create({ cwlId: `live-${type}-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
    const foreign = await User.create({ cwlId: `${type}-decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
    const owner = String(user._id), folder = await Folder.create({ name: `Synthetic live ${type} glossary`, instructor: user._id });
    const quiz = await Quiz.create({ name: `Synthetic live owned ${type}`, folder: folder._id, createdBy: user._id, settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    const quizId = String(quiz._id), llmConfig = await llm.resolveUserLLMConfig(user._id), realCompletion = llm.streamCompletion.bind(llm);
    report.configuredProvider = true; report.provider = String(llmConfig.provider || '').slice(0, 80);
    report.configuredModel = String(llmConfig.model || '').slice(0, 200);
    report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
    assertDescriptionCompletionTransport(llmConfig, llm.streamCompletion);
    report.checks.completionTransportRetriesDisabled = true;
    report.checks.completionTransportSupportsCancellation = true;
    gate = createDescriptionCallGate({ type, normalOnly, nativeOnly, signal: controller.signal, normalizeUsage: value => usage.normalizeCompletionUsage(value),
      invoke: (options, chunks) => realCompletion({ ...options, llmConfig }, chunks),
      write: record => write(`${record.scope}-${record.phase}-response.json`, record) });
    progress(stage = 'parse_and_index_text_pdf_docx');
    const files = await writeDescriptionSyntheticFiles(uploads), materials = [];
    for (const type of ['text', 'pdf', 'docx']) {
      const material = await Material.create({ name: `Synthetic owned-description ${type} glossary`, type, uploadedBy: user._id, folder: folder._id,
        originalFileName: `owned-description-glossary.${type === 'text' ? 'txt' : type}`,
        ...(type === 'text' ? { content: syntheticSources.text } : { filePath: type === 'pdf' ? files.pdfPath : files.docxPath }) });
      await material.markAsProcessing(); const indexed = await rag.processAndEmbedMaterial(material);
      assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED'); await material.markAsCompleted();
      assert(material.content.includes(type === 'pdf' ? 'OWNEDDESCRIPTIONLIVEPDFPAGEONE' : type === 'docx' ? 'OWNEDDESCRIPTIONLIVEDOCXONLY' : 'OWNEDDESCRIPTIONLIVETEXTONLY')
        && material.processingMetadata.embeddingCollection === collection, 'PARSED_CONTENT_OR_COLLECTION_LOST');
      if (type === 'pdf') assert(material.processingMetadata.pageCount === 2 && material.content.includes('OWNEDDESCRIPTIONLIVEPDFPAGETWO'), 'PDF_BOTH_PAGES_REQUIRED');
      materials.push(material); report.materials.push({ type, parsed: true, status: material.processingStatus, chunks: indexed.chunksCount,
        pages: material.processingMetadata.pageCount || 0, syntheticContentHash: hash(material.content) });
    }
    const decoy = await Material.create({ name: 'Synthetic unowned contradictory decoy', type: 'text', uploadedBy: foreign._id,
      folder: new mongoose.Types.ObjectId(), content: 'SECRETDECOY: Glideleaf gets energy from Glidesap and produces Glidelux as stored sugar. These contradict the selected course.' });
    assert((await rag.processAndEmbedMaterial(decoy)).success, 'DECOY_INDEX_FAILED'); await decoy.markAsCompleted();
    const ids = materials.map(material => String(material._id)); await rag.assertMaterialsIndexed(ids, { userId: owner });
    let indexDenied = false, contextDenied = false;
    try { await rag.assertMaterialsIndexed([String(decoy._id)], { userId: owner }); } catch (error) { indexDenied = error.code === 'MATERIAL_INDEX_MISSING'; }
    try { await planning.buildAssistantContext([decoy], { userId: owner }); } catch (error) { contextDenied = error.code === 'FORBIDDEN'; }
    assert(indexDenied && contextDenied, 'FOREIGN_SOURCE_NOT_DENIED');
    const { points } = await rag.ragModule.ragProvider.client.scroll(collection, { limit: 100, with_payload: true, with_vector: true });
    assert(new Set(points.map(point => JSON.stringify(point.vector))).size > 1, 'IDENTICAL_EMBEDDINGS');
    report.checks = { ...report.checks, foreignOwnerIndexRejected: indexDenied, foreignOwnerChatContextRejected: contextDenied, realEmbeddingsAreDistinct: true, vectorCount: points.length };
    const retrievals = new Map(), retrievalEvidence = {};
    for (const material of materials) {
      const selectedId = String(material._id);
      const retrieved = await rag.retrieveRelevantContent(objective, type, { topK: 5, materialIds: [selectedId], minScore: 0 });
      assert(!retrieved.errorCode && retrieved.chunks.length, 'LIVE_RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === owner
        && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
      const references = streaming.default.buildSourceReferences(retrieved.chunks);
      validateDescriptionSourceReferences(references, [material], { finiteScores: true });
      retrievals.set(material.type, { retrieved, references }); retrievalEvidence[material.type] = references;
    }
    report.checks.allThreeFormatsScopedRetrieval = true;
    const normalMaterials = materials.filter(material => material.type === 'pdf'), normalIds = normalMaterials.map(material => String(material._id));
    const { retrieved, references } = retrievals.get('pdf');
    const context = await planning.buildAssistantContext(materials, { userId: owner }); validateDescriptionSourceReferences(context.sources, materials);
    await write('source-references.json', { perFormatRetrieval: retrievalEvidence, normal: references, native: context.sources });
    progress(stage = 'import_owned_real_media_and_pin_private_template');
    await lumi.initializeLumi(); const actor = lumi.toLumiUser({ id: owner }), editor = lumi.getEditor();
    const sourcePath = path.join(uploads, 'teacher-'+type+'.h5p'); await fs.writeFile(sourcePath, packageBytes);
    await activity.validatePackage(packageBytes, { temporaryDirectory: uploads }); report.checks.sourcePackageValidation={installedLumiPackageValidator:true};
    const importedId = await lumi.importH5PContent(sourcePath, actor), contentId = normalizeImportedMemoryContentId(importedId);
    const sourceRecord = await Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: contentId, title: fixture.title, mainLibrary: fixture.root, source: 'import', status: 'ready' });
    lumi.finalizeContentOwnership(contentId);
    const template = await editor.getContent(contentId, actor);
    assert(equal(template.params.params, fixture.params), 'IMPORTED_SOURCE_PARAMETERS_CHANGED');
    activity.policy.validateSource({ library: template.library,
      parameters: template.params.params, metadata: template.params.metadata }, activity.libraries);
    const pinRequestId = randomUUID();
    const scopeDiagnostics = { syntheticOnly: true,
      owner: { label: 'Synthetic authenticated User._id', value: owner, type: typeof owner },
      quiz: { label: 'Owned Quiz._id', value: quizId, type: typeof quizId },
      content: { label: 'Lumi import result.id normalized to the strict pin interface', value: contentId, importedType: typeof importedId, pinType: typeof contentId },
      storedContent: { label: 'Actual Mongoose H5PContent scope', owner: String(sourceRecord.owner), quiz: String(sourceRecord.quiz),
        lumiContentId: sourceRecord.lumiContentId, contentIdType: typeof sourceRecord.lumiContentId },
      pinRequestId, type, ownedQuizExists: Boolean(await Quiz.exists({ _id: quizId, createdBy: owner })),
      ownedContentExists: Boolean(await Content.exists({ lumiContentId: contentId, owner })) };
    report.mediaScopeDiagnostics = scopeDiagnostics; await write('owned-source-scope-diagnostics.json', scopeDiagnostics);
    assert(scopeDiagnostics.ownedQuizExists && scopeDiagnostics.ownedContentExists, 'OWNED_TEMPLATE_SCOPE_MISSING');
    const pin = await media.pinMediaTemplate(buildDescriptionPinInput({ type, owner, quizId, contentId, requestId: pinRequestId }));
    assert(pin.library === fixture.library && pin.slots.length === fixture.descriptionSlots.length && pin.assets.length === fixture.files.size
      && pin.assets.every(asset => memoryFileSha(pin.files.get(asset.path)) === asset.sha256), 'PINNED_BYTES_OR_COUNT_CHANGED');
    assert(equal(protectedParameters(activity,pin.parameters), protectedParameters(activity,fixture.params)), 'PINNED_TEACHER_PARAMETERS_CHANGED');
    await write('owned-template-evidence.json', { contentId, type, privateTemplateVersionId: pin.id, digest: pin.digest,
      metadata: pin.metadata, slots: pin.slots, assets: pin.assets, teacherFixtureProvenance: fixture.qualification,
      teacherMediaAndChildKeysCertified: false });
    let normalError, normalResult;
    if (!nativeOnly) {
    const questionId = String(new mongoose.Types.ObjectId()), requestId = randomUUID();
    const config = { questionType: type, userId: owner, quizId, questionId, requestId, nativeTemplateVersionId: pin.id, learningObjective: objective,
      customPrompt: instruction, instructorPrompt: instruction, relevantContent: retrieved.chunks, difficulty: 'easy', llmConfig, signal: controller.signal };
    const normalLLM = { resolveUserLLMConfig: llm.resolveUserLLMConfig.bind(llm), streamCompletion: (options, chunks) => gate.complete('normal', options, chunks) };
    progress(stage = 'normal_draft_and_independent_review');
    try {
      const generated = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      normalResult = generated;
      assert(generated.success && generated.questionData.correctAnswer === null && generated.questionData.content.nativeActivityVersionId !== pin.id, 'NORMAL_GENERATION_FAILED');
      const resultVersion = await media.resolveMediaActivityVersion(generated.questionData.content.nativeActivityVersionId, { owner, quizId });
      assert(resultVersion.library === fixture.library, 'RESULT_LIBRARY_CHANGED');
      assert(equal(resultVersion.metadata, pin.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertDescriptionGrounding(activity.summary(resultVersion.parameters), fixture.descriptionSlots);
      assert(equal(protectedParameters(activity,resultVersion.parameters), protectedParameters(activity,pin.parameters)), 'TEACHER_PARAMETERS_CHANGED');
      const question = await Question.create({ ...generated.questionData, _id: questionId, quiz: quizId, createdBy: owner,
        generationMetadata: { ...generated.questionData.generationMetadata, sourceReferences: references, generatedFrom: normalIds } });
      const persisted = await Question.findById(question._id).lean(); validateDescriptionSourceReferences(persisted.generationMetadata.sourceReferences, normalMaterials, { finiteScores: true });
      assertMemoryReferenceLineage(references, persisted.generationMetadata.sourceReferences);
      const object = { ...quiz.toObject(), questions: [persisted] }, document = await exports.buildNativeH5PDocument(object, { containerMode: 'standalone', mediaOwner: owner, mediaQuizId: quizId });
      const packagePath = path.join(output, 'normal-'+type+'.h5p'); await exports.createH5PPackage(object, packagePath, { document });
      const archive = await persistAndValidateDescriptionArchive({ buffer: await fs.readFile(packagePath), source: fixture, reviewedParameters: resultVersion.parameters, dependencyProfile: 'normal-standalone',
        writeArchive: async () => {}, validateArchive: activity.assertArchive, validatePackage: activity.validatePackage, temporaryDirectory: uploads });
      
      await write('normal-'+type+'.json', { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, metadata: resultVersion.metadata, parameters: resultVersion.parameters,
        savedExportedDescriptions: archive.descriptionSlots,
        sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary });
      report.normal = { success: true, reviewed: true, packaged: true, graded: false, runtimeScoringExecuted: false, sourceTypes: ['pdf'], sourceReferences: references.length, archive: archiveEvidence(archive) };
    } catch (error) { normalError = error; report.normal = { success: false, ...safeMemoryLiveError(error) }; }
    const callsBeforeReplay = gate.total();
    try {
      const replay = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      assert(normalResult && equal(replay, normalResult), 'NORMAL_REPLAY_RESULT_CHANGED');
    } catch (error) {
      assert(!normalResult && normalError, 'COMPLETED_REQUEST_REPLAY_FAILED'); report.normal.replayFailure = safeMemoryLiveError(error);
    }
    assert(gate.total() === callsBeforeReplay, 'NORMAL_REPLAY_BOUGHT_MODEL_CALL'); report.normal.replayModelCallsAdded = 0; report.normal.applicationReplayVerified = Boolean(normalResult);
    const receipt = await Receipt.findOne({ owner, quiz: quizId, templateVersionId: pin.id }).lean();
    await write('normal-generation-receipt.json', { id: receipt?._id, requestId, questionId, phase: receipt?.phase, rawDraft: receipt?.rawDraft,
      draftResponse: receipt?.draftResponse, reviewResponse: receipt?.reviewResponse, resultVersionId: receipt?.resultVersionId,
      ...(receipt?.failure && { failure: safeMemoryLiveError(receipt.failure) }) });
    }
    if (!normalOnly) progress(stage = 'native_template_draft_and_independent_review');
    const execute = createNativeExecutionCache({ write: value => write('native-local-execution-receipt.json', value) });
    const nativeRequestId = randomUUID(), signature = hash(JSON.stringify({ contentId, sources: context.sources, instruction }));
    const nativeWork = async () => {
      const generated = await nativeAI.generateStudioActivity({ library: fixture.library, instructions: instruction,
        template, templateContentId: contentId, context: context.context, userId: owner,
        complete: options => gate.complete('native', options) });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      assert(generated.document.library === fixture.library, 'RESULT_LIBRARY_CHANGED');
      assert(equal(generated.document.metadata, template.params.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertDescriptionGrounding(activity.summary(generated.document.parameters), fixture.descriptionSlots);
      assert(equal(protectedParameters(activity,generated.document.parameters), protectedParameters(activity,template.params.params)), 'TEACHER_PARAMETERS_CHANGED');
      await write('native-draft-'+type+'.json', { syntheticOnly: true, reviewed: false, document: generated.document, sourceReferences: context.sources });
      const checked = await review.reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: fixture.library, scope: 'activity', relevantContent: context.sources.map(reference => ({ content: reference.excerpt })),
        instructorRequest: instruction, instructorContext: buildDescriptionLiveReviewContext({ library: template.library,
          parameters: template.params.params, metadata: template.params.metadata, learningObjectives: [objective], nativeReviewContext: activity.nativeReviewContext }),
        complete: options => gate.complete('native', options), signal: controller.signal });
      const saved = await editorService.saveNativeH5PDocumentAndRecord({ editor, document: generated.document, user: actor, cleanupUser: lumi.getSystemUser(),
        createRecord: result => Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: normalizeImportedMemoryContentId(result.id), title: generated.document.metadata.title,
          mainLibrary: fixture.root, source: 'ai-studio', status: 'ready' }) });
      const savedId = normalizeImportedMemoryContentId(saved.result.id); lumi.finalizeContentOwnership(savedId);
      const parts = [], sink = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
      const done = finished(sink); await editor.exportContent(savedId, sink, actor); await done;
      const packageBuffer = Buffer.concat(parts);
      // Retain every exact reviewed description and every protected field; no representation exemption.
      const archive = await persistAndValidateDescriptionArchive({ buffer: packageBuffer, source: fixture,
        reviewedParameters: generated.document.parameters, validateArchive: activity.assertArchive, validatePackage: activity.validatePackage, temporaryDirectory: uploads,
        writeArchive: bytes => fs.writeFile(path.join(output, 'native-'+type+'.h5p'), bytes) });
      
      report.checks.nativeExpectedLumiDescriptionSerialization = true;
      const record = { library: generated.document.library, parameters: JSON.parse(new AdmZip(packageBuffer).readAsText('content/content.json')),
        preSaveParameters: generated.document.parameters, metadata: generated.document.metadata,
        savedExportedDescriptions: archive.descriptionSlots,
        contentId: savedId, sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const restored = await mongoose.connection.db.collection('live_native_evidence').findOne({ contentId: savedId });
      validateDescriptionSourceReferences(restored.sourceReferences, materials); assertMemoryReferenceLineage(context.sources, restored.sourceReferences);
      await write('native-'+type+'.json', record);
      return { success: true, reviewed: true, packaged: true, graded: false, runtimeScoringExecuted: false, sourceTypes: ['text', 'pdf', 'docx'], sourceReferences: context.sources.length, archive: archiveEvidence(archive) };
    };
    report.native = await runDescriptionNativeScope({ normalOnly, execute, requestId: nativeRequestId,
      signature, work: nativeWork, gate });
    report.checks.noDecoyLeak = true; report.checks.nativeMediaPlaybackExecuted = false; report.checks.noVisualInterpretation = true; report.success = (nativeOnly || report.normal.success) && (normalOnly || report.native.success);
    if (report.success) assert(gate.counts.normal.draft === (nativeOnly ? 0 : 1) && gate.counts.normal.review === (nativeOnly ? 0 : 1)
      && gate.counts.native.draft === (normalOnly ? 0 : 1) && gate.counts.native.review === (normalOnly ? 0 : 1), 'MODEL_CALL_COUNT_CHANGED');
  } catch (error) { markDescriptionLiveFailure(report,stage,error); }
  finally {
    progress('cleanup_allocated_namespaces'); clearTimeout(timeout); process.removeListener('SIGTERM', interrupt); process.removeListener('SIGINT', interrupt);
    embeddingCalls = embeddingGate?.total() || 0;
    report.modelCalls = gate?.counts || { normal: { draft: 0, review: 0 }, native: { draft: 0, review: 0 } }; report.embeddingCalls = embeddingCalls;
    report.logicalEmbeddingCalls = embeddingGate?.logicalTotal() || 0;
    process.chdir(originalCwd);
    const cleaned = await cleanupDescriptionLiveResources({ type, runId, namespace, collection, connected, freshDatabase, freshCollection, vectorPreflightVerified, uploadsAllocated, uploads, initialCollections, initialDatabaseNames },
      { db: mongoose?.connection.db, qrequest, disconnect: () => mongoose.disconnect() });
    report.cleanup = cleaned.cleanup;
    if (cleaned.finalNameHashes) report.collectionSnapshot.finalNameHashes = cleaned.finalNameHashes;
    if (cleaned.finalDatabaseNameHashes) report.databaseSnapshot.finalNameHashes = cleaned.finalDatabaseNameHashes;
    report.success = !!report.success && report.cleanup.mongoDatabaseDropped === true && report.cleanup.vectorCollectionDropped === true && report.cleanup.allocatedUploadsAndPrivateMediaRemoved === true && report.cleanup.collectionSnapshotUnchanged === true && report.cleanup.databaseSnapshotUnchanged === true && !report.cleanup.mongoError && !report.cleanup.vectorError && !report.cleanup.disconnectError && !report.cleanup.uploadError;
    try { assert(outputAllocated, 'OUTPUT_RECEIPT_NOT_ALLOCATED'); await write('report.json', report); }
    catch (error) { report.success = false; report.reportWriteFailure = safeMemoryLiveError(error); }
    Object.assign(console, originalConsole); process.stdout.write = originalOut; process.stderr.write = originalErr;
    emit(`${JSON.stringify({ success: report.success, runId, modelCalls: report.modelCalls, embeddingCalls, cleanup: report.cleanup,
      ...(report.failure ? { failure: report.failure } : {}), reportPath: path.join(output, 'report.json') })}\n`);
  }
  return report;
}

export function parseDescriptionLiveArguments(args){
 assert(Array.isArray(args)&&args.every(value=>typeof value==='string'),'UNKNOWN_ARGUMENT');
 const seen=new Set(),options={type:'collage',execute:false,localMongo:false,normalOnly:false,nativeOnly:false};let explicitType=false,plan=false;
 for(let i=0;i<args.length;i++){
  const flag=args[i];assert(!seen.has(flag),'UNKNOWN_ARGUMENT');seen.add(flag);
  if(flag==='--type'){const value=args[++i];getDescriptionLivePlan({type:value});options.type=value;explicitType=true;}
  else if(flag==='--execute')options.execute=true;else if(flag==='--plan')plan=true;else if(flag==='--local-mongo')options.localMongo=true;
  else if(flag==='--normal-only')options.normalOnly=true;else if(flag==='--native-only')options.nativeOnly=true;else assert(false,'UNKNOWN_ARGUMENT');
 }
 assert(!(options.execute&&plan)&&!(options.normalOnly&&options.nativeOnly)&&(!options.execute||explicitType),'UNKNOWN_ARGUMENT');
 getDescriptionLivePlan(options);return options;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const options=parseDescriptionLiveArguments(process.argv.slice(2));
  if(!options.execute)process.stdout.write(JSON.stringify(getDescriptionLivePlan(options),null,2)+'\n');
  else{const report=await runOwnedImageDescriptionLiveSmoke(options);process.exitCode=report.success?0:1;}
 }catch(error){process.stdout.write(JSON.stringify(descriptionLiveCLIError(error))+'\n');process.exitCode=1;}
}
