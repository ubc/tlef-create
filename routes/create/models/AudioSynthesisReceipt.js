import mongoose from 'mongoose';

// Private domain receipts. Scripts, provider URLs, keys and raw provider errors
// belong neither here nor in mutation audit records.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  scopeKind: { type: String, enum: ['quiz', 'authoring-session'], required: true, immutable: true },
  scopeId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  operationId: { type: String, required: true, immutable: true, maxlength: 180 },
  inputHash: { type: String, required: true, immutable: true },
  scriptSHA256: { type: String, required: true, immutable: true },
  generationSignature: { type: String, required: true, immutable: true },
  recipeSHA256: { type: String, required: true, immutable: true },
  recipe: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  claimToken: { type: String, required: true, immutable: true },
  phase: { type: String, enum: ['claimed', 'requesting', 'completed', 'failed', 'indeterminate'], required: true },
  asset: mongoose.Schema.Types.Mixed,
  failure: { code: String, requestAttempted: Boolean, outcomeUncertain: Boolean, synthesisConfirmed: Boolean }
}, { timestamps: true, bufferCommands: false, collection: 'audiosynthesisreceipts' });

schema.index({ owner: 1, scopeKind: 1, scopeId: 1, operationId: 1 }, { unique: true });
export default mongoose.model('AudioSynthesisReceipt', schema);
