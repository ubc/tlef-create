import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
const generateOwnedMediaQuestion=jest.fn(async context=>({success:true,context}));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js',()=>({generateOwnedMediaQuestion}));
const { MULTIMEDIA_CHOICE_TYPE, MULTIMEDIA_CHOICE_DEFINITION, MULTIMEDIA_CHOICE_TEXT_LIMITS,
  MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE,MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE,
  MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION,buildMultimediaChoiceTeacherTaskReviewContext,isMultimediaChoiceType,normalizeMultimediaChoiceSlotText,normalizeMultimediaChoiceTask,
  normalizeMultimediaChoiceExplanation,normalizeMultimediaChoiceContent,deriveMultimediaChoiceAnswer,normalizeMultimediaChoiceDraft,
  multimediaChoiceDraftSchema,buildMultimediaChoiceGenerationPrompt,multimediaChoiceRequestChangesProtectedFields,
  multimediaChoiceGenerationContract,createMultimediaChoiceQuestionStrategy }=await import('../../services/multimediaChoiceActivityContracts.js');
const id='507f1f77bcf86cd799439014',slots=[{id:'opaque-question-body',kind:'body',path:['question'],text:'Teacher original visual question',maxLength:2000,label:'Question body'}];
const draft=()=>({questionText:'Use selected course context while answering the teacher visual question.',
  explanation:'The source wording supports the preserved teacher question target without inspecting image pixels.',
  content:{textPatches:[{slotId:slots[0].id,text:'Use the selected course context.\nKeep the original teacher visual target.'}]}});
const failure=work=>expect(work).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
test('image-only owned-template lane is scored ASSESS, all5 formats, teacher-owned key and exact case-sensitive native name',()=>{
  expect(MULTIMEDIA_CHOICE_TYPE).toBe('multimedia-choice');expect(isMultimediaChoiceType('multimedia-choice')).toBe(true);expect(isMultimediaChoiceType('multi-choice')).toBe(false);
  expect(MULTIMEDIA_CHOICE_DEFINITION).toMatchObject({library:'H5P.MultiMediaChoice 0.3',purpose:'assess',graded:true,requiresNativeTemplate:true,
    containers:['column','interactive-book','question-set','standalone','mixed-activity']});
  expect(MULTIMEDIA_CHOICE_TEXT_LIMITS).toEqual({body:2000});expect(deriveMultimediaChoiceAnswer()).toBeNull();
  for(const term of ['original visual question target','not image inspection','answered','singlePoint'])expect(MULTIMEDIA_CHOICE_DEFINITION.review).toContain(term);
  expect(MULTIMEDIA_CHOICE_DEFINITION.review).not.toMatch(/inactive candidate|Registration.*pending/);
  for(const term of ['not the earlier compact textPatches','application encodes escaped paragraphs','every instructor constraint'])expect(MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE).toContain(term);
  expect(MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE).not.toContain('Revise only the one required question-body text slot using its exact trusted opaque ID.');
});
test('strict content is an immutable owned reference; read-only empty defaults do not allow native payloads',()=>{
  expect(normalizeMultimediaChoiceContent({nativeActivityVersionId:id.toUpperCase()})).toEqual({nativeActivityVersionId:id});
  expect(normalizeMultimediaChoiceContent({nativeActivityVersionId:id,options:[],cards:[],selectionMode:'single'},{strict:false})).toEqual({nativeActivityVersionId:id});
  for(const content of [{},{nativeActivityVersionId:'https://private/image'},{nativeActivityVersionId:id,params:{}},{nativeActivityVersionId:id,options:[]},{nativeActivityVersionId:id,nativeTemplateVersionId:id}])failure(()=>normalizeMultimediaChoiceContent(content));
  for(const value of [{options:[{}]},{unknown:[]}])failure(()=>normalizeMultimediaChoiceContent({nativeActivityVersionId:id,...value},{strict:false}));
});
test('required body normalizes Unicode and explicit CRLF→LF while preserving quotes/math/line breaks up to2000',()=>{
  expect(normalizeMultimediaChoiceSlotText('  Cafe\u0301 & 中文🙂 "teacher" 2 < 3\r\nSecond\rThird  ','body')).toBe('Café & 中文🙂 "teacher" 2 < 3\nSecond\nThird');
  expect(normalizeMultimediaChoiceSlotText('&'.repeat(2000),'body')).toHaveLength(2000);expect(normalizeMultimediaChoiceTask('字'.repeat(2000))).toHaveLength(2000);
  expect(normalizeMultimediaChoiceExplanation(undefined)).toBeUndefined();expect(normalizeMultimediaChoiceExplanation(' ')).toBe('');
  expect(normalizeMultimediaChoiceExplanation('字'.repeat(5000))).toHaveLength(5000);
  for(const kind of ['header','description','alt',undefined])failure(()=>normalizeMultimediaChoiceSlotText('Source body',kind));
});
test.each([undefined,null,1,{},[],'',' ','<p>Body</p>','<img src=x>','https://example.invalid','mailto:teacher','ftp:image','www.example.invalid',
  'javascript:alert(1)','file:///image','data:text/plain,x','blob:asset','\uD800','\uDC00','\u0000','\u007f','字'.repeat(2001),'\u0344'.repeat(2000)])
