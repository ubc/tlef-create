// Planning metadata is source data, not a pixel inspection or an answer check.
// Keep this module pure: observing availability must not read files or extract
// images, dispatch a model, or depend on a provider's configuration.
export const AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION = 'authoring-material-image-inventory-v1';
export const AUTHORING_MATERIAL_IMAGE_LIMITS = Object.freeze({ entries: 6, caption: 80, context: 120 });
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value) ? value : '';
const id = value => /^[a-f\d]{24}$/iu.test(String(value || '')) ? String(value) : '';
const text = (value, maximum) => String(value || '').replace(/\s+/gu, ' ').trim().slice(0, maximum);
const positive = value => Number.isSafeInteger(value) && value > 0 && value <= 100000;
const statuses = new Set(['ready', 'partial', 'failed', 'not-applicable', 'not-extracted']);
const sources = new Set(['pdf-page-render', 'docx-embedded']);

function imageEntry(image, materialId) {
  if (!id(materialId) || !/^mi_[a-f0-9]{32}$/u.test(image?.imageId || '') || !sha(image.sha256)
    || !sources.has(image.sourceKind) || image.mimeType !== 'image/png'
    || !positive(image.width) || !positive(image.height) || image.width > 1600 || image.height > 1600
    || image.sourceKind === 'pdf-page-render' && !positive(image.pageNumber)
    || image.sourceKind === 'docx-embedded' && !positive(image.docxImageIndex)) return null;
  return { materialId, imageId: image.imageId, sha256: image.sha256, sourceKind: image.sourceKind,
    ...(image.sourceKind === 'pdf-page-render' ? { pageNumber: image.pageNumber } : { docxImageIndex: image.docxImageIndex }),
    mimeType: image.mimeType, width: image.width, height: image.height,
    caption: text(image.caption, AUTHORING_MATERIAL_IMAGE_LIMITS.caption),
    context: text(image.context, AUTHORING_MATERIAL_IMAGE_LIMITS.context) };
}

export function authoringMaterialImageInventory(material) {
  const materialId = id(material?._id);
  const status = statuses.has(material?.imageExtraction?.status) ? material.imageExtraction.status
    : ['pdf', 'docx'].includes(material?.type) ? 'not-extracted' : 'not-applicable';
  const images = ['ready', 'partial'].includes(status)
    ? (Array.isArray(material.images) ? material.images : []).map(image => imageEntry(image, materialId)).filter(Boolean) : [];
  return { version: AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION, status,
    sourceSha256: sha(material?.imageExtraction?.sourceSha256), total: images.length,
    images: images.slice(0, AUTHORING_MATERIAL_IMAGE_LIMITS.entries),
    truncated: images.length > AUTHORING_MATERIAL_IMAGE_LIMITS.entries, pixelsRead: false };
}

// Durable observations preserve only this bounded allowlist. A missing legacy
// inventory is distinct from a current observation with no extracted images.
export function normalizeAuthoringMaterialImageInventory(value, materialId) {
  if (value?.version !== AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION || !statuses.has(value.status)
    || value.pixelsRead !== false || !Number.isSafeInteger(value.total) || value.total < 0 || value.total > 24
    || !Array.isArray(value.images) || value.images.length > AUTHORING_MATERIAL_IMAGE_LIMITS.entries
    || typeof value.truncated !== 'boolean') return null;
  const images = value.images.map(image => image?.materialId === String(materialId)
    ? imageEntry(image, String(materialId)) : null);
  if (images.some(image => !image) || images.length > value.total
    || value.truncated !== (value.total > images.length)
    || !['ready', 'partial'].includes(value.status) && value.total) return null;
  return { version: AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION, status: value.status,
    sourceSha256: sha(value.sourceSha256), total: value.total, images, truncated: value.truncated, pixelsRead: false };
}

// This only requests a free owned metadata read. It never authorizes planning
// or generation, and may also match an instructor's question about images.
export const mentionsMaterialImages = value => /\b(?:images?|pictures?|figures?|diagrams?)\b|图片|图像|看图|读图/iu.test(String(value || ''));
