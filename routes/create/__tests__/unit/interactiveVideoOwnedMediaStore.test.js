import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { createMediaVersionStore, mediaVersionSummary } from '../../services/h5pMediaVersionService.js';
import { InteractiveVideoOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { interactiveVideoPackageFixture } from '../fixtures/interactiveVideoPackageFixture.js';

const owner = '11'.repeat(12), quizId = '22'.repeat(12), foreign = '44'.repeat(12), directories = [];
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));
afterEach(async () => { for (const directory of directories.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });
async function setup(profile = 'graded') {
  const source = interactiveVideoPackageFixture({ profile }), sources = new Map([['teacher-video', source]]), rows = [];
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'interactive-video-private-')); directories.push(storageRoot);
  const Version = { init: jest.fn(async () => {}), findOne: jest.fn(async filter => {
    const row = rows.find(item => matches(item, filter)); return row ? H5PMediaVersion.hydrate(row) : null;
  }), create: jest.fn(async value => { const doc = new H5PMediaVersion(value); await doc.validate(); rows.push(doc.toObject()); return H5PMediaVersion.hydrate(rows.at(-1)); }) };
  const readContent = jest.fn(async (id, actor) => {
    if (actor !== owner || !sources.has(id)) throw Object.assign(new Error('Unavailable owned source'), { status: 404 });
    const value = sources.get(id); return structuredClone({ library: value.library, parameters: value.parameters, metadata: value.metadata });
  });
  const readAsset = jest.fn(async (id, name, actor) => { if (actor !== owner || !sources.has(id) || !source.files.has(name)) throw Object.assign(new Error('Unavailable owned asset'), { status: 404 }); return Buffer.from(source.files.get(name)); });
  const store = createMediaVersionStore({ Version, storageRoot, readContent, readAsset, ownedQuiz: async (actor, id) => actor === owner && id === quizId });
  return { source, rows, sources, store, readContent, readAsset,
    pin: (extra = {}) => store.pinMediaTemplate({ owner, quizId, type: 'interactive-video', contentId: 'teacher-video', requestId: 'pin-video-reading', ...extra }) };
}
const activity = template => ({ owner, quizId, templateVersionId: template.id, requestId: 'video-reading-result', title: 'Outer version display label',
  patches: template.slots.map((slot, index) => ({ slotId: slot.id, text: index ? 'Reporting hazards protects workers.\nUse the original teacher reporting relationship.' : 'Safety inspections reduce risks.\nUse the original teacher inspection relationship.' })) });

test.each(['graded', 'text-only', 'all-actions'])('private %s snapshot revises all readings while preserving teacher metadata, media and all non-slot values', async profile => {
  const f = await setup(profile), template = await f.pin(), result = await f.store.createMediaActivityVersion(activity(template));
  expect(template.cards).toEqual([]); expect(template.slots).toHaveLength(2); expect(template.assets).toHaveLength(4);
  expect(result.title).toBe('Outer version display label'); expect(result.metadata).toEqual(f.source.metadata);
  expect(result.slots.map(slot => slot.id)).toEqual(template.slots.map(slot => slot.id));
  expect(result.parameters).not.toEqual(template.parameters);
  expect(policy.stripProtected(result.parameters)).toEqual(policy.stripProtected(template.parameters));
  expect(result.assets).toEqual(template.assets);
  for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.source.files.get(asset.path));
  f.sources.clear(); const reopened = await f.store.resolveMediaActivityVersion(result.id, { owner, quizId });
  expect(reopened.parameters).toEqual(result.parameters); expect(reopened.metadata).toEqual(result.metadata);
  expect((await f.store.createMediaActivityVersion(activity(template))).id).toBe(result.id);
  expect((await f.pin()).id).toBe(template.id); expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.readAsset).toHaveBeenCalledTimes(4);
  await expect(f.store.createMediaActivityVersion({ ...activity(template), title: 'Conflicting request intent' })).rejects.toMatchObject({ status: 409 });
});
test('public summary reports source configuration and media counts without declaring an automatic grade or leaking keys', async () => {
  const f = await setup(); await f.pin();
  const summary = mediaVersionSummary(structuredClone(f.rows[0]));
  expect(summary).toMatchObject({ library: 'H5P.InteractiveVideo 1.28', cardCount: 0, slotCount: 2,
    imageCount: 1, videoCount: 2, textTrackCount: 1, scoringMode: 'source-native', hasSubmitScreen: true });
  for (const name of ['parameters', 'metadata', 'files', 'assets', 'slots', 'scored', 'correctAnswer', 'maxScore']) expect(summary).not.toHaveProperty(name);
  expect(JSON.stringify(summary)).not.toMatch(/Ignoring hazards|\.mp4|\.vtt/);
});
test('foreign scope refuses before source/file reads and cannot resolve a real private snapshot', async () => {
  const f = await setup(); await expect(f.pin({ owner: foreign })).rejects.toMatchObject({ status: 404 });
  expect(f.readContent).not.toHaveBeenCalled(); expect(f.readAsset).not.toHaveBeenCalled();
  const template = await f.pin();
  await expect(f.store.resolveMediaTemplate(template.id, { owner: foreign, quizId })).rejects.toMatchObject({ status: 404 });
  await expect(f.store.resolveMediaTemplate(template.id, { owner, quizId: foreign })).rejects.toMatchObject({ status: 404 });
});
test('no-op retains raw teacher HTML and absence of optional native metadata aliases', async () => {
  const f = await setup(); delete f.source.metadata.extraTitle;
  const template = await f.pin();
  const result = await f.store.createMediaActivityVersion({ ...activity(template), patches: template.slots.map(slot => ({ slotId: slot.id, text: slot.text })) });
  expect(result.parameters).toEqual(template.parameters); expect(result.metadata).toEqual(template.metadata);
  expect(result.metadata).not.toHaveProperty('extraTitle');
  expect(result.parameters.interactiveVideo.summary.task.params).toEqual({});
});
