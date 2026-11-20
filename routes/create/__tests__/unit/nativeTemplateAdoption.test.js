import { describe, expect, jest, test } from '@jest/globals';
import { createNativeTemplateAdopter } from '../../services/authoring/nativeTemplateAdoption.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import H5PContent from '../../models/H5PContent.js';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { imageHotspotsOwnedFixture } from '../fixtures/imageHotspotsOwnedFixture.js';
import { imageJuxtapositionOwnedFixture } from '../fixtures/imageJuxtapositionOwnedFixture.js';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
import { agamottoOwnedFixture } from '../../../../e2e/support/agamottoFixtures.mjs';

const owner = '507f1f77bcf86cd799439011', sessionId = '507f1f77bcf86cd799439012', runId = '507f1f77bcf86cd799439013', versionId = '507f1f77bcf86cd799439014';
const copy = value => value == null ? value : structuredClone(value);
function matches(record, filter) {
  return Object.entries(filter).every(([key, value]) => key === '$or' ? value.some(child => matches(record, child))
    : value && typeof value === 'object' && !(value instanceof Date) ? '$in' in value ? value.$in.includes(record[key])
      : '$gt' in value ? new Date(record[key]) > value.$gt : '$lte' in value ? new Date(record[key]) <= value.$lte : false
      : record[key] == null && value == null || String(record[key]) === String(value));
}
function fixture() {
  let run, version;
  const session = { _id: sessionId, owner, currentVersionId: null, candidateVersionId: null, revision: 0, courseId: 'course' };
  const original = { library: 'H5P.MemoryGame 1.3', params: { params: { cards: [0, 1].map(index => ({
    image: { path: `images/${index}.png`, mime: 'image/png', width: 128, height: 128 }, imageAlt: `Teacher image ${index}`,
    match: { path: `images/match-${index}.png`, mime: 'image/png', width: 128, height: 128 }, matchAlt: `Teacher match ${index}`, description: `Teacher description ${index}`
  })), behaviour: { allowRetry: true }, l10n: { label: 'Teacher label', labelInstructions: 'Teacher custom instructions' } },
  metadata: { title: 'Teacher template', license: 'CC BY', authors: [{ name: 'Teacher' }] } } };
  const Run = { init: jest.fn(async () => {}), findOne: jest.fn(async filter => run && matches(run, filter) ? copy(run) : null),
    create: jest.fn(async value => { if (run) throw Object.assign(new Error('Duplicate'), { code: 11000 }); run = { ...copy(value), _id: runId }; return copy(run); }),
    findOneAndUpdate: jest.fn(async (filter, update) => { if (!run || !matches(run, filter)) return null; Object.assign(run, copy(update.$set)); return copy(run); }),
    exists: jest.fn(async filter => run && matches(run, filter) ? { _id: runId } : null),
    updateOne: jest.fn(async (filter, update) => { if (!run || !matches(run, filter)) return { matchedCount: 0 }; Object.assign(run, copy(update.$set)); return { matchedCount: 1 }; }) };
  const Version = { init: jest.fn(async () => {}), findOne: jest.fn(async filter => version && matches(version, filter) ? copy(version) : null),
    updateOne: jest.fn(async (filter, update) => { if (!version || !matches(version, filter)) return { matchedCount: 0 }; Object.assign(version, copy(update.$set)); return { matchedCount: 1 }; }) };
  const Session = { updateOne: jest.fn(async (filter, update) => { if (!matches(session, filter)) return { matchedCount: 0 }; Object.assign(session, copy(update.$set)); session.revision += update.$inc?.revision || 0; return { matchedCount: 1 }; }) };
  const read = jest.fn(async () => copy(original)), clone = jest.fn(async (_content, _owner, parameters, metadata) => ({ library: original.library, parameters: copy(parameters), metadata: copy(metadata) }));
  const save = jest.fn(async value => {
    await value.assertActive();
    version = { _id: versionId, owner, sessionId, runId, library: value.document.library, title: value.title, contentId: 'protected-owned-clone', state: 'candidate',
      representation: value.representation, document: copy(value.document), summary: value.summary, changes: copy(value.changes) };
    return copy(version);
  });
  const adopt = createNativeTemplateAdopter({ Run, Version, Session, read, clone, save, catalog: getStudioCatalog });
  return { session, original, Run, Version, Session, read, clone, save, adopt, run: () => copy(run), version: () => copy(version), seedRun: value => { run = copy(value); } };
}
const invoke = value => value.adopt({ session: copy(value.session), owner, contentId: 'teacher-original' });
const useSource = (value, source) => {
  Object.assign(value.original, { library: source.library,
    params: { params: copy(source.parameters), metadata: copy(source.metadata) } });
  return value;
};

