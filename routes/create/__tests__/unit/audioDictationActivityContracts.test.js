import {expect,test} from '@jest/globals';
import * as c from '../../services/audioDictationActivityContracts.js';
const slots=[{id:'teacher-instructions',kind:'description',text:'Listen and write the original teacher words.',path:['taskDescription'],maxLength:2000}];
const draft=()=>({questionText:'Practice the existing listening task.',explanation:'Source-grounded instructions without audio inspection.',content:{textPatches:[{slotId:slots[0].id,text:'Listen to the teacher recordings.\nWrite what you hear.'}]}});
test('new ref-only identity retains runtime grading without legacy transcript or microphone generation',()=>{
 expect(c.AUDIO_DICTATION_TYPE).toBe('audio-dictation');expect(c.AUDIO_DICTATION_DEFINITION).toMatchObject({library:'H5P.Dictation 1.3',purpose:'assess',graded:true,containers:['standalone','mixed-activity']});
 expect(c.normalizeAudioDictationContent({nativeActivityVersionId:'ABCDEF012345ABCDEF012345'})).toEqual({nativeActivityVersionId:'abcdef012345abcdef012345'});
 expect(c.normalizeAudioDictationDraft(draft(),{slots})).toMatchObject({correctAnswer:null,content:draft().content});expect(c.AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE).toContain('no microphone');
});
test.each([{sentences:[]},{nativeActivityVersionId:'bad'},{nativeActivityVersionId:'abcdef012345abcdef012345',sample:'new.wav'},null])('raw ref rejects unsupported content %j',v=>expect(()=>c.normalizeAudioDictationContent(v)).toThrow());
test('read defaults accept only real empty Mongoose fields',()=>{
 expect(c.normalizeAudioDictationContent({nativeActivityVersionId:'abcdef012345abcdef012345',sentences:[],selectionMode:'single'},{strict:false})).toEqual({nativeActivityVersionId:'abcdef012345abcdef012345'});
 expect(()=>c.normalizeAudioDictationContent({nativeActivityVersionId:'abcdef012345abcdef012345',sentences:[{text:'key'}]},{strict:false})).toThrow();
});
test.each([v=>v.content={sentences:[{sample:'fake.wav',text:'key'}]},v=>v.content.textPatches=[],v=>v.content.textPatches.push({...v.content.textPatches[0]}),v=>v.content.textPatches[0].slotId='other',v=>v.content.textPatches[0].path=['sentences',0,'text'],v=>v.correctAnswer='new key',v=>delete v.explanation,v=>v.questionText='',v=>v.content.textPatches[0].text='',v=>v.content.textPatches[0].text='<p>HTML</p>',v=>v.content.textPatches[0].text='Use https://example.test/audio',v=>v.content.textPatches[0].text='x'.repeat(2001),v=>v.content.textPatches[0].text='\ud800'])('full strict outer parser rejects malformed/over-authoritative draft %#',mutate=>{const v=draft();mutate(v);expect(()=>c.normalizeAudioDictationDraft(v,{slots})).toThrow();});
test('bounded schema is full outer with the exact one opaque ID, not bare native content',()=>{
 const s=c.audioDictationDraftSchema({slots});expect(s.required).toEqual(['questionText','explanation','content']);expect(s.properties.content.properties.textPatches).toMatchObject({minItems:1,maxItems:1,items:{additionalProperties:false,properties:{slotId:{enum:['teacher-instructions']},text:{minLength:1,maxLength:2000}}}});
 expect(()=>c.normalizeAudioDictationDraft({textPatches:draft().content.textPatches},{slots})).toThrow();
 expect(c.normalizeAudioDictationSlotText('  cafe\u0301\r\n听原音频。  ','description')).toBe('café\n听原音频。');expect(()=>c.normalizeAudioDictationSlotText('x','transcript')).toThrow();expect(c.normalizeAudioDictationSlotText('&'.repeat(2000),'description')).toHaveLength(2000);
});
test('both review/prompt contexts retain original task and source/repetition evidence without paths or transcript keys',()=>{
 const template={slots,parameters:{sentences:[{sample:[{path:'PRIVATE_PATH'}],text:'PRIVATE_KEY'}]},metadata:{title:'PRIVATE_TITLE'}};
 const p=c.buildAudioDictationGenerationPrompt({template,questionConfig:{relevantContent:[{content:'Source facts about listening.'}],previousQuestions:[{questionText:'Earlier practice.'}]}});
 expect(p).toContain('FULL OUTER RESPONSE JSON SCHEMA:');expect(p).toContain('Earlier practice.');expect(p).toContain('Source facts about listening.');expect(p).toContain(slots[0].text);expect(p).not.toMatch(/PRIVATE_PATH|PRIVATE_KEY|PRIVATE_TITLE/);
 const r=c.audioDictationGenerationContract.reviewContext(template);expect(r).toContain('TRUSTED ORIGINAL TEACHER TASK');expect(r).toContain(slots[0].text);expect(r).not.toMatch(/PRIVATE_PATH|PRIVATE_KEY/);
});
test.each(['Change the transcription answers.','Modify the transcription key.','Rewrite transcription words.','Edit the native transcripts.','Change the expected words.','Change the dictated words.','修改听写答案','更改听写的标准答案','重写转录文本','Change the audio.','Change the original teacher transcript.','Replace both audio recordings.','Change scoring.','Change the question title.','Rewrite the transcript.','Add a slower recording.','Replace the answer key.','Change sentence descriptions.','Revise feedback.','Shuffle the sentences.','Disable Retry.','Rename the activity title.','Listen to the audio.','修改音频','更换答案','修改标题','Do not change audio; then rewrite the transcript.'])('protected positive request denied: %s',v=>expect(c.audioDictationRequestChangesProtectedFields(v)).toBe(true));
test.each(['Revise only the task instructions.','Do not change audio or transcripts.','Preserve the teacher answers and feedback.','Ask learners to listen to the existing audio.','不要修改音频和答案。只改任务说明。','Do not transcribe the audio.','Do not change the transcription answers.','不要修改听写答案。只改任务说明。'])('instruction-only or explicit preservation allowed: %s',v=>expect(c.audioDictationRequestChangesProtectedFields(v)).toBe(false));
