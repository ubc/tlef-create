import { describe, expect, test } from '@jest/globals';
import {
  INTERACTIVE_VIDEO_SCORING_POLICY as policyId,
  deriveInteractiveVideoScoringPolicy,
  interactiveVideoMixedScoringAttributes,
  createInteractiveVideoScoringRuntime
} from '../../services/interactiveVideoScoringPolicy.js';

const library = 'H5P.InteractiveVideo 1.28';
const childId = '19000000-0000-4000-8000-000000000001';
const action = { library: 'H5P.SingleChoiceSet 1.11', subContentId: childId };
const source = () => ({ library, parameters: { interactiveVideo: { assets: {
  interactions: [{ action: structuredClone(action) }], endscreens: [{ time: 1 }]
} } } });
const binding = { policyId, rootContentId: 'mixed-owned-question', rootSubContentId: 'preview-container' };
const runtime = createInteractiveVideoScoringRuntime();
function native({ max = 1, score = 0, children = true, hasStar = true, submit = true } = {}) {
  const child = { subContentId: childId, libraryInfo: { versionedName: action.library }, getMaxScore: () => max, getScore: () => score };
  return { child, instance: { hasStar, isSubmitButtonEnabled: submit,
    interactions: children ? [{ getInstance: () => child }] : [], getMaxScore: () => max } };
}
const statement = (raw = 0, max = 1) => ({ verb: { id: 'http://adlnet.gov/expapi/verbs/completed' },
  object: { definition: { extensions: {
    'http://h5p.org/x-api/h5p-local-content-id': binding.rootContentId,
    'http://h5p.org/x-api/h5p-subContentId': binding.rootSubContentId
  } } }, result: { score: { raw, max } } });
const ready = { policyId, status: 'graded', maxScore: 1 };

