import { expect, jest, test } from '@jest/globals';
const generateOwnedMediaQuestion = jest.fn(async context=>({success:true,context}));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js',()=>({generateOwnedMediaQuestion}));
const c=await import('../../services/imageSequencingActivityContracts.js');
const id='507f1f77bcf86cd799439014', slots=[{id:'opaque-ordering-task',kind:'description',path:['taskDescription'],
  text:'Arrange the existing teacher images in their original source order.',maxLength:2000,label:'Image-ordering task instructions'}];
const draft=()=>({questionText:'Use the existing teacher image sequence to recall the course process.',explanation:'Selected course facts ground the revised wording; teacher order stays unchanged.',
  content:{textPatches:[{slotId:slots[0].id,text:'Recall the course process while arranging the existing teacher images in their original source order.'}]}});
const reject=operation=>expect(operation).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));

test('owned-template contract declares exact template-only GAMIFY scored identity and no model-owned key',()=>{
  expect(c.IMAGE_SEQUENCING_TYPE).toBe('image-sequencing');expect(c.IMAGE_SEQUENCING_DEFINITION).toMatchObject({library:'H5P.ImageSequencing 1.1',label:'Image Sequencing',
    purpose:'gamify',graded:true,requiresNativeTemplate:true,dependencies:['H5P.ImageSequencing'],containers:['standalone','mixed-activity']});
  expect(c.deriveImageSequencingAnswer()).toBeNull();expect(c.IMAGE_SEQUENCING_TEMPLATE_LIMITS).toEqual({minImages:3,maxImages:100});
  expect(c.IMAGE_SEQUENCING_TEXT_LIMITS).toEqual({description:2000});expect(c.isImageSequencingType('ordering')).toBe(false);
  expect(c.IMAGE_SEQUENCING_DEFINITION.review).toContain('root answered');expect(c.IMAGE_SEQUENCING_DEFINITION.review).toContain('human-uncertified');
});
test('single-line2000 bounds count both raw and NFC UTF16 without folding lines',()=>{
  expect(c.normalizeImageSequencingSlotText(' Cafe\u0301 & 中文🙂 2 < 3 ','description')).toBe('Café & 中文🙂 2 < 3');
  expect(c.normalizeImageSequencingSlotText('中'.repeat(2000),'description')).toHaveLength(2000);
  expect(c.normalizeImageSequencingSlotText('🙂'.repeat(1000),'description')).toHaveLength(2000);
  expect(c.normalizeImageSequencingSlotText('e\u0301'.repeat(1000),'description')).toHaveLength(1000);
  expect(c.normalizeImageSequencingExplanation(undefined)).toBeUndefined();expect(c.normalizeImageSequencingExplanation(' ')).toBe('');
  expect(c.normalizeImageSequencingExplanation('中'.repeat(5000))).toHaveLength(5000);
});
test.each([undefined,null,1,{},[],'',' ','<b>Order</b>','https://example.test','mailto:teacher','www.example.test','javascript:x','data:text/plain,x','file:x','blob:x',
  '\ud800','\udc00','\u0000','\u007f','line\nline','line\rline','line\r\nline','line\u2028line','line\u2029line','中'.repeat(2001),'e\u0301'.repeat(1001),'\u0344'.repeat(1001)])
('unsupported task-slot text rejected %#',value=>reject(()=>c.normalizeImageSequencingSlotText(value,'description')));
test.each(['caption','alt','header',undefined])('only the existing description kind is editable %#',kind=>reject(()=>c.normalizeImageSequencingSlotText('Source task',kind)));
test('reference-only API and known harmless read defaults stay separate from native authority',()=>{
  expect(c.normalizeImageSequencingContent({nativeActivityVersionId:id.toUpperCase()})).toEqual({nativeActivityVersionId:id});
  expect(c.normalizeImageSequencingContent({nativeActivityVersionId:id,options:[],cards:[],selectionMode:'single'},{strict:false})).toEqual({nativeActivityVersionId:id});
  for(const value of [{},{nativeActivityVersionId:'../image'},{nativeActivityVersionId:id,cards:[]},{nativeActivityVersionId:id,sequenceImages:[]},
    {nativeActivityVersionId:id,taskDescription:'source'},{nativeActivityVersionId:id,nativeTemplateVersionId:id}])reject(()=>c.normalizeImageSequencingContent(value));
  reject(()=>c.normalizeImageSequencingContent({nativeActivityVersionId:id,unknown:[]},{strict:false}));
  reject(()=>c.normalizeImageSequencingContent({nativeActivityVersionId:id,options:[1]},{strict:false}));
});
test('full outer model schema is bounded and exact; inventory cannot raise limits',()=>{
  const input=draft();expect(c.normalizeImageSequencingDraft('```json\n'+JSON.stringify(input)+'\n```',{slots})).toEqual({...input,correctAnswer:null});
  const schema=c.imageSequencingDraftSchema({slots:[{...slots[0],maxLength:50000}]});
  expect(schema).toMatchObject({additionalProperties:false,required:['questionText','explanation','content']});
  expect(schema.properties.content.properties.textPatches).toMatchObject({minItems:1,maxItems:1,items:{additionalProperties:false,required:['slotId','text'],
    properties:{slotId:{enum:[slots[0].id]},text:{minLength:1,maxLength:2000,pattern:'^[^\\r\\n\\u2028\\u2029]*$'}}}});
});
test.each([v=>v.content,v=>({params:v.content}),v=>({...v,correctAnswer:[0,1,2]}),v=>({...v,questionText:''}),v=>({...v,explanation:''}),
  v=>({...v,score:3}),v=>({...v,content:{nativeActivityVersionId:id}}),v=>({...v,content:{textPatches:[]}}),
  v=>({...v,content:{textPatches:[v.content.textPatches[0],v.content.textPatches[0]]}}),v=>({...v,content:{textPatches:[{slotId:'foreign',text:'Source'}]}}),
  ...['path','sequenceImages','imageDescription','audio','order','correct','behaviour','metadata','subContentId'].map(key=>v=>({...v,content:{textPatches:[{...v.content.textPatches[0],[key]:'forged'}]}}))])
