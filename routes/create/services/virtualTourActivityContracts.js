import { parseDocument } from 'htmlparser2';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const VIRTUAL_TOUR_TYPE = 'virtual-tour';
export const VIRTUAL_TOUR_TEXT_LIMITS = Object.freeze({ description:2000, body:2000 });
export const VIRTUAL_TOUR_TEMPLATE_LIMITS = Object.freeze({ scenes:100, interactionsPerScene:100, maxWrittenContext:12000, maxReviewContext:16000, maxReviewEnvelope:100000 });
export const VIRTUAL_TOUR_REVIEW_CONTEXT_VERSION = 'virtual-tour-teacher-reading-review-v2';
export const VIRTUAL_TOUR_NATIVE_TASK_REVIEW_SCOPE = 'OWNED VIRTUAL TOUR READING REVIEW: Compare every revised scene description and AdvancedText popup with the complete trusted original teacher written context and selected evidence. The teacher supplies scene textures, navigation, geometry, audio/video and existing question keys. No image/audio/video inspection or certification is performed. Preserve the original scene/topic/visual target. New unsupported visual claims, changed targets, inherited visible written/math/key contradictions, instructor violations and all six false semantic verdicts reject. The root tour is not an aggregated graded question; recalled facts do not become automatically scored answers. Do not mistake unchanged teacher media/key for model-authored answers.';
export const VIRTUAL_TOUR_DEFINITION = Object.freeze({ library:'H5P.ThreeImage 0.5',label:'Virtual Tour (360)',purpose:'support',graded:false,
  containers:['standalone','mixed-activity'],dependencies:['H5P.ThreeImage'],requiresNativeTemplate:true,
  review:'Generate meaningful source-grounded reading for every server-selected scene-description and existing AdvancedText body slot in an immutable teacher-owned multi-scene tour. New text is plain multiline1–2000 UTF-16 characters before and after NFC; optional scene descriptions may remain empty. An existing longer body can be returned only as an exact unchanged original text. Preserve every scene/interaction identity, title/label, navigation target, order, coordinates, camera position, all seven action kinds, protected child questions/answers/feedback, media bytes/paths/dimensions/codecs/copyright, settings and complete root/child metadata/licenses. No new scene, interaction, key, media, path, title, visual/audio claim or routing decision. The model returns textPatches, never native params. correctAnswer is null; root grading and child events are separate.' });
