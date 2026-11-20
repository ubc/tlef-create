import mongoose from 'mongoose';

// Course-domain checkpoints, never audit records. Model phases are claimed
// durably before dispatch and are never automatically reclaimed after a crash.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  scopeKind: { type: String, enum: ['quiz', 'authoring-session'], required: true, immutable: true },
  scopeId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  operationId: { type: String, required: true, immutable: true, maxlength: 180 },
  inputHash: { type: String, required: true, immutable: true },
  sourceContractSignature64: { type: String, required: true, immutable: true },
  contractVersion: { type: String, required: true, immutable: true },
  reviewPolicyVersion: { type: String, required: true, immutable: true },
  goalPolicyVersion: { type: String, required: true, immutable: true },
  // Absent only on historical receipts; completed ones remain read-only.
  audioReviewPolicyVersion: { type: String, immutable: true },
  requirements: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  phase: { type: String, required: true, enum: ['draft-started', 'draft-completed', 'review-started', 'review-completed', 'completed', 'failed'] },
  claimToken: { type: String, required: true, immutable: true },
  rawDraft: String,
  draftResponse: mongoose.Schema.Types.Mixed,
  // Written once by draft-started -> draft-completed CAS, before review begins.
  // Later transitions never replace this checkpoint or its original digest.
  preReviewDraft: mongoose.Schema.Types.Mixed,
  preReviewScriptSHA256: String,
  reviewResponse: mongoose.Schema.Types.Mixed,
  reviewedDraft: mongoose.Schema.Types.Mixed,
  result: mongoose.Schema.Types.Mixed,
  audioSynthesisReceiptId: String,
  failure: { code: String, outcomeUncertain: Boolean }
}, { timestamps: true, bufferCommands: false, collection: 'audionarrationgenerationreceipts' });

schema.index({ owner: 1, scopeKind: 1, scopeId: 1, operationId: 1 }, { unique: true });
export default mongoose.model('AudioNarrationGenerationReceipt', schema);
