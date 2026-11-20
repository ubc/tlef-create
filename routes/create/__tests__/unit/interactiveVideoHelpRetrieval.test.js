import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

describe('Interactive Video accepted bounded owned-reading help', () => {
  test.each([
    ['Interactive Video SUPPORT Standalone Mixed saved video template completed staged acceptance',
      'question-types', 'Interactive Video with a saved video template', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['Interactive Video existing timed Text multiline 2000 Unicode 12000 longer unchanged original',
      'question-types', 'Interactive Video with a saved video template', '12,000-character aggregate reading/context budget'],
    ['Interactive Video teacher captions timing pause display positions navigation adaptivity questions feedback metadata protected',
      'question-types', 'Interactive Video with a saved video template', 'questions, answers, feedback, submission settings'],
    ['Interactive Video reading-only zero maximum no usable Submit answers automatic grade',
      'question-types', 'Interactive Video with a saved video template', 'do not supply an automatic grade'],
    ['Interactive Video manual grading pending unavailable native controls completed zero',
      'question-types', 'Interactive Video with a saved video template', 'pending human grading'],
    ['Interactive Video positive automatic root submission not child event answered snapshot video ended',
      'question-types', 'Interactive Video with a saved video template', 'not a child event, an answered snapshot or video-ended event'],
    ['Interactive Video native Column1.20 Course Presentation1.27 older normal Book pins Standalone',
      'question-types', 'Interactive Video with a saved video template', 'can natively contain this version'],
    ['交互视频 教师视频 定时Text正文 不听音频 不修改答案时间点',
      'question-types', 'Interactive Video with a saved video template', '不修改题目、答案或时间点'],
    ['Interactive Video Revise with AI protected baseline text PDF DOCX + @ candidate Accept changes',
      'h5p-studio', 'Revising Interactive Video reading', 'Adoption makes a protected baseline without an AI call'],
    ['Interactive Video saved Studio conversation all timed Text bodies 2000 12000 no new interactions',
      'h5p-studio', 'Revising Interactive Video reading', 'complete root/child metadata/licenses stay protected'],
    ['Interactive Video refused title media source official editor Save reload new saved media template',
      'h5p-studio', 'Revising Interactive Video reading', 'AI does not rewrite protected source fields'],
    ['交互视频对话 附加课程资料 检查候选 接受更改 不修改教师视频',
      'h5p-studio', 'Revising Interactive Video reading', '先保存教师视频，再附加课程资料'],
    ['Interactive Video Manual Mode SUPPORT Saved Studio activity Use saved media template reading slots video files submission',
      'quiz-blueprint', 'Selecting an Interactive Video template', 'these counts do not promise a score'],
    ['Interactive Video Blueprint standalone one row one activity custom prompt objective processed materials',
      'quiz-blueprint', 'Selecting an Interactive Video template', 'Standalone requires one row with count one'],
    ['Interactive Video immutable template Blueprint save reload Studio source edits deletion foreign before replacement',
      'quiz-blueprint', 'Selecting an Interactive Video template', 'before any existing questions are replaced'],
    ['交互视频蓝图 固定教师已有视频模板 不改答案 提交规则',
      'quiz-blueprint', 'Selecting an Interactive Video template', '不改视频、答案或提交规则'],
    ['Interactive Video Review Task description Explanation outer fields native timed Text unchanged regenerate',
      'review-and-export', 'Reviewing template-based Interactive Video reading', 'editing them leaves native timed Text bodies unchanged'],
    ['Interactive Video Review native Submit answers null authored key positive root grading no global Retry',
      'review-and-export', 'Reviewing template-based Interactive Video reading', 'rather than assuming a new global Retry button'],
    ['Interactive Video PDF Markdown Activity Notes no private media timed reading answers fabricated score',
      'review-and-export', 'Reviewing template-based Interactive Video reading', 'do not invent an automatic score'],
    ['交互视频纸质导出 外层任务 活动说明 不泄露定时阅读 教师答案 原生提交',
      'review-and-export', 'Reviewing template-based Interactive Video reading', '自动评分以原生提交为准']
  ])('retrieves the precise accepted bounded workflow: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
});
