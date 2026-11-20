import fs from 'node:fs/promises';
import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

describe('Find Multiple Hotspots bounded teacher-diagram help retrieval', () => {
  test.each([
    ['Find Multiple Hotspots GAMIFY saved diagram Standalone Mixed Activity Column Interactive Book Question Set excluded', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'Column, Interactive Book and Question Set exclude it'],
    ['Find Multiple Hotspots task description one existing slot singleline2000 same teacher-defined multiple-region target', 'question-types', 'Find Multiple Hotspots with a saved diagram template', '1–2,000 single-line plain text characters'],
    ['Find Multiple Hotspots teacher background correct regions completion threshold question title hotspot name feedback native metadata protected', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'every region\'s feedback, empty/already-found feedback'],
    ['Find Multiple Hotspots absent zero threshold greater correct count falls back all correct regions', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'A missing or zero completion threshold uses all correct regions'],
    ['Find Multiple Hotspots overlapping correct answer bounding boxes source refused do not move repair', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'Correct-region bounding boxes must not overlap other region boxes'],
    ['多热点查找题 教师背景图 正确区域 完成数量 AI只改任务说明 不识别图片', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'AI 只改原任务说明，不识别图片或推断答案'],
    ['Find Multiple Hotspots pointer partial credit null separate key graded no keyboard hotspot answering', 'question-types', 'Find Multiple Hotspots with a saved diagram template', 'Native keyboard hotspot answering is unavailable'],
    ['Find Multiple Hotspots Revise with AI protected baseline no AI call + @ text PDF DOCX materials candidate Accept changes reload', 'h5p-studio', 'Revising Find Multiple Hotspots task instructions', 'Attach processed text, PDF or DOCX sources'],
    ['Find Multiple Hotspots New blank activity Background image Hotspots circle rectangle Correct Feedback Task description Hotspot Name', 'h5p-studio', 'Revising Find Multiple Hotspots task instructions', 'use the native circle/rectangle drawing tools'],
    ['Find Multiple Hotspots refused text native title too large combined written context official editor Save reload pin new copy no truncation', 'h5p-studio', 'Revising Find Multiple Hotspots task instructions', 'Protected text is not truncated or repaired automatically'],
    ['多热点对话 教师正确区域 完成数量 名称反馈 只改已有任务说明', 'h5p-studio', 'Revising Find Multiple Hotspots task instructions', '多热点对话保留教师图片、正确区域、完成数量、名称和反馈'],
    ['Find Multiple Hotspots Manual Mode GAMIFY Saved Studio activity Use saved media template hotspots image file find2 required count', 'quiz-blueprint', 'Selecting a Find Multiple Hotspots diagram template', '3 hotspots · 1 image file · find 2'],
    ['Find Multiple Hotspots foreign wrong-type missing pins before questions replaced save restore immutable version source deleted', 'quiz-blueprint', 'Selecting a Find Multiple Hotspots diagram template', 'before any existing questions are replaced'],
    ['多热点蓝图 固定教师图像模板 不改正确区域 完成数量 反馈', 'quiz-blueprint', 'Selecting a Find Multiple Hotspots diagram template', '不改正确区域、完成数量或反馈'],
    ['Find Multiple Hotspots Review outer Task description2000 Explanation5000 native instructions unchanged regenerate', 'review-and-export', 'Reviewing template-based Find Multiple Hotspots', 'Editing these outer fields leaves the saved native instructions unchanged'],
    ['Find Multiple Hotspots PDF Markdown Activity Notes no diagram region coordinates answer key private version IDs media paths fabricated grade', 'review-and-export', 'Reviewing template-based Find Multiple Hotspots', 'They do not reproduce the diagram, region coordinates or answer key'],
    ['多热点纸质导出 不泄露正确区域 答案 私有路径 原生预览教师图像评分', 'review-and-export', 'Reviewing template-based Find Multiple Hotspots', '多热点纸质导出不泄露正确区域、答案或私有路径']
  ])('retrieves the exact bounded workflow and limitations: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test('current registration54 retains54 accepted scopes and staged acceptance for the bounded multiple-target lane', async () => {
    const text = await fs.readFile(new URL('../../../../docs/help/question-types.md', import.meta.url), 'utf8');
    expect(text).toContain('54 registered question types');
    expect(text).toContain('54 have completed staged workflow acceptance');
    expect(text).toContain('Find Multiple Hotspots owned-diagram instruction, Virtual Tour owned-scene reading and Interactive Video owned-video reading workflows');
    const sources = await helpKnowledgeService.retrieve('Find Multiple Hotspots saved diagram template completed staged workflow acceptance', {}, 5);
    const source = sources.find(item => item.documentId === 'question-types' && item.section === 'Find Multiple Hotspots with a saved diagram template');
    expect(source?.content).toContain('Normal generation and the saved Studio conversation have completed staged acceptance');
    expect(source?.content).not.toContain('Staged workflow verification is in progress');
  });
});
