import { readMaterialImageOwned } from './materialImageService.js';

const fail = message => Object.assign(new Error(message), { status: 400, code: 'MATERIAL_IMAGE_SELECTION' });
export function normalizeMaterialImageSelection(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !['materialId', 'imageId', 'sha256'].includes(key))
    || !/^[a-f0-9]{24}$/u.test(value.materialId || '')
    || !/^mi_[a-f0-9]{32}$/u.test(value.imageId || '')
    || !/^[a-f0-9]{64}$/u.test(value.sha256 || '')) throw fail('Choose an extracted image from the selected materials.');
  return { materialId: value.materialId, imageId: value.imageId, sha256: value.sha256 };
}

export async function validateMaterialImagePlanBindings(rows, { owner, quizId, quiz,
  readImage = readMaterialImageOwned } = {}) {
  const selected = (rows || []).filter(row => row.materialImage !== undefined);
  if (!selected.length) return;
  if (!quiz) {
    const Quiz = (await import('../models/Quiz.js')).default;
    quiz = await Quiz.findOne({ _id: quizId, createdBy: owner }).select('materials createdBy');
  }
  if (!quiz || String(quiz.createdBy) !== String(owner)) throw fail('Choose an owned learning object.');
  const materialIds = (quiz.materials || []).map(material => String(material._id || material));
  const checked = new Set();
  for (const row of selected) {
    if ((row.type || row.questionType) !== 'multiple-choice' || row.selectionMode === 'multiple') {
      throw fail('Material images currently support single-answer Multiple Choice.');
    }
    const image = normalizeMaterialImageSelection(row.materialImage);
    if (!materialIds.includes(image.materialId)) throw fail('The chosen image is outside this learning object’s selected materials.');
    const key = JSON.stringify(image);
    if (!checked.has(key)) {
      await readImage({ ownerId: String(owner), materialIds, materialId: image.materialId,
        imageId: image.imageId, expectedSha256: image.sha256 });
      checked.add(key);
    }
  }
}
