import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

describe('Collage and Image Slider bounded owned-description help', () => {
  test.each([
    ['Collage Image Slider completed staged acceptance normal generation saved Studio conversation', 'question-types', 'Collage and Image Slider with saved images', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['Collage Image Slider SUPPORT saved images alternative hover existing descriptions', 'question-types', 'Collage and Image Slider with saved images', 'does not interpret images or create pictures'],
    ['Collage Image Slider 255 UTF16 emoji Unicode normalization aggregate8000 single line', 'question-types', 'Collage and Image Slider with saved images', '8,000 characters across all revised descriptions'],
    ['Image Slider decorative hover hidden alternative text missing hover not invented', 'question-types', 'Collage and Image Slider with saved images', 'hover text on a decorative Slider image'],
    ['Collage hidden clips protected layout order crop licenses metadata activity titles', 'question-types', 'Collage and Image Slider with saved images', 'clips outside the current layout remain protected'],
    ['Collage Image Slider ungraded navigation no answer key no Retry Mixed points', 'question-types', 'Collage and Image Slider with saved images', 'Both resources are **ungraded**'],
    ['Collage Image Slider Revise with AI adoption protected baseline attach text PDF DOCX + @', 'h5p-studio', 'Revising Collage and Image Slider descriptions', 'Adoption creates a protected baseline without a model call'],
    ['Collage Image Slider candidate read only description list Accept changes saved version reload', 'h5p-studio', 'Revising Collage and Image Slider descriptions', 'before **Accept changes**'],
    ['Image Slider older version candidate actual description list unavailable reload no substitute', 'h5p-studio', 'Revising Collage and Image Slider descriptions', 'version being viewed'],
    ['Collage alternative text accessibility hover pointing device review list', 'h5p-studio', 'Revising Collage and Image Slider descriptions', 'mainly for assistive technology'],
    ['Collage Image Slider 仅精炼 教师已有 替代文字 悬停文字 不生成图片', 'h5p-studio', 'Revising Collage and Image Slider descriptions', '不添加空缺文字'],
    ['Collage Image Slider Manual Mode SUPPORT Saved Studio activity Use saved media template', 'quiz-blueprint', 'Selecting a Collage or Image Slider template', '**Use saved media template**'],
    ['Collage Image Slider Column Interactive Book Standalone Mixed Activity not Question Set Course Presentation', 'quiz-blueprint', 'Selecting a Collage or Image Slider template', 'Question Set and Course Presentation do not admit'],
    ['Collage Image Slider Blueprint saved immutable pin reload completed materials missing foreign before replacement', 'quiz-blueprint', 'Selecting a Collage or Image Slider template', 'before paid generation or replacement'],
    ['Collage Image Slider source refused correct editor Save reload new saved template manual capacity', 'quiz-blueprint', 'Selecting a Collage or Image Slider template', 'manual authoring remains available'],
    ['Collage Image Slider Review Task description Explanation outer fields regenerate native descriptions', 'review-and-export', 'Reviewing Collage and Image Slider descriptions', 'leaves the saved native descriptions unchanged'],
    ['Collage Image Slider read only selected saved version descriptions unavailable no old list fallback', 'review-and-export', 'Reviewing Collage and Image Slider descriptions', 'rather than substituting an old list'],
    ['Collage Image Slider PDF Markdown Activity Notes private descriptions media paths version IDs', 'review-and-export', 'Reviewing Collage and Image Slider descriptions', 'do not reproduce private descriptions or images'],
    ['Collage Image Slider reviewing native navigation ungraded no submitted score Retry answer key', 'review-and-export', 'Reviewing Collage and Image Slider descriptions', 'do not create a submitted score'],
    ['拼图 图片滑块 纸质导出 活动说明 所选版本 只读列表 原生预览', 'review-and-export', 'Reviewing Collage and Image Slider descriptions', '纸质导出只保留外层任务和活动说明']
  ])('retrieves the specific workflow: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
});