describe('source-derived Interactive Video scoring', () => {
  test('derives only native identities and submit availability without mutating source or trusting authored grade hints', () => {
    const doc = source(); doc.parameters.graded = false; doc.parameters.score = 900;
    const before = structuredClone(doc), policy = deriveInteractiveVideoScoringPolicy(doc);
    expect(policy).toEqual({ id: policyId, hasSubmitScreen: true, children: [{ ...action, library: action.library, subContentId: childId }] });
    expect(doc).toEqual(before);
    expect(deriveInteractiveVideoScoringPolicy({ ...doc, library: 'H5P.ThreeImage 0.5' })).toBeNull();
  });
  test('includes a real main summary and ignores an empty optional summary', () => {
    const doc = source(); doc.parameters.interactiveVideo.summary = { displayAt: 2, task: { library: 'H5P.Summary 1.10', subContentId: 'summary', params: { summaries: [{ summary: ['Teacher correct.', 'Teacher wrong.'] }] } } };
    expect(deriveInteractiveVideoScoringPolicy(doc).children).toHaveLength(2);
    doc.parameters.interactiveVideo.summary.task.params.summaries = [];
    expect(deriveInteractiveVideoScoringPolicy(doc).children).toHaveLength(1);
  });
  test.each(['missing', 'duplicate'])('rejects %s trusted child identity before rendering', kind => {
    const doc = source();
    if (kind === 'missing') delete doc.parameters.interactiveVideo.assets.interactions[0].action.subContentId;
    else doc.parameters.interactiveVideo.assets.interactions.push(structuredClone(doc.parameters.interactiveVideo.assets.interactions[0]));
    expect(() => deriveInteractiveVideoScoringPolicy(doc)).toThrow();
  });
  test('sync Mixed item attributes contain no model/scoring-state authority', () => {
    expect(interactiveVideoMixedScoringAttributes({ type: 'interactive-video', graded: true, score: 100 }, { contentId: binding.rootContentId }))
      .toEqual({ scored: 'pending', scorePolicy: policyId, rootContentId: binding.rootContentId, rootSubContentId: binding.rootSubContentId });
    expect(interactiveVideoMixedScoringAttributes({ type: 'memory-game' })).toEqual({});
    expect(() => interactiveVideoMixedScoringAttributes({ type: 'interactive-video' })).toThrow();
  });
  test('waits for actual controls and every source child rather than classifying initial root zero', () => {
    const policy = deriveInteractiveVideoScoringPolicy(source()), { instance } = native();
    expect(runtime.read(instance, policy, false)).toMatchObject({ status: 'pending', reason: 'native-controls-not-ready' });
    expect(runtime.read(native({ children: false }).instance, policy, true)).toMatchObject({ status: 'pending' });
    expect(runtime.read(instance, policy, true)).toMatchObject({ status: 'graded', maxScore: 1 });
  });
  test('does not turn a lagging native aggregate into an ungraded zero while a ready child has positive max', () => {
    const { instance } = native(); instance.getMaxScore = () => 0;
    expect(runtime.read(instance, deriveInteractiveVideoScoringPolicy(source()), true)).toMatchObject({ status: 'pending', reason: 'native-aggregate-not-ready' });
  });
  test.each(['foreign-id', 'foreign-library', 'missing-instance'])('refuses %s native child readiness', kind => {
    const policy = deriveInteractiveVideoScoringPolicy(source()), { instance, child } = native();
    if (kind === 'foreign-id') child.subContentId = 'other-child';
    if (kind === 'foreign-library') child.libraryInfo.versionedName = 'H5P.Summary 1.10';
    if (kind === 'missing-instance') instance.interactions[0].getInstance = () => undefined;
    expect(runtime.read(instance, policy, true).status).toBe('pending');
  });
  test('allows a native Nil label with no instance while requiring the scored child', () => {
    const doc = source(); doc.parameters.interactiveVideo.assets.interactions.push({ action: { library: 'H5P.Nil 1.0', subContentId: 'label' } });
    const { instance } = native(); instance.interactions.push({ isStandaloneLabel: () => true });
    expect(runtime.read(instance, deriveInteractiveVideoScoringPolicy(doc), true).status).toBe('graded');
  });
  test.each(['zero', 'no-end-screen', 'native-no-star', 'submit-disabled'])('excludes %s from automatic waiting/denominator', kind => {
    const doc = source(), { instance } = native({ max: kind === 'zero' ? 0 : 1 });
    if (kind === 'no-end-screen') doc.parameters.interactiveVideo.assets.endscreens = [];
    if (kind === 'native-no-star') instance.hasStar = false;
    if (kind === 'submit-disabled') instance.isSubmitButtonEnabled = false;
    expect(runtime.read(instance, deriveInteractiveVideoScoringPolicy(doc), true).status).toBe('ungraded');
  });
  test('keeps null manual score distinct from wrong zero and can update when native score becomes numeric', () => {
    const policy = deriveInteractiveVideoScoringPolicy(source()), { instance, child } = native({ score: null });
    expect(runtime.read(instance, policy, true)).toMatchObject({ status: 'manual-pending', maxScore: 1 });
    expect(runtime.accept(statement(), binding, runtime.read(instance, policy, true))).toBe(false);
    child.getScore = () => 0;
    expect(runtime.read(instance, policy, true).status).toBe('graded');
  });
  test.each([NaN, Infinity, -1, '1', undefined])('refuses non-numeric/invalid native max %s', max => {
    const { instance, child } = native(); child.getMaxScore = () => max;
    expect(runtime.read(instance, deriveInteractiveVideoScoringPolicy(source()), true).status).toBe('pending');
  });
  test('accepts genuine wrong/full completed root results only', () => {
    expect(runtime.accept(statement(0, 1), binding, ready)).toBe(true);
    expect(runtime.accept(statement(1, 1), binding, ready)).toBe(true);
  });
  test.each(['answered', 'child', 'foreign-local', 'missing-local', 'different-max', 'zero-max', 'nan', 'string', 'negative', 'overflow', 'manual', 'pending'])('rejects %s grade', kind => {
    const s = statement(); let eligibility = ready;
    if (kind === 'answered') s.verb.id = 'http://adlnet.gov/expapi/verbs/answered';
    if (kind === 'child') s.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'] = childId;
    if (kind === 'foreign-local') s.object.definition.extensions['http://h5p.org/x-api/h5p-local-content-id'] = 'other-frame';
    if (kind === 'missing-local') delete s.object.definition.extensions['http://h5p.org/x-api/h5p-local-content-id'];
    if (kind === 'different-max') s.result.score.max = 2;
    if (kind === 'zero-max') s.result.score.max = 0;
    if (kind === 'nan') s.result.score.raw = NaN;
    if (kind === 'string') s.result.score.raw = '0';
    if (kind === 'negative') s.result.score.raw = -1;
    if (kind === 'overflow') s.result.score.raw = 2;
    if (['manual', 'pending'].includes(kind)) eligibility = { ...ready, status: kind === 'manual' ? 'manual-pending' : 'pending' };
    expect(runtime.accept(s, binding, eligibility)).toBe(false);
  });
  test('eligibility handshake requires server policy and exact root pair', () => {
    const m = { ...ready, rootContentId: binding.rootContentId, rootSubContentId: binding.rootSubContentId };
    expect(runtime.validEligibility(m, binding)).toBe(true);
    for (const change of [{ policyId: 'model-hint' }, { rootContentId: 'foreign' }, { rootSubContentId: childId }, { status: 'completed' }, { maxScore: Infinity }]) {
      expect(runtime.validEligibility({ ...m, ...change }, binding)).toBe(false);
    }
  });
});