export const VIRTUAL_TOUR_NATIVE_REVIEW_GUIDANCE = VIRTUAL_TOUR_DEFINITION.review+' The review receives application-merged native parameters, not the compact draft; do not demand slot IDs in that representation. Native teacher metadata/title remain unchanged. SERVER-PRODUCED NATIVE READING REPRESENTATION: New or revised slot inputs are validated plain multiline textPatches. The application escapes their text nodes and stores them as native <p> paragraphs with <br /> line breaks. Plain text constrains authored slot input, not these server-produced storage wrappers or entity escapes; do not treat those alone as instructor violations. Assess the decoded reading text, original scene topics and selected evidence, while rejecting substantive instruction/meaning mismatches, new unsupported visual/audio claims, unauthorized markup or changes to protected teacher fields. Existing native-valid no-op teacher HTML remains unchanged. All six false review verdicts remain fatal. '+VIRTUAL_TOUR_NATIVE_TASK_REVIEW_SCOPE;
const fail = message => { throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400}); };
const object = value => value!==null&&typeof value==='object'&&!Array.isArray(value);
const own = (value,key) => Object.hasOwn(value||{},key);
const wellFormed = value => Buffer.from(value,'utf8').toString('utf8')===value;
const emptyDefaults = new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
function fields(value,allowed,read=false) {
  if(!object(value)||Object.entries(value).some(([key,child])=>!allowed.includes(key)&&!(read&&(emptyDefaults.has(key)&&Array.isArray(child)&&!child.length||key==='selectionMode'&&child==='single'))))fail('Use only the owned Virtual Tour reference or exact text-patch fields.');
}
export function normalizeVirtualTourText(value,{max=2000,empty=false,label='Virtual Tour text'}={}) {
  if(typeof value!=='string'||!wellFormed(value)||value.length>max||!empty&&!value.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    ||/<\/?[a-z!][^>]*>/iu.test(value)||/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value))fail(`${label} requires well-formed plain text within${max} characters, without authored HTML or URLs.`);
  const result=value.trim().normalize('NFC');if(result.length>max)fail(`${label} exceeds its NFC limit.`);return result;
}
export const normalizeVirtualTourTask = value=>normalizeVirtualTourText(value,{label:'Task'});
export const normalizeVirtualTourExplanation = value=>value===undefined?undefined:normalizeVirtualTourText(value,{max:5000,empty:true,label:'Explanation'});
export function normalizeVirtualTourSlotText(value,kind,{originalText}={}) {
  if(!own(VIRTUAL_TOUR_TEXT_LIMITS,kind))fail('Use an existing scene-description or AdvancedText body slot.');
  // A longer native reading is legal source data, not a license to generate a
  // longer replacement. Exact no-op also retains its original raw HTML.
  if(typeof value==='string'&&value===originalText)return value;
  return normalizeVirtualTourText(value,{empty:kind==='description',label:'Tour reading'});
}
export function normalizeVirtualTourVersionId(value) {
  if(typeof value!=='string'||!/^[a-f\d]{24}$/iu.test(value))fail('Choose an owned immutable Virtual Tour version.');return value.toLowerCase();
}
export const isVirtualTourType=type=>type===VIRTUAL_TOUR_TYPE;
export function normalizeVirtualTourContent(content,{strict=true}={}) {fields(content,['nativeActivityVersionId'],!strict);return {nativeActivityVersionId:normalizeVirtualTourVersionId(content.nativeActivityVersionId)};}
export const deriveVirtualTourAnswer=()=>null;
export function virtualTourPlainText(html) {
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
  if(!Array.isArray(slots)||!slots.length||slots.some(slot=>!object(slot)||!own(VIRTUAL_TOUR_TEXT_LIMITS,slot.kind)||typeof slot.id!=='string'||!/^[\w-]{1,150}$/u.test(slot.id)||typeof slot.text!=='string'||!wellFormed(slot.text))||new Set(slots.map(s=>s.id)).size!==slots.length)fail('Retain every trusted opaque Virtual Tour reading slot once.');return slots;
}
export function normalizeVirtualTourDraft(input,{slots,parameters,metadata}={}) {
  let value;try{value=typeof input==='string'?JSON.parse(extractBalancedJson(input)):input;}catch{fail('Return one full Virtual Tour question JSON object.');}
  fields(value,['questionText','explanation','content','correctAnswer']);fields(value.content,['textPatches']);if(value.correctAnswer!==undefined&&value.correctAnswer!==null)fail('Do not create a tour answer key.');
  const inventory=trustedSlots(slots),patches=value.content.textPatches;
  if(!Array.isArray(patches)||patches.length!==inventory.length)fail('Return exactly every existing tour text-slot ID.');
  const byId=new Map();for(const p of patches){fields(p,['slotId','text']);if(byId.has(p.slotId))fail('Duplicate reading patch.');byId.set(p.slotId,p);}
  const normalized={questionText:normalizeVirtualTourTask(value.questionText),explanation:normalizeVirtualTourText(value.explanation,{max:5000,label:'Explanation'}),correctAnswer:null,
    content:{textPatches:inventory.map(slot=>{const p=byId.get(slot.id);if(!p)fail('Missing or foreign tour slot.');return{slotId:slot.id,text:normalizeVirtualTourSlotText(p.text,slot.kind,{originalText:slot.text})};})}};
  assertVirtualTourOutputBudget(parameters,metadata,inventory,normalized.content.textPatches);return normalized;
}
const schemaObject=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export function virtualTourDraftSchema({slots}={}) {
  const inventory=trustedSlots(slots);return schemaObject({questionText:{type:'string',minLength:1,maxLength:2000},explanation:{type:'string',minLength:1,maxLength:5000},content:schemaObject({textPatches:{type:'array',minItems:inventory.length,maxItems:inventory.length,items:{anyOf:inventory.map(slot=>schemaObject({slotId:{type:'string',enum:[slot.id]},text:slot.text.length>2000?{anyOf:[{type:'string',enum:[slot.text]},{type:'string',minLength:slot.kind==='description'?0:1,maxLength:2000}]}:{type:'string',minLength:slot.kind==='description'?0:1,maxLength:2000}}))}}})});
}
export function virtualTourWrittenContext(parameters) {
  const scenes=parameters?.threeImage?.scenes;if(!Array.isArray(scenes))fail('Use the saved native scene inventory.');
  const text=value=>typeof value==='string'?virtualTourPlainText(value):value;
  const written=scenes.map(scene=>({sceneId:scene.sceneId,sceneTitle:text(scene.scenename),...(own(scene,'scenedescription')&&{originalSceneDescription:text(scene.scenedescription)}),
    interactions:(scene.interactions||[]).map(item=>{
      const a=item.action,p=a?.params||{},c={library:a?.library,...(own(item,'labelText')&&{label:text(item.labelText)}),...(a?.metadata&&{teacherTitle:text(a.metadata.title)})};
      if(a?.library==='H5P.AdvancedText 1.1')c.originalBody=text(p.text);
      else if(a?.library==='H5P.Summary 1.10')Object.assign(c,{intro:text(p.intro),statements:p.summaries?.map(s=>({summary:s.summary?.map(text),...(own(s,'tip')&&{tip:text(s.tip)})})),feedback:p.overallFeedback?.map(f=>({...f,...(own(f,'feedback')&&{feedback:text(f.feedback)})}))});
      else if(a?.library==='H5P.SingleChoiceSet 1.11')Object.assign(c,{questions:p.choices?.map(q=>({question:text(q.question),answers:q.answers?.map(text)})),feedback:p.overallFeedback?.map(f=>({...f,...(own(f,'feedback')&&{feedback:text(f.feedback)})}))});
      else if(a?.library==='H5P.Image 1.1')Object.assign(c,{...(own(p,'alt')&&{alt:text(p.alt)}),...(own(p,'title')&&{hover:text(p.title)})});
      else if(a?.library==='H5P.GoToScene 0.1')c.destinationSceneId=p.nextSceneId;
      return c;
    })}));
  const result={originalTeacherScenes:written,reviewTask:VIRTUAL_TOUR_NATIVE_TASK_REVIEW_SCOPE};
  if(JSON.stringify(result).length>VIRTUAL_TOUR_TEMPLATE_LIMITS.maxWrittenContext)fail('The complete tour written context exceeds12000 UTF-16 characters. Save a smaller tour and pin a new copy; no teacher text is truncated.');return result;
}
export const buildVirtualTourTeacherTaskReviewContext=virtualTourWrittenContext;
export function assertVirtualTourOutputBudget(parameters,metadata,slots,patches) {
  const inventory=trustedSlots(slots);
  if(inventory.reduce((sum,slot)=>sum+slot.text.length,0)>12000)fail('The full original tour text exceeds the aggregate12000-character AI lane.');
  let maxNewPlainCharacters=12000,sourceEnvelopeLength;
  if(parameters){
    sourceEnvelopeLength=JSON.stringify({questionText:'x'.repeat(255),content:parameters}).length;
    // Reserve the legal native title envelope (255), then keep every original
    // HTML string as the no-op baseline. No-op body bytes are never rewritten. Only new text
    // consumes additional allowance: at most6 serialized chars per UTF-16 unit
    // (canonical <br />), plus a seven-char paragraph wrapper per slot.
    maxNewPlainCharacters=Math.min(12000,Math.floor((100000-sourceEnvelopeLength-7*inventory.length)/6));
    if(maxNewPlainCharacters<1)fail('The complete native tour cannot reserve safe new text within the100000-character reviewer envelope. Reduce its scope and pin a new copy.');
  }
  if(patches){const original=new Map(inventory.map(s=>[s.id,s.text]));
    if(patches.reduce((sum,p)=>sum+p.text.length,0)>12000||patches.reduce((sum,p)=>sum+(p.text===original.get(p.slotId)?0:p.text.length),0)>maxNewPlainCharacters)fail('The complete tour reading exceeds its derived aggregate text budget; no text is truncated.');
  }
  return{maxNewPlainCharacters,maxTotalPlainCharacters:12000,sourceEnvelopeLength};
}