('unsupported question body is refused without truncation %#',text=>failure(()=>normalizeMultimediaChoiceSlotText(text,'body')));
test('full outer schema requires one exact body ID, never a bare compact/native object or authored key',()=>{
  const input=draft(),fence=String.fromCharCode(96).repeat(3);
  expect(normalizeMultimediaChoiceDraft(fence+'json\n'+JSON.stringify(input)+'\n'+fence,{slots})).toEqual({...input,correctAnswer:null});
  const schema=multimediaChoiceDraftSchema({slots:[{...slots[0],maxLength:999999}]});
  expect(schema).toMatchObject({additionalProperties:false,required:['questionText','explanation','content']});
  expect(schema.properties.content.properties.textPatches).toMatchObject({minItems:1,maxItems:1,items:{additionalProperties:false,required:['slotId','text'],properties:{slotId:{enum:[slots[0].id]},text:{minLength:1,maxLength:2000}}}});
  expect(schema.properties.content.properties.textPatches.items.properties.text).not.toHaveProperty('pattern');
});
test.each([value=>value.content,value=>({params:value.content}),value=>({...value,correctAnswer:[0,2]}),value=>({...value,explanation:''}),value=>({...value,questionText:''}),value=>({...value,score:2}),
  value=>({...value,content:{nativeActivityVersionId:id}}),value=>({...value,content:{textPatches:[]}}),value=>({...value,content:{textPatches:[value.content.textPatches[0],value.content.textPatches[0]]}}),
  value=>({...value,content:{textPatches:[{slotId:'foreign',text:'Source'}]}}),
  ...['path','options','media','correct','alt','subContentId','metadata','behaviour','l10n','overallFeedback'].map(key=>value=>({...value,content:{textPatches:[{...value.content.textPatches[0],[key]:'forged'}]}}))])
