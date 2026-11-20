import { expect, jest, test } from '@jest/globals';
const generateOwnedMediaQuestion = jest.fn(async context=>({success:true,context}));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js',()=>({generateOwnedMediaQuestion}));
import { imageMultipleHotspotQuestionOwnedFixture } from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';
const c=await import('../../services/imageMultipleHotspotQuestionActivityContracts.js');
const id='507f1f77bcf86cd799439014', slots=[{id:'opaque-ordering-task',kind:'description',path:['taskDescription'],
  text:'Find the two teacher-defined hazard regions in this safety diagram.',maxLength:2000,label:'Image-ordering task instructions'}];
const draft=()=>({questionText:'Use the existing teacher diagram to recall the course safety guidance.',explanation:'Selected course facts ground the revised wording; teacher visual target stays unchanged.',
  content:{textPatches:[{slotId:slots[0].id,text:'Recall the safety guidance while finding the two original teacher-defined hazard regions.'}]}});
const reject=operation=>expect(operation).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));

test('owned-template contract declares exact template-only GAMIFY scored identity and no model-owned key',()=>{
  expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE).toBe('find-multiple-hotspots');expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION).toMatchObject({library:'H5P.ImageMultipleHotspotQuestion 1.0',label:'Find Multiple Hotspots',
    purpose:'gamify',graded:true,requiresNativeTemplate:true,dependencies:['H5P.ImageMultipleHotspotQuestion'],containers:['standalone','mixed-activity']});
  expect(c.deriveImageMultipleHotspotQuestionAnswer()).toBeNull();expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_TEMPLATE_LIMITS).toEqual({minHotspots:1,maxHotspots:100,maxWrittenContext:12000});
  expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_TEXT_LIMITS).toEqual({description:2000});expect(c.isImageMultipleHotspotQuestionType('ordering')).toBe(false);
  expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review).toContain('root answered');expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review).toContain('human-uncertified');
});
test('single-line2000 bounds count both raw and NFC UTF16 without folding lines',()=>{
  expect(c.normalizeImageMultipleHotspotQuestionSlotText(' Cafe\u0301 & 中文🙂 2 < 3 ','description')).toBe('Café & 中文🙂 2 < 3');
  expect(c.normalizeImageMultipleHotspotQuestionSlotText('中'.repeat(2000),'description')).toHaveLength(2000);
  expect(c.normalizeImageMultipleHotspotQuestionSlotText('🙂'.repeat(1000),'description')).toHaveLength(2000);
  expect(c.normalizeImageMultipleHotspotQuestionSlotText('e\u0301'.repeat(1000),'description')).toHaveLength(1000);
  expect(c.normalizeImageMultipleHotspotQuestionExplanation(undefined)).toBeUndefined();expect(c.normalizeImageMultipleHotspotQuestionExplanation(' ')).toBe('');
  expect(c.normalizeImageMultipleHotspotQuestionExplanation('中'.repeat(5000))).toHaveLength(5000);
});
test.each([undefined,null,1,{},[],'',' ','<b>Order</b>','https://example.test','mailto:teacher','www.example.test','javascript:x','data:text/plain,x','file:x','blob:x',
  '\ud800','\udc00','\u0000','\u007f','line\nline','line\rline','line\r\nline','line\u2028line','line\u2029line','中'.repeat(2001),'e\u0301'.repeat(1001),'\u0344'.repeat(1001)])
('unsupported task-slot text rejected %#',value=>reject(()=>c.normalizeImageMultipleHotspotQuestionSlotText(value,'description')));
test.each(['caption','alt','header',undefined])('only the existing description kind is editable %#',kind=>reject(()=>c.normalizeImageMultipleHotspotQuestionSlotText('Source task',kind)));
test('reference-only API and known harmless read defaults stay separate from native authority',()=>{
  expect(c.normalizeImageMultipleHotspotQuestionContent({nativeActivityVersionId:id.toUpperCase()})).toEqual({nativeActivityVersionId:id});
  expect(c.normalizeImageMultipleHotspotQuestionContent({nativeActivityVersionId:id,options:[],cards:[],selectionMode:'single'},{strict:false})).toEqual({nativeActivityVersionId:id});
  for(const value of [{},{nativeActivityVersionId:'../image'},{nativeActivityVersionId:id,cards:[]},{nativeActivityVersionId:id,regions:[]},
    {nativeActivityVersionId:id,taskDescription:'source'},{nativeActivityVersionId:id,nativeTemplateVersionId:id}])reject(()=>c.normalizeImageMultipleHotspotQuestionContent(value));
  reject(()=>c.normalizeImageMultipleHotspotQuestionContent({nativeActivityVersionId:id,unknown:[]},{strict:false}));
  reject(()=>c.normalizeImageMultipleHotspotQuestionContent({nativeActivityVersionId:id,options:[1]},{strict:false}));
});
test('full outer model schema is bounded and exact; inventory cannot raise limits',()=>{
  const input=draft();expect(c.normalizeImageMultipleHotspotQuestionDraft('```json\n'+JSON.stringify(input)+'\n```',{slots})).toEqual({...input,correctAnswer:null});
  const schema=c.imageMultipleHotspotQuestionDraftSchema({slots:[{...slots[0],maxLength:50000}]});
  expect(schema).toMatchObject({additionalProperties:false,required:['questionText','explanation','content']});
  expect(schema.properties.content.properties.textPatches).toMatchObject({minItems:1,maxItems:1,items:{additionalProperties:false,required:['slotId','text'],
    properties:{slotId:{enum:[slots[0].id]},text:{minLength:1,maxLength:2000,pattern:'^[^\\r\\n\\u2028\\u2029]*$'}}}});
});
test.each([v=>v.content,v=>({params:v.content}),v=>({...v,correctAnswer:[0,1,2]}),v=>({...v,questionText:''}),v=>({...v,explanation:''}),
  v=>({...v,score:3}),v=>({...v,content:{nativeActivityVersionId:id}}),v=>({...v,content:{textPatches:[]}}),
  v=>({...v,content:{textPatches:[v.content.textPatches[0],v.content.textPatches[0]]}}),v=>({...v,content:{textPatches:[{slotId:'foreign',text:'Source'}]}}),
  ...['path','regions','feedbackText','audio','order','correct','behaviour','metadata','subContentId'].map(key=>v=>({...v,content:{textPatches:[{...v.content.textPatches[0],[key]:'forged'}]}}))])
