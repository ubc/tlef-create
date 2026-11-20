import mongoose from 'mongoose';

// Private paid-result receipts; these are domain data, never mutation audit data.
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  quiz: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  operation: { type: String, required: true, immutable: true },
  inputHash: { type: String, required: true, immutable: true },
  templateVersionId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  phase: { type: String, enum: ['draft-started', 'draft-completed', 'review-started', 'review-completed', 'completed', 'failed'], required: true },
  rawDraft: String,
  draftResponse: mongoose.Schema.Types.Mixed,
  reviewedDraft: mongoose.Schema.Types.Mixed,
  reviewResponse: mongoose.Schema.Types.Mixed,
  resultVersionId: { type: mongoose.Schema.Types.ObjectId },
  result: mongoose.Schema.Types.Mixed,
  failure: { code: String, message: String }
}, { timestamps: true, collection: 'h5pmediagenerationreceipts' });
schema.index({ owner: 1, quiz: 1, operation: 1 }, { unique: true });
export default mongoose.model('H5PMediaGenerationReceipt', schema);
