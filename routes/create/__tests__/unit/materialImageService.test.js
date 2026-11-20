import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import PDFDocument from 'pdfkit';
import Material from '../../models/Material.js';
import { MaterialImageService, MATERIAL_IMAGE_LIMITS, rasterDimensions } from '../../services/materialImageService.js';

const require = createRequire(import.meta.url);
const { createCanvas } = require('@napi-rs/canvas');
let directory, service, materialModel;
beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-material-images-'));
  await fs.mkdir(path.join(directory, 'uploads'));
  materialModel = { find: jest.fn(), findOne: jest.fn() };
  service = new MaterialImageService({ storageRoot: path.join(directory, 'private'),
    uploadRoot: path.join(directory, 'uploads'), materialModel });
});
afterEach(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });
function png(width = 320, height = 200) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#008000'; context.fillRect(0, 0, width / 2, height);
  context.fillStyle = '#0000ff'; context.fillRect(width / 2, 0, width / 2, height);
  return canvas.toBuffer('image/png');
}
async function pdf(pages = 1, withText = true) {
  const document = new PDFDocument({ autoFirstPage: false });
  const buffers = [];
  document.on('data', bytes => buffers.push(bytes));
  const done = new Promise((resolve, reject) => { document.on('end', resolve); document.on('error', reject); });
  for (let index = 1; index <= pages; index++) {
    document.addPage({ size: [400, 320] });
    if (withText) document.fontSize(14).text(`Synthetic Lumen diagram ${index}`, 20, 20);
    document.image(png(), 20, 70, { width: 240 });
    document.moveTo(20, 250).lineTo(300, 250).strokeColor('#ff0000').stroke();
  }
  document.end(); await done;
  const filename = path.join(directory, 'uploads', 'synthetic.pdf');
  await fs.writeFile(filename, Buffer.concat(buffers));
  return filename;
}
async function docx({ external = false, unsupported = false, repeat = 1 } = {}) {
  const zip = new AdmZip();
  const imageDrawing = '<w:p><w:r><w:drawing><wp:docPr descr="Lumen coloured regions"/><a:blip r:embed="rIdImage"/></w:drawing></w:r></w:p>';
  zip.addFile('word/document.xml', Buffer.from('<w:document><w:body><w:p><w:r><w:t>Before: green left and blue right.</w:t></w:r></w:p>'
    + imageDrawing.repeat(repeat) + (external ? '<w:p><a:blip r:link="rIdExternal"/></w:p>' : '')
    + '<w:p><w:r><w:t>After: compare the regions.</w:t></w:r></w:p></w:body></w:document>'));
  zip.addFile('word/_rels/document.xml.rels', Buffer.from('<Relationships><Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure.png"/>'
    + '<Relationship Id="rIdExternal" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.invalid/private.png" TargetMode="External"/></Relationships>'));
  zip.addFile('word/media/figure.png', unsupported ? Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>never execute</script></svg>') : png());
  zip.addFile('word/media/unreferenced.png', png(30, 30));
  const filename = path.join(directory, 'uploads', 'synthetic.docx');
  await fs.writeFile(filename, zip.toBuffer());
  return filename;
}
function material(filePath, type = 'pdf') {
  return { _id: 'material001', uploadedBy: 'owner001', folder: 'course001',
    name: 'Synthetic Lumen', originalFileName: `synthetic.${type}`, type, filePath,
    processingStatus: 'completed', save: jest.fn(async () => {}) };
}

test('real PDF rasterization preserves full-page identity and bounded pixels in private storage', async () => {
  const item = material(await pdf());
  expect(await service.ensureMaterialImages(item, { pages: [{ pageNumber: 1, content: 'Teacher supplied diagram text.' }] })).toMatchObject({
    status: 'ready', version: 'uploaded-material-images-v1', imageCount: 1, skippedCount: 0, pageCount: 1
  });
  expect(item.images[0]).toMatchObject({ sourceKind: 'pdf-page-render', pageNumber: 1,
    context: 'Teacher supplied diagram text.', mimeType: 'image/png', width: 400, height: 320 });
  const filename = service.imagePath(item, item.images[0]);
  expect(filename.startsWith(path.join(directory, 'private', 'owner001', 'material001'))).toBe(true);
  expect((await fs.stat(filename)).mode & 0o077).toBe(0);
  const bytes = await fs.readFile(filename);
  expect(bytes.length).toBe(item.images[0].byteSize);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.images[0].sha256);
  expect(rasterDimensions(bytes)).toEqual({ mimeType: 'image/png', width: 400, height: 320 });
  const publicImage = service.publicImage(item, item.images[0]);
  expect(publicImage.sourceReference).toMatchObject({ materialId: 'material001', pageNumber: 1, pageStart: 1, pageEnd: 1,
    materialImageId: item.images[0].imageId, materialImageSha256: item.images[0].sha256 });
  expect(JSON.stringify(publicImage)).not.toContain(directory);
});