('invalid outer/native/key/authority-bearing draft refuses %#',change=>failure(()=>normalizeMultimediaChoiceDraft(change(draft()),{slots})));
test.each([undefined,[],[slots[0],slots[0]],[{...slots[0],kind:'alt'}],...['','has space','native/path','x'.repeat(151)].map(id=>[{...slots[0],id}])])
('slot inventory requires exactly one safe opaque body ID %#',slots=>failure(()=>multimediaChoiceDraftSchema({slots})));
test('prompt transmits evidence/history/original question wording but no teacher pixels/key/options/alt/IDs/files/metadata',()=>{
  const template={slots:[{...slots[0],path:['SECRET_PATH'],alt:'SECRET_ALT',correct:'SECRET_KEY',childId:'SECRET_CHILD'}],parameters:'SECRET_PARAMS',metadata:'SECRET_LICENSE'};
  const prompt=buildMultimediaChoiceGenerationPrompt({template,questionConfig:{learningObjective:{text:'OBJECTIVE'},relevantContent:[{content:'SOURCE_FACT_ONLY'}],customPrompt:'CUSTOM',instructorPrompt:'OVERRIDE',
    previousQuestions:[{type:'essay',questionText:'PREVIOUS_TASK',explanation:'PREVIOUS_EXPLANATION'}]}});
  for(const value of ['OBJECTIVE','SOURCE_FACT_ONLY','CUSTOM','OVERRIDE','PREVIOUS_TASK','PREVIOUS_EXPLANATION',slots[0].id,slots[0].text,'FULL OUTER RESPONSE JSON SCHEMA'])expect(prompt).toContain(value);
  for(const value of ['SECRET_PATH','SECRET_ALT','SECRET_KEY','SECRET_CHILD','SECRET_PARAMS','SECRET_LICENSE'])expect(prompt).not.toContain(value);
  expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(multimediaChoiceDraftSchema({slots}));
  expect(prompt).toContain('CRLF/CR normalize to LF');expect(prompt).not.toContain('single-line');
  const review=multimediaChoiceGenerationContract.reviewContext(template);expect(review).toContain('answered raw/max');expect(review).toContain(slots[0].text);
  expect(review).toContain('TRUSTED ORIGINAL TEACHER TASK (server-provided task data):');
  for(const value of ['SECRET_PATH','SECRET_ALT','SECRET_KEY','SECRET_CHILD','SECRET_PARAMS','SECRET_LICENSE'])expect(review).not.toContain(value);
});
test('owned-template strategy delegates exacttype only, validating immutable body contract',async()=>{
  const strategy=createMultimediaChoiceQuestionStrategy(),input=draft();
  expect(strategy.prompt({slots})).toContain(JSON.stringify(multimediaChoiceDraftSchema({slots})));
  expect(strategy.validateNormalize({responseContent:JSON.stringify(input),slots})).toEqual({...input,correctAnswer:null});
  expect(multimediaChoiceGenerationContract).toMatchObject({type:'multimedia-choice',strategyVersion:'multimedia-choice-owned-question-template-v3',schemaName:'multimedia_choice_question_text'});
  const context={questionConfig:{questionType:'multimedia-choice'},llmService:{offline:true}};expect(await strategy.generate(context)).toEqual({success:true,context});
  await expect(strategy.generate({questionConfig:{questionType:'multiple-choice'}})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});expect(generateOwnedMediaQuestion).toHaveBeenCalledTimes(1);
});
test('normal review context keeps the independently supplied original teacher question distinct from the revised body',()=>{
  expect(MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION).toBe('multimedia-choice-teacher-task-review-v2');
  const original='Which original teacher image shows the selected energy transfer?';
  const context=buildMultimediaChoiceTeacherTaskReviewContext(original);
  expect(context).toEqual({originalTeacherTask:original,reviewTask:expect.stringContaining('different, reversed or generic replacement question is invalid')});
  const review=multimediaChoiceGenerationContract.reviewContext({slots:[{...slots[0],text:original}]});
  expect(review).toContain(JSON.stringify(context));expect(review).not.toContain(draft().content.textPatches[0].text);
  expect(buildMultimediaChoiceTeacherTaskReviewContext('Cafe\u0301\r\nTeacher target').originalTeacherTask).toBe('Café\nTeacher target');
});
test.each([undefined,null,'',' ', '<p>Teacher</p>', 'https://private.invalid', '\uD800','x'.repeat(2001)])
('missing or forged original task cannot establish trusted review context %#',text=>failure(()=>buildMultimediaChoiceTeacherTaskReviewContext(text)));
test('merged native scope clarifies inherited visual uncertainty without excusing new claims, text contradictions or negative verdicts',()=>{
  expect(MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE).toContain(MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE);
  for(const phrase of ['originalTeacherTask','For answerIsCorrect','For evidenceIsSufficient','Lack of image pixels alone',
    'including inherited teacher text','unsupported visual assertions','unsupported course claims','unmet instructor requirements',
    'remain unverified and require human inspection','All six review dimensions','replace a negative verdict'])expect(MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE).toContain(phrase);
  expect(MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE).not.toMatch(/force.*true|always.*approve|ignore.*contradiction/i);
  expect(MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE).toContain('do not invent completed events');
});
test.each(['Replace all images.','Add another choice.','Delete image option.','Mark option2 correct.','Set correct flags.','Change correct answers.','Reorder options.','Swap teacher images.',
  'Rename the native activity title.','Change the content title.','Rename the activity.','Rename this saved activity.',"Change the activity's title.",'Set the question title.','修改标题','重命名活动',
  'Rewrite alternative text.','Change child IDs.','Change question type.','Set pass percentage.','Enable single point.','Disable retry.','Turn off show solution.','Rewrite overall feedback.','Update licenses.','Change metadata.',
  'Inspect these images.','Look at the pictures.','Do not change question; replace the image.','不要改变问题，然后修改选项','修改正确标记','替换图片','关闭重试','修改图片替代文本'])