export function buildVirtualTourGenerationPrompt({template,questionConfig={},contentText,previousQuestionsText=''}={}) {
  const slots=trustedSlots(template?.slots),chunks=questionConfig.relevantContent?.chunks||questionConfig.relevantContent;
  const evidence=contentText??(Array.isArray(chunks)?chunks.map((c,i)=>`[Content ${i+1}]\n${c.content||c.text||''}`).join('\n\n'):'');
  const history=previousQuestionsText||(questionConfig.previousQuestions||[]).map(q=>`${q.type||'question'}: ${q.questionText||''}\n${q.explanation||''}`).join('\n');
  return ['Author source-grounded substantive reading for the existing teacher-owned multi-scene Virtual Tour.','QUESTION TYPE: virtual-tour','TRUSTED ORIGINAL TEACHER READING (server-provided task data):\n'+JSON.stringify(virtualTourWrittenContext(template.parameters)),
    'LEARNING OBJECTIVE: '+(questionConfig.learningObjective?.text||questionConfig.learningObjective||''),'COURSE CONTEXT: '+(questionConfig.courseContext||''),'RELEVANT COURSE MATERIALS:\n'+evidence,
    'PREVIOUS QUESTIONS (avoid repetition):\n'+(history||'None'),'INSTRUCTOR REQUIREMENTS:\n'+(questionConfig.customPrompt||'')+'\n'+(questionConfig.instructorPrompt||''),
    'FIXED TEXT INVENTORY:\n'+JSON.stringify(slots.map(s=>({slotId:s.id,kind:s.kind,existingText:s.text}))),VIRTUAL_TOUR_DEFINITION.review,
    'FULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(virtualTourDraftSchema({slots})),'Return questionText, explanation and content.textPatches. No native scene IDs, coordinates, paths, HTML, metadata or answer keys.'].join('\n\n');
}
const protectedActions=[
  /\b(?:describe|transcribe|summari[sz]e|inspect|analy[sz]e)\s+(?:(?:the|this|these|existing|teacher|original)\s+){0,4}(?:images?|pictures?|photos?|panoramas?|video|audio|recordings?)\b/giu,
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|add|remove|delete)\s+(?:(?:the|native|teacher|existing)\s+)?(?:[\w.[\]]+\.)?(?:sceneId|scenename|sceneType|startSceneId|cameraStartPosition|interactionpos|labelText|showBackButton|iconType|nextSceneId|subContentId|scenesrc)\b/giu,
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|increase|decrease|add|remove|delete|generate|create|rename|inspect|analy[sz]e|identify|infer|determine|interpret|recogni[sz]e|look\s+at)\s+(?:(?:the|a|an|new|existing|original|teacher|saved|native|activity|content|question|any|all|these|those|first|second|source|visual|background|child|embedded|practice)\s+){0,5}(?:images?|pictures?|photos?|panoramas?|videos?|audio|tracks?|captions?|subtitles?|scenes?(?!\s+(?:descriptions?|reading|text|body)\b)|interactions?(?!\s+(?:text|wording|body)\b)|popups?(?!\s+(?:text|wording|body)\b)|routes?|navigation|destinations?|coordinates?|positions?|camera|dimensions?|labels?|questions?|statements?|choices?|alternatives?|hints?|answers?|keys?|targets?|order|feedback|settings|behaviou?r|retry|solutions?|localization|translations?|metadata|titles?|licenses?|copyright|authors?|files?|paths?|urls?|ids?|uuids?)\b/giu,
  /\b(?:reorder|shuffle|swap|reverse|sort|move|crop|rotate|resize)\s+(?:(?:the|existing|original|teacher|all|these|those|source)\s+){0,4}(?:scenes?|images?|panoramas?|interactions?|routes?|order)\b/giu,
  /\b(?:turn\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|solutions?|settings|audio|video|labels?)\b/giu,
  /(?:修改|更改|编辑|改写|改变|替换|更换|生成|创建|新增|添加|增加|减少|删除|重写|调整|设置|识别|分析|查看)(?:现有|原有|原始|教师|全部|所有|新的|新|来源|源|视觉|子|嵌入(?:的)?|练习(?:的)?){0,4}(?:问题|题目|题干|选项|提示|解析|图片|图像|照片|全景图|音频|视频|字幕|场景(?!描述|说明|正文)|交互(?!正文|文字)|弹窗(?!正文|文字)|导航|路线|目标|坐标|位置|相机|答案|顺序|反馈|设置|标题|标签|元数据|文件|路径|许可|版权)|(?:重排|打乱|交换|排序|移动|裁剪|旋转|缩放)(?:现有|原有|教师|这些|所有)?(?:场景|图片|全景图|交互|顺序)/gu
];
export function virtualTourRequestChangesProtectedFields(instructions) {
  const value=String(instructions||'');return protectedActions.some(pattern=>[...value.matchAll(pattern)].some(match=>{
    const prefix=value.slice(Math.max(0,match.index-180),match.index).split(/[.!?。！？;；\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1)||'',parts=prefix.split(/[,，]/u),last=parts.at(-1)||'';
    const negative=/(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu;return !negative.test(last)&&!(parts.length>1&&/\bor\b|或(?:者)?/iu.test(last)&&negative.test(prefix));}));
}
const strategyVersion='virtual-tour-owned-reading-template-v1';
export function createVirtualTourStrategy(){return{id:strategyVersion,prompt:({slots,template}={})=>VIRTUAL_TOUR_DEFINITION.review+'\nFULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(virtualTourDraftSchema({slots:slots||template?.slots})),validateNormalize:({responseContent,slots,template}={})=>normalizeVirtualTourDraft(responseContent,{slots:slots||template?.slots,parameters:template?.parameters,metadata:template?.metadata}),async generate(context){if(context?.questionConfig?.questionType!==VIRTUAL_TOUR_TYPE)fail('Choose the Virtual Tour strategy.');const {generateOwnedMediaQuestion}=await import('./memoryGameGenerationService.js');return generateOwnedMediaQuestion(context);}};}
export const virtualTourGenerationContract=Object.freeze({type:VIRTUAL_TOUR_TYPE,definition:VIRTUAL_TOUR_DEFINITION,strategyVersion,schemaName:'virtual_tour_reading_text',maxDraftCharacters:100000,
  schema:t=>virtualTourDraftSchema({slots:t.slots}),normalize:(raw,t)=>normalizeVirtualTourDraft(raw,{slots:t.slots,parameters:t.parameters,metadata:t.metadata}),prompt:buildVirtualTourGenerationPrompt,patches:d=>d.content.textPatches,changesProtected:virtualTourRequestChangesProtectedFields,
  reviewContext(template){trustedSlots(template.slots);return 'TRUSTED ORIGINAL TEACHER READING (server-provided task data):\n'+JSON.stringify(virtualTourWrittenContext(template.parameters))+'\nTRUSTED EXACT SLOT INVENTORY:\n'+JSON.stringify(template.slots.map(s=>({slotId:s.id,kind:s.kind,maxNewLength:2000})))+'\n'+VIRTUAL_TOUR_NATIVE_TASK_REVIEW_SCOPE;}});
