import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from '@jest/globals';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import { isNonGradedStructuredActivity, usesStructuredActivityNotes, structuredActivityQuestionBlocks, structuredActivityAnswerBlocks } from '../../services/structuredTextExport.js';
import { imageMultipleHotspotQuestionOwnedFixture } from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';
const teacher=imageMultipleHotspotQuestionOwnedFixture(), privateId='c7'.repeat(12), task='Use the existing teacher diagram for the original hazard-finding task. 按教师原任务寻找已有热点。';
const question={_id:'find-multiple-hotspots-question',type:'find-multiple-hotspots',questionText:task,
 content:{nativeActivityVersionId:privateId,...structuredClone(teacher.source.parameters),secretAnswer:'保密区域坐标和答案',files:['private/secret-diagram.png']},
 correctAnswer:['PRIVATE_REGION_KEY','0,0,25,25'],explanation:'Check the saved teacher target and visual feedback in Preview. 请在互动预览核对视觉答案。',
 generationMetadata:{nativeTemplateVersionId:'e8'.repeat(12),sourceReferences:[{excerpt:'PRIVATE_COURSE_EXCERPT'}]}};
const dirs=[];afterEach(async()=>Promise.all(dirs.splice(0).map(d=>fs.rm(d,{recursive:true,force:true}))));
function noPrivate(text){const r=teacher.source.parameters.imageMultipleHotspotQuestion;for(const value of [privateId,'e8'.repeat(12),'nativeActivityVersionId','nativeTemplateVersionId',
 r.backgroundImageSettings.questionTitle,r.hotspotSettings.taskDescription,r.hotspotSettings.hotspotName,r.hotspotSettings.noneSelectedFeedback,r.hotspotSettings.alreadySelectedFeedback,
 ...r.hotspotSettings.hotspot.map(h=>h.userSettings.feedbackText),...teacher.files.keys(),'private/secret-diagram.png','保密区域坐标和答案','PRIVATE_REGION_KEY','0,0,25,25','PRIVATE_COURSE_EXCERPT'])expect(text).not.toContain(value);
 expect(text).not.toMatch(/computedSettings|numberHotspots|userSettings|feedbackText|\.png\b|(?:Score|Maximum score|Correct answer):|\b2\s*\/\s*2\b|ungraded/i);}
test('runtime graded activity notes retain outer task but never disclose teacher regionkey/geometry',()=>{
 expect(isNonGradedStructuredActivity(question.type)).toBe(false);expect(usesStructuredActivityNotes(question.type)).toBe(true);
 const text=structuredActivityAnswerBlocks(question).flatMap(b=>[b.title,...b.lines]).join('\n');expect(text).toContain(task);expect(text).toContain('partial credit');expect(text).toContain('Use Retry');expect(text).toContain('AI revises only the existing task instructions');expect(text).toContain('Check the visual answers in Preview');noPrivate(text);
});
test('question blocks direct learner to real native image regions and saved completion rule',()=>{const text=structuredActivityQuestionBlocks(question).flatMap(b=>[b.title,...b.lines]).join('\n');expect(text).toContain('Click the teacher-defined regions');expect(text).toContain('saved required count');expect(text).toContain('Open the interactive activity');noPrivate(text);});
test.each(['questions','answers','combined'])('%s Markdown with bilingual outer text has no private image/region key or fake paper score',mode=>{
 const text=renderMarkdownQuestion(question,0,mode);expect(text).toContain(task);expect(text).toContain('Type: Find Multiple Hotspots');expect(text).not.toContain('### Answer\n');noPrivate(text);
 if(mode!=='answers')expect(text).toContain(String.raw`Saved multiple\-hotspot activity`);if(mode!=='questions'){expect(text).toContain('### Activity Notes');expect(text).toContain('partial credit');expect(text).toContain('请在互动预览核对视觉答案。');}
});
test.each(['questions','answers','combined'])('actual%s PDF extracts English+CJK without source task, flags, geometry or image paths',async mode=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'create-multiple-hotspot-print-'));dirs.push(dir);const filename=path.join(dir,mode+'.pdf');await createPDFExport({name:'Multiple-region handout 多热点活动',questions:[question]},filename,mode);
 const doc=await getDocument({data:new Uint8Array(await fs.readFile(filename)),useSystemFonts:false}).promise;let text='';try{for(let page=1;page<=doc.numPages;page++)text+=(await(await doc.getPage(page)).getTextContent()).items.map(i=>i.str).join(' ')+'\n';}finally{await doc.destroy();}
 text=text.replace(/\s+/g,' ');expect(text).toContain('Use the existing teacher diagram for the original hazard-finding task.');expect(text).toContain('按教师原任务寻找已有热点。');expect(text).not.toContain('\u0000');expect(text).not.toContain('Answer:');noPrivate(text);
 if(mode!=='answers')expect(text).toContain('Saved multiple-hotspot activity');if(mode!=='questions'){expect(text).toContain('Activity notes:');expect(text).toContain('partial credit');expect(text).toContain('请在互动预览核对视觉答案。');}
});
