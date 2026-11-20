import mongoose from 'mongoose';

// Private course-domain state. Only allowlisted text, source references and
// owned receipt IDs are stored here; provider credentials and audio bytes are not.
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  quiz: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  question: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  requestId: { type: String, required: true, immutable: true, minlength: 16, maxlength: 80 },
  clientIntentHash: { type: String, required: true, immutable: true },
  customPrompt: { type: String, default: '', maxlength: 10000 },
  baseFingerprint: { type: String, required: true, immutable: true },
  baseAudioReceiptId: { type: String, required: true, immutable: true, match: /^[a-f0-9]{32}$/u },
  phase: { type: String, required: true, enum: ['admitted', 'prepared', 'reviewed', 'result-ready', 'completed'] },
  context: mongoose.Schema.Types.Mixed,
  reviewedResult: mongoose.Schema.Types.Mixed,
  draftValidation: mongoose.Schema.Types.Mixed,
  publication: mongoose.Schema.Types.Mixed,
  resultAudioReceiptId: { type: String, match: /^[a-f0-9]{32}$/u }
}, { timestamps: true, bufferCommands: false, collection: 'audionarrationregenerationintents' });
schema.index({ owner: 1, quiz: 1, question: 1, requestId: 1 }, { unique: true });
export default mongoose.model('AudioNarrationRegenerationIntent', schema);
