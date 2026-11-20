import { randomUUID } from 'node:crypto';
import { AUDIO_NARRATION_TYPE, normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { createAudioNarrationDocumentService } from './audioNarrationDocumentService.js';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';
import { audioNarrationNativeTitle } from './audioNarrationTitle.js';

// Only an owned, fully resolved question identity may reach a synchronous H5P
// adapter. A client cannot manufacture this identity by submitting JSON.
const materialized = new WeakMap();
const failure = message => Object.assign(new Error(message), { code: 'AUDIO_NARRATION_NOT_MATERIALIZED', status: 422 });
export function getMaterializedAudioNarrationQuestion(question) {
  const runnable = materialized.get(question);
  if (!runnable) throw failure('Resolve this activity\'s owned saved audio before rendering it.');
  return structuredClone(runnable);
}

/** Resolve saved audio for normal preview/export. This module is deliberately
 * unregistered until generation, editing, authorized serving and both runtime
 * workflows are ready. It never invokes the speech provider. */
export function createAudioNarrationMaterializer({ readAudio = readSynthesizedAudio, maximumBytes = 45 * 1024 * 1024 } = {}) {
  if (typeof readAudio !== 'function' || !Number.isInteger(maximumBytes) || maximumBytes < 44
    || maximumBytes > 45 * 1024 * 1024) throw new TypeError('Provide a bounded owned Audio materializer.');
  return async function materializeAudioNarrationQuestions(quiz, { owner = quiz?.createdBy, quizId = quiz?._id } = {}) {
    if (!Array.isArray(quiz?.questions)) throw failure('Provide a learning object with saved questions.');
    if (!quiz.questions.some(question => question.type === AUDIO_NARRATION_TYPE)) return { quiz, assets: [] };
    const scope = { owner: String(owner || ''), scopeKind: 'quiz', scopeId: String(quizId || '') };
    const cache = new Map(), assets = new Map(), questions = [];
    let total = 0;
    const documents = createAudioNarrationDocumentService({ readAudio: async query => {
      const key = JSON.stringify([query.owner, query.scopeKind, query.scopeId, query.receiptId, query.scriptSHA256]);
      if (!cache.has(key)) cache.set(key, Promise.resolve().then(() => readAudio(query)));
      return cache.get(key);
    } });
    for (const original of quiz.questions) {
      if (original.type !== AUDIO_NARRATION_TYPE) { questions.push(original); continue; }
      if (!/^[a-f0-9]{24}$/u.test(String(original._id || ''))) throw failure('Save this Audio question before exporting its media.');
      const question = original.toObject?.() || { ...original };
      // Mongoose's shared Question content schema adds defaults for unrelated
      // types. Project only the two Audio fields here; the strict native
      // document boundary still rejects invented native/file properties.
      const content = normalizeAudioNarrationContent(question.content, { strict: false });
      if (content.narrationText !== question.content.narrationText) throw failure('Review and save the exact canonical Audio narration before exporting it.');
      const reference = await documents.buildReferenceDocument({ ...scope, content, title: audioNarrationNativeTitle(question.questionText) });
      const document = await documents.materializeDocument(reference, scope);
      for (const asset of document.packaging.mediaAssets) {
        if (!assets.has(asset.path)) {
          if ((total += asset.bytes.length) > maximumBytes) throw failure('The saved Audio files exceed this package\'s media size limit.');
          assets.set(asset.path, { ...asset, questionId: String(question._id), receiptId: reference.packaging.generatedAudio.receiptId,
            scriptSHA256: reference.packaging.generatedAudio.scriptSHA256 });
        }
      }
      materialized.set(question, { library: document.library, params: document.parameters,
        metadata: { title: document.metadata.title, license: document.metadata.license }, subContentId: randomUUID() });
      questions.push(question);
    }
    return { quiz: { ...(quiz.toObject?.() || quiz), questions }, assets: [...assets.values()] };
  };
}
export const materializeAudioNarrationQuestions = createAudioNarrationMaterializer();