test('real DOCX selects referenced passive raster assets and attaches nearby text without guessing a page', async () => {
  const item = material(await docx(), 'docx');
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'ready', imageCount: 1 });
  expect(item.images[0]).toMatchObject({ sourceKind: 'docx-embedded', docxImageIndex: 1,
    sourcePart: 'word/media/figure.png', relationshipId: 'rIdImage', caption: 'Lumen coloured regions' });
  expect(item.images[0].context).toContain('Before: green left and blue right.');
  expect(item.images[0].context).toContain('After: compare the regions.');
  expect(item.images[0].pageNumber).toBeUndefined();
  expect(item.images).toHaveLength(1);
});

test('external document images are skipped and never fetched', async () => {
  const fetch = jest.spyOn(global, 'fetch').mockImplementation(() => { throw new Error('Network must not run'); });
  const item = material(await docx({ external: true }), 'docx');
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'partial', imageCount: 1, skippedCount: 1 });
  expect(fetch).not.toHaveBeenCalled();
});

test('SVG or malformed embedded files are surfaced as skipped instead of becoming an image', async () => {
  const item = material(await docx({ unsupported: true }), 'docx');
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'partial', imageCount: 0, skippedCount: 1 });
  expect(item.images).toEqual([]);
});

test('PDF page limits produce explicit partial status', async () => {
  const item = material(await pdf(MATERIAL_IMAGE_LIMITS.maxPages + 1));
  const result = await service.ensureMaterialImages(item);
  expect(result).toMatchObject({ status: 'partial', imageCount: MATERIAL_IMAGE_LIMITS.maxPages, skippedCount: 1,
    pageCount: MATERIAL_IMAGE_LIMITS.maxPages + 1 });
  expect(result.warnings.join(' ')).toContain('first 12 PDF pages');
}, 30000);

test('source and image identity are stable on unchanged reprocessing', async () => {
  const item = material(await pdf());
  await service.ensureMaterialImages(item);
  const original = structuredClone(item.images);
  const saves = item.save.mock.calls.length;
  expect(await service.ensureMaterialImages(item)).toBe(item.imageExtraction);
  expect(item.images).toEqual(original);
  expect(item.save).toHaveBeenCalledTimes(saves);
});

test('missing derived file is rebuilt from the retained uploaded source', async () => {
  const item = material(await pdf());
  await service.ensureMaterialImages(item);
  await fs.unlink(service.imagePath(item, item.images[0]));
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'ready', imageCount: 1 });
  await expect(fs.access(service.imagePath(item, item.images[0]))).resolves.toBeUndefined();
});

test('source paths outside upload storage fail with safe metadata and leave text available', async () => {
  const filename = path.join(directory, 'outside.pdf');
  await fs.writeFile(filename, 'outside');
  const item = material(filename);
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'failed', imageCount: 0,
    errorCode: 'MATERIAL_IMAGE_INVALID' });
  expect(item.imageExtraction.warnings.join(' ')).toContain('Text retrieval remains available');
  expect(JSON.stringify(item.imageExtraction)).not.toContain(directory);
});

test('list requires selected material IDs and binds owner, folder and completed state in its query', async () => {
  const item = material(await docx(), 'docx');
  await service.ensureMaterialImages(item);
  materialModel.find.mockResolvedValue([item]);
  expect(await service.listMaterialImages({ ownerId: 'owner001', materialIds: [] })).toEqual([]);
  const images = await service.listMaterialImages({ ownerId: 'owner001', materialIds: ['material001'], folderId: 'course001' });
  expect(images).toHaveLength(1);
  expect(materialModel.find).toHaveBeenCalledWith({ _id: { $in: ['material001'] }, uploadedBy: 'owner001',
    folder: 'course001', processingStatus: 'completed' });
});

test('read rejects another owner, unselected material, stale hash and file tampering', async () => {
  const item = material(await docx(), 'docx');
  await service.ensureMaterialImages(item);
  const imageId = item.images[0].imageId;
  materialModel.findOne.mockResolvedValue(null);
  await expect(service.readMaterialImageOwned({ ownerId: 'other', materialId: 'material001', imageId })).rejects.toMatchObject({ status: 404 });
  materialModel.findOne.mockResolvedValue(item);
  await expect(service.readMaterialImageOwned({ ownerId: 'owner001', materialId: 'material001', imageId,
    materialIds: ['different'] })).rejects.toMatchObject({ status: 404 });
  await expect(service.readMaterialImageOwned({ ownerId: 'owner001', materialId: 'material001', imageId,
    expectedSha256: '0'.repeat(64) })).rejects.toMatchObject({ status: 409 });
  const result = await service.readMaterialImageOwned({ ownerId: 'owner001', materialId: 'material001', imageId,
    expectedSha256: item.images[0].sha256, materialIds: ['material001'] });
  expect(result.bytes).toBeInstanceOf(Buffer);
  expect(result.image.imageId).toBe(imageId);
  await fs.writeFile(service.imagePath(item, item.images[0]), png(321, 200));
  await expect(service.readMaterialImageOwned({ ownerId: 'owner001', materialId: 'material001', imageId })).rejects.toMatchObject({ status: 409 });
});

