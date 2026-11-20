import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { loadMaterialImageLocalRun, createMaterialImageLocalRouter, sha, source, normalInstruction, nativeInstruction, nativeTopicRequirement, visualReviewedDraft, root } from './materialImageLocalFixture.mjs';
import { isMaterialImageLocalWorkflowFetchAllowed } from './materialImageLocalFixtureServer.mjs';
import { assertMaterialImageLocalClosedProcessProof } from './materialImageLocalRecovery.mjs';
import { assertMaterialImageLocalProcessClosure } from './materialImageLocalLifecycle.mjs';
const require = createRequire(import.meta.url), { createCanvas, loadImage } = require('@napi-rs/canvas');
const run = await loadMaterialImageLocalRun();
function body(lane = 'normal', review = false) {
  const image = run.samples[lane];
  const properties = { goalCoverage: { items: { properties: { id: { enum: ['visual-goal'] } } } },
    optionFeedbackChecks: { minItems: 3, maxItems: 3, items: { properties: { optionIndex: { enum: [0, 1, 2] } } } } };
  return { model: 'gpt-4o-mini', store: false, stream: false,
    input: [{ role: 'user', content: [{ type: 'input_text', text: 'TASK DATA: ' + JSON.stringify({
      instructorRequest: lane === 'normal' ? normalInstruction : nativeInstruction,
      relevantContent: [{ content: source.text }], requiredLearningGoals: [{ id: 'visual-goal', text: run.objective.text }],
      image: { sourceReference: { materialImageSha256: image.imageSHA256 } },
      ...(review && { draft: visualReviewedDraft(lane) }) }) },
      { type: 'input_image', detail: 'high', image_url: `data:image/png;base64,${run.pixelBytes[lane].toString('base64')}` }] }],
    text: { format: { type: 'json_schema', name: review ? 'material_image_question_review' : 'material_image_single_choice', strict: true,
      schema: { properties } } } };
}
function nativePlanningTask(scopeHash = 'a'.repeat(64)) {
  return { mode: 'build', courseScope: 'Only instructor-selected material and objective IDs', selectedMaterialIds: ['a', 'b'],
    selectedObjectiveIds: ['c'], buildAuthorized: true, tools: [{ name: 'list_activity_types', arguments: { library: 'exact installed ID' } }],
    observations: [{ tool: 'read_material', scopeHash, result: { material: { id: 'b', type: 'docx' }, text: source.docx,
      offset: 0, nextOffset: null, totalCharacters: source.docx.length,
      imageInventory: { status: 'ready', pixelsRead: false, total: 1, images: [{ materialId: 'b', imageId: 'mi_' + '4'.repeat(32),
        sha256: run.samples.native.imageSHA256, sourceKind: 'docx-embedded' }] } } },
    { tool: 'read_material', scopeHash, result: { material: { id: 'a', type: 'text' }, text: source.text,
      offset: 0, nextOffset: null, totalCharacters: source.text.length } }] };
}
const nativePlanningRequest = value => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content:
  nativeInstruction + '\n' + JSON.stringify(value) + '\nEND OF TASK DATA. Respond with one action decision' }] });
