import { describe, expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';
import { answerHelpQuestion } from '../../services/helpChatService.js';

describe('CREATE Guide knowledge retrieval', () => {
  test('finds the stop action for a running generation task', async () => {
    const sources = await helpKnowledgeService.retrieve('Stop generation running batch progress panel service restart', {}, 5);
    expect(sources.some(source => source.documentId === 'quiz-blueprint'
      && source.content.includes('**Stop generation**'))).toBe(true);
  });

  test('finds how to download several Standalone activities as separate H5P files', async () => {
    const sources = await helpKnowledgeService.retrieve('Standalone Preview activity Export to H5P Select all Download selected separate files', {}, 5);
    expect(sources.some(source => source.documentId === 'review-and-export'
      && source.section === 'Standalone activities'
      && source.content.includes('Each selected activity downloads as a separate .h5p file'))).toBe(true);
  });

  test('retrieves the AI review switch instructions for testing question generation', async () => {
    const sources = await helpKnowledgeService.retrieve('AI review switch turn off test generation AI review skipped Generate Questions Blueprint', {}, 5);
    expect(sources.some(source => source.documentId === 'quiz-blueprint' && source.section === 'Generate questions'
      && source.content.includes('AI review skipped'))).toBe(true);
  });

  test('retrieves the Find the Words recovery for a mismatched learning objective', async () => {
    const sources = await helpKnowledgeService.retrieve('Find the Words word search draft did not follow the instructions vocabulary objective explain calculate compare', {}, 5);
    expect(sources.some(source => source.documentId === 'quiz-blueprint' && source.section === 'Plan a Find the Words activity'
      && source.content.includes('link a focused vocabulary objective'))).toBe(true);
  });

  test.each([
    ['Extract images from uploaded materials PDF first12 whole-page images not crop individual figures', 'materials', 'Extract images from uploaded materials', 'first 12 pages'],
    ['Extract images from uploaded materials DOCX embedded PNG JPEG body captions remote SVG headers footers', 'materials', 'Extract images from uploaded materials', 'actual embedded **PNG or JPEG**'],
    ['Extract images from uploaded materials older upload retained original Reload material images partial skipped', 'materials', 'Extract images from uploaded materials', 'Extract images from'],
    ['上传材料看图出题 PDF整页图 DOCX真实内嵌图片 旧材料 提取 部分页面', 'materials', 'Extract images from uploaded materials', '部分提取不代表所有页面都已检查'],
    ['Material-image Multiple Choice Single answer no saved H5P template actual pixels independent same image answer', 'question-types', 'Material-image Multiple Choice', 'independently reviews the exact same image and answer'],
    ['Material-image Multiple Choice unreadable ambiguous nonvisual rejects no automatic text fallback paid retry', 'question-types', 'Material-image Multiple Choice', 'does not automatically fall back to text-only generation'],
    ['Material-image Multiple Choice normal Column Interactive Book Question Set Mixed Activity no new Standalone54', 'question-types', 'Material-image Multiple Choice', 'does not add Multiple Choice to the normal **Standalone** menu'],
    ['材料图片选择题 真正看图 同一图片独立复核 首批单答案文字选项 不自动生图', 'question-types', 'Material-image Multiple Choice', '用同一图片独立复核答案'],
    ['Choose a material image in the Blueprint Manual Mode Single answer Use material image actual thumbnail no template', 'quiz-blueprint', 'Choose a material image in the Blueprint', 'Only materials currently assigned to this Learning Object'],
    ['Choose a material image in the Blueprint Save Plan changed saved image unavailable multiple answers clears', 'quiz-blueprint', 'Choose a material image in the Blueprint', 'Choosing **Multiple answers** or another type clears the image selection'],
    ['蓝图看图出题 Manual Mode 单答案 Use material image 已分配真实缩略图 无需手工H5P模板 失效图片阻止生成', 'quiz-blueprint', 'Choose a material image in the Blueprint', '失效图片会阻止生成'],
    ['Image-based questions in conversation native Multiple Choice attach PDF DOCX actual thumbnail plan always approval', 'h5p-studio', 'Image-based questions in conversation', 'Image-based plans always wait for your approval'],
    ['Image-based questions in conversation Accept plan generate candidate Accept changes native standalone independent Learning Object', 'h5p-studio', 'Image-based questions in conversation', 'Accept plan & generate'],
    ['AI 对话看图出题 PDF DOCX 可批准计划 图片来源 看不清停止', 'h5p-studio', 'Image-based questions in conversation', '没有图片或看不清时停止'],
    ['Reviewing material-image questions image question options key feedback read-only Edit Regenerate new Blueprint', 'review-and-export', 'Reviewing material-image questions', 'Per-question **Edit** and **Regenerate** are unavailable'],
    ['Reviewing material-image questions PDF Markdown blocked required diagram H5P export native preview score Retry', 'review-and-export', 'Reviewing material-image questions', '**PDF and Markdown export are blocked**'],
    ['图片题复核 唯一正确答案 首批整题只读 蓝图重新生成 不沿用旧视觉复核结论', 'review-and-export', 'Reviewing material-image questions', '不要沿用旧视觉复核结论']
  ])('retrieves bounded uploaded-material vision generation and recovery: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['AR Scavenger SUPPORT saved marker activity local patterns owned template Standalone Mixed not Column Book Question Set', 'question-types', 'AR Scavenger with a saved marker activity', 'Column, Interactive Book, Question Set and Course Presentation exclude'],
    ['AR Scavenger enabled introduction outro marker AdvancedText 2000 12000 no-op longer original no image generation', 'question-types', 'AR Scavenger with a saved marker activity', 'A longer original can remain only exactly unchanged'],
    ['AR Scavenger model GLB embedded buffer glTF local resources missing sidecar external bin remote rejected', 'question-types', 'AR Scavenger with a saved marker activity', 'external `.bin` buffers are refused'],
    ['AR Scavenger source native scoring null answer key Quit show evaluation manual pending zero maximum no quit screen root grade', 'question-types', 'AR Scavenger with a saved marker activity', 'A null separate authored answer does not mean ungraded'],
    ['AR Scavenger Blueprint Manual Mode SUPPORT Saved Studio activity Use saved media template AI Auto cannot invent binding', 'quiz-blueprint', 'Selecting an AR Scavenger template', 'AI Auto Mode cannot invent a template binding'],
    ['AR Scavenger Manual Mode pinned saved template AutoBlueprint excludes linked learning objective Focus Area Generate 1 Question AI drafts reviews', 'quiz-blueprint', 'Selecting an AR Scavenger template', 'AI still drafts and independently reviews the reading'],
    ['AR Scavenger Review Edit outer task explanation AR reading text native Preview camera marker source original answers', 'review-and-export', 'Reviewing saved AR Scavenger reading', 'it does not rewrite the saved reading'],
    ['AR Scavenger Quick activity required Saved template Open AR template in AI chat no generic temporary draft', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'Without a saved AR template the button stays disabled'],
    ['AR Scavenger marker image unsupported copyright license version CC0 Public Domain Save reload pin new copy before AI', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'choose **Public Domain** and version **CC0 1.0**'],
    ['AR Scavenger Activity preview Questions sources Viewing Version history complete reading text candidate history', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'switch both text and player'],
    ['AR 寻宝 模板 摄像头 原标记 不改题目答案 退出评价 已完成 分阶段验收 独立 provider', 'h5p-studio', 'Revising AR Scavenger reading in conversation', '限定模板阅读流程已完成分阶段验收'],
    ['AR Scavenger camera microphone child permissions HTTPS localhost material import RAG workflow acceptance physical camera limits', 'question-types', 'AR Scavenger with a saved marker activity', 'do not establish physical-camera behavior'],
    ['AR Scavenger Link separate tab browser popup blocked return continue Quit and show evaluation', 'question-types', 'AR Scavenger with a saved marker activity', 'receives scoped popup permission'],
    ['AR Scavenger Revise with AI current activity candidate directly no plan approval Accept changes source checks', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'without another plan-approval step'],
    ['AR Scavenger Link popup native trusted action no opener referrer Studio SDK bounded actual browser acceptance', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'Bounded actual browser acceptance includes normal and saved Studio SDK Link activation'],
    ['AR Scavenger staged acceptance local deterministic AI synthetic camera separate real-provider semantic composite evidence', 'question-types', 'AR Scavenger with a saved marker activity', 'not one live-provider application run'],
    ['AR Scavenger camera exercise reading native mode controls before scanning visible view control label', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'the control label may not describe the next mode']
  ])('retrieves bounded AR template reading and source-native scoring guidance: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['IFrame Embed embedded reading SUPPORT pure text no image microphone saved media template remote website ungraded', 'question-types', 'IFrame Embed embedded reading', 'needs no saved media template or remote website'],
    ['IFrame Embed Column 1.18 1.20 Book via Column Question Set Course Presentation excludes', 'question-types', 'IFrame Embed embedded reading', 'Question Set and Course Presentation do not support IFrame Embed'],
    ['IFrame Embed readingText 6000 UTF16 Unicode NFC literal script URL inert TXT BOM controls', 'question-types', 'IFrame Embed embedded reading', 'literal text'],
    ['IFrame Embed Blueprint SUPPORT one complete reading Standalone count one Custom Prompt no file source URL', 'quiz-blueprint', 'Plan an IFrame Embed reading', 'Each row count creates one complete ungraded reading'],
    ['IFrame Embed Review edit full Reading text task notes Save 6000 2000 5000 no correct answer', 'review-and-export', 'Reviewing IFrame Embed reading', 'There is no HTML or remote-source editor'],
    ['IFrame Embed PDF Markdown full reading Activity Notes TXT asset external Lumi editor saving upload retained', 'review-and-export', 'Reviewing IFrame Embed reading', 'external H5P editor may not expose or retain local TXT uploads'],
    ['IFrame Embed Quick activity Open AI chat complete reading local text document no temporary draft', 'h5p-studio', 'IFrame Embed reading in conversation', 'Open AI chat'],
    ['IFrame Embed Activity preview Questions sources Reading text read only Viewing Version history unavailable Refresh activity', 'h5p-studio', 'IFrame Embed reading in conversation', 'does not substitute another version'],
    ['IFrame Embed native reading revise existing document New task initial only imported remote frame before model generation clone restore', 'h5p-studio', 'IFrame Embed reading in conversation', 'AI revision of an existing native document'],
    ['IFrame Embed material import RAG normal saved Studio completed staged acceptance separate real-provider semantic checks', 'question-types', 'IFrame Embed embedded reading', 'have completed staged acceptance'],
    ['IFrame Embed actual local text PDF DOCX import RAG editing preview Accept reload export separate provider composite evidence', 'question-types', 'IFrame Embed embedded reading', 'not one live-provider application run'],
    ['IFrame Embed 对话生成 纯文本 阅读 不需要图片 音频 麦克风 外部网址 已有模板 不评分', 'question-types', 'IFrame Embed embedded reading', '无需图片']
  ])('retrieves IFrame Embed reading, compatibility and honest acceptance limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Audio generated narration OpenAI-compatible speech provider no learner microphone ungraded Question Set', 'question-types', 'Audio generated narration', 'Question Set excludes Audio'],
    ['Audio generated narration Narration script read only fixed spoken AI voice disclosure 3800 regenerate complete script', 'question-types', 'Audio generated narration', 'included before semantic review'],
    ['Audio Blueprint SUPPORT completed course materials row count one speech provider narration 3800 unknown outcome', 'quiz-blueprint', 'Plan an Audio narration', 'uncertain speech is not automatically purchased again'],
    ['Audio Review Regenerate narration and audio same instructions unknown unconfirmed saved request keep recording script together', 'review-and-export', 'Reviewing generated Audio', 'check the same saved request'],
    ['Audio PDF Markdown full narration transcript Activity Notes Canvas Mixed Activity grading denominator saved WAV', 'review-and-export', 'Reviewing generated Audio', 'full narration transcript'],
    ['Audio Quick activity Open AI chat button saved conversation brief materials target', 'h5p-studio', 'Audio narration in conversation', 'Open AI chat'],
    ['Audio unknown speech result Check status same saved request no automatic repurchase', 'h5p-studio', 'Audio narration in conversation', 'return to the same saved request'],
    ['Audio native saved conversation trusted transcript revision imported Audio file settings mismatch cannot guess WAV title', 'h5p-studio', 'Audio narration in conversation', 'does not guess the words'],
    ['Audio Activity preview Questions sources Listening task Narration script read only Activity notes Viewing Version history unavailable Refresh activity', 'h5p-studio', 'Audio narration in conversation', 'switch both the player and its verified text'],
    ['Audio Restore version copied player no verified narration mapping original accepted version history transcript AI revision', 'h5p-studio', 'Audio narration in conversation', 'without inheriting its verified narration mapping'],
    ['Audio staged acceptance real native generation synthesis separate local UI RAG export playback composite', 'h5p-studio', 'Audio narration in conversation', 'Audio has completed staged workflow acceptance'],
    ['Audio staged composite acceptance separate real service local UI not continuous provider browser sound quality pronunciation alignment', 'question-types', 'Audio generated narration', 'not one continuous provider-and-browser application run'],
    ['Audio saved Studio Activity plan approved before generation outside spoken narration learner listening content', 'question-types', 'Audio generated narration', 'stays outside the spoken narration'],
    ['Audio approved Activity plan instructor planning card script does not repeat plan ask approval again', 'h5p-studio', 'Audio narration in conversation', 'outside the spoken narration'],
    ['Audio Blueprint Studio separate conversation approve Activity plan before generation script listening content', 'quiz-blueprint', 'Plan an Audio narration', 'planning card stays outside the spoken narration'],
    ['Audio Review transcript approved Studio Activity plan outside spoken narration no planning card repetition', 'review-and-export', 'Reviewing generated Audio', 'stays outside the spoken narration'],
    ['Audio narration length count whitespace separated body excluding opening disclosure not universal word count playback duration', 'question-types', 'Audio generated narration', "whitespace-separated units, excluding the fixed opening disclosure"],
    ['Audio saved Studio failed text review no recording refine coverage length new attempt unknown Check status same saved request', 'h5p-studio', 'Audio narration in conversation', 'no recording is synthesized for that rejected draft'],
    ['Audio Blueprint rejected text review stops speech synthesis refine coverage length unknown check same saved task', 'quiz-blueprint', 'Plan an Audio narration', 'A rejected text review stops before speech synthesis'],
    ['Audio Review rejected narration no new speech recording fresh attempt unknown same saved request', 'review-and-export', 'Reviewing generated Audio', 'A rejected narration review produces no new speech recording'],
    ['Audio new native export browser playback controls no sound quality pronunciation transcript alignment certification', 'review-and-export', 'Reviewing generated Audio', 'Sound quality, pronunciation and audio/transcript alignment still need instructor review'],
    ['Create Audio show plan for approval before generation confirmation first Build activity', 'h5p-studio', 'Audio narration in conversation', 'stays in **Build activity**'],
    ['Audio 批准后再生成 Accept plan generate Explore teaching idea discussion', 'h5p-studio', 'Audio narration in conversation', '批准后再生成']
  ])('retrieves generated narration, recovery and honest acceptance limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });

  test.each([
    'Iframe Embedder local TXT readings long text scroll inside frame white background fullscreen',
    'Iframe Embedder 本地 TXT 长文 框内滚动 白色背景 全屏 预览'
  ])('retrieves the scoped local TXT reading repair: %s', async query => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    const source = sources.find(item => item.documentId === 'h5p-studio' && item.section === 'Local TXT readings in Iframe Embedder');
    expect(source?.content).toContain('long readings can now scroll inside the text frame');
    expect(source?.content).toContain('Normal and fullscreen previews use a white background');
    expect(source?.content).toContain('separate **IFrame Embed** AI reading workflow creates its own local text document');
    expect(source?.content).toContain('entering a filename alone does not create it');
    expect(source?.navigationPath).toBe('/help?doc=h5p-studio&section=local-txt-readings-in-iframe-embedder');
  });

  test.each([
    'AR Scavenger learner progress completed exercises resume reload Quit and show evaluation older saved child answers',
    'AR Scavenger 重新加载 完成状态 旧记录 答案 分数 完成标记'
  ])('retrieves the manual AR Scavenger learner-state repair: %s', async query => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    const source = sources.find(item => item.documentId === 'h5p-studio' && item.section === 'AR Scavenger learner progress');
    expect(source?.content).toContain('preserves recorded exercise completion after reload');
    expect(source?.content).toContain('missing parent completion is not inferred from restored scores');
    expect(source?.content).toContain('the native exercises and their keys remain teacher supplied');
    expect(source?.navigationPath).toBe('/help?doc=h5p-studio&section=ar-scavenger-learner-progress');
  });

  test.each([
    ['Dictation teacher-owned recordings audio-dictation1.3.9 ASSESS Standalone Mixed Activity legacy1.4 completed staged acceptance', 'question-types', 'Dictation with teacher-owned recordings', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['Dictation listening and typing no microphone permission not speech recognition teacher transcripts spelling alternatives', 'question-types', 'Dictation with teacher-owned recordings', 'No microphone permission is needed'],
    ['听写题 教师录音 标准答案 AI只改任务说明 不听音频 无需麦克风', 'question-types', 'Dictation with teacher-owned recordings', 'AI 只改原听写任务说明'],
    ['Dictation existing listening instructions 1–2000 plain text multiline same listening target protected sentence descriptions metadata licenses', 'question-types', 'Dictation with teacher-owned recordings', 'keeps the same listening target'],
    ['Dictation Check partial credit typo punctuation Retry Show Solution null authored key graded', 'question-types', 'Dictation with teacher-owned recordings', 'A null authored key does not make this activity ungraded'],
    ['Dictation protected transcript 1000 visible native input255 literal quotes ampersands official editor Save Reload saved templates repair', 'question-types', 'Dictation with teacher-owned recordings', '1,000 visible UTF-16 characters'],
    ['听写模板 被拒绝 官方编辑器 修正受保护文字标题 保存重新加载 固定新的媒体模板', 'question-types', 'Dictation with teacher-owned recordings', '保存并重新加载，再固定新的媒体模板'],
    ['Dictation text changes when saved', 'h5p-studio', 'Revising Dictation listening instructions', 'CREATE checks stable protected text before AI runs'],
    ['听写引号保存后变化', 'question-types', 'Dictation with teacher-owned recordings', '不必删除有效的引号或中文'],
    ['Dictation Revise with AI protected baseline no new audio + @ text PDF DOCX original task candidate Accept changes reload', 'h5p-studio', 'Revising Dictation listening instructions', 'adopt its protected baseline without generating new audio'],
    ['Dictation saved native activity title complete metadata protected transcription answers slower variants no certification', 'h5p-studio', 'Revising Dictation listening instructions', 'native activity title, metadata and licenses stay protected'],
    ['听写对话 保留教师录音听写答案 不需要麦克风 正常流程与保存后Studio对话已完成分批验收', 'h5p-studio', 'Revising Dictation listening instructions', '正常流程与保存后 Studio 对话流程已完成分批验收'],
    ['Dictation Manual Mode ASSESS Saved Studio activity Use saved media template sentences audio files one complete activity', 'quiz-blueprint', 'Selecting a Dictation recording template', 'each count produces one complete activity'],
    ['Dictation missing foreign wrong type pin before replacing existing questions stable Blueprint save restore no Auto Mode unbound', 'quiz-blueprint', 'Selecting a Dictation recording template', 'before any existing questions are replaced'],
    ['听写蓝图 教师已有录音 固定模板 AI不改标准答案 正常流程与保存后Studio对话已完成分批验收', 'quiz-blueprint', 'Selecting a Dictation recording template', '听写蓝图需要固定教师已有录音模板'],
    ['Dictation Review Task description2000 Explanation5000 outer fields Regenerate saved native listening instructions', 'review-and-export', 'Reviewing template-based Dictation', 'Saving these outer fields leaves the saved native listening instructions unchanged'],
    ['Dictation PDF Markdown outer task optional explanation Activity Notes no recordings native instructions transcripts alternatives private IDs paths score', 'review-and-export', 'Reviewing template-based Dictation', 'They do not reproduce recordings, saved native instructions, teacher transcripts'],
    ['听写纸质导出 外层任务活动说明 不含录音听写标准答案私有路径', 'review-and-export', 'Reviewing template-based Dictation', '不含录音、听写标准答案或私有路径'],
    ['Dictation exported native title Advanced H5P Editor matching title alias Learning Object name download filename separate', 'question-types', 'Dictation with teacher-owned recordings', "retain the teacher's native title and its existing matching alias"],
    ['Dictation Advanced H5P Editor from Learning Object keeps teacher native content title package display label separate', 'h5p-studio', 'Revising Dictation listening instructions', "retain the teacher title and existing matching alias"],
    ['Dictation Blueprint Learning Object name download filename does not rename teacher native activity title', 'quiz-blueprint', 'Selecting a Dictation recording template', "retain the fixed template title and its existing matching alias"],
    ['听写导出 高级编辑器 保留教师活动标题 学习对象名称 下载文件名独立', 'review-and-export', 'Reviewing template-based Dictation', '听写包与高级编辑器保留教师活动标题']
  ])('retrieves accepted owned-recording Dictation instructions and honest limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Multimedia Choice ASSESS saved image-choice template registered44 accepted44 normal workflow saved Studio conversation', 'question-types', 'Multimedia Choice with a saved image-choice template', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['多媒体选择题 图片选项 AI只改正文 不检查图片 不生成图片 不改教师答案', 'question-types', 'Multimedia Choice with a saved image-choice template', 'AI 不检查图片、不生成图片，也不修改图片选项或教师答案'],
    ['Multimedia Choice Column Book1.11 Question Set Standalone Mixed Activity all five formats', 'question-types', 'Multimedia Choice with a saved image-choice template', '**Question Set**'],
    ['Multimedia Choice 2–20 existing image options unique image files optional header reuse not card pairs', 'question-types', 'Multimedia Choice with a saved image-choice template', '**image files** counts unique files, not pairs'],
    ['Multimedia Choice same visual target original question meaning 2000 plain text safe paragraphs line breaks no generated media', 'question-types', 'Multimedia Choice with a saved image-choice template', '**1–2,000 plain text characters**'],
    ['Multimedia Choice protect correct flags order alt child metadata copyright feedback scoring retry confirmation licenses', 'question-types', 'Multimedia Choice with a saved image-choice template', 'feedback, scoring, retry and confirmation settings stay protected'],
    ['Multimedia Choice protected Text255 visible characters literal quotes ampersands entity Chinese serialized length NFC', 'question-types', 'Multimedia Choice with a saved image-choice template', 'encoded ampersands do not consume extra visible characters'],
    ['Multimedia Choice null title optional empty decorative hidden alt linebreak source refusal official editor Save reload pin', 'question-types', 'Multimedia Choice with a saved image-choice template', 'a null title or a hidden alternative-text value'],
    ['Multimedia Choice rich question confirmation bodies native palette not255 unsupported formatting refused not stripped', 'question-types', 'Multimedia Choice with a saved image-choice template', 'do not have the 255-character plain-input limit'],
    ['Multimedia Choice checkbox wrong0/2 Retry partial1/2 Retry full2/2 radio singlePoint maximum1', 'question-types', 'Multimedia Choice with a saved image-choice template', 'Radio and single-point questions have a maximum of **1**'],
    ['Multimedia Choice native Tab Space Enter radio arrow controls Check teacher Retry scored no written key', 'question-types', 'Multimedia Choice with a saved image-choice template', 'pointer or native Tab, Space, Enter and radio arrow controls'],
    ['Multimedia Choice Manual Mode ASSESS Saved Studio activity Use saved media template AI Auto Mode explicit pin', 'quiz-blueprint', 'Selecting a Multimedia Choice image-choice template', 'AI Auto Mode does not allocate Multimedia Choice'],
    ['Multimedia Choice missing foreign wrong type template save before replacement existing questions durable base restore custom null objective', 'quiz-blueprint', 'Selecting a Multimedia Choice image-choice template', 'before any existing questions are replaced'],
    ['Multimedia Choice source edits deletion pinned immutable one count complete question not option Standalone one', 'quiz-blueprint', 'Selecting a Multimedia Choice image-choice template', 'Each count produces one complete question, not one option'],
    ['Multimedia Choice refused source official editor Save Reload saved templates Use saved media template protected fields', 'quiz-blueprint', 'Selecting a Multimedia Choice image-choice template', 'Save → Reload saved templates → Use saved media template'],
    ['Multimedia Choice saved Revise with AI no AI call attach text PDF DOCX + @ source objective Accept changes reload', 'h5p-studio', 'Revising Multimedia Choice question bodies', 'without an AI call'],
    ['Multimedia Choice Studio same original teacher visual target no reversed question unsupported course facts text review not pixels', 'h5p-studio', 'Revising Multimedia Choice question bodies', 'does not inspect image pixels or certify the teacher'],
    ['Multimedia Choice official editor literal entity quotes CJK decorative remove hidden alt optional empty title save reload', 'h5p-studio', 'Revising Multimedia Choice question bodies', 'removing its hidden alternative-text value'],
    ['Multimedia Choice Review outer Task description 2000 Explanation5000 leaves native question body unchanged summary optionCount imageCount', 'review-and-export', 'Reviewing template-based Multimedia Choice', 'leaves the saved native question body unchanged'],
    ['Multimedia Choice native grading null key actual score maximum Question Set Mixed Activity grading denominator not image count', 'review-and-export', 'Reviewing template-based Multimedia Choice', 'option count, image count and private-reference presence do not define that maximum'],
    ['Multimedia Choice PDF Markdown Activity Notes no native body images options private version paths visual answer key', 'review-and-export', 'Reviewing template-based Multimedia Choice', 'do not reproduce the saved question body, images or choices'],
    ['多媒体选择题 AI只改正文 保留教师原活动标题 不改metadata CREATE任务标题不同', 'question-types', 'Multimedia Choice with a saved image-choice template', 'AI 只改正文，保留教师保存的原活动标题'],
    ['Multimedia Choice saved content title unstable quotes entity official editor review correct Save reload new saved media template', 'question-types', 'Multimedia Choice with a saved image-choice template', 'AI does not rename or silently repair the native activity title'],
    ['Multimedia Choice Revise with AI original native content title all activity metadata unchanged title recovery Save Reload saved templates new pin', 'h5p-studio', 'Revising Multimedia Choice question bodies', 'AI only changes the question body; it does not normalize or rename'],
    ['Multimedia Choice Blueprint native activity title content title outer Task description CREATE display label separate official Studio save reload repin', 'quiz-blueprint', 'Selecting a Multimedia Choice image-choice template', 'AI cannot rename the saved native activity'],
    ['Multimedia Choice Review regenerate body preserves native title complete metadata cannot silently repair protected content titles', 'review-and-export', 'Reviewing template-based Multimedia Choice', 'AI does not silently repair protected titles'],
    ['Multimedia Choice New blank activity official editor upload real image options correct choices Save reload template Revise with AI', 'h5p-studio', 'Revising Multimedia Choice question bodies', 'Creating this source in the official editor does not generate images'],
    ['Multimedia Choice optional image header zoom button Space expand collapse alternative text zoom labels Preview', 'question-types', 'Multimedia Choice with a saved image-choice template', 'use Space on its native zoom button']
  ])('retrieves accepted bounded Multimedia Choice workflow and recovery: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });

  test.each([
    ['Find the Hotspot GAMIFY accepted43 normal saved Studio browser configured-provider saved teacher target template', 'question-types', 'Find the Hotspot with a saved target template', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['找热点 点击正确区域 AI只改任务说明 不检查图片 不生成图片 不改正确区域', 'question-types', 'Find the Hotspot with a saved target template', 'AI 不检查图片、不生成图片，也不修改正确区域'],
    ['Find the Hotspot versus Image Hotspots scored visual target ungraded popup reading', 'question-types', 'Find the Hotspot with a saved target template', 'distinct from the ungraded **Image Hotspots** popup-reading resource'],
    ['Find the Hotspot Column Interactive Book1.11 Standalone Mixed Activity no Question Set', 'question-types', 'Find the Hotspot with a saved target template', 'Question Set excludes it'],
    ['Find the Hotspot existing teacher task instructions 1–255 single-line generated linebreak spaces outer2000 explanation5000 multiline', 'question-types', 'Find the Hotspot with a saved target template', 'Generated line breaks become spaces'],
    ['Find the Hotspot protect zero coordinates shapes correct flags order feedback popup localization licenses', 'question-types', 'Find the Hotspot with a saved target template', 'coordinates including zero, correct flags, region order, feedback'],
    ['Find the Hotspot circle ellipse width height percentages bounding boxes no equal constraint', 'question-types', 'Find the Hotspot with a saved target template', 'equal percentage width and height are not required'],
    ['Find the Hotspot incorrect correct bounding box overlap reject same correctness overlap allowed teacher repair', 'question-types', 'Find the Hotspot with a saved target template', 'overlaps with the same correctness are allowed'],
    ['Find the Hotspot raw decoded linebreak feedback l10n trim unstable blank null overlong source official editor Save Reload repin', 'question-types', 'Find the Hotspot with a saved target template', 'Empty, null, overlong or otherwise unsupported saved text is refused'],
    ['Find the Hotspot pointer immediate0/1 1/1 Retry no Check keyboard answering unavailable', 'question-types', 'Find the Hotspot with a saved target template', 'Native keyboard hotspot answering is unavailable'],
    ['Find the Hotspot Manual Mode GAMIFY Saved Studio activity Use saved media template saved immutable pin', 'quiz-blueprint', 'Selecting a Find the Hotspot target template', 'AI Auto Mode does not assign this activity'],
    ['Find the Hotspot missing wrong type template blocks save generation before existing questions replacement source edit delete unchanged', 'quiz-blueprint', 'Selecting a Find the Hotspot target template', 'before any existing questions are replaced'],
    ['Find the Hotspot Custom Prompt null objective processed materials same teacher target source grounded wording counts activities not regions', 'quiz-blueprint', 'Selecting a Find the Hotspot target template', 'Each count is one visual question, not the number of regions'],
    ['Find the Hotspot protected text region overlap recovery official editor Save Reload saved templates Use saved media template', 'quiz-blueprint', 'Selecting a Find the Hotspot target template', 'Save → Reload saved templates → Use saved media template'],
    ['Find the Hotspot saved Revise with AI baseline no AI call + @ processed materials objectives Accept changes same teacher target', 'h5p-studio', 'Revising Find the Hotspot task instructions', 'without an AI call'],
    ['Find the Hotspot ask learners locate unchanged teacher target allowed AI inspect pixels target change not allowed', 'h5p-studio', 'Revising Find the Hotspot task instructions', 'Asking learners to locate the unchanged teacher target is allowed'],
    ['Find the Hotspot Studio Activity preview pointer 0/1 1/1 Retry reset no keyboard visual meaning uncertified', 'h5p-studio', 'Revising Find the Hotspot task instructions', 'text review cannot certify image meaning or the visual answer'],
    ['Find the Hotspot Review outer Task description optional Explanation2000 5000 native instructions unchanged Saved activity hotspot count', 'review-and-export', 'Reviewing template-based Find the Hotspot', 'leaves the saved native instructions unchanged'],
    ['Find the Hotspot graded runtime Mixed Activity denominator null written key no Check immediate pointer', 'review-and-export', 'Reviewing template-based Find the Hotspot', 'Mixed Activity grading denominator'],
    ['Find the Hotspot PDF Markdown Activity Notes no private version IDs image regions visual answer key native instructions', 'review-and-export', 'Reviewing template-based Find the Hotspot', 'do not expose private version IDs or file paths'],
    ['Find the Hotspot text review original teacher task added course claims selected sources visual regions teacher answer key uncertified', 'h5p-studio', 'Revising Find the Hotspot task instructions', 'It does not certify the unchanged visual regions or teacher answer key'],
    ['Find the Hotspot review changed target unsupported visual claims unsupported course facts contradictory wording invalid', 'h5p-studio', 'Revising Find the Hotspot task instructions', 'Changed targets, unsupported visual claims, unsupported course facts and contradictory wording remain invalid']
  ])('retrieves accepted Find the Hotspot task-only authoring and recovery: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });

  test.each([
    ['Image Pair GAMIFY Standalone Mixed Activity Column Interactive Book Question Set excludes completed normal saved Studio acceptance', 'question-types', 'Image Pair with a saved matching template', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['图片配对 图像匹配 教师提供真实图片 正确配对 AI 只改任务说明 不检查图片 不生成答案', 'question-types', 'Image Pair with a saved matching template', 'AI 只改任务说明'],
    ['Image Pair saved media template 2–100 teacher-defined pairs image files left matching same image pair count', 'question-types', 'Image Pair with a saved matching template', 'A pair count is not an image-file count'],
    ['Image Pair required pairing task instructions 2000 plain text description cannot clear HTML URLs', 'question-types', 'Image Pair with a saved matching template', 'This description is required and cannot be cleared'],
    ['Image Pair original image-to-match association pair order alternative text copyright full licenses authors localization teacher retry setting', 'question-types', 'Image Pair with a saved matching template', 'original image-to-match associations'],
    ['Image Pair outer task Explanation optional 5000 saving leaves saved pairing instructions unchanged regenerate', 'question-types', 'Image Pair with a saved matching template', 'Saving these fields leaves the saved pairing instructions unchanged'],
    ['Image Pair Manual Mode GAMIFY Saved Studio activity Use saved media template Saved media template Reload saved templates', 'quiz-blueprint', 'Selecting an Image Pair matching template', 'Reload saved templates'],
    ['Image Pair missing foreign wrong-type incomplete pin blocks Blueprint save generation before existing questions replaced', 'quiz-blueprint', 'Selecting an Image Pair matching template', 'before any existing questions are replaced'],
    ['Image Pair Blueprint source edits deletion immutable pinned copy unchanged', 'quiz-blueprint', 'Selecting an Image Pair matching template', 'Source edits or deletion do not change the pinned copy'],
    ['Image Pair AI Auto Mode manual row count games not pairs files Standalone one row count one objective Custom Prompt processed course text', 'quiz-blueprint', 'Selecting an Image Pair matching template', 'The count is games, not pairs or files'],
    ['Image Pair Revise with AI protected saved baseline without AI call materials + @ objectives candidate Accept changes keep reload', 'h5p-studio', 'Revising Image Pair task instructions', 'protected saved baseline without an AI call'],
    ['Image Pair chat existing required task instructions cannot emptied no images matching relations order alt licenses localization retry', 'h5p-studio', 'Revising Image Pair task instructions', 'They cannot be emptied'],
    ['Image Pair ask learners unchanged teacher-defined pairs allowed ask AI inspect or pair images not allowed official editor', 'h5p-studio', 'Revising Image Pair task instructions', 'Asking learners to use the unchanged teacher-defined pairs is allowed'],
    ['Image Pair Studio Activity preview Check Retry teacher enabled Show Solution incomplete score runtime grading', 'h5p-studio', 'Revising Image Pair task instructions', 'Show Solution'],
    ['Image Pair Review Saved activity image pairs image files outer task Explanation optional native instructions cannot clear', 'review-and-export', 'Reviewing template-based Image Pair', 'The required native instructions cannot be cleared'],
    ['Image Pair native Check correct matches points teacher associations Retry enabled Show Solution incomplete score', 'review-and-export', 'Reviewing template-based Image Pair', 'Retry** appears only when the teacher enabled it'],
    ['Image Pair graded runtime no separate written answer key Mixed Activity grading denominator', 'review-and-export', 'Reviewing template-based Image Pair', 'graded at runtime and contributes to the Mixed Activity grading denominator'],
    ['Image Pair PDF Markdown Activity Notes conditional retry no native images pairing instructions visual answers private version ID file paths', 'review-and-export', 'Reviewing template-based Image Pair', 'do not expose private version IDs or file paths'],
    ['Image Pair saved version cannot load reload Review owned template no empty game', 'review-and-export', 'Reviewing template-based Image Pair', 'rather than replacing it with an empty game'],
    ['Image Pair AI cannot pictured answers invent matching relationships certify image meaning source teacher verification', 'question-types', 'Image Pair with a saved matching template', 'AI cannot identify the pictured answers'],
    ['Image Pair native instructions single-line generated line breaks spaces neighboring words outer task explanation multiline', 'question-types', 'Image Pair with a saved matching template', 'Generated line breaks are converted to spaces so neighboring words stay separate'],
    ['Image Pair saved source refused line breaks official editor one line spaces Save Reload saved templates pin again recovery', 'h5p-studio', 'Revising Image Pair task instructions', 'rewrite the instructions as one line with spaces between words'],
    ['Image Pair Advanced H5P Editor literal quotes ampersands comparison symbols entity-looking wording Save reopen 255 2000', 'review-and-export', 'Reviewing template-based Image Pair', 'entity-looking wording survive Save and reopen without the earlier 255-character restriction'],
    ['Image Pair Blueprint single-line instructions 2000 overlong task shorten before pinning line breaks spaces outer task explanation multiline', 'quiz-blueprint', 'Selecting an Image Pair matching template', 'an overlong task must still be shortened before pinning']
  ])('retrieves bounded Image Pair instructions and accepted workflows: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });

  test.each([
    ['Image Juxtaposition SUPPORT Standalone Mixed Activity Column Interactive Book Question Set excludes completed normal saved Studio acceptance', 'question-types', 'Image Juxtaposition with a saved comparison template', 'Normal generation and the saved Studio conversation have completed staged acceptance'],
    ['双图对比 前后图比较 两张图片 已保存 模板 AI 不检查图片 不生成媒体', 'question-types', 'Image Juxtaposition with a saved comparison template', 'AI does not inspect images or create new ones'],
    ['Image Juxtaposition Saved Studio activity Use saved media template Saved media template both real local images Reload saved templates', 'question-types', 'Image Juxtaposition with a saved comparison template', 'both real local images'],
    ['Image Juxtaposition existing comparison reading description 2000 plain text optional empty cleared HTML URLs', 'question-types', 'Image Juxtaposition with a saved comparison template', 'optional description may be empty or cleared'],
    ['Image Juxtaposition before after assignment labels alternative text dimensions licenses authors slider starting position zero official editor', 'question-types', 'Image Juxtaposition with a saved comparison template', 'including a starting position of zero'],
    ['Image Juxtaposition AI cannot visual differences factual before after changes image inspection generated pictures source evidence', 'question-types', 'Image Juxtaposition with a saved comparison template', 'cannot establish visual differences'],
    ['Image Juxtaposition Blueprint Manual Mode SUPPORT missing wrong-type template blocks saving generation before existing replaced', 'quiz-blueprint', 'Selecting an Image Juxtaposition comparison template', 'before any existing questions are replaced'],
    ['Image Juxtaposition Blueprint pinned copy Source edits deletion both images Reload saved templates', 'quiz-blueprint', 'Selecting an Image Juxtaposition comparison template', 'Source edits or deletion leave the pinned copy unchanged'],
    ['Image Juxtaposition Blueprint AI Auto Mode manual row Standalone one count one complete comparison activity course material Custom Prompt', 'quiz-blueprint', 'Selecting an Image Juxtaposition comparison template', 'A row item is one comparison activity'],
    ['Image Juxtaposition Revise with AI protected baseline no AI call attach processed sources + @ objectives candidate Accept changes keep version reload', 'h5p-studio', 'Revising Image Juxtaposition comparison reading', 'without an AI call'],
    ['Image Juxtaposition chat ask learners compare existing images allowed AI inspect pixels labels official editor', 'h5p-studio', 'Revising Image Juxtaposition comparison reading', 'Asking learners to compare your existing images is allowed'],
    ['Image Juxtaposition native chat template pin fails complete both local images save Reload saved templates', 'h5p-studio', 'Revising Image Juxtaposition comparison reading', 'If pinning fails'],
    ['Image Juxtaposition Review Saved activity two comparison images task explanation saving description unchanged regenerate selected sources', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'Saving these fields leaves the saved comparison description unchanged'],
    ['Image Juxtaposition Open native preview pointer comparison handle Home End arrow keys read description cited material', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'move the comparison handle with a pointer'],
    ['Image Juxtaposition no correctness score written answer key automatic all viewed completion moving slider not verified response Mixed denominator', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'Moving the slider is not a verified learner response'],
    ['Image Juxtaposition PDF Markdown Activity Notes saved comparison description images labels slider private file paths visual answer key', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'They do not reproduce the saved comparison description'],
    ['Image Juxtaposition saved version cannot load reload Review owned template empty comparison', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'rather than replacing it with an empty comparison'],
    ['Image Juxtaposition saved comparison labels screen readers ARIA literal ampersand exported upstream H5P external host encoded', 'review-and-export', 'Reviewing template-based Image Juxtaposition', 'another H5P host may announce encoded label characters'],
    ['Image Juxtaposition Studio Preview assistive tools ARIA repair label announcements exported external accessibility', 'h5p-studio', 'Revising Image Juxtaposition comparison reading', 'does not certify an external host\'s accessibility']
  ])('retrieves accepted bounded Image Juxtaposition template reading: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Image Hotspots SUPPORT Manual Mode saved popup reading template 1–20 existing hotspots 40 Text bodies local images', 'question-types', 'Image Hotspots with a saved popup-reading template', '40 Text bodies in total'],
    ['Image Hotspots preset predefined icons uploaded image icon audio video remote content rejected complete source official editor Reload saved templates', 'question-types', 'Image Hotspots with a saved popup-reading template', 'predefined icons (preset icons) only'],
    ['Image Hotspots popup headers optional clear 120 Text bodies 2000 nonempty course materials', 'question-types', 'Image Hotspots with a saved popup-reading template', '120 plain text characters'],
    ['Image Hotspots coordinates x = 0 y = 0 order child identities UUID alternative text complete licensing metadata no image inspection', 'question-types', 'Image Hotspots with a saved popup-reading template', 'native child identities (UUIDs)'],
    ['图片热点 弹窗阅读 已保存 图片 模板 不检查图片 不生成媒体', 'question-types', 'Image Hotspots with a saved popup-reading template', 'AI does not inspect images'],
    ['Image Hotspots SUPPORT Column Interactive Book healthy1.11 incomplete1.13 Standalone Mixed Activity Question Set excludes normal workflow saved Studio conversation acceptance', 'question-types', 'Image Hotspots with a saved popup-reading template', 'normal workflow and saved Studio conversation have completed staged acceptance'],
    ['Image Hotspots AI Auto Mode missing unavailable wrong-type template blocks saving generation before existing questions replaced', 'quiz-blueprint', 'Selecting an Image Hotspots reading template', 'before existing questions are replaced'],
    ['Image Hotspots Blueprint Manual Mode SUPPORT pinned template edited deleted source Reload saved templates', 'quiz-blueprint', 'Selecting an Image Hotspots reading template', 'does not change the pinned version'],
    ['Image Hotspots Standalone Manual Mode one row count one complete activity not hotspot count source materials custom prompt', 'quiz-blueprint', 'Selecting an Image Hotspots reading template', 'Each row item counts one complete activity'],
    ['Image Hotspots Revise with AI save pending official-editor changes protected baseline adoption no AI processed source + @ Accept changes reload', 'h5p-studio', 'Revising Image Hotspots popup text from saved media', 'Adoption itself does not call AI'],
    ['Image Hotspots source refused missing Text bodies incomplete local images uploaded icon unsupported audio video remote correct save Studio pin again', 'h5p-studio', 'Revising Image Hotspots popup text from saved media', 'If a source is refused'],
    ['Image Hotspots native conversation optional headers cleared required Text body 2000 images coordinates zero child order alt behavior licenses protected', 'h5p-studio', 'Revising Image Hotspots popup text from saved media', 'Optional headers can be cleared'],
    ['Image Hotspots Review Saved activity task explanation leaves popup header Text body media unchanged regenerate selected sources', 'review-and-export', 'Reviewing template-based Image Hotspots', 'Saving these fields leaves the saved popup headers, Text bodies and media unchanged'],
    ['Image Hotspots Open native preview popup reading cited source text image region association no inspect images', 'review-and-export', 'Reviewing template-based Image Hotspots', 'verify its association with the image region yourself'],
    ['Image Hotspots Mixed Activity no correctness score answer key automatic all hotspots viewed completion grading denominator', 'review-and-export', 'Reviewing template-based Image Hotspots', 'Mixed Activity excludes Image Hotspots from its grading denominator'],
    ['Image Hotspots PDF Markdown Activity Notes paper export no native popup headers Text bodies background images coordinates private file paths', 'review-and-export', 'Reviewing template-based Image Hotspots', 'They do not reproduce the native popup headers or Text bodies']
  ])('retrieves bounded Image Hotspots template reading and recovery: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Agamotto SUPPORT Manual Mode saved image-reading template 2–50 real local images Use saved media template immutable deleted source', 'question-types', 'Agamotto with a saved image-reading template', '2–50 real local images'],
    ['Agamotto heading 120 item label 60 reading description 2000 exact slots no image inspection alternative text order licenses protected', 'question-types', 'Agamotto with a saved image-reading template', 'All existing text slots remain associated with their original item'],
    ['Agamotto request replace images alter alternative text reorder items change settings official editor no vision no new media', 'question-types', 'Agamotto with a saved image-reading template', 'require the official editor instead'],
    ['Agamotto SUPPORT Column Interactive Book 1.11 healthy 1.13 incomplete compiled assets Standalone Mixed Question Set excludes', 'question-types', 'Agamotto with a saved image-reading template', '1.13 version has incomplete compiled assets'],
    ['Agamotto outer task Explanation optional Saved activity Open native preview slider arrow keys completion no numeric score no answer key', 'question-types', 'Agamotto with a saved image-reading template', 'Viewing every image records completion without points'],
    ['Agamotto Manual Mode SUPPORT Saved Studio activity Use saved media template Saved media template Reload saved templates no empty draft', 'quiz-blueprint', 'Selecting an Agamotto reading template', 'an empty draft is not a usable template'],
    ['Agamotto AI Auto Mode manual row missing unavailable wrong-type pinned version Blueprint blocks before replaces questions count one activity not image', 'quiz-blueprint', 'Selecting an Agamotto reading template', 'blocks generation before any existing questions are replaced'],
    ['Agamotto Saved Revise with AI pending editor changes protected accepted baseline attach processed sources + @ learning objectives Accept changes reload no AI adoption', 'h5p-studio', 'Revising Agamotto reading text from saved media', 'Adoption of the saved baseline does not itself call AI'],
    ['Agamotto native saved heading labels reading descriptions media child identities licenses settings preserved no image inspection no new media', 'h5p-studio', 'Revising Agamotto reading text from saved media', 'Use the official editor for protected media or settings changes'],
    ['Agamotto optional template audio unit-tested policy no audio browser acceptance saved-chat Mixed', 'h5p-studio', 'Revising Agamotto reading text from saved media', 'has not received Agamotto browser acceptance'],
    ['Agamotto Review Saved activity task explanation regenerate leaves heading labels descriptions unchanged slider arrow keys non-graded denominator completion', 'review-and-export', 'Reviewing a template-based Agamotto', 'Saving these fields leaves the saved heading, labels, reading descriptions and media unchanged'],
    ['Agamotto PDF Markdown outer task Activity Notes only no heading labels reading-description body images audio written visual solutions native Preview', 'review-and-export', 'Reviewing a template-based Agamotto', 'They do not reproduce the saved native heading'],
    ['Agamotto Mixed Activity grading denominator ungraded no numeric score', 'review-and-export', 'Reviewing a template-based Agamotto', 'Mixed Activity excludes this ungraded resource from its grading denominator']
  ])('retrieves bounded Agamotto owned-media authoring and media limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Blueprint goal coverage reading reflection notes recording no invented answer key rubric explicit grading selected type', 'quiz-blueprint', 'Read and edit Blueprint rows', 'CREATE does not invent an answer key or rubric'],
    ['Review goal coverage learner resource explanation open response prompts real scored answer mechanism saved media native scoring no mastery', 'review-and-export', 'Review order and completeness', 'text checks preserve the original scoring and do not verify the media itself']
  ])('retrieves activity-appropriate goal coverage: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test('catalogue retrieval reports54 registered and54 accepted workflows with none pending or unmapped', async () => {
    const sources = await helpKnowledgeService.retrieve('CREATE catalogue 54 registered question types all 54 completed staged workflow acceptance no pending unmapped Audio IFrame AR Scavenger saved instructor-owned media template', {}, 5);
    expect(sources.some(source => source.documentId === 'question-types'
      && source.content.includes('54 registered question types')
      && source.content.includes('All 54 have completed staged workflow acceptance')
      && source.content.includes('no pending or unmapped type')
      && source.content.includes('do not describe one uninterrupted provider-and-browser application run')
      && source.content.includes('include the bounded Dictation owned-recording, Image Sequencing owned-image, Find Multiple Hotspots owned-diagram instruction, Virtual Tour owned-scene reading and Interactive Video owned-video reading workflows')
      && source.content.includes('Virtual Tour (360), Interactive Video, Collage, Image Slider and AR Scavenger require a saved, instructor-owned media template'))).toBe(true);
    const purposeSources = await helpKnowledgeService.retrieve('Teaching-purpose defaults Image Pair Gamify Learning Support Learning explicit saved template Manual Mode', {}, 5);
    const purpose = purposeSources.find(source => source.documentId === 'question-types' && source.section === 'Teaching-purpose defaults');
    const rows = purpose?.content.split('\n') || [];
    expect(rows.find(row => row.startsWith('| Gamify Learning |'))).toContain('Image Pair');
    expect(rows.find(row => row.startsWith('| Support Learning |'))).not.toContain('Image Pair');
    expect(purpose?.content).toContain('AI Auto Mode does not assign these activities without an explicit saved template');
  });
  test.each([
    ['Memory Game native saved instructions revised descriptions after matching a pair generated task explanation CREATE Review printable exports post-match', 'question-types', 'Memory Game with a saved media template', 'descriptions after matching a pair'],
    ['Saved Memory Game Revise with AI real conversation protected baseline + @ processed course source card descriptions Accept changes keep current version', 'h5p-studio', 'Reusing Memory Game media in a Blueprint', 'actual conversational workflow'],
    ['Memory Game chatbox saved template revision Revise with AI pending editor Save no image inspection keep card associations', 'h5p-studio', 'Reusing Memory Game media in a Blueprint', 'Save any pending editor changes first'],
    ['Memory Game Saved Studio activity Use saved media template Saved media template immutable version edited deleted source', 'question-types', 'Memory Game with a saved media template', 'Use saved media template'],
    ['GAMIFY Memory Game Manual Mode missing template blocks Blueprint save generation before replacing existing questions AI Auto Mode', 'quiz-blueprint', 'Selecting a Memory Game media template', 'before any existing questions are replaced'],
    ['Memory Game Studio owned real local images pinned version Reload saved templates alternative text no image inspection', 'h5p-studio', 'Reusing Memory Game media in a Blueprint', 'does not generate images'],
    ['Memory Game Review Saved activity Open native preview task explanation leaves card descriptions unchanged Reset completion 1/1', 'review-and-export', 'Reviewing a template-based Memory Game', 'completion is 1/1'],
    ['Memory Game PDF Markdown Activity Notes no written answer key private file paths image cards', 'review-and-export', 'Reviewing a template-based Memory Game', 'do not reconstruct its images'],
    ['记忆游戏 已保存媒体模板 图片 配对 不自动生成图片', 'question-types', 'Memory Game with a saved media template', 'Memory Game']
  ])('retrieves owned-media Memory Game requirements and limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Text Drag and Drop GAMIFY Pair draggable text drop-zone label explanation hint optional 120 160 1000 500 unique NFC Question Set', 'question-types', 'Text Drag and Drop associations', 'target labels must each be unique'],
    ['Text Drag and Drop Check Retry correct wrong placement one point penalty minimum zero maximum pair count keyboard', 'question-types', 'Text Drag and Drop associations', 'wrong placements subtract one point'],
    ['Create with AI Text Drag and Drop 2–6 source associations no image saved media template Activity plan Accept plan generate', 'h5p-studio', 'Text Drag and Drop in conversation', 'A fresh draft needs no saved media template'],
    ['Text Drag and Drop saved owned media template keeps geometry associations unrequested settings no image inspection normal1.14 Studio1.15 exact saved version', 'h5p-studio', 'Text Drag and Drop in conversation', 'a separate adaptation path'],
    ['GAMIFY Text Drag and Drop Blueprint all five formats Question Set pair count Standalone one row no coordinates', 'quiz-blueprint', 'Plan text Drag and Drop', 'including **Question Set**'],
    ['Text Drag and Drop PDF Markdown lettered text bank numbered target hints Questions-only hides pair explanations Answers Combined correct mapping', 'review-and-export', 'PDF and Markdown export', 'Questions-only omits pair solutions and explanations']
  ])('retrieves scored text associations and media-template boundaries: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Audio Recorder SUPPORT Recording prompt Task description Explanation optional 2000 5000 Column Interactive Book Standalone Mixed Activity Question Set', 'question-types', 'Audio Recorder learner recording', 'Question Set** does not support Audio Recorder'],
    ['Audio Recorder microphone permission Record Pause Continue Done Download local PCM16 WAV Retry clears recording no automatic upload grade speech recognition', 'question-types', 'Audio Recorder learner recording', 'CREATE does not automatically upload, store or submit it'],
    ['Create with AI Audio Recorder + @ Activity plan Accept plan generate source-grounded recording prompt no saved media template no transcription', 'h5p-studio', 'Audio Recorder in conversation', 'No saved media template is required'],
    ['Audio Recorder microphone blocked browser site permission device input HTTPS localhost reopen Preview', 'h5p-studio', 'Audio Recorder in conversation', 'check browser/site microphone permission'],
    ['Audio Recorder Interactive Book Next page Previous page chapter menu recording writing quiz Book summary', 'h5p-studio', 'Audio Recorder in conversation', 'move between the recording, writing and quiz pages'],
    ['Audio Recorder SUPPORT Blueprint one row count one recording activity no enforced timer Question Set', 'quiz-blueprint', 'Plan an Audio Recorder prompt', 'one recording activity'],
    ['Audio Recorder PDF Markdown Answers Combined Activity Notes local PCM16 WAV Download Retry no answer key', 'review-and-export', 'PDF and Markdown export', 'A printable file cannot record or play audio'],
    ['Column Audio Recorder alongside IFrame Embed separate players same scrolling page Preview microphone export layout', 'review-and-export', 'PDF and Markdown export', 'separate players on the same scrolling page']
  ])('retrieves learner recording, device recovery and honest paper limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Arithmetic Quiz Course Presentation Explanation optional plain-text task 2000 5000 source grounding HTML URLs repair validation saving', 'question-types', 'Arithmetic Quiz and Course Presentation', 'keep valid settings and slides while you repair an invalid explanation'],
    ['Arithmetic Quiz GAMIFY Introduction Quiz mode Arithmetic operation Equation level Use fractions Maximum problems random problems 81 Retry same generated', 'question-types', 'Arithmetic Quiz runtime practice', 'Retry resets the score and replays the same generated problems'],
    ['Course Presentation SUPPORT Slide title Slide text reading slides Column Interactive Book 1.26 1.27 Question Set no embedded assessment', 'question-types', 'Course Presentation reading slides', 'Course Presentation is distinct from Impressive Presentation'],
    ['Create with AI Arithmetic Quiz Course Presentation Activity plan Accept plan generate random practice native slides no saved media template', 'h5p-studio', 'Arithmetic practice and Course Presentation in conversation', 'Both need no saved media template'],
    ['PDF Markdown Arithmetic Quiz Course Presentation practice settings sheet no fixed worksheet answer key every slide Activity Notes', 'review-and-export', 'PDF and Markdown export', 'printable exports do not invent a fixed worksheet or answer key']
  ])('retrieves fifth-batch settings, runtime scoring and native version boundaries: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['H5P Summary statement groups first correct shuffled first try wrong right Retry Accordion', 'question-types', 'H5P Summary statement groups', 'first authored statement is correct'],
    ['Questionnaire survey Open-ended Single choice Multiple choice Required submission no answer key', 'question-types', 'Questionnaire survey responses', 'does not identify a correct answer'],
    ['Timeline source dates YYYY YYYY-MM leap day Gregorian chronological end date precision', 'question-types', 'Timeline source dates', 'retaining the source\'s date precision'],
    ['Timeline needs source material explicitly dates events course term slide footer Blueprint details Focus Area dated case', 'quiz-blueprint', 'Plan native Summary, surveys, timelines, and charts', 'point to a dated case that fits the learning objective'],
    ['Saved media template empty Open H5P Studio new tab Reload saved templates Saved Studio activity Use saved media template', 'quiz-blueprint', 'Use your own media from H5P Studio', 'The copied version appears under'],
    ['Chart Bar Pie positive zero negative finite values four decimal places source measurements', 'question-types', 'Chart source values', 'Both installed chart modes require positive values'],
    ['Create with AI H5P Summary Questionnaire Timeline Chart Activity plan Accept plan generate source dates no saved media template', 'h5p-studio', 'Native Summary, surveys, timelines, and charts in conversation', 'need no saved media template'],
    ['PDF Markdown H5P Summary Questionnaire Timeline Chart printed shuffled labels exact values date precision Activity Notes', 'review-and-export', 'PDF and Markdown export', 'data table with exact labels and values']
  ])('retrieves fourth-batch contracts and native activity behavior: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Speak the Words accepted answers recognition language English Canada USA U.S.A. punctuation alternative one point', 'question-types', 'Speak the Words and speech recognition', 'Matching ignores case, full stops and surrounding spaces'],
    ['Speak the Words Set microphone Chrome Push to speak I could not hear you blocked unsupported Retry Show solution Finish', 'question-types', 'Speak the Words and speech recognition', 'allow the microphone in browser site controls and reload'],
    ['Speak the Words Set Create with AI conversation accepted alternatives English Canada recognition Activity preview native text no audio', 'h5p-studio', 'Speech questions in conversation', 'does not synthesize an audio file or image'],
    ['Speak the Words Set PDF Markdown Questions-only recognition language alternatives grouped printable does not listen audio', 'review-and-export', 'PDF and Markdown export', 'grouped under its task for a set']
  ])('retrieves speech authoring, device recovery and honest print limits: %s', async (query, documentId, section, text) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section && source.content.includes(text))).toBe(true);
  });
  test.each([
    ['Find the Words Advanced Fill in the Blanks Flashcards text-only images Standalone Mixed Activity', 'question-types', 'New text-only activity types', 'does not generate or require images'],
    ['Create with AI conversation Flashcards typed answers word search Advanced Fill in the Blanks no saved media template', 'h5p-studio', 'Generate the new text-only activities in conversation', 'These thirteen types need no saved media template'],
    ['PDF Markdown Flashcards Questions-only omit answers Advanced Fill in the Blanks vocabulary randomized grid', 'review-and-export', 'PDF and Markdown export', 'Questions-only exports omit the card answers']
  ])('retrieves the first text-only AI batch and its limits: %s', async (query, documentId, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section
      && source.content.includes(content))).toBe(true);
  });

  test.each([
    ['Structure Strip section writing guidance relative length weight no factual correctness', 'Writing, reflection, and information activities', 'Native feedback checks those proportions'],
    ['Cornell Notes Reading text Cue prompt Notes prompt Summary prompt reflection host player state', 'Writing, reflection, and information activities', "host player's state support"],
    ['Information Wall property labels panel values add remove property updates all panels', 'Writing, reflection, and information activities', 'Adding or removing a property updates every panel'],
    ['Personality Quiz rename outcome answer associations no commas no proficiency score', 'Outcomes, calendars, maps, presentations, and QR text', 'Renaming an outcome updates its answer associations'],
    ['Advent Calendar exactly 24 doors expand door one activity no scoring', 'Outcomes, calendars, maps, presentations, and QR text', 'all **24 doors**'],
    ['Game Map stages linear path exactly one correct option explanation GAMIFY', 'Outcomes, calendars, maps, presentations, and QR text', 'exactly one correct option'],
    ['Impressive Presentation text slides experimental runtime Chrome SUPPORT', 'Outcomes, calendars, maps, presentations, and QR text', 'test navigation and text visibility in Chrome'],
    ['KewAr Code Encoded text QR 1200 external URLs contact cards action payloads', 'Outcomes, calendars, maps, presentations, and QR text', 'rejects external URLs, contact cards and action payloads'],
    ['KewAr Code QR 1200 UTF-8 bytes 400 Chinese characters 300 emoji mixed text shorten incomplete Unicode', 'Outcomes, calendars, maps, presentations, and QR text', '1,200 UTF-8 bytes']
  ])('retrieves each second-batch text activity and its actual editing contract: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === 'question-types' && source.section === section
      && source.content.includes(content))).toBe(true);
  });

  test('retrieves structured print exports without invented answer keys', async () => {
    const sources = await helpKnowledgeService.retrieve('PDF Markdown Structure Strip Cornell Notes Information Wall Personality Quiz Advent Calendar Game Map Impressive Presentation KewAr Code Activity Notes no right/wrong key', {}, 5);
    expect(sources.some(source => source.documentId === 'review-and-export' && source.section === 'PDF and Markdown export'
      && source.content.includes('seven non-scored types use **Activity Notes**'))).toBe(true);
  });

  test('retrieves native learner preview navigation and container scoring guidance', async () => {
    const sources = await helpKnowledgeService.retrieve('Current question set learner preview Next question Previous question Finish Show solution Retry Multiple answers container scoring', { route: '/course/test/quiz/test?tab=preview' }, 5);
    expect(sources.some(source => source.documentId === 'review-and-export'
      && source.section === 'Test the learner preview'
      && source.content.includes('Question Set scores the correct choices individually'))).toBe(true);
  });
  test('retrieves selected-material references and delegated question counts', async () => {
    const sources = await helpKnowledgeService.retrieve('With a material chip attached, based on this these notes you decide how many questions', { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === 'Add context with + or @'
      && source.content.includes('bounded text sample') && source.content.includes('you decide how many'))).toBe(true);
  });
  test.each([
    ['Where can I expand the task summary to see Input tokens Output tokens Total tokens and elapsed time for the same execution?', 'same execution'],
    ['Does recorded token usage include AI model calls from failed checks and automatic rework rather than just the successful question?', 'failed checks and automatic rework'],
    ['Does reusing saved model output add token usage or generate another question when I expand the details?', 'adds no new token usage'],
    ['Why does the task token summary show 12.3k tokens rounded from 12,345 and 10k without a decimal?', 'Expand the details for the full reported counts'],
    ['What does 12.3k+ tokens recorded usage mean when only some provider usage has been reported?', 'rounded recorded subtotal, not complete usage'],
    ['Should reasoning tokens and cached input tokens be added again to Total tokens?', 'Do not add those subsets'],
    ['What do Token usage pending Token usage not recorded and Token usage unavailable mean?', 'unavailable rather than zero'],
    ['Is Conversation total token usage across requests in this conversation or account-wide spending?', 'combines recorded usage across requests'],
    ['Does task token usage include AI model calls or embedding and vector-search token counters?', 'not embedding or vector-search token counters'],
    ['How much API cost per question-generation task in dollars including paid retries and a spending limit?', 'Total tokens is not a dollar bill or a spending limit'],
    ['How can I reduce spending before Resume task when a repetitive teaching plan failed?', 'adjust a conflicting or repetitive teaching plan'],
    ['What does the progress card stage bar Understand Objectives Plan Questions and the Q1 Q2 markers mean?', 'turns into a check mark once it passes its checks'],
    ['Where can I see the agent steps grouped by stage and why does a step show ×2?', 'shown once with a count such as ×2'],
    ['Why does the card say Starting question generation instead of asking me to approve the plan?', 'instead of asking you to approve the plan']
  ])('retrieves task token receipts and their limits: %s', async (query, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio'
      && source.section === 'Task steps and teaching requirements' && source.content.includes(content))).toBe(true);
  });

  test.each([
    ['Can I start another Build activity task while one is still generating? It says Wait for a free Studio generation slot', 'Several Build activity tasks at once', 'continues on its own'],
    ['Will a Build activity task resume automatically after a server restart interrupted it?', 'Automatic resume after an interruption', 'limited to two per task']
  ])('retrieves Build activity queueing and automatic resume: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === section
      && source.content.includes(content))).toBe(true);
  });

  test('retrieves the visible Build activity default assumptions', async () => {
    const sources = await helpKnowledgeService.retrieve('Which default audience purpose difficulty did Build activity assume and where can I change them?', { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === 'Inspect and edit the task teaching brief'
      && source.content.includes('Build activity uses these defaults without stopping to ask'))).toBe(true);
  });

  test.each([
    ['Expand Independent Studio draft editing boundary source link source-change unavailable-source notices', 'h5p-studio', 'Important editing boundary'],
    ['Explore teaching idea Build activity discuss teaching approaches without creating a plan', 'h5p-studio', 'Explore before building'],
    ['Build activity now button switch conversation stage from explore', 'h5p-studio', 'Explore before building'],
    ['works on its own without stopping to ask sensible defaults review the plan first', 'h5p-studio', 'Build activity works on its own'],
    ['applies the change directly new version restore earlier version make question harder', 'h5p-studio', 'Build activity works on its own'],
    ['Needs your review AI check doubts question kept instead of discarded', 'h5p-studio', 'Needs your review'],
    ['Needs your review label before export expand the note under the question header', 'review-and-export', 'Questions marked Needs your review'],
    ['Scroll Conversation latest messages message input Close preview full width short screen', 'h5p-studio', 'Resume a conversational workspace'],
    ['Queue message Queued follow-ups safe task boundary submission order eight Stop task cancels pending messages', 'h5p-studio', 'Queue a follow-up while CREATE works'],
    ['AI text check completed answer sample response assessment criteria declared arithmetic images audio video', 'h5p-studio', 'Open a proposal or question set preview'],
    ['Native activity plan Chart Timeline Activity preview Accept changes independent Studio proposal', 'h5p-studio', 'Create with AI'],
    ['revise several questions count-only reduction combine objectives exclude objectives preserve retained questions', 'h5p-studio', 'Revise an activity and restore a version'],
    ['saved version Teaching plan proposed objective merge question allocation read-only compare earlier objectives Viewing', 'h5p-studio', 'Revise an activity and restore a version'],
    ['Advanced editor Column Page installed minor version upgrade same activity type original version history', 'h5p-studio', 'Revise an activity and restore a version'],
    ['whole native activity text answers feedback saved draft review responses changed template sources blocks Accept changes', 'h5p-studio', 'Checks for generated native proposals'],
    ['Discussing a failed native attempt keeps Resume task available pending plan Accept plan generate changed teaching requirements updated plan', 'h5p-studio', 'Checks for generated native proposals'],
    ['Course authorized materials search extracted text read source range select ready initial proposal', 'h5p-studio', 'Add context with + or @'],
    ['saved source text ranges follow-up checks chapter restriction exclusion selected LOs', 'h5p-studio', 'Add context with + or @'],
    ['existing Learning Object saved questions material selection match New task different materials before paid planning', 'h5p-studio', 'Add context with + or @'],
    ['Teaching requirements recorded instructor wording saved question count outstanding questions', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Chinese question total 生成十五道题 总共1道 Fill in the Blank 再增加两题 第十五题 总题数减到两道 十二至十五道题', 'h5p-studio', 'Task steps and teaching requirements'],
    ['actual operation starts completions nested checks durations completion not recorded', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Feedback only Answer redraft Instruction correction repair strategy', 'h5p-studio', 'Questions needing attention'],
    ['AI rate limit usage allowance quota provider credits no fallback feedback review unpublished', 'h5p-studio', 'Questions needing attention'],
    ['54 content types Cornell Notes Virtual Tour Flashcards Game Map Advanced Fill in the Blanks manual authoring', 'h5p-studio', 'Content type availability'],
    ['Collapse sidebar Expand sidebar Question set preview Working for Worked for SSE Live', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Automatic rework partial result checked questions Resume task unfinished slots', 'h5p-studio', 'Questions needing attention'],
    ['Task steps Refine teaching requirements Learner level Teaching purpose Question difficulty Update proposal', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Confirm and continue clarification selectable answers conflicting requirements submitted reply', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Waiting for your teaching choices missing teaching requirements before objectives plan', 'h5p-studio', 'Task steps and teaching requirements'],
    ['Studio single-question revision question type difficulty multiple-answer unchanged properties Accept changes', 'h5p-studio', 'Revise an activity and restore a version'],
    ['Rejected draft Failure details Calculation check computed result AI review observations Discuss the failure Edit teaching plan Approved instructions', 'h5p-studio', 'Questions needing attention'],
    ['unreadable invalid question JSON output automatic fallback explicit retry', 'h5p-studio', 'Questions needing attention'],
    ['Questions needing attention instruction mismatch incomplete option feedback review service unavailable', 'h5p-studio', 'Questions needing attention'],
    ['Create Course optional Canvas step Connect to Canvas sign-in window blocked pop-ups', 'review-and-export', 'Connecting Canvas when creating a course'],
    ['Connect Canvas UBC GenAI Toolkit reconnect authorization disconnect Developer Key permissions', 'review-and-export', 'Canvas export'],
    ['Export to Canvas CREATE LTI tool unavailable public launch URL Internal server error', 'review-and-export', 'Canvas export'],
    ['Recovered unsaved edits View recovered content Copy draft Download draft Save as new question', 'review-and-export', 'Recovered unsaved edits'],
    ['Create with AI', 'h5p-studio', 'Create with AI'],
    ['One activity Question collection multiple question type cards Add course evidence', 'h5p-studio', 'Advanced types'],
    ['AI Link Missing', 'learning-objectives', 'Evidence and enrichment'],
    ['rate limit timeout incomplete Blueprint', 'troubleshooting', 'AI generation does not start']
  ])('ranks the specific action or error above broad workflow mentions: %s', async (query, documentId, section) => {
    const [first] = await helpKnowledgeService.retrieve(query, {}, 1);
    expect(first).toMatchObject({ documentId, section });
    expect(first.navigationPath).toContain(`/help?doc=${documentId}&section=`);
  });

  test.each([
    'Import from Canvas Course Materials select several PDF DOCX page text Select up to 10',
    'Canvas Import results Imported Already present Import failed unchanged content skipped',
    'Canvas denied files pages Reconnect Canvas Reload materials OAuth Developer Key material read permissions',
    'Canvas update new material old version kept continuous background synchronization embedding usage'
  ])('retrieves Canvas material import and recovery instructions: %s', async query => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/courses/example' }, 5);
    expect(sources.some(source => source.documentId === 'materials' && source.section === 'Import from Canvas')).toBe(true);
  });
  test.each([
    ['@ Add context icon chips Context preview Course Materials Learning objectives Upload files', 'h5p-studio', 'Add context with + or @'],
    ['text-only Brainstormed draft brainstorm learning objectives teaching idea no source materials citations', 'h5p-studio', 'Brainstorm learning objectives in conversation'],
    ['Learning objectives teaching plan Question set preview Close preview Accept plan generate', 'h5p-studio', 'Open a proposal or question set preview'],
    ['Create with AI Use course materials Quick activity keep teaching task unsaved plan New blank activity Import .h5p', 'h5p-studio', 'Advanced types'],
    ['Question collection select multiple types AI chooses when no cards selected quantities plan', 'h5p-studio', 'Advanced types'],
    ['Prompt helper conversation context selected objectives Yes generate prompt Not now Copy prompt Use this prompt', 'h5p-studio', 'Advanced types'],
    ['Quick activity Generate AI draft independent Quiz questions native activity Find a type Teaching instructions', 'h5p-studio', 'Quick activity'],
    ['AI assistant Upload PDF or DOCX Ready Course Learning Object Teaching task Plan learning objectives questions', 'h5p-studio', 'Use course materials: course and teaching task'],
    ['Approve generate questions Save plan Number of questions Linked learning objectives eight twenty', 'h5p-studio', 'Review and approve an assistant question plan'],
    ['Question progress prepared Question preview combined Column Edit activity Preview activity', 'h5p-studio', 'Watch assistant question progress and open the Studio draft'],
    ['Live AI draft live updates connected interrupted Check status durable task no duplicate generation', 'h5p-studio', 'Watch assistant question progress and open the Studio draft'],
    ['Retry same request Retry planning Retry question batch Retry Studio draft Recent tasks Check status', 'h5p-studio', 'Recover an AI assistant task'],
    ['Add Question AI Generate 30 seconds unconfirmed Question Saved refresh duplicate', 'review-and-export', 'Add or regenerate a question'],
    ['Custom Prompt scenario exclusions instruction-check failure novelty constraints', 'review-and-export', 'Add or regenerate a question'],
    ['Generation task status Check task status safe Replace Existing Questions Saved questions preserved after refresh', 'quiz-blueprint', 'Recover question generation and safely replace questions'],
    ['Add New Questions Checked questions saved some need attention Retry unfinished questions', 'quiz-blueprint', 'Recover question generation and safely replace questions'],
    ['Close unregistered request no saved receipt delayed submission accepted generation', 'quiz-blueprint', 'Close unregistered request'],
    ['Recovered unsaved edits View recovered content Copy draft Download draft Save as new question', 'review-and-export', 'Recovered unsaved edits'],
    ['Safely replace learning objectives invalid input failed save previous objectives questions preserved', 'learning-objectives', 'Safely replace learning objectives'],
    ['Linked Studio activities Show all linked Quiz Draft Saved course page', 'h5p-studio', 'Find Studio activities from a course'],
    ['URL request failed retain input Retry incomplete embedding Premature close', 'materials', 'Upload and processing states'],
    ['drag drop PDF Word anywhere Course Materials panel Upload files highlight', 'materials', 'Upload and processing states'],
    ['Generate Plan fixed count empty fractional minimum maximum 100', 'quiz-blueprint', 'Set a fixed question count'],
    ['failed pending materials generation replaces existing questions custom-prompt-only', 'quiz-blueprint', 'Generate questions'],
    ['Cancel unsaved question edits restore options feedback', 'review-and-export', 'Cancel edits and delete questions'],
    ['Move up Move down reorder All Objectives saves automatically', 'review-and-export', 'Reorder questions'],
    ['Review optional once generated saved questions preview and export without confirming review', 'review-and-export', 'Review order and completeness'],
    ['Review Questions number jump to card Hide context right side', 'review-and-export', 'Review order and completeness'],
    ['AI feedback check selecting omitting option instructor review', 'review-and-export', 'Multiple-choice answer modes'],
    ['deleting objective confirmation no linked questions warning preference', 'learning-objectives', 'Editing and deleting objectives'],
    ['Admin Dashboard user name email Login ID PUID CWL username Email unavailable sign out sign in SAML attributes', 'account-and-support', 'Administrator user identity'],
    ['Administrator per-user statistics currently saved deleted content excluded', 'account-and-support', 'Administrator content statistics'],
    ['Create a new activity saved brief different template Documentation Tool pages', 'h5p-studio', 'Return to Quick activity'],
    ['Preview Save changes and preview unchanged Edited time no save notification', 'h5p-studio', 'Preview and download'],
    ['Mixed Activity isolated H5P players standalone types not Column Canvas preview', 'review-and-export', 'H5P export'],
    ['Mixed Activity shared minimal H5P core question libraries once standalone runnable instances', 'review-and-export', 'H5P export'],
    ['Coverage Map LO 1 Chunk 1 displayed sequence named sections', 'coverage-and-references', 'Coverage Map'],
    ['Question retrieval assigned materials before most relevant other course evidence', 'coverage-and-references', 'Resolve weak or missing evidence']
  ])('retrieves recovery guidance: %s', async (query, documentId, section) => {
    const sources = await helpKnowledgeService.retrieve(query, {}, 5);
    expect(sources.some(source => source.documentId === documentId && source.section === section)).toBe(true);
  });
  test('retrieves Studio preview width and automatic height guidance', async () => {
    const sources = await helpKnowledgeService.retrieve('H5P Studio preview cut off fixed height inner scrolling Back to editor fullscreen', { route: '/h5p-studio' }, 4);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === 'Media preview and save troubleshooting')).toBe(true);
  });
  test('explains retained teaching instructions and missing Documentation Tool elements', async () => {
    const sources = await helpKnowledgeService.retrieve('Return to Quick activity Teaching instructions Documentation Tool Elements Heading', { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.section === 'Return to Quick activity')).toBe(true);
  });
  test('retrieves media save rules and retired external services', async () => {
    const media = await helpKnowledgeService.retrieve('Multimedia Choice Poster image hidden picture options Image Hotspots save', { route: '/h5p-studio' }, 5);
    expect(media.some(source => source.section === 'Media preview and save troubleshooting')).toBe(true);
    const retired = await helpKnowledgeService.retrieve('Twitter User Feed no longer supported API needs maintenance', { route: '/h5p-studio' }, 5);
    expect(retired.some(source => source.section === 'AI media templates and availability')).toBe(true);
  });
  test('retrieves Studio receipt recovery and independent draft boundaries', async () => {
    const recovered = await helpKnowledgeService.retrieve('Check generation status after refresh or disconnection in Studio', { route: '/h5p-studio' }, 5);
    expect(recovered.some(source => source.section === 'Recover a Studio generation after refresh or disconnection')).toBe(true);
    const sources = await helpKnowledgeService.retrieve('Independent Studio draft source Quiz has changed', { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.section === 'Independent Studio draft and source Quiz')).toBe(true);
  });
  test('loads curated help documents and generated capability facts', async () => {
    const status = await helpKnowledgeService.getStatus();

    expect(status.documents).toBeGreaterThanOrEqual(11);
    expect(status.chunks).toBeGreaterThan(status.documents);
    expect(status.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(status.refreshedAutomatically).toBe(true);
  });

  test('retrieves multiple-answer guidance for Review', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I make a multiple-answer MCQ?',
      {
        route: '/course/course-1/quiz/quiz-1?tab=review',
        activeTab: 'Review'
      },
      3
    );

    expect(sources[0].title).toBe('Review, Edit, and Export');
    expect(sources[0].section).toBe('Multiple-choice answer modes');
    expect(sources[0].documentId).toBe('review-and-export');
    expect(sources[0].sectionId).toBe('multiple-choice-answer-modes');
    expect(sources[0].navigationPath).toBe('/help?doc=review-and-export&section=multiple-choice-answer-modes');
  });

  test('retrieves learning-objective guidance from a Chinese query', async () => {
    const sources = await helpKnowledgeService.retrieve(
      '如何生成学习目标和 subpoints？',
      {
        route: '/course/course-1/quiz/quiz-1?tab=objectives',
        activeTab: 'Learning Objectives'
      },
      3
    );

    expect(sources.some(source => source.title === 'Learning Objectives')).toBe(true);
    expect(sources.some(source => source.navigationPath?.startsWith('/help?doc=learning-objectives&section='))).toBe(true);
  });

  test('retrieves AI Link Missing recovery guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'AI Link Missing failed to add source references',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    expect(sources.some(source => source.section === 'Evidence and enrichment')).toBe(true);
  });

  test('retrieves how learning objective draft cards appear during generation', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why do Learning Objectives draft cards appear before the source references while CREATE is still generating?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    const source = sources.find(item => item.section === 'Understand the generation log');
    expect(source?.content).toContain('organizes teaching topics');
    expect(source?.content).toContain('displays draft cards as titles, objective text, and subpoints arrive');
    expect(source?.content).toContain('final cards show the available source references and editing actions');
  });

  test('retrieves GPT-5 output-budget retry guidance for learning objectives', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why did GPT-5 stop before returning learning objective text, and will CREATE retry the output budget?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    expect(sources.some(source => source.section === 'Understand the generation log')).toBe(true);
  });

  test('retrieves incomplete Blueprint retry and provider-error guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why did the AI Blueprint stop with incomplete JSON, rate limit, or timeout, and will CREATE retry?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Generate Questions' },
      5
    );

    expect(sources.some(source => (
      source.title === 'Troubleshooting and Recovery'
      && source.section === 'AI generation does not start'
    ))).toBe(true);
  });

  test('retrieves cross-tab question-count synchronization guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why did my Question Plan count change after I added or deleted questions in Review & Edit?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Generate Questions' },
      4
    );

    expect(sources.some(source => (
      source.title === 'AI Blueprint and Question Generation'
      && source.section === 'Read and edit Blueprint rows'
    ))).toBe(true);
  });

  test('retrieves the H5P package format order and Question Set description', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How are H5P Package formats ordered in the Generate Questions Delivery target and format section?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Generate Questions' },
      4
    );

    const deliverySource = sources.find(source => (
      source.title === 'AI Blueprint and Question Generation'
      && source.section === 'Delivery target and format'
    ));
    expect(deliverySource?.content).toContain('Question Set, Interactive Book, Column, and Standalone, in that order');
    expect(deliverySource?.content).toContain('text or video feedback');
  });

  test('retrieves visual layout previews rather than promising generated screenshots', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'What do the visual layout previews mean: chapters and pages or one scrolling page?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Blueprint & Generate' }, 4
    );
    const source = sources.find(item => item.documentId === 'quiz-blueprint' && item.section === 'Visual layout previews');
    expect(source?.content).toContain('not screenshots');
    expect(source?.content).toContain('Standalone');
    expect(source?.content).toContain('Branching Scenario');
    expect(source?.navigationPath).toBe('/help?doc=quiz-blueprint&section=visual-layout-previews');
  });

  test('retrieves safe return to the three teaching streams', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Does Back to AI Plan Configuration return to ASSESS SUPPORT GAMIFY and delete my questions?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Blueprint & Generate' }, 4
    );
    const source = sources.find(item => item.documentId === 'quiz-blueprint' && item.section === 'Back to AI Plan Configuration');
    expect(source?.content).toContain('does not call AI');
    expect(source?.content).toContain('Cancel either confirmation');
  });

  test('retrieves the next action and optional prompt details on generation results', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I open Preview & Export from generation results and Show Details in Generation Prompt Analysis?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Blueprint & Generate' }, 4
    );
    expect(sources.some(source => source.documentId === 'quiz-blueprint'
      && source.section === 'Generate questions' && source.content.includes('**Preview & Export**')
      && source.content.includes('collapsed by default'))).toBe(true);
  });

  test('retrieves H5P Studio advanced-editor guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I upload an H5P package and edit it with the advanced official editor?',
      { route: '/h5p-studio', activeTab: 'H5P Studio' },
      4
    );

    expect(sources.some(source => (
      source.title === 'H5P Studio'
      && ['Upload an H5P package', 'Create new H5P content'].includes(source.section)
    ))).toBe(true);
  });

  test.each([
    ['Learning objectives teaching plan Question set preview Accept plan generate', 'Open a proposal or question set preview'],
    ['Studio AI workspace plus button Upload files drag PDF DOCX choose course automatic upload', 'Add context with + or @'],
    ['Version history Restore version Accept changes Keep current Independent Studio version', 'Revise an activity and restore a version'],
    ['Resume conversational workspace Task history Stop task Resume task Check status interrupted', 'Resume a conversational workspace'],
    ['History search saved conversations restore task after refresh', 'Resume a conversational workspace']
  ])('retrieves conversational authoring guidance: %s', async (query, section) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === section)).toBe(true);
  });

  test.each([
    ['Where is Import .h5p in More Studio actions?', 'Upload an H5P package', 'import an existing package'],
    ['More Studio actions New blank activity official editor', 'Create new H5P content', 'More Studio actions → New blank activity'],
    ['More Studio actions Advanced types One activity Question collection', 'Advanced types', 'More Studio actions → Advanced types'],
    ['AI workspace header H5P Studio History New task More Studio actions', 'Resume a conversational workspace', 'compact header'],
    ['Short screen Conversation message input stays in view Close preview narrow screens preview covers workspace', 'Resume a conversational workspace', 'preview covers the workspace'],
    ['Courses sidebar scroll branding search account controls stay visible', 'Resume a conversational workspace', 'account controls stay visible']
  ])('retrieves the compact workspace layout and action paths: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio'
      && source.section === section && source.content.includes(content))).toBe(true);
  });

  test.each([
    ['I am in the Official editor. How do I Return to AI workspace or open Create with AI?', 'Create new H5P content', 'Official editor'],
    ['On a narrow screen how do I Show saved H5P content and choose an older activity?', 'Create new H5P content', 'Selecting an activity closes the list again'],
    ['Where can I Save Preview or Download after scrolling through a long official editor?', 'Preview and download', 'the toolbar keeps'],
    ['Advanced types numbered cards scroll form later steps return to the conversation', 'Advanced types', 'scroll inside the form']
  ])('retrieves navigation through the official editor and native builder: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio'
      && source.section === section && source.content.includes(content))).toBe(true);
  });

  test.each([
    ['Select one or more teaching topics Write my own answer Your answer multiple selection', 'Task steps and teaching requirements', 'several topics or requirements together'],
    ['Select one alternative scope Write my own answer replaces the listed choice', 'Task steps and teaching requirements', 'your own answer replaces the listed choice'],
    ['Confirm and continue selected custom answers one reply unsent chat draft preserved Retry same request', 'Task steps and teaching requirements', 'your unsent chat draft remains in the message box'],
    ['Why generation stopped Stage Next step Error code several questions share the same cause', 'Questions needing attention', 'shows that explanation once with the number of affected questions'],
    ['Why a question needs attention task still running automatic repair Next step stopped Task steps', 'Questions needing attention', 'gives the recovery action after the task has stopped'],
    ['Activity check stopped native activity installed H5P unsupported interaction model configuration', 'Questions needing attention', 'does not mean the model configuration is wrong'],
    ['No questions prepared supporting material stopped before AI review question generation', 'Questions needing attention', 'it is not an incorrect-answer verdict'],
    ['No questions prepared no checked questions to preview earlier accepted activity remains available', 'Questions needing attention', 'An earlier accepted activity remains available'],
    ['MATERIAL_INDEX_MISSING Restore material search Materials are searchable again Resume task upload files again', 'Questions needing attention', 'restore selected material search without changing the files or generating questions'],
    ['Studio attachment Processing failed Retry processing same file Resume task', 'Add context with + or @', 'Retry processing'],
    ['H5P playbook Interactive Book five different question types choose types quiz preview download', 'Choose a quiz layout and question mix', 'five compatible types'],
    ['Interactive Book Chapter 1 Edit chapters By Question Type Save Chapters Preview Download H5P', 'Edit Interactive Book chapters', 'By Question Type'],
    ['QUESTION_DUPLICATE_DETECTED duplicate check too similar change fact subpoint reasoning focus preserve topic exclusions', 'Questions needing attention', 'review the updated proposal before choosing **Accept plan & generate** to explicitly retry'],
    ['Question set preview refused-to-connect blocked connection refresh Studio saved preview', 'Media preview and save troubleshooting', 'it does not generate questions again']
  ])('retrieves actionable clarification and preview recovery guidance: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio'
      && source.section === section && source.content.includes(content))).toBe(true);
  });

  test.each([
    ['Task teaching brief Material review sampled source excerpts classifications inferred file details reading scope', 'Inspect and edit the task teaching brief', 'does not mean the entire document'],
    ['Edit learning objectives Pause and edit Save objectives real text candidate old checks', 'Inspect and edit the task teaching brief', 'require new checks rather than inheriting their previous verdicts'],
    ['New task History Advanced editor unsaved teaching brief learning objective assumptions Save or cancel navigation', 'Inspect and edit the task teaching brief', 'not discarded by navigation'],
    ['Edit teaching assumptions default inferred audience learner purpose difficulty Save teaching assumptions', 'Inspect and edit the task teaching brief', 'They are not pasted into the message box'],
    ['Brainstorm learning objectives without generating questions Learning objectives ready no material', 'Brainstorm learning objectives in conversation', 'stop at **Learning objectives ready**'],
    ['automatic question workflow evidence refresh same approved material two further rounds partial incomplete', 'Questions needing attention', 'a partial result remains marked incomplete'],
    ['Application duplicate check lexical semantic similarity threshold closest question excerpt paid retry', 'Questions needing attention', 'may identify different closest questions'],
    ['Learning objectives teaching plan side preview Question focus row distinct assessment focus', 'Open a proposal or question set preview', 'Expand **Question focus** under a row'],
    ['repeated question tasks identical instructions across rows same objective Question focus label scenario', 'Open a proposal or question set preview', 'not only the **Question focus** label'],
    ['computed decimal long results shortened rounded approximation full precision calculation check', 'Open a proposal or question set preview', 'shortened for readability'],
    ['multiple-choice randomize answer positions H5P preview export correctness feedback option order', 'Open a proposal or question set preview', 'randomize answer positions'],
    ['multiple-choice feedback numerical formula server computes result approximation incorrect exact equality calculation check', 'Open a proposal or question set preview', 'CREATE\ncomputes its result'],
    ['Native activity plan clear generate request continue automatically review plan first Accept plan generate', 'Create with AI', 'A clear request to generate the activity can continue'],
    ['First present a confirmable plan before generating an activity', 'Create with AI', 'pause before purchasing activity generation']
  ])('retrieves the objective-first autonomous workflow: %s', async (query, section, content) => {
    const sources = await helpKnowledgeService.retrieve(query, { route: '/h5p-studio' }, 5);
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === section && source.content.includes(content))).toBe(true);
  });

  test('retrieves the unified AI entrance and distinguishes its two saving boundaries', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I Create with AI in H5P Studio and does the new AI draft replace my Quiz questions?',
      { route: '/h5p-studio', activeTab: 'H5P Studio' }, 4
    );
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === 'Create with AI' && source.content.includes('does not create or replace course'))).toBe(true);
  });

  test('retrieves real-media template and maintenance limitations for Studio AI', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why does Memory Game need a saved template with real media, and what does Needs maintenance mean?',
      { route: '/h5p-studio', activeTab: 'H5P Studio' }, 4
    );
    expect(sources.some(source => source.documentId === 'h5p-studio' && source.section === 'AI media templates and availability')).toBe(true);
  });

  test('retrieves H5P Studio fresh-draft and Preview synchronization guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Should I open the existing H5P Studio draft or create a fresh draft, and does Preview use the export version?',
      { route: '/course/course-1/quiz/quiz-1?tab=review', activeTab: 'Review & Edit' },
      5
    );

    expect(sources.some(source => (
      source.title === 'H5P Studio'
      && source.content.includes('Create fresh draft')
    ))).toBe(true);
    expect(sources.some(source => (
      source.title === 'Review, Edit, and Export'
      && source.content.includes('same native H5P builder')
    ))).toBe(true);
  });

  test('retrieves Coverage Map viewport recovery guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I center the Coverage Map and fit every node back into view?',
      { route: '/course/course-1/quiz/quiz-1?tab=coverage', activeTab: 'Coverage Map' },
      4
    );

    expect(sources.some(source => (
      source.title === 'Coverage Map and Source References'
      && source.section === 'Coverage Map'
    ))).toBe(true);
  });

  test('retrieves source-type material preview guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Does the material eye icon open the PDF and show extracted text for a URL?',
      { route: '/course/course-1', activeTab: 'Materials' },
      4
    );

    expect(sources.some(source => source.section === 'Preview extracted content')).toBe(true);
  });

  test('retrieves DOCX literal notation and older extracted-text recovery guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'DOCX Word literal comparisons 2 < 3 code examples Unicode entity notation missing passages older preview',
      { route: '/course/course-1', activeTab: 'Materials' },
      4
    );
    expect(sources.some(source => source.documentId === 'materials'
      && source.section === 'Preview extracted content'
      && source.content.includes('not automatically re-extracted')
      && source.content.includes('paste the complete corrected text'))).toBe(true);
  });

  test('retrieves complete question evidence and missing older reference recovery guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Question evidence fourth retrieved excerpt missing source references multiple PDF pages regenerate older saved question',
      { route: '/course/course-1/quiz/quiz-1?tab=review', activeTab: 'Review & Edit' },
      4
    );
    const source = sources.find(item => item.documentId === 'review-and-export'
      && item.section === 'Inspect question evidence');
    expect(source?.content).toContain('every retrieved excerpt supplied for that question');
    expect(source?.content).toContain('Older saved questions are not automatically updated');
    expect(source?.navigationPath).toBe('/help?doc=review-and-export&section=inspect-question-evidence');
  });

  test('explains editable and locked course prompt layers', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'What are locked CREATE instructions in Course Prompts?',
      { route: '/course/course-1', activeTab: 'Course Prompts' },
      4
    );

    expect(sources.some(source => source.section === 'Editable and locked instructions')).toBe(true);
  });

  test('retrieves prompt validation and Apply Changes guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why did the default prompt get a warning, and what does Apply Changes do after Validate?',
      { route: '/course/course-1', activeTab: 'Course Prompts' },
      4
    );

    expect(sources.some(source => source.section === 'Validate before saving')).toBe(true);
  });

  test('retrieves the combined objective entry form and both input modes', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I switch from Generate with AI to Add Manually and enter one learning objective per line?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Objectives' },
      4
    );

    expect(sources.some(source => source.documentId === 'learning-objectives'
      && source.section === 'Add existing or manual objectives'
      && source.content.includes('**Add Manually**')
      && source.content.includes('**Generate with AI**'))).toBe(true);
  });

  test('retrieves how to edit and save rows in the Question Plan', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I add rows or use Clear all rows and Save Plan in the Question Plan?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Generate' },
      4
    );

    expect(sources.some(source => source.documentId === 'quiz-blueprint'
      && source.content.includes('**Add Row**')
      && source.content.includes('**Clear all rows**')
      && source.content.includes('**Save Plan**'))).toBe(true);
  });

  test('retrieves how to resume a quiz from the Course Home list', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Which row in the Course Home quizzes list opens a completed quiz to preview saved questions?',
      { route: '/course/course-1', activeTab: 'Quizzes' },
      4
    );

    expect(sources.some(source => source.section === 'Create and open Quizzes'
      && source.content.includes('select its row in **Quizzes**')
      && source.content.includes('**Find Quiz**')
      && source.content.includes('marked **Complete**'))).toBe(true);
  });

  test('retrieves how to add another quiz from a populated course', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I add another quiz when my course already has quizzes?',
      { route: '/course/course-1', activeTab: 'Quizzes' },
      4
    );

    expect(sources.some(source => source.section === 'Create and open Quizzes')).toBe(true);
  });

  test('retrieves dynamic Dashboard guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'What do Continue where you left off and Needs attention show on the Dashboard?',
      { route: '/', activeTab: 'Dashboard' },
      4
    );

    expect(sources.some(source => (
      source.title === 'Getting Started with CREATE'
      && source.section === 'Dashboard and recommended work'
      && source.content.includes('**CREATE** in the upper-left corner')
      && source.content.includes('**Courses** in the sidebar')
    ))).toBe(true);
  });

  test('retrieves the five-step Quiz workflow guidance', async () => {
    const workflowSources = await helpKnowledgeService.retrieve(
      'What are the five Quiz workflow steps through Preview & Export?',
      { route: '/course/course-1', activeTab: 'Course Home' },
      6
    );

    expect(workflowSources.some(source => (
      source.title === 'Getting Started with CREATE'
      && source.section === 'Recommended end-to-end workflow'
      && source.content.includes('Preview & Export')
    ))).toBe(true);

    const coverageSources = await helpKnowledgeService.retrieve(
      'Where is Coverage Map in the Quiz header above the five workflow steps?',
      { route: '/course/course-1/quiz/quiz-1?tab=coverage', activeTab: 'Coverage Map' },
      6
    );
    expect(coverageSources.some(source => (
      source.title === 'Coverage Map and Source References'
      && source.section === 'Coverage Map'
      && source.content.includes('supporting quality tool')
      && source.content.includes('in the Quiz header, above the five workflow steps')
    ))).toBe(true);
  });

  test('finds the Quiz delete action in the header menu', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Where is Delete Quiz in More Quiz actions next to Coverage Map?',
      { route: '/course/course-1/quiz/quiz-1', activeTab: 'Sources' },
      6
    );
    expect(sources.some(source => source.section === 'Create and open Quizzes'
      && source.content.includes('**More Quiz actions**'))).toBe(true);
  });

  test('retrieves the CREATE Guide launcher tutorial', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I replay the tutorial for the AI chat button in the bottom-right corner?',
      { route: '/course/course-1', activeTab: 'Materials' },
      4
    );

    expect(sources.some(source => source.section === 'Using CREATE Guide')).toBe(true);
  });

  test('retrieves manual Bloom, subpoint, and single-objective enrichment guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'How do I manually choose Bloom create, add subpoints, and AI enrich one LO?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    expect(sources.some(source => source.section === 'Add existing or manual objectives')).toBe(true);
    expect(sources.some(source => source.section === 'Evidence and enrichment')).toBe(true);
  });

  test('retrieves stale search result recovery guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Global Search opened Quiz not found and returned 404',
      { route: '/course/missing-course/quiz/missing-quiz', activeTab: 'Search' },
      4
    );

    expect(sources.some(source => source.section === 'A search result is no longer available')).toBe(true);
  });

  test('retrieves in-app dialog and destructive confirmation guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'What happens when a destructive confirmation dialog opens instead of a browser alert?',
      { route: '/course/course-1', activeTab: 'Materials' },
      4
    );

    expect(sources.some(source => (
      source.title === 'Troubleshooting and Recovery'
      && source.section === 'Dialogs and confirmations'
    ))).toBe(true);
  });

  test('retrieves the individual AI Enrich tutorial guidance', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Why does the sparkle button tutorial appear after I manually add an LO, and how do I use Enrich this LO?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    expect(sources.some(source => source.section === 'Evidence and enrichment')).toBe(true);
  });

  test('retrieves linked-question guidance after an objective is edited', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Should I regenerate linked questions after editing a learning objective?',
      { route: '/course/course-1/quiz/quiz-1?tab=objectives', activeTab: 'Learning Objectives' },
      4
    );

    expect(sources.some(source => source.section === 'Editing and deleting objectives')).toBe(true);
  });

  test('retrieves PDF guidance for structured question types', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Does PDF export include Mark the Words, Documentation Tool, Summary, and Essay content?',
      { route: '/course/course-1/quiz/quiz-1?tab=review', activeTab: 'Review & Edit' },
      4
    );

    expect(sources.some(source => source.section === 'PDF and Markdown export')).toBe(true);
  });

  test('generates compatibility facts from the canonical TypeScript source', async () => {
    const sources = await helpKnowledgeService.retrieve(
      'Which question types work in standalone?',
      { route: '/course/course-1/quiz/quiz-1?tab=generation', activeTab: 'Generate Questions' },
      5
    );

    const compatibilitySource = sources.find(source => (
      source.sourcePath === 'src/constants/questionTypeCapabilities.ts'
      && source.section === 'Delivery targets and formats'
    ));
    const catalogueSources = await helpKnowledgeService.retrieve('How many question types are in the CREATE catalogue?', {}, 3);
    const catalogueSource = catalogueSources.find(source => (
      source.sourcePath === 'src/constants/questionTypeCapabilities.ts'
      && source.section === 'Question type catalogue'
    ));
    expect(compatibilitySource?.content).toContain('standalone: crossword, sort-paragraphs');
    expect(compatibilitySource?.content).toMatch(/standalone:.*branching-scenario/);
    expect(compatibilitySource?.navigationPath).toBe('/help?doc=question-types&section=delivery-target-compatibility');
    expect(catalogueSource?.content).toContain('54 question types; 54 are currently available');
    expect(catalogueSource?.content).toContain('Branching Scenario (branching-scenario)');
    expect(compatibilitySource?.content).toMatch(/standalone:.*find-the-words/);
    expect(compatibilitySource?.content).toMatch(/standalone:.*advanced-blanks/);
    expect(compatibilitySource?.content).toMatch(/standalone:.*flashcards/);
    expect(catalogueSource?.content).not.toContain('temporarily unavailable');
  });

  test('retrieves the question catalogue for a natural Chinese count question', async () => {
    const sources = await helpKnowledgeService.retrieve('请问，我们现在支持多少种题目？', {}, 3);

    expect(sources.some(source => source.section === 'Question type catalogue')).toBe(true);
    expect(sources.some(source => source.content.includes('54 question types'))).toBe(true);
  });

  test('retrieves export instructions for Chinese and mixed-language queries', async () => {
    for (const query of ['如何导出', '如何 export']) {
      const sources = await helpKnowledgeService.retrieve(query, {}, 3);
      expect(sources.some(source => source.title === 'Review, Edit, and Export')).toBe(true);
      expect(sources.some(source => source.section === 'PDF and Markdown export')).toBe(true);
    }
  });

  test('provides verified facts for foundational product questions', async () => {
    const typeFacts = await helpKnowledgeService.getVerifiedFacts('支持多少种题型？');
    const exportFacts = await helpKnowledgeService.getVerifiedFacts('如何 export');

    expect(typeFacts[0]).toContain('54 种题型');
    expect(typeFacts[0]).toContain('54 种可用于新建');
    expect(typeFacts[0]).toContain('Branching Scenario');
    expect(typeFacts[0]).not.toContain('暂停使用');
    expect(exportFacts[0]).toContain('H5P Package、PDF、Markdown 和 Canvas LTI');
    expect(exportFacts[0]).toContain('第 5 步 Preview & Export');
    expect(exportFacts[0]).not.toContain('Review & Edit 页面底部');
    const english = await helpKnowledgeService.getVerifiedFacts('How do I export questions without answers?');
    expect(english[0]).toContain('Step 5, Preview & Export');
    expect(english[0]).toContain('without the answer section');
  });

  test('answers foundational facts without depending on an LLM', async () => {
    const chunks = [];
    const result = await answerHelpQuestion({
      message: '我们现在支持多少种题目？',
      history: [],
      context: {},
      userId: 'not-needed-for-verified-facts',
      onChunk: chunk => chunks.push(chunk)
    });

    expect(result.model).toBe('verified-product-facts');
    expect(result.answer).toContain('54 种题型');
    expect(chunks.join('')).toContain('Multiple Choice');
  });

  test('cites actual export guidance for a Chinese handout question from Dashboard', async () => {
    const result = await answerHelpQuestion({
      message: '如何导出不带答案的题目？', history: [],
      context: { route: '/', pageTitle: 'Dashboard', activeTab: 'Dashboard' }, userId: 'not-needed'
    });
    expect(result.model).toBe('verified-product-facts');
    expect(result.sources.map(source => source.section)).toEqual([
      'Review, Edit, and Export', 'PDF and Markdown export', 'H5P export', 'Canvas export'
    ]);
    const handout = result.sources.find(source => source.section === 'PDF and Markdown export');
    expect(result.answer).toContain(`Questions（仅题目，不含答案区）、Answers 或 Combined。[${handout.citationIndex}]`);
    expect(handout.navigationPath).toBe('/help?doc=review-and-export&section=pdf-and-markdown-export');
    expect(handout.content).toContain('questions-only for a learner handout');
    expect(result.sources.every(source => source.documentId === 'review-and-export')).toBe(true);
  });

  test('combined type-count and export answers keep distinct supporting citation indexes', async () => {
    const result = await answerHelpQuestion({
      message: '现在支持多少种题型？如何导出不带答案的题目？', history: [],
      context: { route: '/', pageTitle: 'Dashboard', activeTab: 'Dashboard' }, userId: 'not-needed'
    });
    const catalogue = result.sources.find(source => source.section === 'Question type catalogue');
    const handout = result.sources.find(source => source.section === 'PDF and Markdown export');
    expect(catalogue.sourcePath).toBe('src/constants/questionTypeCapabilities.ts');
    expect(catalogue.navigationPath).toBe('/help?doc=question-types&section=question-type-catalogue');
    expect(handout.citationIndex).not.toBe(catalogue.citationIndex);
    expect(result.answer).toContain('Documentation Tool');
    expect(result.answer).toContain(`[${catalogue.citationIndex}]`);
    expect(result.answer).toContain(`Questions（仅题目，不含答案区）、Answers 或 Combined。[${handout.citationIndex}]`);
    const markers = [...result.answer.matchAll(/\[(\d+)\]/g)].map(match => Number(match[1]));
    expect(new Set(markers)).toEqual(new Set(result.sources.map(source => source.citationIndex)));
    expect(result.sources.some(source => source.documentId === 'overview')).toBe(false);
  });
});
