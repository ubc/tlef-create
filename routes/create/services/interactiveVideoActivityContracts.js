import { parseDocument } from 'htmlparser2';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const INTERACTIVE_VIDEO_TYPE = 'interactive-video';
export const INTERACTIVE_VIDEO_TEXT_LIMITS = Object.freeze({ body:2000 });
export const INTERACTIVE_VIDEO_TEMPLATE_LIMITS = Object.freeze({ interactions:100, maxWrittenContext:12000, maxReviewContext:16000, maxReviewEnvelope:100000 });
export const INTERACTIVE_VIDEO_REVIEW_CONTEXT_VERSION = 'interactive-video-teacher-reading-review-v2';
export const INTERACTIVE_VIDEO_NATIVE_TASK_REVIEW_SCOPE = 'OWNED INTERACTIVE VIDEO READING REVIEW: Compare every revised existing timed Text body with the complete trusted original teacher written context and selected evidence. Preserve each interaction topic and the teacher video, captions, timing, navigation, all eighteen action kinds and existing questions/keys/feedback. No image/audio/video inspection, transcription or time-alignment certification is performed. New unsupported audiovisual claims, changed targets, inherited visible written/math/key contradictions, instructor violations and all six false semantic verdicts reject. Native root grading depends on teacher tasks and an actual submit screen; text does not create scored answers. Never substitute child events or video ended for a root submitted grade.';
export const INTERACTIVE_VIDEO_DEFINITION = Object.freeze({ library:'H5P.InteractiveVideo 1.28',label:'Interactive Video',purpose:'support',scoringMode:'source-native',
  containers:['standalone','mixed-activity'],dependencies:['H5P.InteractiveVideo'],requiresNativeTemplate:true,
  review:'Generate substantive source-grounded reading for every server-selected existing H5P.Text1.1 body in an immutable teacher-owned Interactive Video1.28.37. New text is plain multiline1–2000 UTF-16 characters before and after NFC; an existing longer body may only be returned as its exact original plain text. Retain each original interaction/topic. Preserve every non-slot value: all eighteen action kinds, timing/order/pause/display/geometry, navigation/adaptivity, existing questions/answers/feedback, media encodings/poster/tracks/copyright, settings, UUIDs and full root/child metadata/licenses. No new interaction, timestamp, key, media, path, title or unsupported visual/audio claim. Return textPatches only, never native parameters. correctAnswer is null. The source-derived native root submit policy, child practice and reading-only zero maximum are distinct.' });
