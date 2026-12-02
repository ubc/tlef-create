import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { RATE_LIMITS, HTTP_STATUS, ERROR_CODES } from './config/constants.js';
import { resolveEmbeddingConfig } from './config/embeddingConfig.js';
import { errorResponse } from './utils/responseFormatter.js';
import { auditMutations } from './middleware/audit.js';
import { allowSandboxedH5PAsset } from './middleware/h5pAssetHeaders.js';
import { authenticateToken } from './middleware/auth.js';

// Import controllers
import authController from './controllers/authController.js';
import folderController from './controllers/folderController.js';
import materialController from './controllers/materialController.js';
import quizController from './controllers/quizController.js';
import objectiveController from './controllers/objectiveController.js';
import planController from './controllers/planController.js';
import questionController from './controllers/questionController.js';
import exportController from './controllers/exportController.js';
import streamingController from './controllers/streamingController.js';
import searchController from './controllers/searchController.js';
import h5pPreviewController from './controllers/h5pPreviewController.js';
import h5pEditorController from './controllers/h5pEditorController.js';
import h5pMediaTemplateController from './controllers/h5pMediaTemplateController.js';
import studioAssistantController from './controllers/studioAssistantController.js';
import authoringController from './controllers/authoringController.js';
import canvasController from './controllers/canvasController.js';
import adminController from './controllers/adminController.js';
import apiKeyController from './controllers/apiKeyController.js'
import coursePromptController from './controllers/coursePromptController.js';
import coverageMapController from './controllers/coverageMapController.js';
import helpController from './controllers/helpController.js';

const router = express.Router();

