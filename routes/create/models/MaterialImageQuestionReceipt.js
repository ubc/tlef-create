import mongoose from 'mongoose';

// Private course-domain checkpoint. Pixels never enter audit metadata, public
// question JSON, authoring checkpoints or model prompt text.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  scopeKind: { type: String, enum: ['quiz', 'authoring-session'], required: true, immutable: true },
  scopeId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  requestId: { type: String, required: true, immutable: true, maxlength: 180 },
  questionId: { type: String, required: true, immutable: true, maxlength: 180 },
  inputHash: { type: String, required: true, immutable: true },
  policyVersion: { type: String, required: true, immutable: true },
  requirements: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  image: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  imageBytes: { type: Buffer, required: true, immutable: true, select: false },
  phase: { type: String, enum: ['draft-started', 'draft-completed', 'review-started', 'completed', 'failed'], required: true },
  claimToken: { type: String, required: true, immutable: true },
  draft: mongoose.Schema.Types.Mixed,
  draftHash: String,
  draftResponse: mongoose.Schema.Types.Mixed,
  reviewResponse: mongoose.Schema.Types.Mixed,
  result: mongoose.Schema.Types.Mixed,
  resultHash: String,
  failure: { code: String, outcomeUncertain: Boolean }
}, { timestamps: true, bufferCommands: false, collection: 'materialimagequestionreceipts' });
schema.index({ owner: 1, scopeKind: 1, scopeId: 1, requestId: 1, questionId: 1 }, { unique: true });
export default mongoose.model('MaterialImageQuestionReceipt', schema);
