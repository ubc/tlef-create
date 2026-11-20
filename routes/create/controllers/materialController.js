import express from 'express';
import Material from '../models/Material.js';
import Folder from '../models/Folder.js';
import FileService from '../services/fileService.js';
import processingJobService from '../services/processingJobService.js';
import { authenticateToken, attachUser } from '../middleware/auth.js';
import { validateCreateMaterial, validateMaterialId, validateMongoId } from '../middleware/validator.js';
import { successResponse, errorResponse, notFoundResponse } from '../utils/responseFormatter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HTTP_STATUS, MATERIAL_TYPES, PROCESSING_STATUS } from '../config/constants.js';
import { resolveReferenceChunk } from '../utils/referenceResolver.js';
import { getChunkSectionLabel } from '../utils/chunkLabels.js';
import path from 'path';
import { ensureMaterialImages, listMaterialImages, readMaterialImageOwned,
  deleteMaterialImagesOwned } from '../services/materialImageService.js';

const router = express.Router();

// Configure multer for file uploads
const upload = FileService.configureUpload();

/**
 * POST /api/materials/upload
 * Upload files (PDF, DOCX)
 */
router.post('/upload', authenticateToken, upload.array('files', 10), asyncHandler(async (req, res) => {
  const { folderId, names } = req.body;
  const files = req.files;
  const userId = req.user.id;

  if (!files || files.length === 0) {
    return errorResponse(res, 'No files uploaded', 'NO_FILES', HTTP_STATUS.BAD_REQUEST);
  }

  if (!folderId) {
    return errorResponse(res, 'Folder ID is required', 'VALIDATION_ERROR', HTTP_STATUS.BAD_REQUEST);
  }

  // Verify folder exists and user owns it
  const folder = await Folder.findOne({ _id: folderId, instructor: userId });
  if (!folder) {
    return notFoundResponse(res, 'Folder');
  }

  const materials = [];
  const errors = [];

  // Process each uploaded file
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      // Use custom name if provided
      const customNames = Array.isArray(names) ? names : (names ? [names] : []);
      const customName = customNames[i];

      const fileData = await FileService.processUploadedFile(file, {
        name: customName,
        folder: folderId,
        uploadedBy: userId
      });

      // Check for duplicate files
      const existingMaterial = await Material.findOne({
        checksum: fileData.checksum,
        folder: folderId
      });

      if (existingMaterial) {
        await FileService.deleteFile(file.path);
        errors.push({
          filename: file.originalname,
          error: 'File already exists in this folder'
        });
        continue;
      }

      const material = new Material(fileData);
      await material.save();

      // Add to folder
      await folder.addMaterial(material._id);

      // Process material immediately (bypass broken job queue)
      await material.markAsProcessing();

      // Process in background without blocking the response
      (async (materialToProcess) => {
        try {
          const ragService = (await import('../services/ragService.js')).default;

          // Wait for RAG service to be initialized (with timeout)
          const maxWaitTime = 30000;
          const startTime = Date.now();
          while (!ragService.isInitialized && (Date.now() - startTime) < maxWaitTime) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }

          if (!ragService.isInitialized) {
            throw new Error('RAG service initialization timeout after 30 seconds');
          }

          const result = await ragService.processAndEmbedMaterial(materialToProcess);

          if (result.success) {
            const Material = (await import('../models/Material.js')).default;
            const updatedMaterial = await Material.findById(materialToProcess._id);
            if (updatedMaterial) {
              await updatedMaterial.markAsCompleted();
            } else {
              console.error(`Could not find material to mark as completed: ${materialToProcess._id}`);
            }
          } else {
            const Material = (await import('../models/Material.js')).default;
            const updatedMaterial = await Material.findById(materialToProcess._id);
            if (updatedMaterial) {
              await updatedMaterial.markAsFailed(result.error);
            }
            console.error(`Failed to process material: ${result.error}`);
          }
        } catch (error) {
          console.error(`Material processing failed: ${materialToProcess.name}`, error);
          try {
            const Material = (await import('../models/Material.js')).default;
            const updatedMaterial = await Material.findById(materialToProcess._id);
            if (updatedMaterial) {
              await updatedMaterial.markAsFailed(error);
            }
          } catch (updateError) {
            console.error('Failed to update material status:', updateError);
          }
        }
      })(material);

      materials.push(material);
    } catch (error) {
      console.error(`Error processing file ${file.originalname}:`, error);
      errors.push({
        filename: file.originalname,
        error: error.message
      });
    }
  }

  const response = {
    materials,
    summary: {
      total: files.length,
      successful: materials.length,
      failed: errors.length
    }
  };

  if (errors.length > 0) {
    response.errors = errors;
  }

  const statusCode = materials.length > 0 ? HTTP_STATUS.CREATED : HTTP_STATUS.BAD_REQUEST;
  const message = materials.length > 0 ?
    `${materials.length} materials uploaded successfully` :
    'No materials were uploaded';

  return successResponse(res, response, message, statusCode);
}));

