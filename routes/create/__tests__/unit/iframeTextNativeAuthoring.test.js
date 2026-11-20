import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { createNativeActivityAuthoring, proposeNativeActivityPlan, proposeNativeActivityRevision } from '../../services/authoring/nativeActivityAuthoring.js';
import { createIFrameTextNativeAuthoring, assertIFrameTextNativeReference, materializeIFrameTextForVersion } from '../../services/authoring/iframeTextNativeAuthoring.js';
import { buildIFrameTextDocument } from '../../services/iframeTextDocumentService.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const clone = value => JSON.parse(JSON.stringify(value)), library = 'H5P.IFrameEmbed 1.0';
const draft = () => ({ questionText: 'Teacher reading label', content: { readingText: 'Read the following complete definition, then compare the two terms.\nGlideleaf uses Glidelux.\n<code>inert literal</code> 中文' }, correctAnswer: null, explanation: 'Teacher-only notes.' });
const verdict = () => ({ ...Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])), issues: [], calculations: [] });
async function harness() {
  const session = { _id: '1'.repeat(24), owner: '2'.repeat(24), courseId: '3'.repeat(24), quizId: '4'.repeat(24),
    title: 'Native reading', instructions: 'Create a complete ungraded reading with the exact course definition.', materialIds: ['5'.repeat(24)], objectiveIds: [] };
  let context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], processingStatus: 'completed', updatedAt: '2026-10-16' }], objectives: [] };
  const resolveContext = jest.fn(async () => clone(context)), catalog = getStudioCatalog();
  const plan = await proposeNativeActivityPlan({ session, library, latestRequest: session.instructions, revision: 1, catalog, resolveContext });
  const run = { _id: '6'.repeat(24), leaseToken: 'owned-test-lease' }, paid = [], checkpoints = [];
  const complete = jest.fn(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'iframe_text_draft' ? draft() : verdict()) }));
  const buildDocument = jest.fn(buildIFrameTextDocument), buildIFrame = createIFrameTextNativeAuthoring({ buildDocument });
  const legacy = jest.fn(async () => { throw new Error('Legacy files-only generation is forbidden.'); });
  const deps = { resolveContext, buildContext: async () => ({ context: 'Glideleaf uses Glidelux.', sources: [{ materialId: session.materialIds[0], excerpt: 'Glideleaf uses Glidelux.' }] }),
    complete, buildIFrame, generate: legacy, operation: async (_key, _label, work) => work(),
    persistPaid: async value => paid.push(clone(value)) };
  const guard = jest.fn(async () => {}), checkpoint = jest.fn(async (name, result) => checkpoints.push({ name, result: clone(result) }));
  return { session, plan, run, catalog, resolveContext, complete, paid, checkpoints, buildDocument, legacy, deps, guard,
    args: { session, plan, run, catalog, guard, checkpoint }, author: createNativeActivityAuthoring(deps),
    setContext(value) { context = value; }, context: () => clone(context) };
}
afterEach(() => jest.restoreAllMocks());
describe('native reviewed complete IFrame reading branch', () => {
  test('reviews full original draft before creating path/file, checkpoints paid responses and replays completed without calls', async () => {
    const f = await harness(), output = await f.author(f.args);
    expect(output.nativeSourceContract.iframeText.questionData).toEqual(draft());
    expect(output.document.packaging).not.toHaveProperty('textAssets'); expect(output.representation).toBe('native-fork');
    expect(f.complete).toHaveBeenCalledTimes(2); expect(f.legacy).not.toHaveBeenCalled(); expect(f.buildDocument).toHaveBeenCalledTimes(1);
    expect(f.complete.mock.calls[1][0].prompt).toContain(draft().content.readingText.replaceAll('\n', '\\n'));
    expect(f.paid.map(item => item.checkpoint)).toEqual(['native_draft_model_saved', 'native_review_model_saved']);
    const before = clone(f.run.result), replay = await f.author(f.args); expect(replay).toEqual(output); expect(f.complete).toHaveBeenCalledTimes(2); expect(f.run.result).toEqual(before);
    const materialized = await materializeIFrameTextForVersion({ document: output.document, session: f.session, contract: output.nativeSourceContract, fresh: f.guard });
    expect(materialized.packaging.textAssets[0].bytes).toEqual(Buffer.from('\ufeff' + draft().content.readingText));
  });
  test.each(['false evidence', 'malformed verdict', 'changed draft', 'stale source', 'stop before file'])('%s cannot create or materialize a reviewed file', async mode => {
    const f = await harness(), base = f.complete.getMockImplementation();
    if (mode === 'changed draft') {
      const buildIFrame = createIFrameTextNativeAuthoring({ buildDocument: f.buildDocument, review: async question => ({ ...question,
        content: { readingText: 'Silently replaced' }, reviewSummary: { kind: 'semantic', policyVersion: 'question-semantic-review-v1', checks: verdict() } }) });
      f.author = createNativeActivityAuthoring({ ...f.deps, buildIFrame });
    } else f.complete.mockImplementation(async options => {
      if (options.jsonSchema.name !== 'iframe_text_draft') {
        if (mode === 'false evidence') return { content: JSON.stringify({ ...verdict(), evidenceIsSufficient: false }) };
        if (mode === 'malformed verdict') return { content: '{}' };
        if (mode === 'stale source') f.setContext({ ...f.context(), materials: [{ ...f.context().materials[0], updatedAt: 'changed' }] });
        if (mode === 'stop before file') f.guard.mockImplementation(async () => { throw Object.assign(new Error('Stopped'), { code: 'AUTHORING_STOPPED' }); });
      }
      return base(options);
    });
    await expect(f.author(f.args)).rejects.toBeDefined(); expect(f.buildDocument).not.toHaveBeenCalled(); expect(f.legacy).not.toHaveBeenCalled();
  });
  test('unconfirmed pending model outcome never repurchases automatically, while returned response is retained across Stop', async () => {
    const f = await harness(), base = f.complete.getMockImplementation();
    f.complete.mockImplementation(async () => { throw new Error('Unknown model outcome'); });
    await expect(f.author(f.args)).rejects.toThrow('Unknown model outcome');
    f.complete.mockImplementation(base); await expect(f.author(f.args)).rejects.toMatchObject({ code: 'AUTHORING_NATIVE_RETRY' });
    expect(f.complete).toHaveBeenCalledTimes(1);
    const g = await harness(), work = g.complete.getMockImplementation(); let stopped = false;
    g.complete.mockImplementation(async options => { const result = await work(options); if (options.jsonSchema.name === 'iframe_text_draft') stopped = true; return result; });
    const guard = async () => { if (stopped) throw Object.assign(new Error('Stopped'), { code: 'AUTHORING_STOPPED' }); };
    await expect(g.author({ ...g.args, guard })).rejects.toMatchObject({ code: 'AUTHORING_STOPPED' });
    expect(g.paid[0].state.receipts['draft:0'].phase).toBe('saved');
    stopped = false; const output = await g.author({ ...g.args, explicitResume: true }); expect(output.document.library).toBe(library); expect(g.complete).toHaveBeenCalledTimes(2);
  });
  test('completed checkpoint edits cannot reuse reviewed fulltext and file binding', async () => {
    const f = await harness(), output = await f.author(f.args);
    const changed = clone(output.nativeSourceContract); changed.iframeText.questionData.content.readingText += ' changed';
    expect(() => assertIFrameTextNativeReference({ session: f.session, contract: changed })).toThrow();
    const document = clone(output.document); document.parameters.source = 'https://example.invalid';
    await expect(materializeIFrameTextForVersion({ document, session: f.session, contract: output.nativeSourceContract, fresh: f.guard })).rejects.toBeDefined();
  });
  test('new scope refuses revision of arbitrary iframe before context/model calls', async () => {
    const f = await harness(), current = { _id: '7'.repeat(24), owner: f.session.owner, sessionId: f.session._id, contentId: 'prior' };
    f.session.currentVersionId = current._id; f.resolveContext.mockClear();
    await expect(proposeNativeActivityRevision({ session: f.session, current, template: { library, params: { params: { source: 'https://outside.invalid' } } },
      latestRequest: 'Revise this reading', catalog: f.catalog, resolveContext: f.resolveContext })).rejects.toMatchObject({ code: 'AUTHORING_IFRAME_TEXT_INPUT' });
    expect(f.resolveContext).not.toHaveBeenCalled(); expect(f.complete).not.toHaveBeenCalled();
  });
});