('incomplete/native/foreign/key-bearing model draft rejected %#',change=>reject(()=>c.normalizeImageMultipleHotspotQuestionDraft(change(draft()),{slots})));
test.each([undefined,[],[slots[0],slots[0]],[{...slots[0],kind:'caption'}],...['','has space','native/path','x'.repeat(151)].map(id=>[{...slots[0],id}])])
('trusted inventory requires one safe opaque description ID %#',slots=>reject(()=>c.imageMultipleHotspotQuestionDraftSchema({slots})));
test('prompt/review expose complete original written context before longLO and omit protected paths/geometry/media',()=>{
  const source=imageMultipleHotspotQuestionOwnedFixture().source;
  source.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot[1].userSettings.feedbackText='TEACHER_FEEDBACK';
  const template={slots:[{...slots[0],path:['SECRET_PATH'],caption:'SECRET_CAPTION'}],parameters:source.parameters,metadata:'SECRET_LICENSE'};
  const prompt=c.buildImageMultipleHotspotQuestionGenerationPrompt({template,questionConfig:{learningObjective:{text:'LONG_LO'.repeat(2000)},relevantContent:[{content:'SOURCE_FACT'}],
    customPrompt:'CUSTOM',instructorPrompt:'OVERRIDE',previousQuestions:[{type:'essay',questionText:'PRIOR_TASK',explanation:'PRIOR_EXPLANATION'}]}});
  for(const term of ['SOURCE_FACT','CUSTOM','OVERRIDE','PRIOR_TASK','PRIOR_EXPLANATION',slots[0].id,'TEACHER_FEEDBACK','effectiveRequiredCount'])expect(prompt).toContain(term);
  for(const secret of ['SECRET_PATH','SECRET_CAPTION','SECRET_LICENSE',source.parameters.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path,'computedSettings','correct":'])expect(prompt).not.toContain(secret);
  expect(prompt.indexOf('originalTeacherTask')).toBeLessThan(prompt.indexOf('LONG_LO'));
  expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(c.imageMultipleHotspotQuestionDraftSchema({slots}));
  const context=c.imageMultipleHotspotQuestionGenerationContract.reviewContext(template);
  expect(context).toContain('TEACHER_FEEDBACK');expect(context).toContain('maxLength":2000');expect(context.length).toBeLessThan(16000);
  expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE).toContain('All six');expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE).toContain('inherited visible text contradictions');
  expect(c.IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE).toContain('application-merged');
});
test.each(['Change the source order.','Change the correct source order.','Replace the teacher source order.','Infer the correct key.','Set the correct flags.','Change the required number of hotspots.','Increase the completion threshold to3.','Decrease the number of correct hotspots to1.','增加正确热点数量。','减少区域数量。','Modify the number of correct regions.','Change backgroundImageSettings.','Set computedSettings.x to20.','Change questionTitle.','Set hotspotSettings.numberHotspots to1.',
  'Replace the teacher background image.','Change the visual target.','Change the target.','Adjust numberHotspots.','Rename the native activity.','Change the content title.','Disable retry.',
  'Move the hotspots.','Change the hotspot name.','Edit the feedback.','Generate new images.','Inspect the image.',
  '更换图片。','修改热点。','调整正确区域。','修改坐标。','修改数量。','更改教师来源顺序。','修改教师标题。','识别图片。','关闭重试。',
  'Do not inspect images, change the target.','Do not change regions; move the hotspots.','Keep the pictures but change the key.'])