/**
 * POST /api/materials/url
 * Add URL material
 */
router.post('/url', authenticateToken, asyncHandler(async (req, res) => {
  const { name, url, folderId } = req.body;
  const userId = req.user.id;

  // Validate required fields
  if (!name || !url || !folderId) {
    return errorResponse(res, 'Name, URL, and folder ID are required', 'VALIDATION_ERROR', HTTP_STATUS.BAD_REQUEST);
  }

  // Validate URL format
  const urlValidation = FileService.validateUrl(url);
  if (!urlValidation.isValid) {
    return errorResponse(res, urlValidation.error, 'INVALID_URL', HTTP_STATUS.BAD_REQUEST);
  }

  // Validate URL content type (check if it's allowed content)
  const contentValidation = await FileService.validateUrlContentType(urlValidation.normalizedUrl);

  if (!contentValidation.isValid) {
    return errorResponse(res, contentValidation.error, 'BLOCKED_CONTENT_TYPE', HTTP_STATUS.FORBIDDEN);
  }

  // Verify folder exists and user owns it
  const folder = await Folder.findOne({ _id: folderId, instructor: userId });
  if (!folder) {
    return notFoundResponse(res, 'Folder');
  }

  // Check for duplicate URL in folder
  const existingMaterial = await Material.findOne({
    url: urlValidation.normalizedUrl,
    folder: folderId
  });

  if (existingMaterial) {
    return errorResponse(res, 'URL already exists in this folder', 'DUPLICATE_URL', HTTP_STATUS.CONFLICT);
  }

  const material = new Material({
    name: name.trim(),
    type: MATERIAL_TYPES.URL,
    url: urlValidation.normalizedUrl,
    folder: folderId,
    uploadedBy: userId,
    processingStatus: PROCESSING_STATUS.PENDING
  });

  await material.save();
  await folder.addMaterial(material._id);

  // Enqueue for URL processing
  try {
    await processingJobService.enqueueProcessingJob(material._id, 'url');
  } catch (processingError) {
    console.error('Failed to enqueue URL processing job:', processingError);
  }

  return successResponse(res, { material }, 'URL material created successfully', HTTP_STATUS.CREATED);
}));

/**
 * POST /api/materials/text
 * Add text material
 */
router.post('/text', authenticateToken, asyncHandler(async (req, res) => {
  const { name, content, folderId } = req.body;
  const userId = req.user.id;

  // Validate required fields
  if (!name || !content || !folderId) {
    return errorResponse(res, 'Name, content, and folder ID are required', 'VALIDATION_ERROR', HTTP_STATUS.BAD_REQUEST);
  }

  // Verify folder exists and user owns it
  const folder = await Folder.findOne({ _id: folderId, instructor: userId });
  if (!folder) {
    return notFoundResponse(res, 'Folder');
  }

  // Generate checksum for text content
  const crypto = await import('crypto');
  const checksum = crypto.createHash('md5').update(content).digest('hex');

  // Check for duplicate content in folder
  const existingMaterial = await Material.findOne({
    checksum,
    folder: folderId
  });

  if (existingMaterial) {
    return errorResponse(res, 'Text content already exists in this folder', 'DUPLICATE_CONTENT', HTTP_STATUS.CONFLICT);
  }

  const material = new Material({
    name: name.trim(),
    type: MATERIAL_TYPES.TEXT,
    content: content.trim(),
    folder: folderId,
    uploadedBy: userId,
    fileSize: Buffer.byteLength(content, 'utf8'),
    checksum,
    processingStatus: PROCESSING_STATUS.PENDING
  });

  await material.save();
  await folder.addMaterial(material._id);

  // Enqueue for text processing (embeddings generation)
  try {
    await processingJobService.enqueueProcessingJob(material._id, 'text');
  } catch (processingError) {
    console.error('Failed to enqueue text processing job:', processingError);
  }

  return successResponse(res, { material }, 'Text material created successfully', HTTP_STATUS.CREATED);
}));

/**
 * GET /api/materials/folder/:folderId
 * Get folder's materials
 */
