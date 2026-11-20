import mongoose from 'mongoose';
import { MATERIAL_TYPES, PROCESSING_STATUS } from '../config/constants.js';

const materialSchema = new mongoose.Schema({
  // Basic Material Information
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 255
  },
  
  type: {
    type: String,
    enum: Object.values(MATERIAL_TYPES),
    required: true
  },
  
  // File Information (for uploaded files)
  originalFileName: {
    type: String,
    trim: true
  },
  
  filePath: {
    type: String,
    trim: true
  }, // Local storage path: "/uploads/abc123.pdf"
  
  url: {
    type: String,
    trim: true
  }, // For URL materials
  
  // Raw content (for text materials or parsed content)
  content: {
    type: String
  },
  
  // File Metadata
  fileSize: { type: Number }, // in bytes
  mimeType: { type: String },
  checksum: { 
    type: String,
    index: true
  }, // For deduplication (same file uploaded twice)

  // Stable provenance only; never persist Canvas tokens or signed download URLs.
  canvasSource: {
    instance: { type: String },
    courseId: { type: String },
    resourceType: { type: String, enum: ['file', 'page'] },
    resourceId: { type: String },
    updatedAt: { type: String },
    importedAt: { type: Date }
  },
  
  // Relationships
  folder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Folder',
    required: true,
    index: true
  },
  
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  // Processing Status
  processingStatus: {
    type: String,
    enum: Object.values(PROCESSING_STATUS),
    default: PROCESSING_STATUS.PENDING,
    index: true
  },
  
  processingError: {
    message: { type: String },
    timestamp: { type: Date }
  },

  processingMetadata: {
    pageCount: { type: Number },
    chunkCount: { type: Number },
    embeddedChunkCount: { type: Number },
    failedChunkIndices: [{ type: Number }],
    parserVersion: { type: String },
    processedAt: { type: Date },
    embeddingProvider: { type: String },
    embeddingModel: { type: String },
    embeddingDimensions: { type: Number },
    embeddingCollection: { type: String }
  },

  // Private raster files live outside public uploads. These descriptors expose
  // source identity and evidence context, never a filesystem path.
  imageExtraction: {
    version: { type: String },
    status: { type: String, enum: ['not-applicable', 'ready', 'partial', 'failed'] },
    sourceSha256: { type: String },
    imageCount: { type: Number },
    skippedCount: { type: Number },
    totalBytes: { type: Number },
    pageCount: { type: Number },
    warnings: [{ type: String }],
    errorCode: { type: String },
    processedAt: { type: Date }
  },
  images: [{
    _id: false,
    imageId: { type: String, required: true },
    sourceKind: { type: String, enum: ['pdf-page-render', 'docx-embedded'], required: true },
    pageNumber: { type: Number },
    docxImageIndex: { type: Number },
    sourcePart: { type: String },
    relationshipId: { type: String },
    context: { type: String, maxlength: 2400 },
    caption: { type: String, maxlength: 2400 },
    mimeType: { type: String, enum: ['image/png'], required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    byteSize: { type: Number, required: true },
    sha256: { type: String, required: true }
  }],
  
  // Qdrant Integration
  qdrantDocumentId: { 
    type: String,
    index: true
  }, // Reference to document in Qdrant vector database
  
  // Usage Tracking
  timesUsedInQuiz: { type: Number, default: 0 },
  lastUsed: { type: Date }
}, {
  timestamps: true, // Adds createdAt and updatedAt
  collection: 'materials'
});

// Database Indexes for Performance
materialSchema.index({ folder: 1, processingStatus: 1 });
materialSchema.index({ uploadedBy: 1, createdAt: -1 });
materialSchema.index({ type: 1 });
materialSchema.index({
  folder: 1, 'canvasSource.instance': 1, 'canvasSource.courseId': 1,
  'canvasSource.resourceType': 1, 'canvasSource.resourceId': 1, checksum: 1
}, { unique: true, partialFilterExpression: { 'canvasSource.resourceId': { $exists: true } } });

// Virtual for file size in human readable format
materialSchema.virtual('fileSizeFormatted').get(function() {
  if (!this.fileSize) return null;
  const bytes = this.fileSize;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  if (bytes === 0) return '0 Bytes';
  const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
  return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
});

// Virtual for processing status display
materialSchema.virtual('isProcessed').get(function() {
  return this.processingStatus === PROCESSING_STATUS.COMPLETED;
});

materialSchema.virtual('hasError').get(function() {
  return this.processingStatus === PROCESSING_STATUS.FAILED;
});

// Instance Methods
materialSchema.methods.updateProcessingStatus = function(status, error = null) {
  this.processingStatus = status;
  if (error) {
    this.processingError = {
      message: error.message || error,
      timestamp: new Date()
    };
  } else {
    this.processingError = undefined;
  }
  return this.save();
};

materialSchema.methods.setQdrantId = function(qdrantDocumentId) {
  this.qdrantDocumentId = qdrantDocumentId;
  this.processingStatus = PROCESSING_STATUS.COMPLETED;
  return this.save();
};

materialSchema.methods.updateUsage = function() {
  this.timesUsedInQuiz += 1;
  this.lastUsed = new Date();
  return this.save();
};

materialSchema.methods.markAsProcessing = function() {
  this.processingStatus = PROCESSING_STATUS.PROCESSING;
  this.processingError = undefined;
  return this.save();
};

materialSchema.methods.markAsCompleted = function() {
  this.processingStatus = PROCESSING_STATUS.COMPLETED;
  this.processingError = undefined;
  return this.save();
};

materialSchema.methods.markAsFailed = function(error) {
  this.processingStatus = PROCESSING_STATUS.FAILED;
  this.processingError = {
    message: error.message || error,
    timestamp: new Date()
  };
  return this.save();
};

// Ensure virtual fields are serialized
materialSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export default mongoose.model('Material', materialSchema);
