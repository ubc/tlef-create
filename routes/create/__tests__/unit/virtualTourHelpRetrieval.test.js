import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

describe('Virtual Tour accepted owned-scene reading help retrieval', () => {
  test.each([
  [
    "Virtual Tour (360) SUPPORT Standalone Mixed Column Interactive Book Question Set excluded",
    "question-types",
    "Virtual Tour with a saved scene template",
    "Column, Interactive Book and Question Set exclude it"
  ],
  [
    "Virtual Tour scene descriptions AdvancedText popup bodies multiline2000 aggregate12000 longer exactno-op",
    "question-types",
    "Virtual Tour with a saved scene template",
    "12,000-character aggregate reading budget"
  ],
  [
    "Virtual Tour ungraded root child Summary SingleChoiceSet practice Mixed denominator all scenes completion",
    "question-types",
    "Virtual Tour with a saved scene template",
    "child results are not an aggregated tour grade"
  ],
  [
    "虚拟漫游 已有场景 阅读弹窗 不生成媒体 不改导航 练习答案",
    "question-types",
    "Virtual Tour with a saved scene template",
    "AI 只改场景描述与已有阅读弹窗"
  ],
  [
    "Virtual Tour normal workflow saved Studio conversation completed staged workflow acceptance",
    "question-types",
    "Virtual Tour with a saved scene template",
    "normal workflow and saved Studio conversation have completed staged workflow acceptance"
  ],
  [
    "Virtual Tour saved Studio conversation completed staged acceptance reading teacher-owned scenes",
    "h5p-studio",
    "Revising Virtual Tour scene reading",
    "saved Studio conversation workflow has completed staged acceptance"
  ],
  [
    "Virtual Tour Revise with AI + @ processed text PDF DOCX candidate Accept changes protected baseline",
    "h5p-studio",
    "Revising Virtual Tour scene reading",
    "Attach processed **text, PDF or DOCX**"
  ],
  [
    "Virtual Tour refused source native title official editor Save reload new pin no silent repair",
    "h5p-studio",
    "Revising Virtual Tour scene reading",
    "AI does not silently repair the teacher source"
  ],
  [
    "虚拟漫游对话 附加课程资料 检查候选 接受更改",
    "h5p-studio",
    "Revising Virtual Tour scene reading",
    "检查候选后接受更改"
  ],
  [
    "Virtual Tour Manual Mode saved Studio activity Use saved media template scenes reading slots unique media file counts",
    "quiz-blueprint",
    "Selecting a Virtual Tour scene template",
    "unique media-file counts"
  ],
  [
    "Virtual Tour missing foreign wrong type immutable template save reload custom prompt null LO before replacement",
    "quiz-blueprint",
    "Selecting a Virtual Tour scene template",
    "before any existing questions are replaced"
  ],
  [
    "虚拟漫游蓝图 固定教师场景模板 缺少模板 不替换已有问题",
    "quiz-blueprint",
    "Selecting a Virtual Tour scene template",
    "缺少模板时不会替换已有问题"
  ],
  [
    "Virtual Tour Review Task description Explanation regeneration native preview existing scene bodies unchanged",
    "review-and-export",
    "Reviewing template-based Virtual Tour reading",
    "leaves native scene descriptions and reading popups unchanged"
  ],
  [
    "Virtual Tour PDF Markdown Activity Notes no panorama popup private IDs child answers fabricated score",
    "review-and-export",
    "Reviewing template-based Virtual Tour reading",
    "private version IDs, child answers or a fabricated tour score"
  ],
  [
    "虚拟漫游纸质导出 私有场景 媒体路径 内嵌练习答案 不伪造评分",
    "review-and-export",
    "Reviewing template-based Virtual Tour reading",
    "不泄露私有场景、媒体路径或内嵌练习答案"
  ]
])('retrieves the exact workflow: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
});