test('source-only fixtures are reproducible and the PDF/DOCX images differ', async () => {
  const again = await loadMaterialImageLocalRun();
  assert.deepEqual(run.uploads.map(file => sha(file.buffer)), again.uploads.map(file => sha(file.buffer)));
  assert.equal(run.samples.normal.imageSHA256, again.samples.normal.imageSHA256);
  assert.notEqual(run.samples.normal.imageSHA256, run.samples.native.imageSHA256);
  assert.equal(run.samples.normal.draft.correctAnswer, 'Green'); assert.equal(run.samples.native.draft.correctAnswer, 'Purple');
  assert.doesNotMatch(Object.values(source).flat().join(' '), /green|purple|orange|blue/iu);
});
test('the fixture answers match decoded PDF left and DOCX lower pixels', async () => {
  async function pixel(lane, x, y) { const image = await loadImage(run.pixelBytes[lane]), canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); return [...context.getImageData(x, y, 1, 1).data]; }
  assert.deepEqual(await pixel('normal', 80, 150), [0, 128, 0, 255]);
  assert.deepEqual(await pixel('normal', 300, 150), [0, 0, 255, 255]);
  assert.deepEqual(await pixel('native', 100, 150), [128, 0, 128, 255]);
  assert.deepEqual(await pixel('native', 100, 50), [245, 158, 11, 255]);
});
test('draft and review receive the same exact inline pixels in both lanes', () => {
  const router = createMaterialImageLocalRouter(run);
  for (const lane of ['normal', 'native']) {
    const draft = router.responses(body(lane)), review = router.responses(body(lane, true));
    assert.equal(JSON.parse(draft.output[0].content[0].text).correctAnswer, run.samples[lane].draft.correctAnswer);
    assert.equal(JSON.parse(review.output[0].content[0].text).imageIsReadable, true);
    const requests = router.proof().requests.filter(request => request.kind.startsWith(lane));
    assert.deepEqual(requests.map(request => request.imageSHA256), [run.samples[lane].imageSHA256, run.samples[lane].imageSHA256]);
  }
});
test('a changed pixel byte and remote image URL are rejected before returning a draft', () => {
  const router = createMaterialImageLocalRouter(run), changed = body();
  const bytes = Buffer.from(run.pixelBytes.normal); bytes[bytes.length - 5] ^= 1;
  changed.input[0].content[1].image_url = `data:image/png;base64,${bytes.toString('base64')}`;
  assert.throws(() => router.responses(changed), /EXACT_PIXEL_SHA/);
  changed.input[0].content[1].image_url = 'https://example.invalid/image.png';
  assert.throws(() => router.responses(changed), /INLINE_IMAGE_REQUIRED/);
});
test('review cannot precede its draft or switch to the other lane pixels', () => {
  const router = createMaterialImageLocalRouter(run);
  assert.throws(() => router.responses(body('normal', true)), /REVIEW_EXACT_DRAFT/);
  router.responses(body('normal'));
  const wrong = body('normal', true); wrong.input[0].content[1].image_url = body('native').input[0].content[1].image_url;
  assert.throws(() => router.responses(wrong), /VISION_SCOPE/);
});
test('review rejects any changed option, answer flag, order, hint or selected/unselected feedback', () => {
  const router = createMaterialImageLocalRouter(run); router.responses(body());
  for (const key of ['text', 'isCorrect', 'order', 'tip', 'chosenFeedback', 'notChosenFeedback']) {
    const changed = body('normal', true), part = changed.input[0].content[0], task = JSON.parse(part.text.split('TASK DATA: ')[1]);
    const value = task.draft.content.options[0][key];
    task.draft.content.options[0][key] = typeof value === 'boolean' ? !value : typeof value === 'number' ? value + 1 : value + ' changed';
    part.text = 'TASK DATA: ' + JSON.stringify(task);
    assert.throws(() => router.responses(changed), /REVIEW_EXACT_DRAFT/, key);
  }
  router.responses(body('normal', true));
  assert.equal(router.proof().counts.normalReview, 1);
});
test('each lane is bounded to one draft and one review with no local model retries', () => {
  const router = createMaterialImageLocalRouter(run); router.responses(body());
  assert.throws(() => router.responses(body()), /DISPATCH_BUDGET/);
});
test('selected-objective native planning refreshes a quoted topic in three actual agent decisions and retains legacy pagination', testContext => {
  const script = `
    import assert from 'node:assert/strict';
    import net from 'node:net';
    const emit=console.log.bind(console);
    for(const key of ['log','info','warn','error','debug'])console[key]=()=>{};
    let networkAttempts=0,modelAttempts=0;
    net.Socket.prototype.connect=function(){networkAttempts++;throw Error('PURE_NATIVE_CHAIN_NETWORK_FORBIDDEN')};
    globalThis.fetch=async()=>{networkAttempts++;throw Error('PURE_NATIVE_CHAIN_NETWORK_FORBIDDEN')};
    process.env.RAG_SKIP_AUTO_INIT='true';
    const {createMaterialImageLocalRouter,loadMaterialImageLocalRun,nativeInstruction,objectiveText,source,caps,sha}=await import('./e2e/support/materialImageLocalFixture.mjs');
    const {buildAgentPrompt,runAuthoringAgent}=await import('./routes/create/services/authoring/authoringAgent.js');
    const {authoringScopeHash,authoringSourceVersion}=await import('./routes/create/services/authoring/authoringTaskContext.js');
    const {authoringPromptSourceVersions}=await import('./routes/create/services/authoring/authoringPromptProjection.js');
    const {authoringMaterialImageInventory}=await import('./routes/create/services/authoring/authoringMaterialImageInventory.js');
    const {listAuthoringNativeActivities}=await import('./routes/create/services/authoring/authoringActivityCapabilities.js');
    const {createNativeTeachingStep}=await import('./routes/create/services/authoring/authoringNativeTeaching.js');
    const llm=(await import('./routes/create/services/llmService.js')).default;
    llm.streamCompletion=async()=>{modelAttempts++;throw Error('PURE_NATIVE_CHAIN_MODEL_FORBIDDEN')};
    const owner='a'.repeat(24),course='b'.repeat(24),materialIds=['c'.repeat(24),'d'.repeat(24)],objectiveId='e'.repeat(24);
    const session={_id:'f'.repeat(24),owner,courseId:course,contextCourse:false,materialIds,objectiveIds:[objectiveId],mode:'build',
      instructions:nativeInstruction,teachingRequirements:{version:1,fields:{},openQuestions:[]}};
    const replay=await loadMaterialImageLocalRun();
    const {default:mammoth}=await import('mammoth'),parsedDocx=(await mammoth.extractRawText({buffer:replay.uploads[1].buffer})).value;
    assert.equal(parsedDocx,'Lumen lower panel\\n\\nInspect the embedded figure to identify its lower region. The figure itself supplies the visual answer.\\n\\n\\n\\n');
    const materials=materialIds.map((_id,index)=>({_id,folder:course,uploadedBy:owner,name:index?'Lumen lower panel':'Lumen visual panel lesson',type:index?'docx':'text',
      content:index?parsedDocx:source.text,updatedAt:'2026-01-01',processingStatus:'completed',
      images:index?[{imageId:'mi_'+'4'.repeat(32),sha256:replay.samples.native.imageSHA256,sourceKind:'docx-embedded',docxImageIndex:1,
        mimeType:'image/png',width:320,height:200,context:source.docx}]:[],
      imageExtraction:{status:index?'ready':'not-applicable',sourceSha256:index?sha(replay.uploads[1].buffer):''}}));
    const readRows=materials.map(material=>({tool:'read_material',arguments:{materialId:material._id,offset:0,length:3000},scopeHash:authoringScopeHash(session),
      result:{material:{id:material._id,name:material.name,type:material.type,sourceVersion:authoringSourceVersion(material)},offset:0,text:material.content,
        imageInventory:authoringMaterialImageInventory(material),summary:'Read selected material metadata, not pixels.'}}));
    const exercise=legacy=>{
      const router=createMaterialImageLocalRouter(replay),state={step:0,observations:structuredClone(readRows)},pages=[];
      const sourceVersions=authoringPromptSourceVersions(state.observations);
      for(;;){
        let prompt=buildAgentPrompt({session,latestRequest:nativeInstruction,history:[],current:null,assistant:null,allowedQuestionTypes:[],state,explicitMode:'build',sourceVersions});
        if(legacy){
          const end=prompt.lastIndexOf('\\n\\nEND OF TASK DATA.'),start=prompt.lastIndexOf('\\n\\n',end-1)+2,data=JSON.parse(prompt.slice(start,end));
          delete data.tools.find(tool=>tool.name==='list_activity_types').arguments.library;
          prompt=prompt.slice(0,start)+JSON.stringify(data)+prompt.slice(end);
        }
        const decision=router.completion({model:'gpt-4o-mini',messages:[{role:'user',content:prompt}]});state.step++;
        if(decision.action==='build_native_plan'){assert.equal(decision.library,'H5P.MultiChoice 1.16');break;}
        assert.equal(decision.action,'tool');assert.equal(decision.tool,'list_activity_types');
        assert.deepEqual(decision.arguments,{representation:'native-h5p',container:'standalone',...(legacy?{}:{library:'H5P.MultiChoice 1.16'}),offset:pages.length*20,limit:20});
        const {offset,limit,library}=decision.arguments,catalog=listAuthoringNativeActivities(),types=library?catalog.filter(type=>type.library===library):catalog;
        const result={types:types.slice(offset,offset+limit),total:types.length,nextOffset:offset+limit<types.length?offset+limit:null,
          summary:'Checked installed activity capabilities and their AI authoring requirements.'};
        pages.push(offset);state.observations.push({tool:'list_activity_types',arguments:decision.arguments,result,scopeHash:authoringScopeHash(session)});
        assert.ok(state.step<caps.agent);
      }
      assert.equal(router.counts.agent,pages.length+1);assert.equal(router.counts.requirements,0);
      assert.equal(router.requests[0].planningImageInventory.pixelsRead,false);assert.equal(router.requests[0].planningImageInventory.imageSHA256,replay.samples.native.imageSHA256);
      assert.equal(router.requests[0].beforeAnyNativeVision,true);return{router,pages};
    };
    const legacy=exercise(true);
    assert.deepEqual(legacy.pages,[0,20,40]);assert.equal(legacy.router.counts.agent,4);
    const {default:Folder}=await import('./routes/create/models/Folder.js');
    const {default:Material}=await import('./routes/create/models/Material.js');
    const {AuthoringRun,AuthoringSession}=await import('./routes/create/models/StudioAuthoring.js');
    const matches=(row,filter)=>Object.entries(filter).every(([key,value])=>key==='$and'?value.every(part=>matches(row,part))
      :value?.$in?value.$in.map(String).includes(String(row[key])):String(row[key])===String(value));
    const query=(rows,filter,one=false)=>{const found=rows.filter(row=>matches(row,filter)),value=()=>one?found[0]||null:found;
      const chain={select:()=>chain,lean:async()=>value(),then:(yes,no)=>Promise.resolve(value()).then(yes,no)};return chain};
    Folder.exists=async()=>true;Folder.findOne=filter=>query([{_id:course,instructor:owner}],filter,true);
    let materialReads=0;Material.findOne=filter=>{materialReads++;return query(materials,filter,true)};
    AuthoringRun.updateOne=async()=>({matchedCount:1});AuthoringSession.updateOne=async()=>({matchedCount:1});
    const router=createMaterialImageLocalRouter(replay),planningRun={_id:'2'.repeat(24),sessionId:session._id,owner,requestId:'pure-scope-transition',input:{mode:'build',requestId:'pure-scope-transition'}};
    let initialRawReads,initialScope,fixtureModelCalls=0;
    llm.streamCompletion=async({prompt})=>{
      fixtureModelCalls++;
      if(fixtureModelCalls===1){initialRawReads=structuredClone(planningRun.agentState.observations.filter(row=>row.tool==='read_material'));initialScope=authoringScopeHash(session)}
      if(fixtureModelCalls===3){
        assert.notEqual(authoringScopeHash(session),initialScope);
        assert.deepEqual(planningRun.agentState.observations.filter(row=>row.tool==='read_material'&&row.scopeHash===initialScope),initialRawReads);
      }
      return{content:JSON.stringify(router.completion({model:'gpt-4o-mini',messages:[{role:'user',content:prompt}]}))};
    };
    const final=await runAuthoringAgent({session,run:planningRun,latestRequest:nativeInstruction,userId:owner,allowedQuestionTypes:[]});
    assert.equal(final.action,'build_native_plan');assert.equal(final.library,'H5P.MultiChoice 1.16');assert.equal(fixtureModelCalls,3);
    assert.equal(materialReads,4);assert.equal(router.counts.agent,3);assert.equal(router.counts.requirements,0);
    assert.deepEqual(planningRun.agentState.observations.filter(row=>row.tool==='read_material'&&row.scopeHash===initialScope),initialRawReads);
    const third=router.requests.filter(row=>row.kind==='agent')[2];
    assert.notEqual(third.planningScopeHash,initialScope);assert.equal(third.planningRequirementCheckScopeHash,third.planningScopeHash);
    assert.equal(third.planningCapabilityScopeHash,third.planningScopeHash);assert.equal(third.planningRequirementCheckBeforeCapability,true);
    assert.equal(third.planningFullSelectedText,true);assert.deepEqual(new Set(third.planningSourceMaterialIds),new Set(materialIds));
    assert.equal(router.counts.nativeDraft,0);assert.equal(router.counts.nativeReview,0);
    llm.streamCompletion=async()=>{modelAttempts++;throw Error('PURE_NATIVE_CHAIN_MODEL_FORBIDDEN')};
    const sources=materialIds.map((materialId,index)=>({id:'src-pure-'+index,materialId,materialName:index?'Lumen lower panel':'Lumen visual panel lesson',
      sourceFile:index?'lumen-lower-panel.docx':'Lumen visual panel lesson',chunkIndex:0,excerpt:index?source.docx:source.text}));
    const objectives=[{_id:objectiveId,text:objectiveText,updatedAt:'2026-01-01',generationMetadata:{sourceReferences:[sources[1]]}}];
    const operations=[];let reads=0,objectiveCalls=0;
    const prepare=createNativeTeachingStep({resolveContext:async()=>({materials,objectives}),buildContext:async()=>{reads++;return{context:JSON.stringify({sources}),sources}},
      proposeObjectives:async()=>{objectiveCalls++;throw Error('PURE_NATIVE_CHAIN_UNEXPECTED_OBJECTIVE')},
      operation:async(key,_label,work)=>{operations.push(key);return work()},persist:async()=>{}});
    const nativeRun={_id:'1'.repeat(24),requestId:'pure-native-chain',input:{requestId:'pure-native-chain'}};
    const options={session,run:nativeRun,latestRequest:nativeInstruction,guard:async()=>{},checkpoint:async()=>{}};
    const brief=await prepare(options);
    assert.deepEqual(brief.objectives.map(row=>({id:row.id,text:row.text})),[{id:objectiveId,text:objectiveText}]);
    assert.deepEqual(brief.materials.map(row=>({id:row.id,format:row.format,classification:row.classification,basis:row.basis,readStatus:row.readStatus})),
      materialIds.map((id,index)=>({id,format:index?'docx':'text',classification:'unknown',basis:'uncertain',readStatus:'sampled'})));
    assert.deepEqual(operations,['read_native_materials','classify_native_materials']);
    assert.equal(nativeRun.nativeTeachingState.phase,'completed');assert.equal(brief.scope.coverage,'sampled');
    assert.deepEqual(await prepare(options),brief);assert.equal(reads,1);assert.equal(objectiveCalls,0);assert.equal(modelAttempts,0);assert.equal(networkAttempts,0);
    emit(JSON.stringify({actualAgentPrompt:true,actualAgentExecution:true,scopeChanged:true,oldRawReadsRetained:true,freshCurrentReads:true,
      currentRequirementAndCapability:true,visionBeforeApproval:0,capabilityPageOffsets:[0],agentDecisions:router.counts.agent,
      legacyCapabilityPageOffsets:legacy.pages,legacyAgentDecisions:legacy.router.counts.agent,firstPromptOwnedImageInventory:true,
      selectedObjectiveReused:true,localClassification:true,requirementsModelCalls:router.counts.requirements,objectiveCalls,modelAttempts,networkAttempts}));
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root, env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'en_US.UTF-8', RAG_SKIP_AUTO_INIT: 'true' }, timeout: 15000, encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  const proof = JSON.parse(result.stdout.trim());
  assert.equal(proof.actualAgentPrompt, true); assert.equal(proof.selectedObjectiveReused, true); assert.equal(proof.localClassification, true);
  assert.equal(proof.agentDecisions, 3); assert.equal(proof.legacyAgentDecisions, 4); assert.equal(proof.firstPromptOwnedImageInventory, true);
  for (const key of ['actualAgentExecution', 'scopeChanged', 'oldRawReadsRetained', 'freshCurrentReads', 'currentRequirementAndCapability']) assert.equal(proof[key], true);
  assert.equal(proof.visionBeforeApproval, 0);
  assert.equal(proof.requirementsModelCalls, 0); assert.equal(proof.objectiveCalls, 0);
  assert.equal(proof.modelAttempts, 0); assert.equal(proof.networkAttempts, 0);
  testContext.diagnostic(JSON.stringify(proof));
});
test('an unexpected model requirements assessment or exhausted native capability catalog is refused', () => {
  const router = createMaterialImageLocalRouter(run);
  assert.throws(() => router.completion({ model: 'gpt-4o-mini', messages: [{ role: 'user', content:
    'Assess whether an instructor brief is clear enough ' + nativeInstruction }] }), /UNEXPECTED_MODEL_REQUIREMENTS/);
  const task = { mode: 'build', courseScope: 'Only instructor-selected material and objective IDs', selectedMaterialIds: ['a', 'b'],
    selectedObjectiveIds: ['c'], buildAuthorized: true, observations: [{ tool: 'read_material', result: { imageInventory: { status: 'ready', pixelsRead: false, total: 1,
      images: [{ materialId: 'b', imageId: 'mi_' + '4'.repeat(32), sha256: run.samples.native.imageSHA256, sourceKind: 'docx-embedded' }] } } },
      { tool: 'list_activity_types', result: { types: [], total: 1, nextOffset: null } }] };
  const prompt = nativeInstruction + '\n' + JSON.stringify(task) + '\nEND OF TASK DATA. Respond with one action decision';
  assert.throws(() => router.completion({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] }), /CAPABILITY_NOT_FOUND/);
  assert.equal(router.counts.requirements, 0); assert.equal(router.counts.agent, 0);
});
test('the first native planning fixture refuses missing, changed or already-inspected image inventory', () => {
  for (const change of [value => { value.observations = []; }, value => { value.observations[0].result.imageInventory.pixelsRead = true; },
    value => { value.observations[0].result.imageInventory.images[0].sha256 = 'a'.repeat(64); }]) {
    const router = createMaterialImageLocalRouter(run), value = nativePlanningTask(); change(value);
    assert.throws(() => router.completion(nativePlanningRequest(value)), /NATIVE_IMAGE_INVENTORY/); assert.equal(router.counts.agent, 0);
  }
  const router = createMaterialImageLocalRouter(run), result = router.completion(nativePlanningRequest(nativePlanningTask()));
  assert.equal(result.tool, 'check_requirements');
  assert.equal(router.requests[0].beforeAnyNativeVision, true); assert.equal(router.counts.nativeDraft, 0); assert.equal(router.counts.nativeReview, 0);
});
test('actual offline DOCX parsing whitespace is accepted as complete source text without changing its observed bytes', async () => {
  const { default: mammoth } = await import('mammoth'), parsed = (await mammoth.extractRawText({ buffer: run.uploads[1].buffer })).value;
  assert.equal(parsed, 'Lumen lower panel\n\nInspect the embedded figure to identify its lower region. The figure itself supplies the visual answer.\n\n\n\n');
  const task = nativePlanningTask(), row = task.observations[0];
  row.result.text = parsed; row.result.totalCharacters = parsed.length;
  const router = createMaterialImageLocalRouter(run);
  assert.equal(router.completion(nativePlanningRequest(task)).tool, 'check_requirements');
  assert.equal(router.requests[0].planningSourceTextSHA256s.b, sha(parsed));
  assert.equal(row.result.text, parsed); assert.equal(router.counts.agent, 1);
});
test('logical text normalization never admits changed tokens, a partial range or false full-read metadata', () => {
  for (const change of [row => { row.offset = 1; }, row => { row.nextOffset = 5; }, row => { row.totalCharacters++; },
    row => { row.text = row.text.slice(0, -4); row.totalCharacters = row.text.length; },
    row => { row.text = row.text.replace('lower region', 'upper region'); }]) {
    const task = nativePlanningTask(), router = createMaterialImageLocalRouter(run); change(task.observations[0].result);
    assert.throws(() => router.completion(nativePlanningRequest(task)), /NATIVE_CURRENT_SOURCE_READS/);
    assert.equal(router.counts.agent, 0);
  }
});
test('the third planning fixture refuses stale checks, lost source text, changed topic or capability before refreshed requirements', () => {
  const prepare = () => {
    const router = createMaterialImageLocalRouter(run), first = nativePlanningTask(), oldScope = 'a'.repeat(64), currentScope = 'b'.repeat(64);
    assert.equal(router.completion(nativePlanningRequest(first)).tool, 'check_requirements');
    first.observations.push({ tool: 'check_requirements', scopeHash: oldScope, result: { fields: {} } });
    const lookup = router.completion(nativePlanningRequest(first));
    assert.deepEqual(lookup.requirements, { topic: nativeTopicRequirement });
    const third = nativePlanningTask(currentScope);
    third.observations.push({ tool: 'check_requirements', scopeHash: currentScope, result: { fields: { topic: nativeTopicRequirement.value } } },
      { tool: 'list_activity_types', scopeHash: currentScope, result: { types: [{ library: 'H5P.MultiChoice 1.16', mode: 'generate',
        representation: 'native-h5p', available: true, needsTemplate: false }], total: 1, nextOffset: null } });
    return { router, third };
  };
  for (const change of [data => { data.observations[2].scopeHash = 'a'.repeat(64); }, data => { data.observations[3].scopeHash = 'a'.repeat(64); },
    data => { data.observations[1].result.text = 'A truncated excerpt'; }, data => { data.observations[2].result.fields.topic = 'Unrelated topic'; },
    data => { [data.observations[2], data.observations[3]] = [data.observations[3], data.observations[2]]; },
    data => { data.observations.forEach(row => { row.scopeHash = 'a'.repeat(64); }); },
    data => { const row = data.observations[0].result; row.text += '\n'; row.totalCharacters = row.text.length; }]) {
    const { router, third } = prepare(); change(third);
    assert.throws(() => router.completion(nativePlanningRequest(third)), /NATIVE_(?:CURRENT_SOURCE_READS|REFRESHED_SCOPE)/);
    assert.equal(router.counts.agent, 2); assert.equal(router.counts.nativeDraft, 0); assert.equal(router.counts.nativeReview, 0);
  }
  const { router, third } = prepare();
  assert.equal(router.completion(nativePlanningRequest(third)).action, 'build_native_plan');
  assert.equal(router.counts.agent, 3); assert.ok(router.requests.every(row => row.beforeAnyNativeVision));
  const early = createMaterialImageLocalRouter(run); early.responses(body('native'));
  assert.throws(() => early.completion(nativePlanningRequest(nativePlanningTask())), /NATIVE_VISION_BEFORE_APPROVAL/);
});
test('fetch destinations restrict fixture Responses and exact owned Qdrant namespace', () => {
  const scope = { fixtureOrigin: 'http://127.0.0.1:44001', qdrantOrigin: 'http://127.0.0.1:6333',
    collection: 'create-material-image-local-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8151' };
  assert.equal(isMaterialImageLocalWorkflowFetchAllowed(scope.fixtureOrigin + '/v1/responses', 'POST', scope), true);
  assert.equal(isMaterialImageLocalWorkflowFetchAllowed(scope.fixtureOrigin + '/v1/audio/speech', 'POST', scope), false);
  assert.equal(isMaterialImageLocalWorkflowFetchAllowed('https://api.openai.com/v1/responses', 'POST', scope), false);
  assert.equal(isMaterialImageLocalWorkflowFetchAllowed(scope.qdrantOrigin + '/collections/quiz-materials', 'DELETE', scope), false);
});
test('postprocess recovery requires a fresh exact closed child/stdio/port proof', () => {
  const now = 10000, fixturePort = 44001;
  const proof = { rootObserved: true, trackingFailed: false, stdioClosed: true, ownedProcessesObserved: 12,
    remainingOwnedProcesses: [], fixturePortKnown: true, observedAtMs: now,
    ports: [8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ port, host, closed: true })))
      .concat([{ port: fixturePort, host: '127.0.0.1', closed: true }]) };
  assert.doesNotThrow(() => assertMaterialImageLocalClosedProcessProof(proof, { fixturePort, appPort: 8151 }, now));
  assert.throws(() => assertMaterialImageLocalClosedProcessProof({ ...proof, stdioClosed: false }, { fixturePort, appPort: 8151 }, now), /PROCESS_PROOF/);
  assert.throws(() => assertMaterialImageLocalClosedProcessProof(proof, { fixturePort, appPort: 8151 }, now + 10001), /PROCESS_PROOF/);
});
test('fixture loading leaves production upload configuration uninitialized until the owned environment is set', () => {
  const script = `
    import assert from 'node:assert/strict';
    const {loadMaterialImageLocalRun}=await import('./e2e/support/materialImageLocalFixture.mjs');
    delete process.env.UPLOAD_DIR;
    await loadMaterialImageLocalRun();
    process.env.UPLOAD_DIR='/private/tmp/material-image-pure-config-probe/uploads';
    const {FILE_CONFIG}=await import('./routes/create/config/constants.js');
    const imageStore=(await import('./routes/create/services/materialImageService.js')).default;
    assert.equal(FILE_CONFIG.UPLOAD_PATH,process.env.UPLOAD_DIR);
    assert.equal(imageStore.uploadRoot,process.env.UPLOAD_DIR);
    console.log(JSON.stringify({uploadConfigLateBound:true,imageStoreUploadRootMatches:true}));
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root, env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'en_US.UTF-8' }, timeout: 10000, encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim()), { uploadConfigLateBound: true, imageStoreUploadRootMatches: true });
});
test('a nonzero test exit does not mislabel positive process/stdio/port closure', () => {
  const fixturePort = 44001, proof = { outcome: { kind: 'exit', code: 1 }, rootObserved: true, trackingFailed: false,
    stdioClosed: true, ownedProcessesObserved: 17, remainingOwnedProcesses: [], fixturePortKnown: true,
    ports: [8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ port, host, closed: true })))
      .concat([{ port: fixturePort, host: '127.0.0.1', closed: true }]) };
  assert.deepEqual(assertMaterialImageLocalProcessClosure(proof, fixturePort), { processesClosed: true, portsClosed: true, stdioClosed: true });
  assert.throws(() => assertMaterialImageLocalProcessClosure({ ...proof, stdioClosed: false }, fixturePort), /PROCESSES_NOT_CLOSED/);
  assert.throws(() => assertMaterialImageLocalProcessClosure({ ...proof, remainingOwnedProcesses: [{ pid: 1 }] }, fixturePort), /PROCESSES_NOT_CLOSED/);
});
