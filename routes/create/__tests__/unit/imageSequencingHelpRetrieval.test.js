import fs from 'node:fs/promises';
import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

describe('Image Sequencing owned-template CREATE Guide retrieval', () => {
  test.each([
    ['Image Sequencing GAMIFY teacher-owned saved template Standalone Mixed Activity Column Book Question Set excluded', 'question-types', 'Image Sequencing with a saved image template', 'Column, Interactive Book and Question Set exclude it'],
    ['Image Sequencing existing task one single line 1–2000 plain text same visual ordering target no generated image key', 'question-types', 'Image Sequencing with a saved image template', 'keeps the same visual ordering target'],
    ['Image Sequencing 3–100 real images correct source order captions alternate task optional recordings licenses protected', 'question-types', 'Image Sequencing with a saved image template', 'native title, metadata and licenses stay protected'],
    ['图片排序题 教师已有图片正确顺序 AI只改原任务说明 不生成图片 不推断答案', 'question-types', 'Image Sequencing with a saved image template', 'AI 只改原任务说明，不生成图片或推断答案'],
    ['Image Sequencing Check positional points partial credit Retry Resume Show Solution null written key graded', 'question-types', 'Image Sequencing with a saved image template', 'A null separate written key does not make the activity ungraded'],
    ['Image Sequencing historical manual task longer2000 official editor source refused save reload new pin recovery', 'question-types', 'Image Sequencing with a saved image template', 'Legal historical manual text may remain longer'],
    ['Image Sequencing Revise with AI protected baseline + @ text PDF DOCX sources Accept changes reload one task slot', 'h5p-studio', 'Revising Image Sequencing task instructions', 'Attach processed text, PDF or DOCX materials'],
    ['图片排序对话 保留教师图片正确顺序图注可选录音 只修改原任务说明', 'h5p-studio', 'Revising Image Sequencing task instructions', '图片排序对话保留教师图片、正确顺序、图注和可选录音'],
    ['Image Sequencing New blank activity three images correct order captions task Save Preview optional audio', 'h5p-studio', 'Revising Image Sequencing task instructions', 'add at least three real images in the correct order'],
    ['Image Sequencing manual Blueprint GAMIFY Saved Studio activity Use saved media template image positions audio files count one Standalone', 'quiz-blueprint', 'Selecting an Image Sequencing image template', 'Standalone requires one row with count one'],
    ['Image Sequencing missing foreign wrong-type pins save generation before existing replaced immutable source edit delete restore', 'quiz-blueprint', 'Selecting an Image Sequencing image template', 'before any existing questions are replaced'],
    ['图片排序蓝图 固定教师图片模板 AI只改说明不改图片顺序或答案', 'quiz-blueprint', 'Selecting an Image Sequencing image template', '图片排序蓝图需要固定教师图片模板'],
    ['Image Sequencing Review outer Task description2000 Explanation5000 native instructions unchanged regenerate saved activity image positions', 'review-and-export', 'Reviewing template-based Image Sequencing', 'Saving these outer fields leaves the saved native ordering instructions unchanged'],
    ['Image Sequencing PDF Markdown Activity Notes captions images optional audio private IDs paths teacher ordering key no paper grade', 'review-and-export', 'Reviewing template-based Image Sequencing', 'They do not reproduce images, saved native instructions, captions, optional audio, private IDs/paths'],
    ['图片排序纸质导出 外层任务活动说明 不泄露教师排序答案私有路径', 'review-and-export', 'Reviewing template-based Image Sequencing', '不泄露教师排序答案或私有路径'],
    ['Image Sequencing H5P Advanced H5P Editor native title matching alias separate CREATE Learning Object name', 'review-and-export', 'Reviewing template-based Image Sequencing', "keep the teacher's native title and existing matching alias"]
  ])('retrieves scoped instructions, recovery and honest limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });

  test('current corpus reports54 registered and54 accepted scopes and retains the accepted sequencing milestone', async () => {
    const text = await fs.readFile(new URL('../../../../docs/help/question-types.md', import.meta.url), 'utf8');
    expect(text).toContain('54 registered question types');
    expect(text).toContain('54 have completed staged workflow acceptance');
    expect(text).toContain('Image Sequencing owned-image, Find Multiple Hotspots owned-diagram instruction, Virtual Tour owned-scene reading and Interactive Video owned-video reading workflows');
    const sources = await helpKnowledgeService.retrieve('Image Sequencing completed staged acceptance saved image template normal generation saved Studio conversation', {}, 5);
    const source = sources.find(item => item.documentId === 'question-types' && item.section === 'Image Sequencing with a saved image template');
    expect(source?.content).toContain('Normal generation and the saved Studio conversation have completed staged acceptance');
    expect(source?.content).toContain('keeps the same visual ordering target');
    expect(source?.content).not.toContain('verification is in progress');
  });
});
