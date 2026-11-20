import mongoose from 'mongoose';

// Private operation state, not audit metadata. This freezes only the allowed
// regeneration instruction and server-built context, never request credentials.
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  quiz: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  question: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  requestId: { type: String, required: true, immutable: true },
  clientIntentHash: { type: String, required: true, immutable: true },
  customPrompt: { type: String, default: '' },
  baseFingerprint: { type: String, required: true, immutable: true },
  baseVersionId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  templateVersionId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  phase: { type: String, enum: ['admitted', 'prepared', 'result-ready', 'completed'], required: true },
  context: mongoose.Schema.Types.Mixed,
  publication: mongoose.Schema.Types.Mixed,
  resultVersionId: mongoose.Schema.Types.ObjectId
}, { timestamps: true, collection: 'memorygameregenerationintents' });
schema.index({ owner: 1, quiz: 1, question: 1, requestId: 1 }, { unique: true });
export default mongoose.model('MemoryGameRegenerationIntent', schema);
