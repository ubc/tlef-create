import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { Parser } from 'htmlparser2';
import Material from '../models/Material.js';
import { FILE_CONFIG, PROCESSING_STATUS } from '../config/constants.js';

const require = createRequire(import.meta.url);
const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));
export const MATERIAL_IMAGE_VERSION = 'uploaded-material-images-v1';
export const MATERIAL_IMAGE_LIMITS = Object.freeze({
  maxPages: 12, maxImages: 24, maxSourceBytes: 50 * 1024 * 1024,
  maxImageBytes: 2 * 1024 * 1024, maxEmbeddedBytes: 6 * 1024 * 1024, maxTotalBytes: 30 * 1024 * 1024,
  maxInputPixels: 16 * 1024 * 1024, maxRenderPixels: 2 * 1024 * 1024,
  maxEdge: 1600, maxContextCharacters: 2400, maxZipEntries: 2000
});

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const identity = value => String(value?._id ?? value ?? '');
function fail(message, code = 'MATERIAL_IMAGE_INVALID', status = 422) {
  return Object.assign(new Error(message), { code, status });
}
function safeSegment(value) {
  const result = identity(value);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(result)) throw fail('Invalid material image identity.');
  return result;
}
const excerpt = text => String(text || '').replace(/\s+/gu, ' ').trim().slice(0, MATERIAL_IMAGE_LIMITS.maxContextCharacters);
function within(root, filename) {
  const relative = path.relative(root, filename);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

// Read dimensions before allocating a decoder canvas. Only passive raster
// formats are accepted; SVG, remote references and document macros never run.
export function rasterDimensions(bytes) {
  if (!Buffer.isBuffer(bytes)) throw fail('Image bytes are required.');
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mimeType: 'image/png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 0xff) throw fail('Malformed JPEG image.');
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) {
        return { mimeType: 'image/jpeg', height: bytes.readUInt16BE(offset + 3), width: bytes.readUInt16BE(offset + 5) };
      }
      offset += length;
    }
  }
  throw fail('Only valid embedded PNG and JPEG images are supported.');
}
function validateDimensions({ width, height }) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1
    || width > 16000 || height > 16000 || width * height > MATERIAL_IMAGE_LIMITS.maxInputPixels) {
    throw fail('The material image exceeds the safe pixel limit.');
  }
}
function boundedDimensions(width, height) {
  const scale = Math.min(1, MATERIAL_IMAGE_LIMITS.maxEdge / Math.max(width, height),
    Math.sqrt(MATERIAL_IMAGE_LIMITS.maxRenderPixels / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
async function canvasRuntime() {
  try { return require('@napi-rs/canvas'); }
  catch { throw fail('Local image rendering is unavailable. Install the PDF renderer optional canvas dependency.', 'MATERIAL_IMAGE_RENDERER_UNAVAILABLE'); }
}
async function normalizeRaster(bytes) {
  if (bytes.length > MATERIAL_IMAGE_LIMITS.maxEmbeddedBytes) throw fail('The embedded image exceeds the byte limit.');
  const dimensions = rasterDimensions(bytes);
  validateDimensions(dimensions);
  const { createCanvas, loadImage } = await canvasRuntime();
  const image = await loadImage(bytes);
  if (image.width !== dimensions.width || image.height !== dimensions.height) throw fail('Image dimensions do not match its decoded content.');
  const size = boundedDimensions(image.width, image.height);
  const canvas = createCanvas(size.width, size.height);
  canvas.getContext('2d').drawImage(image, 0, 0, size.width, size.height);
  const output = canvas.toBuffer('image/png');
  if (output.length > MATERIAL_IMAGE_LIMITS.maxImageBytes) throw fail('The decoded image exceeds the byte limit.');
  return { bytes: output, mimeType: 'image/png', ...size };
}

function parseXml(xml, handlers) {
  const parser = new Parser(handlers, { xmlMode: true, decodeEntities: true });
  parser.end(xml);
}
function docxReferences(documentXml, relationshipsXml) {
  const relationships = new Map();
  parseXml(relationshipsXml, { onopentag(name, attrs) {
    if (name === 'Relationship' && attrs.TargetMode !== 'External' && /\/image$/.test(attrs.Type || '')) {
      const target = path.posix.normalize(path.posix.join('word', attrs.Target || ''));
      if (target.startsWith('word/media/') && !target.includes('\\')) relationships.set(attrs.Id, target);
    }
  } });
  const paragraphs = [];
  let skippedCount = 0;
  let current, inText = false;
  parseXml(documentXml, {
    onopentag(name, attrs) {
      if (name === 'w:p') current = { text: '', images: [], caption: '' };
      if (name === 'w:t') inText = true;
      if (current && (name === 'wp:docPr' || name === 'pic:cNvPr')) current.caption ||= attrs.descr || attrs.title || '';
      if (current && name === 'a:blip') {
        if (attrs['r:embed'] && relationships.has(attrs['r:embed'])) {
          current.images.push({ part: relationships.get(attrs['r:embed']), relationshipId: attrs['r:embed'] });
        } else skippedCount++;
      }
    },
    ontext(text) { if (current && inText) current.text += text; },
    onclosetag(name) {
      if (name === 'w:t') inText = false;
      if (name === 'w:p' && current) { paragraphs.push(current); current = undefined; }
    }
  });
  return { skippedCount, references: paragraphs.flatMap((paragraph, index) => paragraph.images.map(image => ({ ...image,
    caption: excerpt(paragraph.caption),
    context: excerpt(paragraphs.slice(Math.max(0, index - 1), index + 2).map(item => item.text).join(' '))
  }))) };
}

export class MaterialImageService {
  constructor({ storageRoot = path.join(projectRoot, 'local_cache', 'material-images'),
    uploadRoot = path.resolve(FILE_CONFIG.UPLOAD_PATH), materialModel = Material } = {}) {
    this.storageRoot = path.resolve(storageRoot);
    this.uploadRoot = path.resolve(uploadRoot);
    this.materialModel = materialModel;
    this.inFlight = new Map();
    this.deleting = new Set();
  }

  materialDirectory(material) {
    return path.join(this.storageRoot, safeSegment(material.uploadedBy), safeSegment(material._id));
  }
  imagePath(material, image) {
    if (!/^mi_[a-f0-9]{32}$/.test(image.imageId || '')) throw fail('Invalid material image identity.');
    return path.join(this.materialDirectory(material), `${image.imageId}.png`);
  }
  publicImage(material, image) {
    const plain = image.toObject?.() || image;
    const { imageId, sourceKind, pageNumber, docxImageIndex, sourcePart, relationshipId, context, caption,
      mimeType, width, height, byteSize, sha256 } = plain;
    return { imageId, materialId: identity(material._id), materialName: material.name,
      sourceFile: material.originalFileName || material.name, sourceKind, pageNumber, docxImageIndex,
      sourcePart, relationshipId, context, caption, mimeType, width, height, byteSize, sha256,
      sourceReference: { materialId: identity(material._id), materialName: material.name,
        sourceFile: material.originalFileName || material.name, pageNumber, pageStart: pageNumber, pageEnd: pageNumber,
        excerpt: context || caption || `${sourceKind === 'pdf-page-render' ? `Page ${pageNumber}` : `Embedded image ${docxImageIndex}`}`,
        section: sourceKind === 'pdf-page-render' ? `Page ${pageNumber}` : `Embedded image ${docxImageIndex}`,
        materialImageId: imageId, materialImageSha256: sha256 }
    };
  }

  async ensureMaterialImages(material, options = {}) {
    const key = `${identity(material.uploadedBy)}:${identity(material._id)}`;
    if (this.deleting.has(key)) throw fail('Material image extraction is no longer available.', 'MATERIAL_IMAGE_NOT_FOUND', 404);
    if (this.inFlight.has(key)) return this.inFlight.get(key);
    const work = this.extract(material, options);
    this.inFlight.set(key, work);
    try { return await work; } finally { this.inFlight.delete(key); }
  }

  async extract(material, { pages = [], assertActive = async () => {} } = {}) {
    const manifest = { version: MATERIAL_IMAGE_VERSION, status: 'not-applicable', imageCount: 0,
      skippedCount: 0, warnings: [], processedAt: new Date() };
    if (!['pdf', 'docx'].includes(material.type) || !material.filePath) return manifest;
    const directory = this.materialDirectory(material);
    const created = [];
    try {
      await assertActive();
      const source = await fs.realpath(path.resolve(material.filePath));
      const uploadRoot = await fs.realpath(this.uploadRoot);
      if (!within(uploadRoot, source)) throw fail('The source file is outside owned upload storage.');
      const sourceStat = await fs.stat(source);
      if (!sourceStat.isFile() || sourceStat.size > MATERIAL_IMAGE_LIMITS.maxSourceBytes) throw fail('The source file exceeds the extraction limit.');
      const sourceBytes = await fs.readFile(source);
      if (sourceBytes.length > MATERIAL_IMAGE_LIMITS.maxSourceBytes) throw fail('The source file exceeds the extraction limit.');
      manifest.sourceSha256 = digest(sourceBytes);
      if (material.imageExtraction?.version === MATERIAL_IMAGE_VERSION
        && material.imageExtraction?.sourceSha256 === manifest.sourceSha256
        && ['ready', 'partial'].includes(material.imageExtraction?.status)) {
        const valid = await Promise.all((material.images || []).map(async image => {
          try { const bytes = await fs.readFile(this.imagePath(material, image)); return bytes.length === image.byteSize && digest(bytes) === image.sha256; }
          catch { return false; }
        }));
        if (valid.every(Boolean)) return material.imageExtraction.toObject?.() || material.imageExtraction;
      }
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      await fs.chmod(directory, 0o700);
      const images = [];
      let totalBytes = 0;
      const emit = async candidate => {
        await assertActive();
        if (images.length >= MATERIAL_IMAGE_LIMITS.maxImages || totalBytes + candidate.bytes.length > MATERIAL_IMAGE_LIMITS.maxTotalBytes) {
          manifest.skippedCount++; return false;
        }
        const sha256 = digest(candidate.bytes);
        const imageId = `mi_${digest(`${identity(material.uploadedBy)}:${identity(material._id)}:${manifest.sourceSha256}:${candidate.sourceKind}:${candidate.pageNumber ?? candidate.docxImageIndex}:${sha256}`).slice(0, 32)}`;
        const { bytes, ...description } = candidate;
        const image = { ...description, imageId, sha256, byteSize: bytes.length };
        const filename = this.imagePath(material, image);
        const temporary = `${filename}.${randomUUID()}.tmp`;
        await fs.writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
        created.push(temporary);
        await fs.rename(temporary, filename);
        created.push(filename);
        images.push(image); totalBytes += bytes.length;
        return true;
      };
      if (material.type === 'pdf') await this.extractPdf(sourceBytes, pages, emit, manifest, assertActive);
      else await this.extractDocx(sourceBytes, emit, manifest, assertActive);
      await assertActive();
      manifest.status = manifest.skippedCount ? 'partial' : 'ready';
      manifest.imageCount = images.length;
      manifest.totalBytes = totalBytes;
      material.images = images;
      material.imageExtraction = manifest;
      await material.save();
      // Old source revisions cannot remain addressable through a manifest.
      const retained = new Set(images.map(image => `${image.imageId}.png`));
      for (const filename of await fs.readdir(directory)) {
        if (/^mi_[a-f0-9]{32}\.png$/.test(filename) && !retained.has(filename)) await fs.unlink(path.join(directory, filename));
      }
      return manifest;
    } catch (error) {
      for (const filename of created) await fs.unlink(filename).catch(() => {});
      material.images = [];
      material.imageExtraction = { ...manifest, status: 'failed', imageCount: 0,
        errorCode: error.code || 'MATERIAL_IMAGE_EXTRACTION_FAILED',
        warnings: ['Images could not be extracted. Text retrieval remains available.'] };
      await material.save();
      await fs.rm(directory, { recursive: true, force: true });
      return material.imageExtraction;
    }
  }

  async extractPdf(bytes, pages, emit, manifest, assertActive) {
    const { createCanvas } = await canvasRuntime();
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const packageRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false,
      useSystemFonts: false, disableFontFace: true, disableAutoFetch: true,
      standardFontDataUrl: `${path.join(packageRoot, 'standard_fonts')}${path.sep}`,
      cMapUrl: `${path.join(packageRoot, 'cmaps')}${path.sep}`, cMapPacked: true,
      maxImageSize: MATERIAL_IMAGE_LIMITS.maxInputPixels });
    let pdf;
    try {
      pdf = await task.promise;
      manifest.pageCount = pdf.numPages;
      manifest.skippedCount += Math.max(0, pdf.numPages - MATERIAL_IMAGE_LIMITS.maxPages);
      if (manifest.skippedCount) manifest.warnings.push(`Only the first ${MATERIAL_IMAGE_LIMITS.maxPages} PDF pages are available as image snapshots.`);
      for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, MATERIAL_IMAGE_LIMITS.maxPages); pageNumber++) {
        await assertActive();
        const page = await pdf.getPage(pageNumber);
        try {
          const original = page.getViewport({ scale: 1 });
          const size = boundedDimensions(original.width, original.height);
          const viewport = page.getViewport({ scale: Math.min(size.width / original.width, size.height / original.height) });
          const canvas = createCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)));
          await page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#ffffff' }).promise;
          const imageBytes = canvas.toBuffer('image/png');
          if (imageBytes.length > MATERIAL_IMAGE_LIMITS.maxImageBytes) { manifest.skippedCount++; continue; }
          const text = pages.find(item => item.pageNumber === pageNumber)?.content
            || (await page.getTextContent()).items.map(item => item.str || '').join(' ');
          await emit({ sourceKind: 'pdf-page-render', pageNumber, context: excerpt(text), caption: '',
            mimeType: 'image/png', width: canvas.width, height: canvas.height, bytes: imageBytes });
        } finally { page.cleanup(); }
      }
    } finally { if (pdf) await pdf.destroy(); else await task.destroy(); }
  }

  async extractDocx(bytes, emit, manifest, assertActive) {
    const zip = new AdmZip(bytes);
    const entries = zip.getEntries();
    if (entries.length > MATERIAL_IMAGE_LIMITS.maxZipEntries) throw fail('The Word document has too many archive entries.');
    if (new Set(entries.map(entry => entry.entryName)).size !== entries.length) throw fail('The Word document contains ambiguous archive entries.');
    const xmlEntry = zip.getEntry('word/document.xml');
    const relEntry = zip.getEntry('word/_rels/document.xml.rels');
    if (!xmlEntry || !relEntry) return;
    if (xmlEntry.header.size > 5 * 1024 * 1024 || relEntry.header.size > 1024 * 1024) throw fail('The Word image manifest exceeds the safe limit.');
    const documentXml = xmlEntry.getData();
    const relationshipsXml = relEntry.getData();
    if (documentXml.length > 5 * 1024 * 1024 || relationshipsXml.length > 1024 * 1024) throw fail('The Word image manifest exceeds the safe limit.');
    const parsed = docxReferences(documentXml.toString('utf8'), relationshipsXml.toString('utf8'));
    manifest.skippedCount += parsed.skippedCount;
    const { references } = parsed;
    for (const [index, reference] of references.entries()) {
      await assertActive();
      if (index >= MATERIAL_IMAGE_LIMITS.maxImages) { manifest.skippedCount++; continue; }
      const entry = zip.getEntry(reference.part);
      try {
        if (!entry || entry.header.size > MATERIAL_IMAGE_LIMITS.maxEmbeddedBytes) throw fail('Missing or oversized embedded image.');
        const image = await normalizeRaster(entry.getData());
        await emit({ ...image, ...reference, sourcePart: reference.part, part: undefined,
          sourceKind: 'docx-embedded', docxImageIndex: index + 1 });
      } catch { manifest.skippedCount++; }
    }
    if (manifest.skippedCount) manifest.warnings.push('Some embedded images were skipped because their format, size or image count is unsupported.');
  }

  async listMaterialImages({ ownerId, materialIds, folderId } = {}) {
    safeSegment(ownerId);
    if (!Array.isArray(materialIds) || !materialIds.length || materialIds.length > 100) return [];
    const query = { _id: { $in: materialIds.map(safeSegment) }, uploadedBy: identity(ownerId), processingStatus: PROCESSING_STATUS.COMPLETED };
    if (folderId) query.folder = safeSegment(folderId);
    const materials = await this.materialModel.find(query);
    return materials.flatMap(material => ['ready', 'partial'].includes(material.imageExtraction?.status)
      ? (material.images || []).map(image => this.publicImage(material, image)) : []);
  }

  async readMaterialImageOwned({ ownerId, materialId, imageId, expectedSha256, materialIds } = {}) {
    safeSegment(ownerId); safeSegment(materialId);
    if (materialIds && (!Array.isArray(materialIds) || !materialIds.map(identity).includes(identity(materialId)))) {
      throw fail('The image is outside the selected materials.', 'MATERIAL_IMAGE_NOT_FOUND', 404);
    }
    const material = await this.materialModel.findOne({ _id: identity(materialId), uploadedBy: identity(ownerId),
      processingStatus: PROCESSING_STATUS.COMPLETED });
    const image = material?.images?.find(item => item.imageId === imageId);
    if (!image || !['ready', 'partial'].includes(material.imageExtraction?.status)) throw fail('Material image was not found.', 'MATERIAL_IMAGE_NOT_FOUND', 404);
    if (expectedSha256 && expectedSha256 !== image.sha256) throw fail('The selected material image has changed.', 'MATERIAL_IMAGE_CHANGED', 409);
    const filename = this.imagePath(material, image);
    const realFilename = await fs.realpath(filename).catch(() => '');
    const realStorageRoot = await fs.realpath(this.storageRoot).catch(() => '');
    if (!realFilename || !realStorageRoot || !within(realStorageRoot, realFilename)) throw fail('The material image is outside owned storage.', 'MATERIAL_IMAGE_CHANGED', 409);
    const stat = await fs.lstat(filename).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink() || stat.size !== image.byteSize || stat.size > MATERIAL_IMAGE_LIMITS.maxImageBytes) {
      throw fail('The material image is unavailable or changed.', 'MATERIAL_IMAGE_CHANGED', 409);
    }
    const bytes = await fs.readFile(filename);
    const dimensions = rasterDimensions(bytes);
    if (digest(bytes) !== image.sha256 || dimensions.mimeType !== image.mimeType
      || dimensions.width !== image.width || dimensions.height !== image.height) {
      throw fail('The material image failed integrity validation.', 'MATERIAL_IMAGE_CHANGED', 409);
    }
    return { image: this.publicImage(material, image), bytes };
  }

  async deleteMaterialImagesOwned(material, { ownerId } = {}) {
    if (identity(material.uploadedBy) !== identity(ownerId)) throw fail('Material image was not found.', 'MATERIAL_IMAGE_NOT_FOUND', 404);
    const key = `${identity(material.uploadedBy)}:${identity(material._id)}`;
    this.deleting.add(key);
    if (this.inFlight.has(key)) await this.inFlight.get(key);
    await fs.rm(this.materialDirectory(material), { recursive: true, force: true });
  }
}

const service = new MaterialImageService();
export const ensureMaterialImages = (material, options) => service.ensureMaterialImages(material, options);
export const listMaterialImages = options => service.listMaterialImages(options);
export const readMaterialImageOwned = options => service.readMaterialImageOwned(options);
export const deleteMaterialImagesOwned = (material, options) => service.deleteMaterialImagesOwned(material, options);
export default service;