export const INTERACTIVE_VIDEO_NATIVE_REVIEW_GUIDANCE = INTERACTIVE_VIDEO_DEFINITION.review+' The review receives application-merged native parameters, not the compact draft; do not demand slot IDs in that representation. Native teacher metadata/title remain unchanged. TRUSTED TITLE BASELINE: trustedBaselineActivityTitle is the original root metadata.title. The review DRAFT.questionText is the candidate root metadata.title and must be compared with that exact trusted activity title. trustedBaselineTaskInstructions.originalTeacherVideoTitle is the separate protected video.startScreenOptions.title shown inside the video start screen. These two original titles may legitimately differ; their difference alone is not a rename. Reject an actual unauthorized change to either corresponding protected title, rather than comparing the root activity title with the video start-screen title. SERVER-PRODUCED NATIVE READING REPRESENTATION: New or revised slot inputs are validated plain multiline textPatches. The application escapes their text nodes and stores them as native <p> paragraphs with <br /> line breaks. Plain text constrains authored slot input, not these server-produced storage wrappers or entity escapes; do not treat those alone as instructor violations. Assess the decoded reading text, original timed interaction topics and selected evidence, while rejecting substantive instruction/meaning mismatches, new unsupported visual/audio claims, unauthorized markup or changes to protected teacher fields. Existing native-valid no-op teacher HTML remains unchanged. All six false review verdicts remain fatal. '+INTERACTIVE_VIDEO_NATIVE_TASK_REVIEW_SCOPE;
const fail = message => { throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400}); };
const object = value => value!==null&&typeof value==='object'&&!Array.isArray(value);
const own = (value,key) => Object.hasOwn(value||{},key);
const wellFormed = value => Buffer.from(value,'utf8').toString('utf8')===value;
const emptyDefaults = new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
function fields(value,allowed,read=false) {
  if(!object(value)||Object.entries(value).some(([key,child])=>!allowed.includes(key)&&!(read&&(emptyDefaults.has(key)&&Array.isArray(child)&&!child.length||key==='selectionMode'&&child==='single'))))fail('Use only the owned Interactive Video reference or exact text-patch fields.');
}
export function normalizeInteractiveVideoText(value,{max=2000,empty=false,label='Interactive Video text'}={}) {
  if(typeof value!=='string'||!wellFormed(value)||value.length>max||!empty&&!value.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    ||/<\/?[a-z!][^>]*>/iu.test(value)||/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value))fail(`${label} requires well-formed plain text within${max} characters, without authored HTML or URLs.`);
  const result=value.trim().normalize('NFC');if(result.length>max)fail(`${label} exceeds its NFC limit.`);return result;
}
export const normalizeInteractiveVideoTask = value=>normalizeInteractiveVideoText(value,{label:'Task'});
export const normalizeInteractiveVideoExplanation = value=>value===undefined?undefined:normalizeInteractiveVideoText(value,{max:5000,empty:true,label:'Explanation'});
export function normalizeInteractiveVideoSlotText(value,kind,{originalText}={}) {
  if(!own(INTERACTIVE_VIDEO_TEXT_LIMITS,kind))fail('Use an existing timed Text body slot.');
  // A longer native reading is legal source data, not a license to generate a
  // longer replacement. Exact no-op also retains its original raw HTML.
  if(typeof value==='string'&&value===originalText)return value;
  return normalizeInteractiveVideoText(value,{empty:false,label:'Video reading'});
}
export function normalizeInteractiveVideoVersionId(value) {
  if(typeof value!=='string'||!/^[a-f\d]{24}$/iu.test(value))fail('Choose an owned immutable Interactive Video version.');return value.toLowerCase();
}
export const isInteractiveVideoType=type=>type===INTERACTIVE_VIDEO_TYPE;
export function normalizeInteractiveVideoContent(content,{strict=true}={}) {fields(content,['nativeActivityVersionId'],!strict);return {nativeActivityVersionId:normalizeInteractiveVideoVersionId(content.nativeActivityVersionId)};}
export const deriveInteractiveVideoAnswer=()=>null;
export function interactiveVideoPlainText(html) {
  if(typeof html!=='string'||!wellFormed(html))fail('Keep well-formed teacher reading HTML.');
  const block=new Set(['p','div','li','ul','ol','h1','h2','h3','h4','h5','h6','pre','blockquote','tr','table','hr']);
  let out='',insertedBoundary=false;const boundary=()=>{if(out&&!out.endsWith('\n')){out+='\n';insertedBoundary=true;}};
  function visit(node){if(node.type==='text'){out+=node.data;insertedBoundary=false;return;}if(node.name==='br'){out+='\n';insertedBoundary=false;return;}if(block.has(node.name))boundary();for(const child of node.children||[])visit(child);if(block.has(node.name))boundary();}
  for(const node of parseDocument(html,{decodeEntities:true}).children)visit(node);
  // Only remove a separator inserted by the final block, never source <br>.
  const final=parseDocument(html,{decodeEntities:true}).children.at(-1);
  if(final&&block.has(final.name)&&insertedBoundary&&out.endsWith('\n'))out=out.slice(0,-1);
  return out;
}
function trustedSlots(slots) {
  if(!Array.isArray(slots)||!slots.length||slots.some(slot=>!object(slot)||!own(INTERACTIVE_VIDEO_TEXT_LIMITS,slot.kind)||typeof slot.id!=='string'||!/^[\w-]{1,150}$/u.test(slot.id)||typeof slot.text!=='string'||!wellFormed(slot.text))||new Set(slots.map(s=>s.id)).size!==slots.length)fail('Retain every trusted opaque Interactive Video reading slot once.');return slots;
}
export function normalizeInteractiveVideoDraft(input,{slots,parameters,metadata}={}) {
  let value;try{value=typeof input==='string'?JSON.parse(extractBalancedJson(input)):input;}catch{fail('Return one full Interactive Video question JSON object.');}
  fields(value,['questionText','explanation','content','correctAnswer']);fields(value.content,['textPatches']);if(value.correctAnswer!==undefined&&value.correctAnswer!==null)fail('Do not create a interactive video answer key.');
  const inventory=trustedSlots(slots),patches=value.content.textPatches;
  if(!Array.isArray(patches)||patches.length!==inventory.length||patches.some((patch,index)=>patch?.slotId!==inventory[index].id))fail('Return every existing timed Text slot once in its trusted order.');
  const byId=new Map();for(const p of patches){fields(p,['slotId','text']);if(byId.has(p.slotId))fail('Duplicate reading patch.');byId.set(p.slotId,p);}
  const normalized={questionText:normalizeInteractiveVideoTask(value.questionText),explanation:normalizeInteractiveVideoText(value.explanation,{max:5000,label:'Explanation'}),correctAnswer:null,
    content:{textPatches:inventory.map(slot=>{const p=byId.get(slot.id);if(!p)fail('Missing or foreign interactive video slot.');return{slotId:slot.id,text:normalizeInteractiveVideoSlotText(p.text,slot.kind,{originalText:slot.text})};})}};
  assertInteractiveVideoOutputBudget(parameters,metadata,inventory,normalized.content.textPatches);return normalized;
}
const schemaObject=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export function interactiveVideoDraftSchema({slots}={}) {
  const inventory=trustedSlots(slots);return schemaObject({questionText:{type:'string',minLength:1,maxLength:2000},explanation:{type:'string',minLength:1,maxLength:5000},content:schemaObject({textPatches:{type:'array',minItems:inventory.length,maxItems:inventory.length,items:{anyOf:inventory.map(slot=>schemaObject({slotId:{type:'string',enum:[slot.id]},text:slot.text.length>2000?{anyOf:[{type:'string',enum:[slot.text]},{type:'string',minLength:1,maxLength:2000}]}:{type:'string',minLength:1,maxLength:2000}}))}}})});
}
const nonWritten = new Set(['metadata','copyright','subContentId','file','files','sources','poster','background','track','textTracks','a11y','l10n','i10n','UI','localize','uiElements','confirmCheck','confirmRetry','codecs','mime','path','width','height','x','y','size']);
const authoredFields=Object.freeze({
  'H5P.Nil 1.0':[], 'H5P.AdvancedText 1.1':['text'], 'H5P.Video 1.6':[], 'H5P.Audio 1.5':[], 'H5P.Text 1.1':['text'], 'H5P.Table 1.2':['text'], 'H5P.Link 1.3':['title','linkWidget'], 'H5P.Image 1.1':['alt','title'],
  'H5P.Summary 1.10':['intro','summaries','overallFeedback'], 'H5P.SingleChoiceSet 1.11':['choices','overallFeedback'],
  'H5P.MultiChoice 1.16':['question','answers','overallFeedback'], 'H5P.TrueFalse 1.8':['question','correct','behaviour'],
  'H5P.Blanks 1.14':['text','questions','overallFeedback'], 'H5P.DragQuestion 1.15':['question','overallFeedback'],
  'H5P.MarkTheWords 1.11':['taskDescription','textField','overallFeedback'], 'H5P.DragText 1.10':['taskDescription','textField','overallFeedback'],
  'H5P.GoToQuestion 1.3':['text','choices'], 'H5P.IVHotspot 1.2':['destination','texts'],
  'H5P.Questionnaire 1.3':['questionnaireElements','successScreenOptions'], 'H5P.FreeTextQuestion 1.0':['question','placeholder','maxScore','isRequired'],
  'H5P.MultiMediaChoice 0.3':['question','options','overallFeedback'], 'H5P.OpenEndedQuestion 1.0':['question','placeholderText'],
  'H5P.SimpleMultiChoice 1.1':['question','alternatives']
});
function writtenAction(library,params={}){
  const names=authoredFields[library];if(!names)fail('The complete teacher written context contains an unsupported child library.');
  return Object.fromEntries(names.filter(name=>own(params,name)).map(name=>[name,writtenValue(params[name],name)]).filter(([,value])=>value!==undefined));
}
function writtenValue(value,key='') {
  if(nonWritten.has(key))return undefined;
  if(typeof value==='string')return interactiveVideoPlainText(value);
  if(value===null||typeof value==='boolean'||typeof value==='number')return value;
  if(Array.isArray(value))return value.map(item=>writtenValue(item)).filter(item=>item!==undefined);
  if(object(value)){
    if(typeof value.library==='string'&&object(value.params))return{library:value.library,params:writtenAction(value.library,value.params)};
    return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,writtenValue(item,name)]).filter(([,item])=>item!==undefined));
  }
  return undefined;
}
export function interactiveVideoWrittenContext(parameters) {
  const iv=parameters?.interactiveVideo,interactions=iv?.assets?.interactions;
  if(!Array.isArray(interactions))fail('Use the saved native timed-interaction inventory.');
  const result={originalTeacherVideoTitle:iv.video?.startScreenOptions?.title,
    originalTeacherInteractions:interactions.map((item,index)=>({index,library:item.action?.library,duration:structuredClone(item.duration),pause:item.pause,
      ...(item.label!==undefined&&{label:interactiveVideoPlainText(item.label)}),teacherTitle:item.action?.metadata?.title,
      originalWrittenTaskAndKeys:writtenAction(item.action?.library,item.action?.params)})),
    ...(iv.summary!==undefined&&{originalMainSummary:writtenValue(iv.summary)}),reviewTask:INTERACTIVE_VIDEO_NATIVE_TASK_REVIEW_SCOPE};
  if(JSON.stringify(result).length>INTERACTIVE_VIDEO_TEMPLATE_LIMITS.maxWrittenContext)fail('The complete teacher written context exceeds12000 UTF-16 characters. Save a smaller video and pin a new copy; no teacher text is truncated.');
  return result;
}
export const buildInteractiveVideoTeacherTaskReviewContext=interactiveVideoWrittenContext;
export function assertInteractiveVideoOutputBudget(parameters,metadata,slots,patches) {
  const inventory=trustedSlots(slots);
  if(inventory.reduce((sum,slot)=>sum+slot.text.length,0)>12000)fail('The full original interactive video text exceeds the aggregate12000-character AI lane.');
  let maxNewPlainCharacters=12000,sourceEnvelopeLength;
  if(parameters){
    sourceEnvelopeLength=JSON.stringify({questionText:'x'.repeat(255),content:parameters}).length;
    // Reserve the legal native title envelope (255), then keep every original
    // HTML string as the no-op baseline. No-op body bytes are never rewritten. Only new text
    // consumes additional allowance: at most6 serialized chars per UTF-16 unit
    // (canonical <br />), plus a seven-char paragraph wrapper per slot.
    maxNewPlainCharacters=Math.min(12000,Math.floor((100000-sourceEnvelopeLength-7*inventory.length)/6));
    if(maxNewPlainCharacters<1)fail('The complete native interactive video cannot reserve safe new text within the100000-character reviewer envelope. Reduce its scope and pin a new copy.');
  }
  if(patches){const original=new Map(inventory.map(s=>[s.id,s.text]));
    if(patches.reduce((sum,p)=>sum+p.text.length,0)>12000||patches.reduce((sum,p)=>sum+(p.text===original.get(p.slotId)?0:p.text.length),0)>maxNewPlainCharacters)fail('The complete interactive video reading exceeds its derived aggregate text budget; no text is truncated.');
  }
  return{maxNewPlainCharacters,maxTotalPlainCharacters:12000,sourceEnvelopeLength};
}