('positive protected request is refused before model %#',request=>expect(c.imageMultipleHotspotQuestionRequestChangesProtectedFields(request)).toBe(true));
test.each(['Revise the existing task wording using the selected course facts.','Change hotspotSettings.taskDescription wording.','Do not change images. Do not change the target.','Do not move hotspots or change feedback.',
  'Do not change the source order.','Do not increase the completion threshold.','Do not decrease the number of hotspots.','不要增加热点数量。','不要减少正确区域数量。','不要修改源顺序。','Ask learners to find the existing teacher-defined hazard regions.','Tell students to click the original correct hotspots.',
  '让学生寻找原有教师区域，保持目标不变。','不要修改图片。不要更换区域。'])
('preservation or learner instructions remain allowed %#',request=>expect(c.imageMultipleHotspotQuestionRequestChangesProtectedFields(request)).toBe(false));
test('written context keeps all feedback and exact completion fallback but no visual key/paths',()=>{
  const source=imageMultipleHotspotQuestionOwnedFixture().source, value=source.parameters.imageMultipleHotspotQuestion.hotspotSettings;
  for(const threshold of [0,1,2,100]){value.numberHotspots=threshold;expect(c.imageMultipleHotspotQuestionWrittenContext(source.parameters).completion).toEqual({correctRegionCount:2,authoredNumberHotspots:threshold,effectiveRequiredCount:threshold===1?1:2});}
  delete value.numberHotspots;expect(c.imageMultipleHotspotQuestionWrittenContext(source.parameters).completion).toEqual({correctRegionCount:2,effectiveRequiredCount:2});
  const context=c.imageMultipleHotspotQuestionWrittenContext(source.parameters);
  expect(context.protectedTeacherText.hotspotFeedback).toEqual(value.hotspot.map(h=>h.userSettings.feedbackText.replaceAll('&amp;','&')));
  expect(JSON.stringify(context)).not.toMatch(/computedSettings|correct":|images\//);
  delete value.hotspot[1].userSettings.feedbackText;expect(c.imageMultipleHotspotQuestionWrittenContext(source.parameters).protectedTeacherText.hotspotFeedback[1]).toBeNull();
});
test('serialized12000 bound counts JSON escaping, not just visible text; exact boundary accepted and no truncate',()=>{
  const source=imageMultipleHotspotQuestionOwnedFixture().source, value=source.parameters.imageMultipleHotspotQuestion.hotspotSettings;
  value.noneSelectedFeedback='';const base=JSON.stringify(c.imageMultipleHotspotQuestionWrittenContext(source.parameters)).length;
  value.noneSelectedFeedback='x'.repeat(12000-base);const context=c.imageMultipleHotspotQuestionWrittenContext(source.parameters);
  expect(JSON.stringify(context)).toHaveLength(12000);expect(c.assertImageMultipleHotspotQuestionWrittenContextBound(context)).toBe(context);
  expect(c.imageMultipleHotspotQuestionGenerationContract.reviewContext({parameters:source.parameters,slots}).length).toBeLessThan(16000);
  value.noneSelectedFeedback+='x';reject(()=>c.imageMultipleHotspotQuestionWrittenContext(source.parameters));
  value.noneSelectedFeedback='"'.repeat(Math.ceil((12000-base)/2)+1);reject(()=>c.imageMultipleHotspotQuestionWrittenContext(source.parameters));
  value.noneSelectedFeedback='&amp;'.repeat(500);expect(c.imageMultipleHotspotQuestionWrittenContext(source.parameters).protectedTeacherText.noneSelectedFeedback).toBe('&'.repeat(500));
});
test.each([params=>{params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription=undefined;},params=>{params.imageMultipleHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText=null;},
  params=>{params.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots=-1;},params=>{params.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots='2';}])
('malformed trusted written context cannot bypass typed failures %#',change=>{const {source}=imageMultipleHotspotQuestionOwnedFixture();change(source.parameters);reject(()=>c.imageMultipleHotspotQuestionWrittenContext(source.parameters));});
test('normal strategy is explicit, validates full outer draft and delegates once only for its type',async()=>{
  const strategy=c.createImageMultipleHotspotQuestionStrategy();expect(strategy.id).toBe('find-multiple-hotspots-owned-task-template-v1');
  expect(strategy.validateNormalize({responseContent:JSON.stringify(draft()),slots})).toEqual({...draft(),correctAnswer:null});
  expect(strategy.prompt({slots})).toContain(JSON.stringify(c.imageMultipleHotspotQuestionDraftSchema({slots})));
  const context={questionConfig:{questionType:'find-multiple-hotspots'}};await strategy.generate(context);expect(generateOwnedMediaQuestion).toHaveBeenCalledWith(context);
  const before=generateOwnedMediaQuestion.mock.calls.length;await expect(strategy.generate({questionConfig:{questionType:'ordering'}})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT'});
  expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(before);
  expect(c.imageMultipleHotspotQuestionGenerationContract).toMatchObject({type:'find-multiple-hotspots',schemaName:'image_multiple_hotspot_question_task_text',strategyVersion:'find-multiple-hotspots-owned-task-template-v1'});
});
