import { extractBalancedJson } from '../utils/openAIRequestUtils.js';
export const OWNED_IMAGE_DESCRIPTION_LIMITS = Object.freeze({ perSlot:255, items:100, aggregate:8000,
  writtenContext:12000, reviewContext:16000, reviewEnvelope:100000 });
export const OWNED_IMAGE_DESCRIPTION_DEFINITIONS = Object.freeze({
  collage:Object.freeze({ library:'H5P.Collage 0.3', patchVersion:25, label:'Collage', purpose:'support', graded:false,
    dependencies:['H5P.Collage'], containers:['column','interactive-book','standalone','mixed-activity'], requiresNativeTemplate:true }),
  'image-slider':Object.freeze({ library:'H5P.ImageSlider 1.1', patchVersion:9, label:'Image Slider', purpose:'support', graded:false,
    dependencies:['H5P.ImageSlider','H5P.ImageSlide','H5P.Image'], containers:['column','interactive-book','standalone','mixed-activity'], requiresNativeTemplate:true })
});
export const OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE = 'OWNED IMAGE DESCRIPTION REVIEW: Assess every revised alternative and hover description against its complete original teacher text, original root activity title, selected evidence and instructor request. Image bytes have not been interpreted. Do not certify visual correspondence or invent visual details, an image key, scored answers or a lesson paragraph. Preserve the original descriptive purpose, all hidden/decorative text and every protected field. Reject inherited written contradictions and all six false semantic verdicts. These native resources are ungraded; consumed/navigation events are not submitted grades.';
const review = 'Refine every server-selected existing useful alternative/hover description in the teacher-owned image resource. Return compact textPatches only: one existing opaque slotId and plain single-line text1–255 UTF-16 characters before and after NFC per slot, at most8000 characters across all patches. Preserve each original description topic; do not infer images or invent absent/empty hover text. Preserve all raw native text on exact plain no-op, optional presence, decorative flags/hidden alt, hidden Collage clips, layout/order/crop/scale, media files/full metadata/licenses, UUIDs and full root/child metadata/title aliases. questionText is a CREATE label, not a native title rename. correctAnswer is null.';
export const ownedImageDescriptionReviewGuidance = review+' The review receives application-merged native parameters. Plain-text input may use measured native storage entity spelling; assess teacher-visible decoded descriptions rather than treating that representation alone as authored HTML. Compare native DRAFT.questionText only with trustedBaselineActivityTitle, never an image hover title or learning-object label. All substantive changes to protected values remain forbidden. '+OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE;
export const descriptionFail = message => { throw Object.assign(new Error(message),{code:'H5P_MEDIA_CONTENT',status:400}); };
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v), own=(v,k)=>Object.hasOwn(v||{},k);
export function normalizeOwnedImageDescriptionPlain(value,{max=255,empty=false}={}) {
  if(typeof value!=='string'||Buffer.from(value,'utf8').toString('utf8')!==value||value.length>max||value.normalize('NFC').length>max
    ||!empty&&!value.trim()||value!==value.trim()||/[\r\n\u2028\u2029\u0000-\u001f\u007f-\u009f]/u.test(value)
    ||/<\/?[a-z!][^>]*>/iu.test(value)||/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value))descriptionFail('Use well-formed single-line plain descriptions within the AI bounds, without URLs, HTML or edge whitespace.');
  // Preserve the exact plain spelling, including legal decomposed Unicode.
  return value;
}
// CREATE task/explanation fields are ordinary multiline text, separate from
// image alt/hover storage. Preserve the existing trim/NFC editing convention.
export function normalizeOwnedImageDescriptionOuter(value,{max=2000,empty=false}={}) {
  if(typeof value!=='string'||Buffer.from(value,'utf8').toString('utf8')!==value||value.length>max
    ||!empty&&!value.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    ||/<\/?[a-z!][^>]*>/iu.test(value)||/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value))descriptionFail('Use well-formed plain task/explanation text within its ordinary CREATE bounds, without HTML or URLs.');
  const result=value.trim().normalize('NFC');if(result.length>max)descriptionFail('The task/explanation exceeds its NFC bound.');return result;
}
export function descriptionSurfaces(type,parameters,{all=false}={}) {
  if(type==='collage') {
    const c=parameters?.collage,layouts=['1','1-1','2','2-1','1-2','2-2','3-1','1-3','2-3','3-2','3-3'];
    if(!layouts.includes(c?.template)||!Array.isArray(c.clips)||c.clips.length>100)descriptionFail('Save a native Collage with its existing layout and at most100 clips in this AI lane.');
    const count=c.template.split('-').reduce((n,x)=>n+Number(x),0);if(c.clips.length<count)descriptionFail('Complete every rendered Collage image in the official editor, Save/reload and pin a new copy.');
    return c.clips.flatMap((clip,index)=>['alt','title'].filter(()=>all||index<count).map(kind=>({kind,index,visible:index<count,eligible:index<count,
      label:`Image ${index+1} ${kind==='alt'?'alternative':'hover'} text`,path:['collage','clips',index,kind],raw:clip?.[kind],present:own(clip,kind),required:kind==='alt'&&index<count})));
  }
  if(type==='image-slider') {
    if(!Array.isArray(parameters?.imageSlides)||!parameters.imageSlides.length||parameters.imageSlides.length>100)descriptionFail('Save1–100 existing native slides in this AI lane; manual capacity is unchanged.');
    return parameters.imageSlides.flatMap((slide,index)=>{const image=slide?.params?.image?.params;
      if(slide?.library!=='H5P.ImageSlide 1.1'||slide.params?.image?.library!=='H5P.Image 1.1'||!object(image)||own(image,'decorative')&&typeof image.decorative!=='boolean')descriptionFail('Keep the exact saved ImageSlide/Image child structure and decorative boolean.');
      return ['alt','title'].filter(kind=>all||kind!=='alt'||!image.decorative).map(kind=>({kind,index,visible:kind!=='alt'||!image.decorative,
        eligible:kind!=='alt'||!image.decorative,label:`Image ${index+1} ${kind==='alt'?'alternative':'hover'} text`,
        path:['imageSlides',index,'params','image','params',kind],raw:image[kind],present:own(image,kind),required:kind==='alt'&&!image.decorative}));});
  }
  descriptionFail('Choose an owned Collage or Image Slider.');
}
const slots = inventory => {
  if(!Array.isArray(inventory)||!inventory.length||inventory.some(s=>!object(s)||!['alt','title'].includes(s.kind)||typeof s.id!=='string'||! /^[\w-]{1,150}$/u.test(s.id)||typeof s.text!=='string')||new Set(inventory.map(s=>s.id)).size!==inventory.length)descriptionFail('Retain the complete server-owned description inventory.');
  inventory.forEach(s=>normalizeOwnedImageDescriptionPlain(s.text));return inventory;
};
const exact=(value,fields)=>{if(!object(value)||Object.keys(value).some(k=>!fields.includes(k)))descriptionFail('Use only the exact image-description response fields.');};
export function normalizeOwnedImageDescriptionDraft(input,template) {
  let v;try{v=typeof input==='string'?JSON.parse(extractBalancedJson(input)):input;}catch{descriptionFail('Return one complete description question JSON object.');}
  exact(v,['questionText','explanation','content','correctAnswer']);exact(v.content,['textPatches']);
  if(v.correctAnswer!==undefined&&v.correctAnswer!==null)descriptionFail('Image descriptions have no answer key.');
  const inventory=slots(template?.slots),patches=v.content.textPatches;
  if(!Array.isArray(patches)||patches.length!==inventory.length||patches.some((p,i)=>p?.slotId!==inventory[i].id))descriptionFail('Return every trusted description once in its server order.');
  const normalized=patches.map(p=>{exact(p,['slotId','text']);return{slotId:p.slotId,text:normalizeOwnedImageDescriptionPlain(p.text)};});
  if(normalized.reduce((n,p)=>n+p.text.length,0)>8000)descriptionFail('All descriptions together exceed the8000-character AI lane; no slots are truncated.');
  return{questionText:normalizeOwnedImageDescriptionOuter(v.questionText,{max:2000}),explanation:normalizeOwnedImageDescriptionOuter(v.explanation,{max:5000}),correctAnswer:null,content:{textPatches:normalized}};
}
const schemaObject=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export function ownedImageDescriptionDraftSchema(template) {
  const inventory=slots(template?.slots);return schemaObject({questionText:{type:'string',minLength:1,maxLength:2000},explanation:{type:'string',minLength:1,maxLength:5000},content:schemaObject({textPatches:{type:'array',minItems:inventory.length,maxItems:inventory.length,items:{anyOf:inventory.map(s=>schemaObject({slotId:{type:'string',enum:[s.id]},text:{type:'string',minLength:1,maxLength:255}}))}}})});
}
const patterns=[
  /\b(?:inspect|analy[sz]e|describe|identify|infer|interpret|recogni[sz]e|look\s+at|generate|create|replace|change|edit|modify|add|remove|delete|resize|crop|rotate|reorder|shuffle|swap|move)\s+(?:(?:the|new|existing|teacher|original|native|all|these|those|source|background)\s+){0,5}(?:images?(?!\s+(?:alternative|alt|hover|titles?|descriptions?|text)\b)|pictures?|photos?|files?|paths?|urls?|layouts?|templates?|slides?(?!\s+(?:alternative|hover|description|text)\b)|clips?(?!\s+(?:alternative|hover|description|text)\b)|order|coordinates?|offsets?|scale|spacing|frames?|aspect\s*ratios?|settings|metadata|licenses?|copyright|authors?|uuids?|ids?|answer\s*keys?|scores?|grading|decorative\s*(?:flags?|settings|status))\b/giu,
  /\b(?:change|replace|rename|edit|modify|rewrite)\s+(?:(?:the|original|teacher|native|root|activity|learning\s*object|child)\s+){0,5}titles?\b/giu,
  /\b(?:enable|disable|toggle|unhide|reveal)\s+(?:the\s+)?(?:decorative|hidden\s+alt|alternative\s+text|settings)\b/giu,
  /(?:识别|分析|查看|推断|生成|创建|替换|更换|修改|更改|编辑|添加|删除|裁剪|缩放|旋转|重排|打乱|移动|设置)(?:现有|教师|原始|全部|所有|原有|新的|新|源|背景){0,4}(?:图片|图像|照片|文件|路径|链接|布局|模板|幻灯片|顺序|坐标|缩放|边框|间距|设置|元数据|许可|版权|作者|评分|答案|装饰(?:性)?标记|活动标题|根标题)/gu
];
export function ownedImageDescriptionRequestChangesProtectedFields(instructions) {
  const value=String(instructions||'');return patterns.some(p=>[...value.matchAll(p)].some(m=>{
    const prefix=value.slice(Math.max(0,m.index-180),m.index).split(/[.!?。！？;；\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1)||'';
    const parts=prefix.split(/[,，]/u),last=parts.at(-1)||'',negative=/(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu;
    return!negative.test(last)&&!(parts.length>1&&/\bor\b|或(?:者)?/iu.test(last)&&negative.test(prefix));}));
}
export function createOwnedImageDescriptionContract(type,{writtenContext}) {
  const base=typeof type==='string'&&Object.hasOwn(OWNED_IMAGE_DESCRIPTION_DEFINITIONS,type)?OWNED_IMAGE_DESCRIPTION_DEFINITIONS[type]:null;if(!base)descriptionFail('Unsupported image-description contract.');
  const definition=Object.freeze({...base,review}),strategyVersion=`${type}-owned-description-template-v1`;
  const versionId=v=>{if(typeof v!=='string'||! /^[a-f\d]{24}$/iu.test(v))descriptionFail('Choose an owned immutable image resource version.');return v.toLowerCase();};
  const emptyFields=new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
  const content=(v,{strict=true}={})=>{if(!object(v)||Object.entries(v).some(([k,x])=>k!=='nativeActivityVersionId'&&(strict||!(emptyFields.has(k)&&Array.isArray(x)&&!x.length||k==='selectionMode'&&x==='single'))))descriptionFail('Use only the immutable owned resource reference.');return{nativeActivityVersionId:versionId(v.nativeActivityVersionId)};};
  const slotInventory = t => slots(t.slots).map(s => ({ slotId:s.id, kind:s.kind, label:s.label, existingText:s.text }));
  const reviewContext=t=>'TRUSTED ORIGINAL TEACHER IMAGE DESCRIPTIONS (server task data):\n'+JSON.stringify(writtenContext(type,t.parameters,t.metadata))
    +'\nThe compact draft must include each trusted slot exactly once. If a slot repeats its exact existing plain text, it is a valid no-op. The application preserves the original stored value for that slot. Do not ask the model to omit a no-op slot. Judge any changed text against the original meaning and evidence.\n'+OWNED_IMAGE_DESCRIPTION_REVIEW_SCOPE;
  const schema=t=>ownedImageDescriptionDraftSchema(t),normalize=(v,t)=>normalizeOwnedImageDescriptionDraft(v,t);
  function prompt({template,questionConfig={},contentText,previousQuestionsText=''}={}) {
    const chunks=questionConfig.relevantContent?.chunks||questionConfig.relevantContent;
    const evidence=contentText??(Array.isArray(chunks)?chunks.map((c,i)=>`[Content ${i+1}]\n${c.content||c.text||''}`).join('\n\n'):'');
    return[definition.review,reviewContext(template),'LEARNING OBJECTIVE: '+(questionConfig.learningObjective?.text||questionConfig.learningObjective||''),'COURSE CONTEXT: '+(questionConfig.courseContext||''),'SELECTED EVIDENCE:\n'+evidence,'PREVIOUS QUESTIONS:\n'+previousQuestionsText,'INSTRUCTOR REQUEST:\n'+(questionConfig.customPrompt||'')+'\n'+(questionConfig.instructorPrompt||''),'TRUSTED SLOT INVENTORY:\n'+JSON.stringify(slotInventory(template)),'FULL OUTER JSON SCHEMA:\n'+JSON.stringify(schema(template))].join('\n\n');
  }
  const generation=Object.freeze({type,definition,strategyVersion,schemaName:type.replaceAll('-','_')+'_descriptions',maxDraftCharacters:100000,schema,normalize,prompt,patches:d=>d.content.textPatches,changesProtected:ownedImageDescriptionRequestChangesProtectedFields,reviewContext});
  return Object.freeze({definition,versionId,content,task:v=>normalizeOwnedImageDescriptionOuter(v,{max:2000}),explanation:v=>v===undefined?undefined:normalizeOwnedImageDescriptionOuter(v,{max:5000,empty:true}),answer:()=>null,generation,
    createStrategy:()=>({id:strategyVersion,prompt:({template,slots:s}={})=>review+'\n'+JSON.stringify(schema(template||{slots:s})),validateNormalize:({responseContent,template,slots:s}={})=>normalize(responseContent,template||{slots:s}),async generate(context){if(context?.questionConfig?.questionType!==type)descriptionFail('Choose the matching image-description strategy.');const{generateOwnedMediaQuestion}=await import('./memoryGameGenerationService.js');return generateOwnedMediaQuestion(context);}})});
}