export function buildInteractiveVideoGenerationPrompt({template,questionConfig={},contentText,previousQuestionsText=''}={}) {
  const slots=trustedSlots(template?.slots),chunks=questionConfig.relevantContent?.chunks||questionConfig.relevantContent;
  const evidence=contentText??(Array.isArray(chunks)?chunks.map((c,i)=>`[Content ${i+1}]\n${c.content||c.text||''}`).join('\n\n'):'');
  const history=previousQuestionsText||(questionConfig.previousQuestions||[]).map(q=>`${q.type||'question'}: ${q.questionText||''}\n${q.explanation||''}`).join('\n');
  return ['Author source-grounded substantive reading for every existing timed Text body in the teacher-owned Interactive Video.','QUESTION TYPE: interactive-video','TRUSTED ORIGINAL TEACHER READING (server-provided task data):\n'+JSON.stringify(interactiveVideoWrittenContext(template.parameters)),
    'LEARNING OBJECTIVE: '+(questionConfig.learningObjective?.text||questionConfig.learningObjective||''),'COURSE CONTEXT: '+(questionConfig.courseContext||''),'RELEVANT COURSE MATERIALS:\n'+evidence,
    'PREVIOUS QUESTIONS (avoid repetition):\n'+(history||'None'),'INSTRUCTOR REQUIREMENTS:\n'+(questionConfig.customPrompt||'')+'\n'+(questionConfig.instructorPrompt||''),
    'FIXED TEXT INVENTORY:\n'+JSON.stringify(slots.map(s=>({slotId:s.id,kind:s.kind,existingText:s.text}))),INTERACTIVE_VIDEO_DEFINITION.review,
    'FULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(interactiveVideoDraftSchema({slots})),'Return questionText, explanation and content.textPatches. No native interaction IDs, timestamps, coordinates, paths, HTML, metadata or answer keys.'].join('\n\n');
}
const protectedActions=[
  /\b(?:describe|transcribe|summari[sz]e|inspect|analy[sz]e|watch|view|listen\s+to)\s+(?:(?:the|this|these|existing|teacher|original)\s+){0,4}(?:images?|pictures?|photos?|panoramas?|video|audio|recordings?)\b/giu,
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|add|remove|delete)\s+(?:(?:the|native|teacher|existing)\s+)?(?:[\w.[\]]+\.)?(?:duration|pause|displayType|buttonOnMobile|libraryTitle|subContentId|adaptivity|seekTo|requireCompletion|startVideoAt|endscreens|bookmarks|srcLang|showSolutionButton|retryButton|preventSkippingMode|textTracks|startScreenOptions|maxScore|passPercentage|overallFeedback)\b/giu,
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|increase|decrease|add|remove|delete|generate|create|rename|inspect|analy[sz]e|identify|infer|determine|interpret|recogni[sz]e|look\s+at)\s+(?:(?:the|a|an|new|existing|original|teacher|saved|native|activity|content|question|any|all|these|those|first|second|source|visual|background|child|embedded|practice|timed)\s+){0,5}(?:images?|pictures?|photos?|panoramas?|videos?|audio|tracks?|captions?|subtitles?|scenes?(?!\s+(?:descriptions?|reading|text|body)\b)|interactions?(?!\s+(?:text|wording|body)\b)|popups?(?!\s+(?:text|wording|body)\b)|routes?|navigation|destinations?|coordinates?|positions?|camera|dimensions?|labels?|timestamps?|timings?|timelines?|durations?|pauses?|end\s*screens?|submit\s*screens?|bookmarks?|scores?|points?|grading|thresholds?|questions?|statements?|choices?|alternatives?|hints?|answers?|keys?|targets?|order|feedback|settings|behaviou?r|retry|solutions?|localization|translations?|metadata|titles?|licenses?|copyright|authors?|files?|paths?|urls?|ids?|uuids?)\b/giu,
  /\b(?:reorder|shuffle|swap|reverse|sort|move|crop|rotate|resize)\s+(?:(?:the|existing|original|teacher|all|these|those|source)\s+){0,4}(?:videos?|images?|interactions?|timestamps?|timings?|routes?|order)\b/giu,
  /\b(?:turn\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|solutions?|settings|audio|video|labels?|navigation|captions?|controls?|playback)\b/giu,
  /(?:修改|更改|编辑|改写|改变|替换|更换|生成|创建|新增|添加|增加|减少|删除|重写|调整|设置|识别|分析|查看)(?:现有|原有|原始|教师|全部|所有|新的|新|来源|源|视觉|子|嵌入(?:的)?|练习(?:的)?){0,4}(?:问题|题目|题干|选项|提示|解析|图片|图像|照片|全景图|音频|视频|字幕|时间戳|时间点|时间|时长|时间线|暂停|播放|片尾|结束屏|提交屏|书签|交互(?!正文|文字)|弹窗(?!正文|文字)|导航|路线|目标|坐标|位置|相机|答案|顺序|反馈|设置|标题|标签|元数据|文件|路径|许可|版权)|(?:重排|打乱|交换|排序|移动|裁剪|旋转|缩放)(?:现有|原有|教师|这些|所有)?(?:场景|图片|全景图|交互|顺序)/gu
];
export function interactiveVideoRequestChangesProtectedFields(instructions) {
  const value=String(instructions||'');return protectedActions.some(pattern=>[...value.matchAll(pattern)].some(match=>{
    const prefix=value.slice(Math.max(0,match.index-180),match.index).split(/[.!?。！？;；\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1)||'',parts=prefix.split(/[,，]/u),last=parts.at(-1)||'';
    const negative=/(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu;return !negative.test(last)&&!(parts.length>1&&/\bor\b|或(?:者)?/iu.test(last)&&negative.test(prefix));}));
}
const strategyVersion='interactive-video-owned-text-template-v1';
export function createInteractiveVideoStrategy(){return{id:strategyVersion,prompt:({slots,template}={})=>INTERACTIVE_VIDEO_DEFINITION.review+'\nFULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(interactiveVideoDraftSchema({slots:slots||template?.slots})),validateNormalize:({responseContent,slots,template}={})=>normalizeInteractiveVideoDraft(responseContent,{slots:slots||template?.slots,parameters:template?.parameters,metadata:template?.metadata}),async generate(context){if(context?.questionConfig?.questionType!==INTERACTIVE_VIDEO_TYPE)fail('Choose the Interactive Video strategy.');const {generateOwnedMediaQuestion}=await import('./memoryGameGenerationService.js');return generateOwnedMediaQuestion(context);}};}
export const interactiveVideoGenerationContract=Object.freeze({type:INTERACTIVE_VIDEO_TYPE,definition:INTERACTIVE_VIDEO_DEFINITION,strategyVersion,schemaName:'interactive_video_reading_text',maxDraftCharacters:100000,
  schema:t=>interactiveVideoDraftSchema({slots:t.slots}),normalize:(raw,t)=>normalizeInteractiveVideoDraft(raw,{slots:t.slots,parameters:t.parameters,metadata:t.metadata}),prompt:buildInteractiveVideoGenerationPrompt,patches:d=>d.content.textPatches,changesProtected:interactiveVideoRequestChangesProtectedFields,
  reviewContext(template){trustedSlots(template.slots);return 'TRUSTED ORIGINAL TEACHER READING (server-provided task data):\n'+JSON.stringify(interactiveVideoWrittenContext(template.parameters))+'\nTRUSTED EXACT SLOT INVENTORY:\n'+JSON.stringify(template.slots.map(s=>({slotId:s.id,kind:s.kind,maxNewLength:2000})))+'\n'+INTERACTIVE_VIDEO_NATIVE_TASK_REVIEW_SCOPE;}});
