import { listMaterialImages, readMaterialImageOwned } from '../materialImageService.js';
import { generateReviewedMaterialImageQuestion, readMaterialImageQuestionSnapshot } from '../materialImageQuestionGenerationService.js';
import { buildMaterialImageNativeDocument, materializeMaterialImageNativeDocument } from '../materialImageQuestionDocumentService.js';
import { materialImageDigest, MATERIAL_IMAGE_QUESTION_VERSION } from '../materialImageQuestionContracts.js';
import { normalizeMaterialImageSelection } from '../materialImagePlanBindings.js';
import { fail } from './authoringContracts.js';

export function requestsMaterialImageQuestion(text = '') {
  if (/(?:no|without)\s+(?:any\s+)?(?:images?|pictures?)|不要(?:使用)?图片|不含图片/iu.test(text)) return false;
  return /看图|读图|(?:图片|图像)题|材料.{0,20}(?:图片|图像|图表)|(?:图片|图像).{0,20}(?:选择题|单选题|出题)|image[- ]based|visual question|(?:use|using|from|based on).{0,80}(?:material|uploaded|source).{0,40}(?:image|figure|diagram|picture)|(?:image|figure|diagram|picture).{0,40}(?:material|uploaded|source)/iu.test(text);
}

export async function proposeNativeMaterialImage({ session, library, instructions, context,
  listImages = listMaterialImages } = {}) {
  if (!requestsMaterialImageQuestion(instructions)) return null;
  if (library !== 'H5P.MultiChoice 1.16') fail('Material-image generation currently supports Multiple Choice with text options. Select that activity type.', 422, 'MATERIAL_IMAGE_SELECTION');
  const images = await listImages({ ownerId: String(session.owner), materialIds: session.materialIds.map(String),
    folderId: String(context.course?._id || session.courseId) });
  if (!images.length) fail('Select a processed PDF or DOCX with extracted images. Extract images from an older upload before requesting a visual question.', 422, 'MATERIAL_IMAGE_SELECTION');
  const words = [...new Set(String(instructions).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])].slice(0, 100);
  const page = String(instructions).match(/(?:page\s*|第\s*)(\d{1,4})(?:\s*页)?/iu)?.[1];
  const score = image => (page && image.pageNumber === Number(page) ? 10000 : 0)
    + words.reduce((sum, word) => sum + (`${image.materialName} ${image.context} ${image.caption}`.toLowerCase().includes(word) ? 1 : 0), 0);
  const image = [...images].sort((a, b) => score(b) - score(a) || a.materialId.localeCompare(b.materialId)
    || (a.pageNumber || a.docxImageIndex || 0) - (b.pageNumber || b.docxImageIndex || 0))[0];
  return { ...normalizeMaterialImageSelection({ materialId: image.materialId, imageId: image.imageId, sha256: image.sha256 }),
    materialName: image.materialName, sourceKind: image.sourceKind,
    ...(image.pageNumber && { pageNumber: image.pageNumber }), ...(image.docxImageIndex && { docxImageIndex: image.docxImageIndex }) };
}

export async function validateNativeMaterialImage({ session, contract, document, readImage = readMaterialImageOwned,
  readSnapshot = readMaterialImageQuestionSnapshot } = {}) {
  const image = contract.materialImage;
  if (!image || contract.library !== 'H5P.MultiChoice 1.16') fail('The visual activity has no approved material image.', 409, 'AUTHORING_CONTRACT_CHANGED');
  const pin = normalizeMaterialImageSelection({ materialId: image.materialId, imageId: image.imageId, sha256: image.sha256 });
  if (!(session.materialIds || []).map(String).includes(pin.materialId)) fail('The approved image is outside the selected materials.', 409, 'AUTHORING_SOURCE_CHANGED');
  await readImage({ ownerId: String(session.owner), ...pin, expectedSha256: pin.sha256, materialIds: session.materialIds.map(String) });
  if (contract.materialImageQuestion) {
    const ref = contract.materialImageQuestion;
    if (ref.scopeKind !== 'authoring-session' || ref.scopeId !== String(session._id)
      || ref.question?.content?.materialImage?.version !== MATERIAL_IMAGE_QUESTION_VERSION
      || ref.question.content.materialImage.materialId !== pin.materialId || ref.question.content.materialImage.imageId !== pin.imageId
      || ref.question.content.materialImage.sha256 !== pin.sha256) fail('The saved visual result changed its approved image.', 409, 'AUTHORING_CONTRACT_CHANGED');
    await readSnapshot({ owner: String(session.owner), scopeKind: 'authoring-session', scopeId: String(session._id),
      content: ref.question.content, question: ref.question });
    if (document && materialImageDigest(document.packaging?.materialImageQuestion) !== materialImageDigest(ref)) {
      fail('The saved visual document differs from its reviewed candidate.', 409, 'AUTHORING_CONTRACT_CHANGED');
    }
  }
}

export async function buildMaterialImageNativeCandidate({ session, run, plan, context, fresh, signal,
  generate = generateReviewedMaterialImageQuestion, buildDocument = buildMaterialImageNativeDocument } = {}) {
  await fresh();
  const goals = plan.teachingBrief?.objectives?.length ? plan.teachingBrief.objectives : context.objectives || [];
  const generated = await generate({ owner: String(session.owner), scopeKind: 'authoring-session', scopeId: String(session._id),
    materialIds: session.materialIds.map(String), imageRef: { materialId: plan.materialImage.materialId,
      imageId: plan.materialImage.imageId, sha256: plan.materialImage.sha256 }, requestId: String(run._id), questionId: 'material-image-question',
    relevantContent: (context.sources || []).map(source => ({ content: source.excerpt || source.content || '', metadata: source })),
    learningObjective: goals.map(goal => goal.text).join('\n'),
    requiredLearningGoals: goals.map(goal => ({ id: goal.id, text: goal.text })),
    instructorRequest: plan.instructions, guard: fresh, signal });
  await fresh();
  const document = await buildDocument({ question: generated.questionData, owner: String(session.owner),
    scopeKind: 'authoring-session', scopeId: String(session._id), title: session.title || 'Material image question' });
  return { document, reviewSummary: generated.questionData.reviewSummary,
    sourceReferences: generated.questionData.sourceReferences || [], materialImageQuestion: document.packaging.materialImageQuestion };
}

export async function materializeMaterialImageForVersion({ document, session, contract, fresh }) {
  await fresh();
  await validateNativeMaterialImage({ session, contract, document });
  const result = await materializeMaterialImageNativeDocument(document, { owner: String(session.owner),
    scopeKind: 'authoring-session', scopeId: String(session._id) });
  await fresh(); return result;
}
