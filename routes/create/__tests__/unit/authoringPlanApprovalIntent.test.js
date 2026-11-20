import { expect, test } from '@jest/globals';
import { requestedAuthoringMode, authoringModeForRequest, authorizesAgentBuild } from '../../services/authoring/authoringMode.js';
import { authoringWorkflowForRequest } from '../../services/authoring/authoringContinuation.js';

// Exact teacher request from the failed real Audio material/RAG session. Its
// final approval clause must not turn the explicit construction request into
// discussion, nor authorize automatic Audio generation.
const failedAudioRequest = 'The teacher confirms: exactly one native H5P.Audio 1.5 activity for introductory adult learners. Its purpose is an ungraded listening recap of the selected saved learning objective and all three attached fictional Lumen materials. Create one complete narration of about 45 to 65 words excluding the application-owned spoken AI-voice disclosure. Explain all three instrument functions and observation times and all three readiness marker meanings using only these materials. No assessment questions, answer key, correctness score, microphone, learner recording, speech recognition, external links or invented facts. Show the native Audio plan for explicit approval before generation.';

test.each([failedAudioRequest,
  'Create a native activity. Show its plan for approval before generation.',
  'Build a Chart from these values. Present a plan for my review before you generate.',
  'Prepare a Timeline. Propose a plan for confirmation before building.',
  '创建一段音频，先展示计划，批准后再生成。',
  '创建原生活动；先展示活动计划，等待我批准。'
])('explicit construction with plan approval stages a plan and requires approval: %s', text => {
  expect(requestedAuthoringMode(text)).toBe('build');
  expect(authoringModeForRequest('build', text)).toBe('build');
  expect(authorizesAgentBuild({ mode: 'build' }, text)).toBe(true);
  const workflow = authoringWorkflowForRequest(null, text, 'plan-approval-request');
  expect(workflow).toMatchObject({ target: 'plan', autoContinue: false });
  expect(workflow.activityAuthorization).toBeUndefined();
  expect(workflow.authorization).toBeUndefined();
});

test.each([
  'Create an activity. Before you generate, ask about the teaching approach.',
  'Create an activity. Before generation, ask me what I want.',
  'Create an activity. Show the plan for approval before generation. Do not build yet.',
  'Create an activity. Do not create content. Show the plan for approval before generation.',
  'Create an activity. Show the plan for approval before generation, but only discuss the approach.',
  'Only discuss the approach. Show the plan for approval before generation.',
  '先讨论，不要生成。',
  '创建一段音频，先展示计划，批准后再生成；先讨论，不要生成。'
])('real discussion or withdrawal never authorizes automatic generation: %s', text => {
  expect(requestedAuthoringMode(text)).toBe('explore');
  // The stage selector, not message keywords, sets the conversation stage; the
  // agent reads the deferral and the workflow keeps generation behind review.
  expect(authoringModeForRequest('build', text)).toBe('build');
  expect(authorizesAgentBuild({ mode: 'explore' }, text)).toBe(false);
  expect(authoringWorkflowForRequest(null, text, 'discussion-request').autoContinue).toBe(false);
});

test('plan approval text alone does not authorize construction from an exploratory stage', () => {
  const text = 'Show the plan for approval before generation.';
  expect(requestedAuthoringMode(text)).toBeNull();
  expect(authoringModeForRequest('explore', text)).toBe('explore');
  expect(authorizesAgentBuild({ mode: 'explore' }, text)).toBe(false);
  expect(authorizesAgentBuild({ mode: 'build' }, failedAudioRequest, 'explore')).toBe(false);
});

test.each(['Create a short self-check activity on these notes.', 'Help me with Newton’s laws for first-years.', '帮我做一个关于牛顿定律的练习'])(
  'Build activity runs autonomously through to checked questions: %s', text => {
    const workflow = authoringWorkflowForRequest(null, text, 'autonomous-request', { autonomous: true });
    expect(workflow).toMatchObject({ target: 'questions', autoContinue: true, autonomous: true, questionGenerationAllowed: true,
      authorization: { requestId: 'autonomous-request', quote: text } });
    expect(authoringWorkflowForRequest(null, text, 'r', { autonomous: false }).autonomous).toBeUndefined();
  });

test.each([
  'Create an activity. Show the plan for approval before generation.',
  'Only discuss the approach.',
  '先讨论，不要生成。',
  'Do not generate questions yet; prepare a plan.'
])('an explicit instructor hold still stops an autonomous build: %s', text => {
  const workflow = authoringWorkflowForRequest(null, text, 'held', { autonomous: true });
  expect(workflow.autoContinue).toBe(false);
  expect(workflow.autonomous).toBeUndefined();
  // A neutral follow-up keeps the explicit hold instead of silently generating.
  expect(authoringWorkflowForRequest(workflow, 'First-year students.', 'later', { autonomous: true }).autoContinue).toBe(false);
});

test('an objectives-only request stays objectives-only in an autonomous build', () => {
  expect(authoringWorkflowForRequest(null, 'Brainstorm learning objectives for photosynthesis.', 'lo', { autonomous: true }))
    .toMatchObject({ target: 'objectives', autoContinue: false });
});