// Security middleware
router.use(helmet({
  // The Vite page and proxied API share one browser origin in development.
  // Requesting an origin-keyed agent cluster only on API responses makes that
  // origin switch cluster modes and produces a warning for every H5P frame.
  originAgentCluster: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Rate limiting
const authLimiter = rateLimit({
  windowMs: RATE_LIMITS.AUTH.windowMs,
  max: RATE_LIMITS.AUTH.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, _next, options) => {
    // The login route is a full-page navigation, so a raw JSON body would be
    // shown to the user as-is. Send browsers back to the login page instead,
    // where a friendly message is rendered from the error code.
    if (req.accepts(['json', 'html']) === 'html') {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:8092';
      return res.redirect(`${frontendUrl}/login?error=rate_limited`);
    }
    return res.status(options.statusCode).json({
      error: {
        code: ERROR_CODES.AUTH_ERROR,
        message: 'Too many authentication attempts, please try again later',
        timestamp: new Date().toISOString()
      }
    });
  }
});

const apiLimiter = rateLimit({
  windowMs: RATE_LIMITS.API.windowMs,
  max: RATE_LIMITS.API.max,
  message: {
    error: {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Too many requests, please try again later',
      timestamp: new Date().toISOString()
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

const uploadLimiter = rateLimit({
  windowMs: RATE_LIMITS.UPLOAD.windowMs,
  max: RATE_LIMITS.UPLOAD.max,
  message: {
    error: {
      code: ERROR_CODES.FILE_UPLOAD_ERROR,
      message: 'Too many upload attempts, please try again later',
      timestamp: new Date().toISOString()
    }
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Apply rate limiting
router.use('/auth/saml/login', authLimiter);
router.use('/materials/upload', uploadLimiter);
// Apply API rate limiting to all routes except config and streaming endpoints
router.use((req, res, next) => {
  if (req.path === '/auth/config' || req.path === '/canvas/config' || req.path.startsWith('/streaming/') || req.path.startsWith('/h5p-preview/') || req.path.startsWith('/h5p-editor/runtime/') || req.path.startsWith('/canvas/oauth/')) {
    return next(); // Skip rate limiting for config, streaming, and h5p-preview endpoints
  }
  return apiLimiter(req, res, next);
});

// Record privacy-safe domain actions after route authentication has resolved the actor.
router.use(auditMutations);

// Health check endpoint
router.get('/health', (req, res) => {
  res.status(HTTP_STATUS.OK).json({
    status: 'healthy',
    service: 'TLEF-CREATE API',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Mount route controllers
router.use('/auth', authController);
router.use('/folders', folderController);
router.use('/materials', materialController);
router.use('/quizzes', quizController);
router.use('/quizzes', h5pMediaTemplateController);
router.use('/objectives', objectiveController);
router.use('/plans', planController);
router.use('/questions', questionController);
router.use('/export', exportController);
router.use('/streaming', streamingController);
router.use('/search', searchController);
router.use('/h5p-preview', h5pPreviewController);
router.use('/h5p-editor/authoring', authoringController);
router.use('/h5p-editor/assistant', studioAssistantController);
router.use('/h5p-editor', h5pEditorController);
router.use('/canvas', canvasController);
router.use('/admin', adminController);
router.use('/apiKey', apiKeyController);
router.use('/course-prompts', coursePromptController);
router.use('/coverage-map', coverageMapController);
router.use('/help', helpController);

// Disable CSP for H5P routes (H5P requires inline scripts)
router.use('/h5p', (req, res, next) => {
  res.removeHeader('Content-Security-Policy');
  next();
});
router.use('/debug/lumi-test', (req, res, next) => {
  res.removeHeader('Content-Security-Policy');
  next();
});

// Lumi H5P file serving routes (content, libraries, core)
import path from 'path';
import { fileURLToPath } from 'url';
const __lumiFilename = fileURLToPath(import.meta.url);
const __lumiDirname = path.dirname(__lumiFilename);

// Serve H5P content files (images, videos, etc. inside H5P packages)
router.use('/h5p/content', allowSandboxedH5PAsset, express.static(path.join(__lumiDirname, 'uploads', 'h5p-content')));

// Serve H5P library files (JS, CSS for H5P content types)
router.use('/h5p/libraries', allowSandboxedH5PAsset, express.static(path.join(__lumiDirname, 'h5p-libs')));

// Serve H5P core files
router.use('/h5p/core', allowSandboxedH5PAsset, express.static(path.join(__lumiDirname, 'h5p-core')));

// Lumi download endpoint — serves content files by contentId
router.get('/h5p/download/:contentId', async (req, res) => {
  try {
    const contentDir = path.join(__lumiDirname, 'uploads', 'h5p-content', req.params.contentId);
    const contentJsonPath = path.join(contentDir, 'content', 'content.json');
    const fs = await import('fs/promises');
    const data = await fs.readFile(contentJsonPath, 'utf-8');
    res.json(JSON.parse(data));
  } catch (err) {
    res.status(404).json({ error: 'Content not found' });
  }
});

// DEBUG: Test Lumi H5P rendering
router.get('/debug/lumi-test/:quizId', authenticateToken, async (req, res) => {
  try {
    const { createH5PPackage } = await import('./services/h5pExportService.js');
    const { importH5PContent, renderContent } = await import('./services/lumiService.js');
    const Quiz = (await import('./models/Quiz.js')).default;
    const path = (await import('path')).default;
    const fs = (await import('fs/promises')).default;
    const crypto = (await import('crypto')).default;

    if (!/^[a-f0-9]{24}$/i.test(req.params.quizId)) return res.status(404).send('Quiz not found');
    const quiz = await Quiz.findOne({ _id: req.params.quizId, createdBy: req.user.id })
      .populate({ path: 'questions', options: { sort: { order: 1 } } })
      .populate('learningObjectives');

    if (!quiz) return res.status(404).send('Quiz not found');

    // Generate H5P
    const exportId = crypto.randomBytes(8).toString('hex');
    const filename = `lumi_test_${exportId}.h5p`;
    const filePath = path.join('./routes/create/uploads/', filename);
    await fs.mkdir('./routes/create/uploads/', { recursive: true });
    await createH5PPackage(quiz, filePath);
    console.log('✅ H5P package created for Lumi test');

    // Import into Lumi
    const contentId = await importH5PContent(filePath);
    console.log('✅ Lumi content ID:', contentId);

    // Render via Lumi
    const playerModel = await renderContent(contentId);
    console.log('✅ Lumi render result type:', typeof playerModel);

    // Return the rendered HTML page (disable CSP for H5P inline scripts)
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Content-Type', 'text/html');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    return res.send(playerModel);
  } catch (err) {
    console.error('Lumi test error:', err);
    res.status(500).json({ error: 'The owned activity could not be previewed.' });
  }
});

// DEBUG: Route to log all chunks in Qdrant (for debugging purposes)
router.get('/debug/qdrant-chunks', async (req, res) => {
  try {
    const { default: ragService } = await import('./services/ragService.js');
    const limit = parseInt(req.query.limit) || 50;

    console.log(`\n🔍 Debug request: Retrieving ${limit} chunks from Qdrant...\n`);

    const results = await ragService.debugLogAllChunks(limit);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      totalChunks: results?.length || 0,
      message: 'Check server console for detailed output',
      chunks: results ? results.map((r, idx) => ({
        index: idx + 1,
        metadata: r.metadata,
        contentLength: (r.content || r.pageContent || r.text || '').length,
        contentPreview: (r.content || r.pageContent || r.text || '').substring(0, 100)
      })) : []
    });
  } catch (error) {
    console.error('❌ Debug endpoint error:', error);
    return errorResponse(
      res,
      `Failed to retrieve chunks: ${error.message}`,
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
});

// DEBUG: Route to clear all chunks from Qdrant (use with caution!)
router.post('/debug/qdrant-clear', async (req, res) => {
  try {
    console.log('\n🗑️ Clearing all chunks from Qdrant collection...\n');

    const qdrantUrl = process.env.QDRANT_URL || 'http://localhost:6333';
    const qdrantApiKey = process.env.QDRANT_API_KEY;
    const embeddingConfig = resolveEmbeddingConfig();
    const collectionName = embeddingConfig.collectionName;

    const headers = {
      'Content-Type': 'application/json'
    };

    if (qdrantApiKey) {
      headers['api-key'] = qdrantApiKey;
    }

    // Delete the entire collection
    const deleteUrl = `${qdrantUrl}/collections/${collectionName}`;
    console.log(`🔄 Making DELETE request to: ${deleteUrl}`);

    const deleteResponse = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: headers
    });

    if (!deleteResponse.ok) {
      throw new Error(`Failed to delete collection: ${deleteResponse.statusText}`);
    }

    console.log('✅ Collection deleted successfully');

    // Recreate the collection
    const createUrl = `${qdrantUrl}/collections/${collectionName}`;
    console.log(`🔄 Recreating collection at: ${createUrl}`);

    const createResponse = await fetch(createUrl, {
      method: 'PUT',
      headers: headers,
      body: JSON.stringify({
        vectors: {
          size: embeddingConfig.dimensions,
          distance: 'Cosine'
        }
      })
    });

    if (!createResponse.ok) {
      throw new Error(`Failed to recreate collection: ${createResponse.statusText}`);
    }

    console.log('✅ Collection recreated successfully');

    res.status(HTTP_STATUS.OK).json({
      success: true,
      message: 'Qdrant collection cleared and recreated successfully. You can now re-upload your materials.'
    });
  } catch (error) {
    console.error('❌ Clear endpoint error:', error);
    return errorResponse(
      res,
      `Failed to clear Qdrant: ${error.message}`,
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
});

// 404 handler for unknown API routes
router.use((req, res) => {
  return errorResponse(
    res,
    `Route ${req.originalUrl} not found`,
    ERROR_CODES.NOT_FOUND,
    HTTP_STATUS.NOT_FOUND
  );
});

// Global error handler
router.use((error, req, res, next) => {
  console.error('API Error:', error);

  // Mongoose validation error
  if (error.name === 'ValidationError') {
    const errors = Object.values(error.errors).map(err => ({
      field: err.path,
      message: err.message
    }));
    return errorResponse(
      res,
      'Validation failed',
      ERROR_CODES.VALIDATION_ERROR,
      HTTP_STATUS.BAD_REQUEST,
      errors
    );
  }

  // Mongoose cast error (invalid ObjectId)
  if (error.name === 'CastError') {
    return errorResponse(
      res,
      'Invalid ID format',
      ERROR_CODES.VALIDATION_ERROR,
      HTTP_STATUS.BAD_REQUEST
    );
  }

  // Duplicate key error
  if (error.code === 11000) {
    const field = Object.keys(error.keyValue)[0];
    return errorResponse(
      res,
      `${field} already exists`,
      ERROR_CODES.DUPLICATE_RESOURCE,
      HTTP_STATUS.CONFLICT
    );
  }

  // Multer file upload errors
  if (error.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(
      res,
      'File size too large',
      ERROR_CODES.FILE_UPLOAD_ERROR,
      HTTP_STATUS.BAD_REQUEST
    );
  }

  if (error.code === 'LIMIT_UNEXPECTED_FILE') {
    return errorResponse(
      res,
      'Unexpected file field',
      ERROR_CODES.FILE_UPLOAD_ERROR,
      HTTP_STATUS.BAD_REQUEST
    );
  }


  // No API key configured
  if (error.code === 'NO_API_KEY') {
    return errorResponse(res, error.message, 'NO_API_KEY', 402);
  }

  // Default server error
  return errorResponse(
    res,
    process.env.NODE_ENV === 'production' ? 'Internal server error' : error.message,
    ERROR_CODES.DATABASE_ERROR,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    process.env.NODE_ENV === 'development' ? { stack: error.stack } : null
  );
});

export default router;
