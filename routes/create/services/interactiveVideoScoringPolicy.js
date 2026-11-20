export const INTERACTIVE_VIDEO_SCORING_POLICY = 'interactive-video-native-v1';

/** Derive this only from the owner-resolved native document, before URL mapping. */
export function deriveInteractiveVideoScoringPolicy({ library, parameters } = {}) {
  if (library !== 'H5P.InteractiveVideo 1.28') return null;
  const video = parameters?.interactiveVideo;
  const actions = (video?.assets?.interactions || []).map(item => item.action);
  const summary = video?.summary;
  // This is the native hasMainSummary condition, not a list of graded types.
  if (summary?.displayAt !== undefined && summary.task?.params?.summaries?.[0]?.summary?.length) {
    actions.push(summary.task);
  }
  const ids = new Set();
  const children = actions.map(action => {
    if (typeof action?.library !== 'string' || typeof action.subContentId !== 'string'
        || !action.subContentId || ids.has(action.subContentId)) {
      throw Object.assign(new Error('Interactive Video scoring requires unique native child identities.'), {
        code: 'INVALID_INTERACTIVE_VIDEO_SCORING_SOURCE'
      });
    }
    ids.add(action.subContentId);
    return { subContentId: action.subContentId, library: action.library };
  });
  return {
    id: INTERACTIVE_VIDEO_SCORING_POLICY,
    hasSubmitScreen: Array.isArray(video?.assets?.endscreens) && video.assets.endscreens.length > 0,
    children
  };
}

/** No persisted/model-authored score hint crosses this boundary. */
export function interactiveVideoMixedScoringAttributes(question, { contentId } = {}) {
  if (question?.type !== 'interactive-video') return {};
  if (typeof contentId !== 'string' || !contentId) throw new TypeError('A native root content ID is required.');
  return { scored: 'pending', scorePolicy: INTERACTIVE_VIDEO_SCORING_POLICY,
    rootContentId: contentId, rootSubContentId: 'preview-container' };
}

/**
 * Self-contained so the exact same guards run in Node and the opaque player.
 * Read native APIs only; never change a child's score, answer or readiness.
 */
export function createInteractiveVideoScoringRuntime() {
  const policyId = 'interactive-video-native-v1';
  const localKey = 'http://h5p.org/x-api/h5p-local-content-id';
  const childKey = 'http://h5p.org/x-api/h5p-subContentId';
  const completed = 'http://adlnet.gov/expapi/verbs/completed';
  const state = (status, reason, maxScore = null) => ({ policyId, status, reason, maxScore });
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const read = (instance, policy, controlsReady) => {
    if (policy?.id !== policyId || !Array.isArray(policy.children)) return state('pending', 'untrusted-policy');
    if (!controlsReady) return state('pending', 'native-controls-not-ready');
    if (!instance || !Array.isArray(instance.interactions)) return state('pending', 'native-children-not-ready');
    try {
      const expected = new Map(policy.children.map(child => [child.subContentId, child]));
      const found = new Set();
      let manual = false;
      let positiveChildMax = 0;
      for (const interaction of instance.interactions) {
        // Nil is the native standalone label and deliberately has no instance.
        if (interaction.isStandaloneLabel?.()) continue;
        const child = interaction.getInstance?.();
        if (!child) return state('pending', 'native-children-not-ready');
        const source = expected.get(child.subContentId);
        if (!source || source.library !== child.libraryInfo?.versionedName || found.has(child.subContentId)) {
          return state('pending', 'native-child-identity-mismatch');
        }
        found.add(child.subContentId);
        if (typeof child.getMaxScore !== 'function') continue;
        const max = child.getMaxScore();
        if (!finite(max) || max < 0) return state('pending', 'native-score-not-ready');
        if (max > 0) {
          positiveChildMax += max;
          if (!finite(positiveChildMax)) return state('pending', 'native-score-not-ready');
          const score = child.getScore?.();
          if (score === null) manual = true;
          else if (!finite(score) || score < 0 || score > max) return state('pending', 'native-score-not-ready');
        }
      }
      if (policy.children.some(child => child.library !== 'H5P.Nil 1.0' && !found.has(child.subContentId))) {
        return state('pending', 'native-children-not-ready');
      }
      const max = instance.getMaxScore?.();
      if (!finite(max) || max < 0) return state('pending', 'native-score-not-ready');
      if (max === 0 && positiveChildMax > 0) return state('pending', 'native-aggregate-not-ready');
      if (max === 0) return state('ungraded', 'native-zero-max', 0);
      if (!policy.hasSubmitScreen || !instance.hasStar || instance.isSubmitButtonEnabled !== true) {
        return state('ungraded', 'no-native-submit', max);
      }
      // The native FreeText API returns null before manual grading. Its parent
      // internally turns null into zero; that is not an automatic earned score.
      if (manual) return state('manual-pending', 'manual-grading-pending', max);
      return state('graded', 'native-positive-max', max);
    } catch {
      return state('pending', 'native-score-not-ready');
    }
  };
  const validScore = score => score && finite(score.raw) && finite(score.max)
    && score.max > 0 && score.raw >= 0 && score.raw <= score.max;
  const rootStatement = (statement, binding) => {
    const extensions = statement?.object?.definition?.extensions;
    return binding?.policyId === policyId && typeof binding.rootContentId === 'string'
      && typeof binding.rootSubContentId === 'string'
      && extensions?.[localKey] === binding.rootContentId
      && extensions?.[childKey] === binding.rootSubContentId;
  };
  const accept = (statement, binding, eligibility) => eligibility?.status === 'graded'
    && eligibility.policyId === policyId && rootStatement(statement, binding)
    && statement?.verb?.id === completed && validScore(statement?.result?.score)
    && statement.result.score.max === eligibility.maxScore;
  const validEligibility = (message, binding) => message?.policyId === policyId
    && binding?.policyId === policyId && message.rootContentId === binding.rootContentId
    && message.rootSubContentId === binding.rootSubContentId
    && ['pending', 'ungraded', 'manual-pending', 'graded'].includes(message.status)
    && (message.status !== 'graded' || (finite(message.maxScore) && message.maxScore > 0));
  return { read, accept, validScore, rootStatement, validEligibility };
}