('incomplete/native/foreign/key-bearing model draft rejected %#',change=>reject(()=>c.normalizeImageSequencingDraft(change(draft()),{slots})));
test.each([undefined,[],[slots[0],slots[0]],[{...slots[0],kind:'caption'}],...['','has space','native/path','x'.repeat(151)].map(id=>[{...slots[0],id}])])
('trusted inventory requires one safe opaque description ID %#',slots=>reject(()=>c.imageSequencingDraftSchema({slots})));
test('prompt and review expose original task before long LO, source/history, and no protected field inventory',()=>{
  const template={slots:[{...slots[0],path:['SECRET_PATH'],caption:'SECRET_CAPTION',audio:'SECRET_AUDIO'}],parameters:'SECRET_NATIVE',metadata:'SECRET_LICENSE'};
  const prompt=c.buildImageSequencingGenerationPrompt({template,questionConfig:{learningObjective:{text:'LONG_LO'.repeat(2000)},relevantContent:[{content:'SOURCE_FACT'}],
    customPrompt:'CUSTOM',instructorPrompt:'OVERRIDE',previousQuestions:[{type:'essay',questionText:'PRIOR_TASK',explanation:'PRIOR_EXPLANATION'}]}});
  for(const term of ['SOURCE_FACT','CUSTOM','OVERRIDE','PRIOR_TASK','PRIOR_EXPLANATION',slots[0].id,slots[0].text])expect(prompt).toContain(term);
  for(const secret of ['SECRET_PATH','SECRET_CAPTION','SECRET_AUDIO','SECRET_NATIVE','SECRET_LICENSE'])expect(prompt).not.toContain(secret);
  expect(prompt.indexOf('originalTeacherTask')).toBeLessThan(prompt.indexOf('LONG_LO'));
  expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(c.imageSequencingDraftSchema({slots}));
  const context=c.imageSequencingGenerationContract.reviewContext({slots});expect(context).toContain(slots[0].text);expect(context).toContain('maxLength":2000');
  expect(c.IMAGE_SEQUENCING_NATIVE_TASK_REVIEW_SCOPE).toContain('All six');expect(c.IMAGE_SEQUENCING_NATIVE_TASK_REVIEW_SCOPE).toContain('inherited visible text contradictions');
  expect(c.IMAGE_SEQUENCING_NATIVE_REVIEW_GUIDANCE).toContain('application-merged');
});
test.each(['Reorder the images.','Sort the teacher images by date.','Change the original order.','Change the source order.','Change the correct source order.','Replace the teacher source order.','Infer the correct order.','Change the image descriptions.',
  'Replace the audio.','Generate new images.','Change the visual target.','Rename the native activity.','Change the content title.','Disable retry.','Edit the translations.',
  '修改图片说明。','更换图片。','打乱图片。','修改顺序。','修改源顺序。','更改教师来源顺序。','修改教师标题。','识别图片。','关闭重试。',
  'Do not inspect images, change the target.','Do not change captions; reorder the images.','Keep the pictures but change the order.'])
('positive protected request is refused before model %#',request=>expect(c.imageSequencingRequestChangesProtectedFields(request)).toBe(true));
test.each(['Revise the existing task wording using the selected course facts.','Do not change images. Do not change the target.',
  'Do not reorder images or change captions.','Do not change the source order.','不要修改源顺序。','Ask learners to arrange the existing teacher images in the original source order.',
  'Tell students to sort the existing teacher images using the unchanged ordering task.','让学生排列现有图片，保持教师原有顺序。','不要修改图片。不要更换音频。'])
('preservation or learner instructions remain allowed %#',request=>expect(c.imageSequencingRequestChangesProtectedFields(request)).toBe(false));
test('normal strategy is explicit, validates full outer draft and delegates once only for its type',async()=>{
  const strategy=c.createImageSequencingQuestionStrategy();expect(strategy.id).toBe('image-sequencing-owned-task-template-v1');
  expect(strategy.validateNormalize({responseContent:JSON.stringify(draft()),slots})).toEqual({...draft(),correctAnswer:null});
  expect(strategy.prompt({slots})).toContain(JSON.stringify(c.imageSequencingDraftSchema({slots})));
  const context={questionConfig:{questionType:'image-sequencing'}};await strategy.generate(context);expect(generateOwnedMediaQuestion).toHaveBeenCalledWith(context);
  const before=generateOwnedMediaQuestion.mock.calls.length;await expect(strategy.generate({questionConfig:{questionType:'ordering'}})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT'});
  expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(before);
  expect(c.imageSequencingGenerationContract).toMatchObject({type:'image-sequencing',schemaName:'image_sequencing_task_text',strategyVersion:'image-sequencing-owned-task-template-v1'});
});
