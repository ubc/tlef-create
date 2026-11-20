import { beforeAll, afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const owner = '507f1f77bcf86cd799439011';
const materialId = '507f1f77bcf86cd799439012';
const folderId = '507f1f77bcf86cd799439013';
const imageId = `mi_${'a'.repeat(32)}`;
const findOne = jest.fn(), list = jest.fn(), read = jest.fn(), extract = jest.fn(), removeImages = jest.fn();
let signedIn = true;
jest.unstable_mockModule('../../models/Material.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, res, next) => {
  if (!signedIn) return res.status(401).json({ error: 'Login required' });
  req.user = { id: owner }; next();
}, attachUser: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../services/materialImageService.js', () => ({
  ensureMaterialImages: extract, listMaterialImages: list, readMaterialImageOwned: read, deleteMaterialImagesOwned: removeImages
}));
jest.unstable_mockModule('../../services/fileService.js', () => ({ default: {
  configureUpload: () => ({ array: () => (_req, _res, next) => next() })
} }));
const { default: router } = await import('../../controllers/materialController.js');
const app = express(); app.use(express.json()); app.use('/materials', router);
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
let server;
beforeAll(async () => {
  await new Promise((resolve, reject) => { server = app.listen(0, '127.0.0.1', resolve); server.once('error', reject); });
});
afterAll(async () => { if (server?.listening) await new Promise(resolve => server.close(resolve)); });
beforeEach(() => {
  signedIn = true; jest.clearAllMocks();
  findOne.mockResolvedValue({ _id: materialId, uploadedBy: owner, folder: folderId,
    imageExtraction: { status: 'ready', imageCount: 1 } });
  list.mockResolvedValue([{ imageId, materialId, pageNumber: 2, sha256: 'b'.repeat(64) }]);
  read.mockResolvedValue({ image: { imageId, mimeType: 'image/png' }, bytes: Buffer.from([137, 80, 78, 71]) });
  extract.mockResolvedValue({ status: 'ready', imageCount: 1 });
});

test('material image endpoints require authentication', async () => {
  signedIn = false;
  await request(server).get(`/materials/${materialId}/images`).expect(401);
  await request(server).get(`/materials/${materialId}/images/${imageId}`).expect(401);
  await request(server).post(`/materials/${materialId}/images/extract`).expect(401);
  expect(findOne).not.toHaveBeenCalled(); expect(read).not.toHaveBeenCalled(); expect(extract).not.toHaveBeenCalled();
});
test('list is scoped to the authenticated owner and returns surfaced extraction status', async () => {
  const response = await request(server).get(`/materials/${materialId}/images`).expect(200);
  expect(findOne).toHaveBeenCalledWith({ _id: materialId, uploadedBy: owner });
  expect(list).toHaveBeenCalledWith({ ownerId: owner, materialIds: [materialId], folderId });
  expect(response.body.data).toMatchObject({ extraction: { status: 'ready', imageCount: 1 },
    images: [{ imageId, materialId, pageNumber: 2 }] });
});
test('another owner cannot list or request extraction of a material', async () => {
  findOne.mockResolvedValue(null);
  await request(server).get(`/materials/${materialId}/images`).expect(404);
  await request(server).post(`/materials/${materialId}/images/extract`).expect(404);
  expect(list).not.toHaveBeenCalled(); expect(extract).not.toHaveBeenCalled();
});
test('historical image extraction requires an owned completed material', async () => {
  await request(server).post(`/materials/${materialId}/images/extract`).send({ filePath: '/ignored', ownerId: 'ignored' }).expect(200);
  expect(findOne).toHaveBeenCalledWith({ _id: materialId, uploadedBy: owner, processingStatus: 'completed' });
  expect(extract).toHaveBeenCalledWith(expect.objectContaining({ _id: materialId, uploadedBy: owner }));
});
test('binary read uses only owned handles and returns private passive image headers', async () => {
  const response = await request(server).get(`/materials/${materialId}/images/${imageId}?filePath=/ignored`).expect(200);
  expect(read).toHaveBeenCalledWith({ ownerId: owner, materialId, imageId });
  expect(response.headers['content-type']).toBe('image/png');
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['content-disposition']).toBe(`inline; filename="${imageId}.png"`);
  expect(response.body).toEqual(Buffer.from([137, 80, 78, 71]));
});
test('unavailable or changed image errors keep their bounded response code', async () => {
  read.mockRejectedValue(Object.assign(new Error('Material image was not found.'), { status: 404, code: 'MATERIAL_IMAGE_NOT_FOUND' }));
  const response = await request(server).get(`/materials/${materialId}/images/${imageId}`).expect(404);
  expect(response.body.error.code).toBe('MATERIAL_IMAGE_NOT_FOUND');
});