router.get('/folder/:folderId', authenticateToken, asyncHandler(async (req, res) => {
  const folderId = req.params.folderId;
  const userId = req.user.id;

  // Verify folder exists and user owns it
  const folder = await Folder.findOne({ _id: folderId, instructor: userId });
  if (!folder) {
    return notFoundResponse(res, 'Folder');
  }

  // Recover records left pending by the removed legacy reprocess action. These
  // materials were already fully processed and their embeddings were untouched.
  await Material.updateMany({
    folder: folderId,
    processingStatus: PROCESSING_STATUS.PENDING,
    'processingMetadata.processedAt': { $exists: true }
  }, {
    $set: { processingStatus: PROCESSING_STATUS.COMPLETED },
    $unset: { processingError: 1 }
  });

  const materials = await Material.find({ folder: folderId })
    .populate('uploadedBy', 'cwlId')
    .sort({ createdAt: -1 });

  return successResponse(res, { materials }, 'Materials retrieved successfully');
}));

/**
 * DELETE /api/materials/:id
 * Delete material
 */
router.delete('/:id', authenticateToken, asyncHandler(async (req, res) => {
  const materialId = req.params.id;
  const userId = req.user.id;

  const material = await Material.findOne({ _id: materialId, uploadedBy: userId });
  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  // Delete file if it exists
  await deleteMaterialImagesOwned(material, { ownerId: userId });
  if (material.filePath) {
    await FileService.deleteFile(material.filePath);
  }

  // Remove from folder
  const folder = await Folder.findById(material.folder);
  if (folder) {
    await folder.removeMaterial(materialId);
  }

  // Delete material
  await Material.findByIdAndDelete(materialId);

  return successResponse(res, null, 'Material deleted successfully');
}));

/** Owned image candidates are never served through the public uploads path. */
router.get('/:id/images', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const material = await Material.findOne({ _id: req.params.id, uploadedBy: req.user.id });
  if (!material) return notFoundResponse(res, 'Material');
  const images = await listMaterialImages({ ownerId: req.user.id, materialIds: [material._id], folderId: material.folder });
  return successResponse(res, { images, extraction: material.imageExtraction || null }, 'Material images retrieved');
}));

router.post('/:id/images/extract', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const material = await Material.findOne({ _id: req.params.id, uploadedBy: req.user.id,
    processingStatus: PROCESSING_STATUS.COMPLETED });
  if (!material) return notFoundResponse(res, 'Material');
  const extraction = await ensureMaterialImages(material);
  const images = await listMaterialImages({ ownerId: req.user.id, materialIds: [material._id], folderId: material.folder });
  return successResponse(res, { images, extraction }, 'Material image extraction completed');
}));

router.get('/:id/images/:imageId', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  try {
    const { image, bytes } = await readMaterialImageOwned({ ownerId: req.user.id,
      materialId: req.params.id, imageId: req.params.imageId });
    res.set('Content-Type', image.mimeType);
    res.set('Content-Length', String(bytes.length));
    res.set('Content-Disposition', `inline; filename="${image.imageId}.png"`);
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(bytes);
  } catch (error) {
    return errorResponse(res, error.message, error.code || 'MATERIAL_IMAGE_UNAVAILABLE', error.status || HTTP_STATUS.UNPROCESSABLE_ENTITY || 422);
  }
}));

/**
 * GET /api/materials/:id/status
 * Get processing status
 */
router.get('/:id/status', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const materialId = req.params.id;
  const userId = req.user.id;

  const material = await Material.findOne({ _id: materialId, uploadedBy: userId })
    .select('name processingStatus processingError createdAt updatedAt');

  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  return successResponse(res, {
    material: {
      id: material._id,
      name: material.name,
      processingStatus: material.processingStatus,
      processingError: material.processingError,
      createdAt: material.createdAt,
      updatedAt: material.updatedAt
    }
  }, 'Processing status retrieved');
}));

/**
 * PUT /api/materials/:id
 * Update material (name only)
 */
router.put('/:id', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const materialId = req.params.id;
  const userId = req.user.id;
  const { name } = req.body;

  if (!name || name.trim().length === 0) {
    return errorResponse(res, 'Name is required', 'VALIDATION_ERROR', HTTP_STATUS.BAD_REQUEST);
  }

  const material = await Material.findOne({ _id: materialId, uploadedBy: userId });
  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  material.name = name.trim();
  await material.save();

  return successResponse(res, { material }, 'Material updated successfully');
}));

/**
 * GET /api/materials/processing/stats
 * Get processing statistics
 */
router.get('/processing/stats', authenticateToken, asyncHandler(async (req, res) => {
  const stats = processingJobService.getProcessingStats();
  return successResponse(res, { stats }, 'Processing statistics retrieved');
}));