describe('owned native template adoption without generation or media interpretation', () => {
  test.each([
    { rootTitle: 'Teacher visual choice question' },
    { rootTitle: 'Teacher &quot;quoted&quot;', rootExtraTitle: 'Teacher &quot;quoted&quot;' },
    { rootTitle: 'Teacher & literal', rootExtraTitle: 'Teacher & literal' },
    { rootTitle: '教师 中文 🙂' }
  ])('the actual Multimedia Choice adoption path validates and copies its complete stable root metadata %j', async options => {
    const source = multimediaChoiceOwnedFixture({ header: true, ...options }).source;
    const value = useSource(fixture(), source), before = copy(value.original), accepted = await invoke(value);
    expect(value.clone).toHaveBeenCalledWith('teacher-original', owner, before.params.params, before.params.metadata);
    expect(accepted.document).toEqual({ library: source.library, parameters: source.parameters, metadata: source.metadata });
    expect(Object.hasOwn(accepted.document.metadata, 'extraTitle')).toBe(Object.hasOwn(source.metadata, 'extraTitle'));
    expect(value.save).toHaveBeenCalledTimes(1); expect(value.version().state).toBe('accepted');
    expect(value.original).toEqual(before); expect(value.session.currentVersionId).toBe(versionId);
    value.read.mockRejectedValue(new Error('Teacher source deleted after successful adoption'));
    expect((await invoke(value))._id).toBe(accepted._id); expect(value.clone).toHaveBeenCalledTimes(1); expect(value.save).toHaveBeenCalledTimes(1);
  });
  test.each([
    { title: 'Teacher "quoted"' }, { title: 'Teacher &amp; literal' }, { title: 'Teacher &amp;amp; literal' },
    { title: '&quot;'.repeat(43) }, { title: 'Teacher stable', extraTitle: 'Different existing teacher alias' },
    { title: 'Teacher stable', extraTitle: null }, { title: 'Teacher stable', extraTitle: '' }
  ])('Multimedia Choice metadata %j fails source admission before copy, run creation or version save', async metadata => {
    const source = multimediaChoiceOwnedFixture({ header: true }).source; source.metadata = { ...source.metadata, ...metadata };
    const value = useSource(fixture(), source), before = copy(value.original);
    await expect(invoke(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(value.clone).not.toHaveBeenCalled(); expect(value.save).not.toHaveBeenCalled(); expect(value.Run.create).not.toHaveBeenCalled();
    expect(value.version()).toBeUndefined(); expect(value.session.currentVersionId).toBeNull(); expect(value.original).toEqual(before);
  });
  test('a Multimedia Choice source missing native root metadata fails before copying instead of inventing a title', async () => {
    const value = useSource(fixture(), multimediaChoiceOwnedFixture().source); delete value.original.params.metadata;
    await expect(invoke(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(value.clone).not.toHaveBeenCalled(); expect(value.save).not.toHaveBeenCalled(); expect(value.Run.create).not.toHaveBeenCalled();
  });
  test.each(['agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot'])(
    'passing full metadata leaves the established %s owned-source adoption behavior unchanged', async type => {
      const teacher = agamottoOwnedFixture(), source = type === 'agamotto'
        ? { library: teacher.library, parameters: teacher.params, metadata: { ...teacher.metadata, title: teacher.title } }
        : ({ 'image-hotspots': imageHotspotsOwnedFixture, 'image-juxtaposition': imageJuxtapositionOwnedFixture,
          'image-pair': imagePairOwnedFixture, 'find-the-hotspot': imageHotspotQuestionOwnedFixture }[type])().source;
      const value = useSource(fixture(), source), before = copy(value.original), accepted = await invoke(value);
      expect(value.clone).toHaveBeenCalledWith('teacher-original', owner, before.params.params, before.params.metadata);
      expect(accepted.document).toEqual({ library: source.library, parameters: source.parameters, metadata: source.metadata });
      expect(value.version().state).toBe('accepted'); expect(value.original).toEqual(before);
    });
  test('copies the exact owned document to a protected accepted baseline, preserving all teacher fields and zero model calls', async () => {
    const value = fixture(), before = copy(value.original); const accepted = await invoke(value);
    expect(value.read).toHaveBeenCalledWith('teacher-original', owner); expect(value.clone).toHaveBeenCalledWith('teacher-original', owner, before.params.params, before.params.metadata);
    expect(value.save.mock.calls[0][0]).toMatchObject({ representation: 'native-fork', document: { library: before.library, parameters: before.params.params, metadata: before.params.metadata },
      title: 'Teacher template', summary: expect.stringContaining('No AI or image review') });
    expect(accepted.contentId).not.toBe('teacher-original'); expect(value.original).toEqual(before);
    expect(value.version().state).toBe('accepted'); expect(value.session).toMatchObject({ currentVersionId: versionId, candidateVersionId: null, status: 'ready', revision: 1 });
    expect(value.run()).toMatchObject({ status: 'succeeded', checkpoint: 'template_adopted', result: { versionId } });
  });
  test('wrong owner is rejected before model initialization/read/copy', async () => {
    const value = fixture(); await expect(value.adopt({ session: value.session, owner: 'foreign', contentId: 'teacher-original' })).rejects.toMatchObject({ code: 'AUTHORING_TEMPLATE_INPUT' });
    expect(value.Run.init).not.toHaveBeenCalled(); expect(value.read).not.toHaveBeenCalled(); expect(value.clone).not.toHaveBeenCalled(); expect(value.save).not.toHaveBeenCalled();
  });
  test('owned-read failure and wrong-library template are both refused before a clone is created', async () => {
    const value = fixture(); value.read.mockRejectedValue(Object.assign(new Error('Not owned'), { status: 404 }));
    await expect(invoke(value)).rejects.toMatchObject({ status: 404 }); expect(value.clone).not.toHaveBeenCalled(); expect(value.Run.create).not.toHaveBeenCalled();
    const other = fixture(); other.read.mockResolvedValue({ ...other.original, library: 'H5P.Chart 1.2' });
    await expect(invoke(other)).rejects.toMatchObject({ code: 'H5P_MEDIA_LIBRARY' }); expect(other.clone).not.toHaveBeenCalled(); expect(other.save).not.toHaveBeenCalled();
  });
  test('the actual owned-read boundary queries owner and content ID before copying a foreign record', async () => {
    const value = fixture(), lookup = jest.spyOn(H5PContent, 'findOne').mockResolvedValue(null);
    const adopt = createNativeTemplateAdopter({ Run: value.Run, Version: value.Version, Session: value.Session, clone: value.clone, save: value.save });
    try {
      await expect(adopt({ session: value.session, owner, contentId: 'foreign-original' })).rejects.toMatchObject({ status: 404 });
      expect(lookup).toHaveBeenCalledWith({ lumiContentId: 'foreign-original', owner });
      expect(value.clone).not.toHaveBeenCalled(); expect(value.save).not.toHaveBeenCalled(); expect(value.Run.create).not.toHaveBeenCalled();
    } finally { lookup.mockRestore(); }
  });
  test('a media-less template or changed clone library never becomes an accepted baseline', async () => {
    const value = fixture(); value.original.params.params.cards = [{ description: 'Text only' }, { description: 'Text only' }];
    await expect(invoke(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_INVALID' }); expect(value.clone).not.toHaveBeenCalled(); expect(value.session.currentVersionId).toBeNull();
    const changed = fixture(); changed.clone.mockResolvedValue({ library: 'H5P.Chart 1.2', parameters: {}, metadata: {} });
    await expect(invoke(changed)).rejects.toMatchObject({ code: 'AUTHORING_TEMPLATE_CHANGED' }); expect(changed.save).not.toHaveBeenCalled();
  });
  test('duplicate replay survives edited/deleted source and preserves a later current/candidate revision', async () => {
    const value = fixture(); await invoke(value); const baseline = value.version();
    value.session.currentVersionId = 'later-accepted-version'; value.session.candidateVersionId = 'unresolved-candidate'; value.session.status = 'awaiting_accept';
    const before = copy(value.session); value.read.mockRejectedValue(new Error('Source deleted')); value.clone.mockRejectedValue(new Error('Source changed'));
    const replay = await invoke(value);
    expect(replay._id).toBe(baseline._id); expect(value.save).toHaveBeenCalledTimes(1); expect(value.read).toHaveBeenCalledTimes(1); expect(value.clone).toHaveBeenCalledTimes(1);
    expect(value.session).toEqual(before); expect(value.Session.updateOne.mock.calls.at(-1)[0]).toMatchObject({ owner, _id: sessionId, currentVersionId: null });
  });
  test('an unresolved proposal without a current baseline is never cleared by adoption replay', async () => {
    const value = fixture(); await invoke(value);
    value.session.currentVersionId = null; value.session.candidateVersionId = 'unresolved-candidate'; value.session.status = 'awaiting_accept';
    const before = copy(value.session); await invoke(value);
    expect(value.session).toEqual(before);
  });
  test('a running unrelated task cannot be overwritten by a replay with no current baseline', async () => {
    const value = fixture(); await invoke(value);
    value.session.currentVersionId = null; value.session.activeRunId = 'unrelated-running-task'; value.session.status = 'working';
    const before = copy(value.session); await invoke(value);
    expect(value.session).toEqual(before);
  });
  test('create-version failure preserves the original and records only the owned run failure', async () => {
    const value = fixture(), before = copy(value.original); value.save.mockRejectedValue(Object.assign(new Error('Could not copy saved files'), { code: 'COPY_FAILED' }));
    await expect(invoke(value)).rejects.toMatchObject({ code: 'COPY_FAILED' }); expect(value.original).toEqual(before); expect(value.version()).toBeUndefined();
    expect(value.session.currentVersionId).toBeNull(); expect(value.run()).toMatchObject({ status: 'failed', errorCode: 'COPY_FAILED' });
    expect(value.Run.updateOne.mock.calls.at(-1)[0]).toMatchObject({ owner, _id: runId, leaseToken: expect.any(String) });
  });
  test('an interrupted scoped execution guard prevents saving a version and current-version mutation', async () => {
    const value = fixture(); value.Run.exists.mockResolvedValue(null);
    await expect(invoke(value)).rejects.toMatchObject({ code: 'AUTHORING_TEMPLATE_INTERRUPTED' });
    expect(value.Run.exists.mock.calls[0][0]).toMatchObject({ owner, sessionId, _id: runId, status: 'running', leaseToken: expect.any(String), leaseUntil: { $gt: expect.any(Date) } });
    expect(value.session.currentVersionId).toBeNull(); expect(value.version()).toBeUndefined();
  });
  test('an already-running adoption lease cannot be stolen by a repeat request', async () => {
    const value = fixture(); value.Run.create.mockImplementation(async () => { throw Object.assign(new Error('Duplicate'), { code: 11000 }); });
    await expect(invoke(value)).rejects.toMatchObject({ code: 'AUTHORING_TEMPLATE_BUSY' }); expect(value.save).not.toHaveBeenCalled(); expect(value.session.currentVersionId).toBeNull();
  });
});
