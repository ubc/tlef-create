import mongoose from 'mongoose';

const asset = new mongoose.Schema({
  path: { type: String, required: true, immutable: true },
  storageFile: { type: String, required: true, immutable: true },
  mime: { type: String, required: true, immutable: true },
  bytes: { type: Number, required: true, immutable: true },
  sha256: { type: String, required: true, immutable: true }
}, { _id: false });
const card = new mongoose.Schema({ id: String, description: String, imageAlt: String }, { _id: false });
const slot = new mongoose.Schema({
  id: { type: String, required: true }, kind: { type: String, required: true },
  path: { type: [mongoose.Schema.Types.Mixed], required: true },
  text: { type: String, default: '' }, maxLength: { type: Number, required: true }, label: String
}, { _id: false });
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true, immutable: true },
  kind: { type: String, enum: ['template', 'activity'], required: true, immutable: true },
  operation: { type: String, required: true, immutable: true },
  operationHash: { type: String, required: true, immutable: true },
  templateVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'H5PMediaVersion', immutable: true },
  sourceContentId: { type: String, immutable: true },
  sourceTitle: { type: String, immutable: true },
  title: { type: String, required: true, maxlength: 255, immutable: true },
  library: { type: String, required: true, immutable: true },
  parameters: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  metadata: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  cards: { type: [card], required: true, immutable: true },
  slots: { type: [slot], default: undefined, immutable: true },
  assets: { type: [asset], required: true, immutable: true },
  digest: { type: String, required: true, immutable: true }
// Empty native groups are meaningful teacher data (for example an inactive
// main Summary or an existing Drag Question hint group). Their presence must
// survive Mongo serialization so the immutable digest remains reproducible.
}, { timestamps: true, minimize: false, collection: 'h5pmediaversions' });
schema.index({ owner: 1, quiz: 1, operation: 1 }, { unique: true });
schema.index({ owner: 1, quiz: 1, kind: 1, createdAt: -1 });
export default mongoose.model('H5PMediaVersion', schema);