/**
 * POST /api/materials/processing/cleanup
 * Clean up old processing jobs (admin/maintenance endpoint)
 */
router.post('/processing/cleanup', authenticateToken, asyncHandler(async (req, res) => {
  const { maxAge = 3600000 } = req.body; // Default: 1 hour

  const cleanedCount = processingJobService.cleanupOldJobs(maxAge);

  return successResponse(res, {
    cleaned: cleanedCount,
    maxAge: maxAge
  }, `Cleaned up ${cleanedCount} old processing jobs`);
}));

/**
 * GET /api/materials/allowed-domains
 * Return the list of allowed URL domains from environment config
 */
router.get('/allowed-domains', asyncHandler(async (req, res) => {
  const allowedDomainsEnv = process.env.ALLOWED_DOMAINS;
  let domains = null;

  if (allowedDomainsEnv) {
    try {
      const parsed = JSON.parse(allowedDomainsEnv);
      if (Array.isArray(parsed) && parsed.length > 0) {
        domains = parsed;
      }
    } catch (e) {
      console.error('❌ Invalid ALLOWED_DOMAINS format in .env');
    }
  }

  return successResponse(res, { domains }, 'Allowed domains retrieved');
}));

/**
 * GET /api/materials/:materialId/file
 * Serve an owned source file inline so the browser can open a cited PDF page.
 */
