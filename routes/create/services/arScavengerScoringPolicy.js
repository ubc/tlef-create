export const AR_SCAVENGER_SCORING_POLICY = 'ar-scavenger-native-v1';
export function arScavengerMixedScoringAttributes(question, { contentId } = {}) {
  if (question?.type !== 'ar-scavenger') return {};
  if (typeof contentId !== 'string' || !contentId) throw new TypeError('An AR native root content ID is required.');
  return { scored: 'pending', scorePolicy: AR_SCAVENGER_SCORING_POLICY, rootContentId: contentId,
    rootSubContentId: 'preview-container', rootIdentityProfile: 'wrapped-root', camera: true };
}
export function deriveArScavengerScoringPolicy({ library, parameters } = {}) {
  if (library !== 'H5P.ARScavenger 1.4') return null;
  if (!Array.isArray(parameters?.markers) || !parameters.markers.length) throw new TypeError('A real native marker inventory is required.');
  const ids = new Set();
  return { id: AR_SCAVENGER_SCORING_POLICY, hasQuitScreen: parameters.showEndScreen === true,
    markers: parameters.markers.map((marker, index) => {
      if (marker.actionType === 'model') return { index, actionType: 'model' };
      const child = marker.interaction?.interaction;
      if (marker.actionType !== 'h5p' || typeof child?.library !== 'string' || typeof child.subContentId !== 'string' || !child.subContentId || ids.has(child.subContentId)) throw new TypeError('Keep unique source-derived native child identities.');
      ids.add(child.subContentId);
      return { index, actionType: 'h5p', library: child.library, subContentId: child.subContentId };
    }) };
}
export function createArScavengerScoringRuntime() {
  const policyId = 'ar-scavenger-native-v1';
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const state = (status, reason, maxScore = null) => ({ policyId, status, reason, maxScore });
  function read(root, policy, controlsReady) {
    if (policy?.id !== policyId || !Array.isArray(policy.markers)) return state('pending', 'untrusted-policy');
    if (root?.libraryInfo?.versionedName !== 'H5P.ARScavenger 1.4') return state('pending', 'native-root-library-mismatch');
    if (!controlsReady || !root?.content?.titlebar || !root.content.camera) return state('pending', 'native-camera-controls-not-ready');
    const instances = root.content.instances;
    if (!Array.isArray(instances) || instances.length !== policy.markers.length) return state('pending', 'native-children-not-ready');
    let positiveMax = 0, manual = false;
    try {
      for (const marker of policy.markers) {
        const child = instances[marker.index];
        if (marker.actionType === 'model') { if (child !== null) return state('pending', 'native-marker-identity-mismatch'); continue; }
        if (!child || child.uninstantiated) return state('pending', 'native-children-not-ready');
        if (child.subContentId !== marker.subContentId || child.libraryInfo?.versionedName !== marker.library) return state('pending', 'native-child-identity-mismatch');
        if (typeof child.getMaxScore !== 'function') continue;
        const max = child.getMaxScore();
        if (!finite(max) || max < 0) return state('pending', 'native-score-not-ready');
        if (max > 0) {
          positiveMax += max;
          const score = child.getScore?.();
          if (score === null) manual = true;
          else if (!finite(score) || score < 0 || score > max) return state('pending', 'native-score-not-ready');
        }
      }
      const max = root.getMaxScore?.();
      if (!finite(max) || max < 0 || !finite(positiveMax) || max !== positiveMax) return state('pending', 'native-aggregate-not-ready');
      if (max === 0) return state('ungraded', 'native-zero-max', 0);
      if (!policy.hasQuitScreen) return state('ungraded', 'no-native-quit-screen', max);
      if (manual) return state('manual-pending', 'manual-grading-pending', max);
      return state('graded', 'native-positive-max', max);
    } catch { return state('pending', 'native-score-not-ready'); }
  }
  function rootStatement(statement, binding) {
    const extensions = statement?.object?.definition?.extensions;
    const activities = statement?.context?.contextActivities;
    const categories = activities?.category;
    if (binding?.policyId !== policyId || typeof binding.rootContentId !== 'string' || !binding.rootContentId
      || typeof binding.rootActivityId !== 'string' || !binding.rootActivityId
      || statement?.object?.id !== binding.rootActivityId
      || extensions?.['http://h5p.org/x-api/h5p-local-content-id'] !== binding.rootContentId
      || !Array.isArray(categories) || categories.length !== 1
      || categories[0]?.id !== 'http://h5p.org/libraries/H5P.ARScavenger-1.4'
      || Object.hasOwn(activities || {}, 'parent')) return false;
    const key = 'http://h5p.org/x-api/h5p-subContentId';
    if (binding.rootIdentityProfile === 'native-root') {
      return !Object.hasOwn(binding, 'rootSubContentId') && !Object.hasOwn(extensions || {}, key);
    }
    if (binding.rootIdentityProfile === 'wrapped-root') {
      return typeof binding.rootSubContentId === 'string' && binding.rootSubContentId.length > 0
        && Object.hasOwn(extensions || {}, key) && extensions[key] === binding.rootSubContentId;
    }
    return false;
  }
  const validScore = score => score && finite(score.raw) && finite(score.max) && score.max > 0 && score.raw >= 0 && score.raw <= score.max;
  const accept = (statement, binding, eligibility) => eligibility?.policyId === policyId && eligibility.status === 'graded'
    && rootStatement(statement, binding) && statement?.verb?.id === 'http://adlnet.gov/expapi/verbs/answered'
    && validScore(statement?.result?.score) && statement.result.score.max === eligibility.maxScore;
  const validEligibility = (message, binding) => message?.policyId === policyId && binding?.policyId === policyId
    && message.rootContentId === binding.rootContentId && message.rootSubContentId === binding.rootSubContentId
    && message.rootIdentityProfile === binding.rootIdentityProfile && message.rootActivityId === binding.rootActivityId
    && ['pending', 'ungraded', 'manual-pending', 'graded'].includes(message.status)
    && (message.status !== 'graded' || finite(message.maxScore) && message.maxScore > 0);
  return { read, rootStatement, validScore, accept, validEligibility };
}