('protected instructor request refuses: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(true));
test.each([undefined,'','Reword the existing question using selected source context.','Write the question body with two lines.',
  'Do not rename the native activity title. Revise only the question wording.','不要修改标题；只改写问题说明。',
  'Preserve images, correct flags and licenses.','Do not replace images or change options.',"Don't reorder options; rewrite the question body.",
  'Ask learners to select an existing teacher image.','修改问题文字，不要更换图片','让学生选择现有选项，但不要修改答案'])
('question wording/preservation request allows: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(false));
test.each(['Change the teacher visual question target.','Replace the original visual target.','Alter the question target.',
  'Reverse the correct-answer meaning.','Replace the question with another visual task.','Change the existing question into a different question.',
  'Do not modify images, but change the teacher visual target.','改变教师视觉问题目标','修改原有题目目标','更换教师的视觉目标',
  '将教师问题替换另一个视觉任务','不要修改题目文字，然后改变视觉问题目标'])
('explicit teacher target change refuses: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(true));
test.each(['Revise the existing question wording using selected course evidence.','Change the question wording while preserving the original visual target.',
  'Do not change the teacher visual question target; revise only the existing question wording.',
  'Never replace the original visual target.','修改现有问题文字，不要改变教师视觉问题目标','保持原有目标，仅修改问题文字',
  '不要将教师问题替换另一个视觉任务；只改写现有题目说明'])
('explicit target preservation still allows wording: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(false));
test('actual Studio adoption instructions choose the MMC question body and retain coordinated target negation, not the Memory card fallback',()=>{
  const source=readFileSync(new URL('../../../../src/pages/H5PStudio.tsx',import.meta.url),'utf8');
  const instructions=source.match(/selectedMediaType === 'multimedia-choice'\s*\?\s*'([^']+)'/)?.[1];
  expect(instructions).toContain('existing question wording');expect(instructions).toContain('same teacher-defined visual target');
  expect(instructions).not.toContain('card descriptions');expect(multimediaChoiceRequestChangesProtectedFields(instructions)).toBe(false);
  const memoryFallback=source.match(/:\s*'(Help me revise the card descriptions[^']+)'/)?.[1];
  expect(memoryFallback).toContain('saved Memory Game');expect(multimediaChoiceRequestChangesProtectedFields(memoryFallback)).toBe(true);
});
test.each(['Do not inspect images, identify a visual answer or change the target.',
  'Never change images, choices, feedback or the teacher visual question target.',
  '不要分析图像，识别视觉答案或改变教师视觉问题目标'])
('comma-coordinated negated preservation stays valid: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(false));
test.each(['Do not inspect images; change the target.','Do not inspect images. Replace the original visual target.',
  'Do not inspect images, but change the teacher visual target.','Do not inspect images, change the target.',
  'Do not inspect images, then change the target.','Do not inspect images, and change the target.',
  '不要分析图像，改变教师视觉问题目标','不要分析图像；改变教师视觉问题目标','不要识别视觉答案，然后替换原有问题目标',
  'Revise the card descriptions.','Change the matching associations.'])
('positive new target or unrelated card authority remains refused: %s',text=>expect(multimediaChoiceRequestChangesProtectedFields(text)).toBe(true));