test('read refuses symlink substitution and traversal image handles', async () => {
  const item = material(await docx(), 'docx');
  await service.ensureMaterialImages(item); materialModel.findOne.mockResolvedValue(item);
  const image = item.images[0];
  const filename = service.imagePath(item, image);
  const elsewhere = path.join(directory, 'elsewhere.png');
  await fs.writeFile(elsewhere, await fs.readFile(filename));
  await fs.unlink(filename); await fs.symlink(elsewhere, filename);
  await expect(service.readMaterialImageOwned({ ownerId: 'owner001', materialId: 'material001', imageId: image.imageId })).rejects.toMatchObject({ status: 409 });
  expect(() => service.imagePath(item, { imageId: '../escape' })).toThrow('Invalid material image identity');
});

test('delete only removes the exact owned material directory', async () => {
  const item = material(await docx(), 'docx');
  await service.ensureMaterialImages(item);
  await expect(service.deleteMaterialImagesOwned(item, { ownerId: 'other' })).rejects.toMatchObject({ status: 404 });
  await fs.mkdir(path.join(directory, 'private', 'other', 'material001'), { recursive: true });
  await fs.writeFile(path.join(directory, 'private', 'other', 'material001', 'preserve'), 'unchanged');
  await service.deleteMaterialImagesOwned(item, { ownerId: 'owner001' });
  await expect(fs.access(service.materialDirectory(item))).rejects.toThrow();
  expect(await fs.readFile(path.join(directory, 'private', 'other', 'material001', 'preserve'), 'utf8')).toBe('unchanged');
  await expect(service.ensureMaterialImages(item)).rejects.toMatchObject({ status: 404 });
});

test('default private root belongs to the project local cache rather than the public uploads directory', () => {
  const defaults = new MaterialImageService();
  expect(defaults.storageRoot).toBe(path.resolve('../../local_cache/material-images'));
  expect(defaults.storageRoot).not.toContain('/uploads/');
});

test('model validates extraction provenance while excluding undefined paths from descriptors', async () => {
  const item = material(await docx(), 'docx');
  await service.ensureMaterialImages(item);
  const document = new Material({ ...item, _id: '507f1f77bcf86cd799439011', uploadedBy: '507f1f77bcf86cd799439012', folder: '507f1f77bcf86cd799439013', save: undefined });
  await expect(document.validate()).resolves.toBeUndefined();
  expect(document.toJSON().images[0]).toMatchObject({ imageId: item.images[0].imageId, sourceKind: 'docx-embedded' });
  expect(document.toJSON().images[0].filePath).toBeUndefined();
});

test('pixel header bounds reject decompression bombs before loading raster content', async () => {
  const header = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header);
  header.writeUInt32BE(100000, 16); header.writeUInt32BE(100000, 20);
  expect(rasterDimensions(header)).toEqual({ mimeType: 'image/png', width: 100000, height: 100000 });
  const filename = await docx();
  const zip = new AdmZip(filename);
  zip.updateFile('word/media/figure.png', header); await fs.writeFile(filename, zip.toBuffer());
  const item = material(filename, 'docx');
  expect(await service.ensureMaterialImages(item)).toMatchObject({ status: 'partial', imageCount: 0, skippedCount: 1 });
});

test('image-only PDF follows the shared material processing path with honest page inventory RAG references', async () => {
  process.env.RAG_SKIP_AUTO_INIT = 'true';
  const { QuizRAGService } = await import('../../services/ragService.js');
  const item = material(await pdf(1, false));
  const rag = new QuizRAGService({ autoInitialize: false,
    imageExtractor: (owned, options) => service.ensureMaterialImages(owned, options) });
  rag.embeddingConfig = { provider: 'test', model: 'test', dimensions: 3, collectionName: 'synthetic-only' };
  rag.embeddings = {};
  rag.documentParser = { parse: jest.fn(() => { throw new Error('Empty PDF pages do not require fallback text parsing'); }) };
  rag.cleanupMaterialEmbeddings = jest.fn(async () => ({ success: true }));
  const indexed = [];
  rag.ragModule = { addDocument: jest.fn(async (content, metadata) => { indexed.push({ content, metadata }); return ['synthetic-vector']; }) };
  expect(await rag.processAndEmbedMaterial(item)).toMatchObject({ success: true, chunksCount: 1 });
  expect(item.images).toHaveLength(1);
  expect(item.content).toContain('Image content must be inspected visually; no extracted text is available.');
  expect(indexed[0].metadata).toMatchObject({ materialId: item._id, uploadedBy: item.uploadedBy, folderId: item.folder,
    pageNumber: 1, pageStart: 1, pageEnd: 1 });
  expect(rag.documentParser.parse).not.toHaveBeenCalled();
});