router.get('/:materialId/file', authenticateToken, asyncHandler(async (req, res) => {
  const { materialId } = req.params;
  const userId = req.user.id;
  const material = await Material.findById(materialId);

  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  const folder = await Folder.findOne({ _id: material.folder, instructor: userId });
  if (!folder) {
    return errorResponse(res, 'Unauthorized', 'UNAUTHORIZED', HTTP_STATUS.FORBIDDEN);
  }

  if (!material.filePath) {
    return errorResponse(res, 'This material does not have a source file', 'FILE_NOT_AVAILABLE', HTTP_STATUS.NOT_FOUND);
  }

  const absolutePath = path.isAbsolute(material.filePath)
    ? material.filePath
    : path.resolve(process.cwd(), material.filePath);
  const filename = material.originalFileName || material.name;

  res.setHeader('Content-Type', material.mimeType || (material.type === 'pdf' ? 'application/pdf' : 'application/octet-stream'));
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(filename)}`);
  return res.sendFile(absolutePath);
}));

/**
 * GET /api/materials/:materialId/reference
 * Return a cited chunk and nearby page context without exposing similarity scores.
 */
async function sendResolvedReference(req, res, reference = {}) {
  const { materialId } = req.params;
  const userId = req.user.id;
  const material = await Material.findById(materialId);

  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  const folder = await Folder.findOne({ _id: material.folder, instructor: userId });
  if (!folder) {
    return errorResponse(res, 'Unauthorized', 'UNAUTHORIZED', HTTP_STATUS.FORBIDDEN);
  }

  const { default: ragService } = await import('../services/ragService.js');
  const parsed = await ragService.loadMaterialChunks(material);
  const chunks = parsed.chunks || [];
  const isMaterialPreview = reference.previewMode === 'material';
  const { citedIndex, matchScore, resolvedBy } = resolveReferenceChunk(chunks, reference);

  const citedChunk = chunks[citedIndex];
  const requestedPageNumber = Number.parseInt(reference.pageNumber, 10);
  const pageNumber = citedChunk?.pageNumber
    || (Number.isInteger(requestedPageNumber) ? requestedPageNumber : undefined);
  const nearbyChunks = chunks.filter((chunk, index) => {
    if (pageNumber && chunk.pageNumber) {
      return chunk.pageNumber === pageNumber;
    }
    return Math.abs(index - citedIndex) <= 1;
  });

  console.info('[Reference] Resolved material citation', {
    materialId,
    requestedChunkIndex: reference.chunkIndex,
    requestedPageNumber: reference.pageNumber,
    resolvedChunkIndex: citedIndex,
    resolvedPageNumber: pageNumber,
    resolvedBy,
    matchPercentage: Math.round(matchScore * 100)
  });

  return successResponse(res, {
    materialId,
    materialName: material.name,
    materialType: material.type,
    sourceFile: material.originalFileName || material.name,
    pageNumber,
    pageCount: parsed.pages?.length || material.processingMetadata?.pageCount,
    chunkIndex: citedIndex,
    section: getChunkSectionLabel(citedChunk, citedIndex),
    excerpt: isMaterialPreview ? '' : citedChunk?.content || '',
    pageContext: isMaterialPreview
      ? parsed.content || chunks.map(chunk => chunk.content).join('\n\n')
      : nearbyChunks.map(chunk => chunk.content).join('\n\n'),
    hasSourceFile: Boolean(material.filePath),
    sourceUrl: material.url,
    mimeType: material.mimeType,
    previewKind: material.type === MATERIAL_TYPES.PDF
      ? 'pdf'
      : material.type === MATERIAL_TYPES.URL
        ? 'url'
        : material.type === MATERIAL_TYPES.DOCX
          ? 'document'
          : 'text'
  }, 'Material reference retrieved successfully');
}

router.post('/:materialId/reference/resolve', authenticateToken, asyncHandler(async (req, res) => {
  return sendResolvedReference(req, res, req.body || {});
}));

router.get('/:materialId/reference', authenticateToken, asyncHandler(async (req, res) => {
  return sendResolvedReference(req, res, req.query || {});
}));

/**
 * POST /api/materials/:materialId/reprocess
 * Re-index an existing material with the latest page-aware parser.
 */
router.post('/:materialId/reindex', authenticateToken, validateMaterialId, asyncHandler(async (req, res) => {
  const { default: restoreMaterialIndex } = await import('../services/materialIndexRecovery.js');
  const result = await restoreMaterialIndex({ materialId: req.params.materialId, userId: req.user.id });
  return successResponse(res, { processing: result }, 'Saved material index restored successfully');
}));

router.post('/:materialId/reprocess', authenticateToken, validateMaterialId, asyncHandler(async (req, res) => {
  const { materialId } = req.params;
  const userId = req.user.id;
  const material = await Material.findOne({ _id: materialId, uploadedBy: userId });

  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  const { default: ragService } = await import('../services/ragService.js');
  await ragService.initialize();
  await material.markAsProcessing();
  const result = await ragService.processAndEmbedMaterial(material);

  if (!result.success) {
    await material.markAsFailed(result.error || 'Reprocessing failed');
    return errorResponse(res, result.error || 'Reprocessing failed', 'REPROCESS_FAILED', HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }

  await material.markAsCompleted();
  return successResponse(res, { material, processing: result }, 'Material reprocessed successfully');
}));

/**
 * GET /api/materials/:materialId/preview
 * Get preview of material content by retrieving all chunks from Qdrant
 */
router.get('/:materialId/preview', authenticateToken, asyncHandler(async (req, res) => {
  const { materialId } = req.params;
  const userId = req.user.id;

  const material = await Material.findById(materialId);

  if (!material) {
    return notFoundResponse(res, 'Material');
  }

  // Verify user owns the material (through folder)
  const folder = await Folder.findOne({ _id: material.folder, instructor: userId });
  if (!folder) {
    return errorResponse(res, 'Unauthorized', 'UNAUTHORIZED', HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { default: ragService } = await import('../services/ragService.js');
    await ragService.initialize();

    if (!ragService.isInitialized || !ragService.ragModule || typeof ragService.ragModule.retrieveContext !== 'function') {
      return successResponse(res, {
        content: 'Preview is temporarily unavailable because the retrieval service is not initialized yet. Please try again after the embedding model finishes downloading.',
        chunkCount: 0,
        materialName: material.name,
        materialType: material.type,
        ragAvailable: false
      }, 'Material preview temporarily unavailable');
    }

    const allChunks = await ragService.ragModule.retrieveContext('*', {
      limit: 1000,
      scoreThreshold: 0.0
    });

    // Filter chunks by materialId
    const materialChunks = allChunks.filter(chunk => {
      const chunkMaterialId = chunk.metadata?.materialId;
      return chunkMaterialId === materialId;
    });

    if (materialChunks.length === 0) {
      return successResponse(res, {
        content: 'No content available. This material may still be processing.',
        chunkCount: 0
      }, 'No chunks found for this material');
    }

    // Sort chunks by chunkIndex if available
    materialChunks.sort((a, b) => {
      const indexA = a.metadata?.chunkIndex ?? 0;
      const indexB = b.metadata?.chunkIndex ?? 0;
      return indexA - indexB;
    });

    const content = materialChunks.map(chunk => {
      return chunk.text || chunk.content || chunk.pageContent || '';
    }).join('\n\n---\n\n');

    return successResponse(res, {
      content,
      chunkCount: materialChunks.length,
      materialName: material.name,
      materialType: material.type
    }, 'Material preview retrieved successfully');

  } catch (error) {
    console.error('Failed to retrieve material preview:', error);
    return errorResponse(res, 'Failed to retrieve preview', 'PREVIEW_ERROR', HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}));

export default router;
