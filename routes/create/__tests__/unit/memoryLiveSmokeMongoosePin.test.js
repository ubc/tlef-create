import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5PContent from '../../models/H5PContent.js';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import Quiz from '../../models/Quiz.js';
import { createMediaVersionStore } from '../../services/h5pMediaVersionService.js';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { normalizeImportedMemoryContentId } from '../../../../scripts/h5p-live-memory-smoke.mjs';

const owner = '111111111111111111111111', quizId = '222222222222222222222222', roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
async function setup() {
  const importedId = 1234567890, contentId = normalizeImportedMemoryContentId(importedId), fixture = memoryGameOwnedFixture();
  // Actual Mongoose documents perform their real casting/validation. Their
  // collection operations are replaced with in-memory records: no Mongo server.
  const quiz = new Quiz({ _id: quizId, name: 'Synthetic owned Memory QA', createdBy: owner, folder: new mongoose.Types.ObjectId() });
  const content = new H5PContent({ owner, quiz: quizId, lumiContentId: importedId, title: fixture.title, mainLibrary: 'H5P.MemoryGame', source: 'import' });
  await content.validate();
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'memory-live-mongoose-pin-')); roots.push(storageRoot);
  const records = [];
  const Model = { init: jest.fn(), findOne: jest.fn(async query => records.find(record => Object.entries(query)
    .every(([key, value]) => String(record[key]) === String(value))) || null),
    create: jest.fn(async input => { const document = new H5PMediaVersion(input); await document.validate(); records.push(document); return document; }) };
  const readContent = jest.fn(async (id, actor) => {
    if (id !== content.lumiContentId || actor !== String(content.owner)) throw Object.assign(new Error('Not found.'), { status: 404 });
    return { library: fixture.library, parameters: fixture.params, metadata: { ...fixture.metadata, title: fixture.title } };
  });
  const readAsset = jest.fn(async (id, filename, actor) => {
    if (id !== content.lumiContentId || actor !== String(content.owner)) throw Object.assign(new Error('Not found.'), { status: 404 });
    return Buffer.from(fixture.images.get(filename));
  });
  const ownedQuiz = jest.fn(async (actor, id) => actor === String(quiz.createdBy) && id === String(quiz._id));
  const store = createMediaVersionStore({ Version: Model, storageRoot, readContent, readAsset, ownedQuiz });
  return { importedId, contentId, fixture, content, quiz, records, Model, store, readContent, readAsset, ownedQuiz };
}
test('reproduces numeric Lumi import rejection even though the real Mongoose H5PContent has cast its stored ID to string', async () => {
  const state = await setup();
  expect(typeof state.importedId).toBe('number'); expect(state.content.lumiContentId).toBe(String(state.importedId));
  expect(typeof state.content.lumiContentId).toBe('string');
  await expect(state.store.pinMediaTemplate({ owner, quizId, contentId: state.importedId, requestId: 'numeric-import-test' }))
    .rejects.toMatchObject({ code: 'H5P_MEDIA_REFERENCE', status: 400 });
  expect(state.readContent).not.toHaveBeenCalled(); expect(state.Model.create).not.toHaveBeenCalled();
});
test('normalized string IDs pin successfully through real Mongoose casting, preserve digest/bytes and replay the immutable version', async () => {
  const state = await setup(), input = { owner: String(state.quiz.createdBy), quizId: String(state.quiz._id),
    contentId: state.contentId, requestId: 'normalized-import-test' };
  const pinned = await state.store.pinMediaTemplate(input), replay = await state.store.pinMediaTemplate(input);
  expect(pinned.id).toMatch(/^[a-f\d]{24}$/); expect(replay.id).toBe(pinned.id);
  expect(pinned.owner).toBe(owner); expect(pinned.quiz).toBe(quizId); expect(pinned.sourceContentId).toBe(state.contentId);
  expect(pinned.digest).toMatch(/^[a-f\d]{64}$/); expect(pinned.title).toBe(state.fixture.title);
  expect(pinned.parameters.cards).toEqual(state.fixture.params.cards);
  expect(pinned.metadata).toMatchObject(state.fixture.metadata);
  expect(state.records[0]).toBeInstanceOf(H5PMediaVersion);
  expect(state.records[0].owner).toBeInstanceOf(mongoose.Types.ObjectId);
  expect(state.records[0].quiz).toBeInstanceOf(mongoose.Types.ObjectId);
  expect(state.records[0].templateVersionId).toBeUndefined();
  for (const [filename, bytes] of state.fixture.images) expect(pinned.files.get(filename)).toEqual(bytes);
  expect(state.readContent).toHaveBeenCalledTimes(1); expect(state.Model.create).toHaveBeenCalledTimes(1);
  expect(state.ownedQuiz).toHaveBeenCalledWith(owner, quizId);
});
