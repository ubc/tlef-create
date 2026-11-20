import { expect, test } from '@jest/globals';
import { deriveArScavengerScoringPolicy, createArScavengerScoringRuntime } from '../../services/arScavengerScoringPolicy.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
const runtime = createArScavengerScoringRuntime();
function native({ manual = false } = {}) {
  const source = arScavengerOwnedFixture().source, policy = deriveArScavengerScoringPolicy(source);
  const instances = policy.markers.map(marker => marker.actionType === 'model' ? null : {
    subContentId: marker.subContentId, libraryInfo: { versionedName: marker.library },
    ...(marker.library === 'H5P.AdvancedText 1.1' ? {} : { getMaxScore: () => 1, getScore: () => manual ? null : 0.5 })
  });
  return { policy, root: { libraryInfo: { versionedName: 'H5P.ARScavenger 1.4' }, content: { titlebar: {}, camera: {}, instances }, getMaxScore: () => 2 } };
}
const binding = { policyId: 'ar-scavenger-native-v1', rootContentId: 'native-root', rootActivityId: 'native-root', rootIdentityProfile: 'native-root' };
const eligibility = { policyId: binding.policyId, status: 'graded', maxScore: 2 };
const statement = () => ({ verb: { id: 'http://adlnet.gov/expapi/verbs/answered' }, object: { id: 'native-root', definition: {
  extensions: { 'http://h5p.org/x-api/h5p-local-content-id': 'native-root' }
} }, context: { contextActivities: { category: [{ id: 'http://h5p.org/libraries/H5P.ARScavenger-1.4' }] } }, result: { score: { raw: 1, max: 2 } } });
test('source scoring policy preserves every marker and child identity; other libraries get no AR policy', () => {
  const { policy } = native(); expect(policy.markers).toHaveLength(4); expect(policy.markers[3]).toEqual({ index: 3, actionType: 'model' });
  expect(policy.hasQuitScreen).toBe(true); expect(deriveArScavengerScoringPolicy({ library: 'H5P.Unknown 1.0' })).toBeNull();
});
test('native camera/children readiness remains pending instead of invented grading', () => {
  const f = native(); expect(runtime.read(f.root, f.policy, false).status).toBe('pending');
  f.root.content.instances[1].uninstantiated = {}; expect(runtime.read(f.root, f.policy, true).status).toBe('pending');
});
test('source and actual native aggregate establish positive graded eligibility', () => {
  const f = native(); expect(runtime.read(f.root, f.policy, true)).toMatchObject({ status: 'graded', maxScore: 2 });
  f.root.getMaxScore = () => 99; expect(runtime.read(f.root, f.policy, true).status).toBe('pending');
});
test('manual null score, zero maximum and no native Quit remain distinct', () => {
  const manual = native({ manual: true }); expect(runtime.read(manual.root, manual.policy, true).status).toBe('manual-pending');
  const zero = native(); zero.root.getMaxScore = () => 0; zero.root.content.instances.forEach(child => { if (child?.getMaxScore) child.getMaxScore = () => 0; });
  expect(runtime.read(zero.root, zero.policy, true)).toMatchObject({ status: 'ungraded', maxScore: 0 });
  const noQuit = native(); noQuit.policy.hasQuitScreen = false; expect(runtime.read(noQuit.root, noQuit.policy, true).reason).toBe('no-native-quit-screen');
});
test('exact native root answered identity is accepted', () => expect(runtime.accept(statement(), binding, eligibility)).toBe(true));
test.each([
  ['wrong object id', s => { s.object.id = 'foreign'; }],
  ['wrong local id', s => { s.object.definition.extensions['http://h5p.org/x-api/h5p-local-content-id'] = 'foreign'; }],
  ['child own id', s => { s.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'] = 'child'; }],
  ['null child id', s => { s.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'] = null; }],
  ['empty parent context', s => { s.context.contextActivities.parent = []; }],
  ['wrong library category', s => { s.context.contextActivities.category[0].id = 'http://h5p.org/libraries/H5P.SingleChoiceSet-1.11'; }],
  ['extra category', s => { s.context.contextActivities.category.push({ id: 'extra' }); }],
  ['wrong verb', s => { s.verb.id = 'http://adlnet.gov/expapi/verbs/completed'; }],
  ['string score', s => { s.result.score.raw = '1'; }],
  ['nonfinite score', s => { s.result.score.raw = Infinity; }],
  ['mismatched maximum', s => { s.result.score.max = 99; }],
  ['negative score', s => { s.result.score.raw = -1; }]
])('root grade rejects %s', (_label, change) => { const s = statement(); change(s); expect(runtime.accept(s, binding, eligibility)).toBe(false); });
test('wrapped identity profile is explicit and never guessed from native event', () => {
  const wrapped = { ...binding, rootIdentityProfile: 'wrapped-root', rootActivityId: 'native-root?subContentId=preview-container', rootSubContentId: 'preview-container' }, s = statement();
  expect(runtime.accept(s, wrapped, eligibility)).toBe(false);
  s.object.id = wrapped.rootActivityId; s.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId'] = wrapped.rootSubContentId;
  expect(runtime.accept(s, wrapped, eligibility)).toBe(true);
  expect(runtime.accept(s, { ...wrapped, rootIdentityProfile: 'guess' }, eligibility)).toBe(false);
});
test('source/native child mismatches fail closed and duplicate IDs are not merged', () => {
  const f = native(); f.root.content.instances[1].libraryInfo.versionedName = 'H5P.SingleChoiceSet 9.9'; expect(runtime.read(f.root, f.policy, true).status).toBe('pending');
  const source = arScavengerOwnedFixture().source; source.parameters.markers[2].interaction.interaction.subContentId = source.parameters.markers[1].interaction.interaction.subContentId;
  expect(() => deriveArScavengerScoringPolicy(source)).toThrow();
});
