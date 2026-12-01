import { useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Circle, Loader2 } from 'lucide-react';
import type { AuthoringOperation, AuthoringSession, AuthoringTokenUsage } from '../../../services/api';

const stepLabels: Record<string, string> = {
  start: 'Task queued', dispatch_planning: 'Read sources and propose a teaching plan',
  clarify_requirements: 'Clarify teaching requirements', dispatch_approval: 'Generate approved questions',
  dispatch_retry: 'Resume unfinished work', dispatch_automatic_resume: 'Resume interrupted work automatically', model_call: 'Process your request', decision_saved: 'Choose the next action',
  output_saved: 'Prepare a revision', restoring: 'Restore a version', committing: 'Save the accepted version'
};
const tools: Record<string, string> = { prepare_prompt: 'Prepare teaching brief', retrieve_evidence: 'Retrieve source evidence',
  generate_and_review: 'Generate question · run checks',
  rework_and_review: 'Rework rejected draft · review again', saved: 'Save checked question', needs_attention: 'Review needed' };
const repairLabels: Record<string, string> = { feedback: 'Feedback only', answer: 'Answer redraft', instructions: 'Instruction correction',
  evidence: 'Source evidence refreshed', novelty: 'Distinct question focus', slice: 'Planned focus correction' };
export const elapsedLabel = (milliseconds: number) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
};

const formatTokens = (value: number | null) => value == null ? 'Not reported' : value.toLocaleString();
const formatTokenSummary = (value: number) => value >= 10000
  ? `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k` : formatTokens(value);
const tokenUsageLabel = (usage?: AuthoringTokenUsage) => {
  if (!usage) return 'Token usage not recorded';
  if (usage.status === 'pending') return usage.totalTokens == null ? 'Token usage pending' : `${formatTokenSummary(usage.totalTokens)}+ tokens · usage pending`;
  if (usage.status === 'unavailable') return usage.calls === 0 && (usage.untrackedRuns || 0) > 0 ? 'Token usage not recorded' : 'Token usage unavailable';
  if (usage.status === 'partial') return usage.totalTokens == null ? 'Token usage partially recorded' : `${formatTokenSummary(usage.totalTokens)}+ tokens · recorded usage`;
  return usage.totalTokens == null ? 'Token usage unavailable' : `${formatTokenSummary(usage.totalTokens)} tokens`;
};

function TokenUsageDetails({ usage, label }: { usage?: AuthoringTokenUsage; label: string }) {
  const unrecorded = usage?.status === 'unavailable' && usage.calls === 0 && (usage.untrackedRuns || 0) > 0;
  return <section className="authoring-token-usage" aria-label={label}>
    <strong>{label}</strong>
    {!usage ? <p>No token usage was recorded for this execution.</p> : <>
      <dl>
        <div><dt>Input tokens</dt><dd>{formatTokens(usage.inputTokens)}
          {usage.cachedInputTokens != null && <small>Cached input: {formatTokens(usage.cachedInputTokens)}</small>}
          {usage.cacheWriteTokens != null && <small>Cache writes: {formatTokens(usage.cacheWriteTokens)}</small>}
        </dd></div>
        <div><dt>Output tokens</dt><dd>{formatTokens(usage.outputTokens)}
          {usage.reasoningTokens != null && <small>Reasoning: {formatTokens(usage.reasoningTokens)}</small>}
        </dd></div>
        <div><dt>{usage.status === 'partial' || usage.status === 'pending' ? 'Recorded total' : 'Total tokens'}</dt><dd>{formatTokens(usage.totalTokens)}</dd></div>
      </dl>
      {(usage.reasoningTokens != null || usage.cachedInputTokens != null || usage.cacheWriteTokens != null) && <p>Reasoning is part of output; cached input is part of input. These details are not added again. Cache writes are shown separately as reported.</p>}
      {!unrecorded && <p>{usage.reportedCalls.toLocaleString()} of {usage.calls.toLocaleString()} model {usage.calls === 1 ? 'call' : 'calls'} reported usage.
        {usage.pendingCalls > 0 && ` ${usage.pendingCalls.toLocaleString()} awaiting usage.`}
        {usage.unknownCalls > 0 && ` ${usage.unknownCalls.toLocaleString()} without reported usage.`}
      </p>}
      {unrecorded && <p>No token usage was recorded for this execution.</p>}
      {!unrecorded && (usage.untrackedRuns || 0) > 0 && <p>{usage.untrackedRuns!.toLocaleString()} earlier {usage.untrackedRuns === 1 ? 'execution has' : 'executions have'} no token usage record and {usage.untrackedRuns === 1 ? 'is' : 'are'} excluded from this total.</p>}
      {usage.status === 'partial' && <p>This is a recorded subtotal. Calls without reported usage are excluded; missing tokens are not estimated.</p>}
      {usage.status === 'pending' && <p>Usage is awaiting completed model calls. Any recorded total is a subtotal.</p>}
      {usage.status === 'unavailable' && !unrecorded && <p>The model calls did not return token usage. No total can be shown.</p>}
      {usage.models.length > 0 && <p>Models: {usage.models.join(', ')}</p>}
    </>}
  </section>;
}

// The agent's operations are grouped into the stages an instructor recognizes.
// Stages only move forward, so a late bookkeeping step stays in the current one.
const phases = [
  { key: 'understand', doing: 'Reading your request', short: 'Understand', title: 'Understand the request' },
  { key: 'objectives', doing: 'Drafting learning objectives', short: 'Objectives', title: 'Learning objectives' },
  { key: 'plan', doing: 'Planning the questions', short: 'Plan', title: 'Question plan' },
  { key: 'questions', doing: 'Writing questions', short: 'Questions', title: 'Write and check questions' },
  { key: 'deliver', doing: 'Saving the activity', short: 'Save', title: 'Save the activity' }
] as const;
type PhaseIndex = 0 | 1 | 2 | 3 | 4;
const phaseOf = (name: string): PhaseIndex => {
  if (name === 'check_question_revision') return 0;
  if (/objective|classify_materials/.test(name)) return 1;
  if (/plan|question_tasks/.test(name)) return 2;
  if (/question|evidence|review|repair|generat/.test(name)) return 3;
  if (/package|commit|accept|version|publish/.test(name)) return 4;
  return 0;
};
const sentence = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text;

type Row = { op: AuthoringOperation; repeats: number; children: AuthoringOperation[] };
function groupOperations(operations: AuthoringOperation[]) {
  const children = new Map<string, AuthoringOperation[]>();
  for (const op of operations) if (op.parentId) children.set(op.parentId, [...(children.get(op.parentId) || []), op]);
  const groups: Row[][] = phases.map(() => []);
  let phase: PhaseIndex = 0;
  for (const op of operations.filter(item => !item.parentId || !operations.some(parent => parent.id === item.parentId))) {
    phase = Math.max(phase, phaseOf(op.name)) as PhaseIndex;
    const rows = groups[phase];
    const last = rows.at(-1);
    // Repeated completed steps ("Choose the next teaching step") read as one row.
    if (last && last.op.label === op.label && last.op.status === 'completed' && op.status === 'completed' && !op.summary && !children.has(op.id)) last.repeats++;
    else rows.push({ op, repeats: 1, children: children.get(op.id) || [] });
  }
  return { groups, reached: phase };
}

function StatusIcon({ status, active }: { status: string; active: boolean }) {
  if (status === 'running' && active) return <Loader2 size={13} className="spin" aria-label="Running" />;
  if (status === 'completed' || status === 'ready') return <Check size={13} aria-label="Done" />;
  if (status === 'failed') return <AlertTriangle size={13} aria-label="Needs attention" />;
  return <Circle size={9} aria-label={status === 'running' ? 'Completion not recorded' : 'Waiting'} />;
}

function OperationRow({ row, active }: { row: Row; active: boolean }) {
  const { op } = row;
  const label = <>{sentence(op.label)}{row.repeats > 1 && <span className="agent-step-count">×{row.repeats}</span>}</>;
  const meta = <span className="agent-step-time">{op.durationMs != null ? elapsedLabel(op.durationMs) : ''}</span>;
  const body = op.summary || row.children.length || (op.status === 'running' && !active);
  return <li className={`agent-step is-${op.status}`}>
    <span className="agent-step-icon"><StatusIcon status={op.status} active={active} /></span>
    {body ? <details><summary><span>{label}</span>{meta}</summary>
      {op.status === 'running' && !active && <small>Completion was not recorded</small>}
      {op.summary && <p>{op.summary}</p>}
      {!!row.children.length && <ul>{row.children.map(child => <li key={child.id} className={`is-${child.status}`}>
        <StatusIcon status={child.status} active={active} /><span>{sentence(child.label)}</span>
        {child.durationMs != null && <span className="agent-step-time">{elapsedLabel(child.durationMs)}</span>}</li>)}</ul>}
    </details> : <div className="agent-step-line"><span>{label}</span>{meta}</div>}
  </li>;
}

export default function AuthoringProgress({ session, connected = false }: { session: AuthoringSession; connected?: boolean }) {
  const active = !!session.run && ['queued', 'running', 'waiting'].includes(session.run.status);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const events = session.assistant?.events || [];
  const steps = session.taskSteps || session.run?.steps || [];
  const generation = session.currentVersionId ? undefined : session.assistant?.generation;
  if (!events.length && !session.run && !session.tokenUsage) return null;
  const start = Date.parse(session.run?.startedAt || session.run?.createdAt || steps[0]?.createdAt || session.updatedAt);
  const finish = active ? now : Date.parse(session.run?.updatedAt || session.updatedAt);
  // Older snapshots have no operations: collapse repeated stage events instead.
  const legacy: Array<{ name: string; text: string; createdAt: string; updates: number }> = [];
  [...events.map(event => ({ name: event.stage, text: event.message, createdAt: event.createdAt })),
    ...steps.map(step => ({ name: step.name, text: stepLabels[step.name] || 'Update saved task', createdAt: step.createdAt }))]
    .filter(step => Date.parse(step.createdAt) >= start)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).forEach(step => {
      const last = legacy.at(-1);
      if (last?.name === step.name) { last.text = step.text; last.updates++; }
      else legacy.push({ ...step, updates: 1 });
    });
  const operations = (session.operations || []).filter(item => item.runId === session.run?.id);
  const { groups, reached } = groupOperations(operations);
  type QuestionItem = { index: number; status: string; phase?: string; attempts?: number; repairStrategy?: string; message?: string; durationMs?: number };
  const opQuestions = new Map<number, AuthoringOperation[]>();
  for (const op of operations) {
    const number = !op.parentId && /^Question (\d+) ·/.exec(op.label)?.[1];
    if (number) opQuestions.set(Number(number) - 1, [...(opQuestions.get(Number(number) - 1) || []), op]);
  }
  const questionItems: QuestionItem[] = generation?.items.map(item => ({ ...item,
    durationMs: item.startedAt && item.completedAt ? Date.parse(item.completedAt) - Date.parse(item.startedAt) : undefined }))
    || [...opQuestions.entries()].sort(([a], [b]) => a - b).map(([index, ops]) => {
      const last = ops.at(-1)!;
      return { index, attempts: ops.length, durationMs: ops.reduce((sum, op) => sum + (op.durationMs || 0), 0) || undefined,
        status: last.status === 'completed' ? 'ready' : last.status === 'failed' ? 'failed' : active ? 'generating' : 'failed' };
    });
  const readyCount = questionItems.filter(item => item.status === 'ready').length;
  const showStages = !!generation || reached > 0;
  const currentPhase: PhaseIndex = generation && active ? 3 : reached;
  const failed = questionItems.filter(item => item.status === 'failed').length;
  const current = generation?.items.find(item => item.status === 'generating');
  const runningOp = operations.filter(item => item.status === 'running').at(-1);
  const stopped = !active && (session.status === 'needs_attention' || session.status === 'cancelled');

  const headline = active
    ? generation ? `Writing questions · ${generation.readyCount} of ${generation.totalQuestions} checked` : showStages ? `${phases[currentPhase].doing}…` : 'Working on your request'
    : generation ? `${generation.readyCount} of ${generation.totalQuestions} questions checked`
      : session.status === 'cancelled' ? 'Stopped' : session.status === 'needs_attention' ? 'Needs attention'
        : readyCount ? `Done · ${readyCount} checked ${readyCount === 1 ? 'question' : 'questions'}` : 'Task finished';
  const detail = active
    ? current ? `Question ${current.index + 1} · ${tools[current.phase || ''] || 'Generating'}`
      // Only this run's events count; a saved version's old batch messages are stale.
      : runningOp ? sentence(runningOp.label) : (!session.currentVersionId && legacy.at(-1)?.text) || 'Your progress is saved. You can return to this task later.'
    : failed ? `${failed} ${failed === 1 ? 'question needs' : 'questions need'} attention` : '';
  const tone = active ? 'is-active' : stopped || failed ? 'is-attention' : 'is-done';
  const questionOps = (index: number) => operations.filter(op => op.label.startsWith(`Question ${index + 1} ·`));

  return <section className={`agent-run ${tone}`} aria-label="Agent progress">
    <header className="agent-run-head" role="status">
      <span className="agent-run-icon">{active ? <Loader2 size={16} className="spin" /> : tone === 'is-done' ? <Check size={16} /> : <AlertTriangle size={16} />}</span>
      <div className="agent-run-title"><strong>{headline}</strong>{detail && <span>{detail}</span>}</div>
      {active && <span className={`agent-run-live ${connected ? '' : 'is-offline'}`}>{connected ? 'Live' : 'Reconnecting · saved progress available'}</span>}
    </header>

    {showStages && <ol className="agent-run-stages" aria-label="Stages">{phases.slice(0, 4).map((phase, index) => {
      const state = index < currentPhase || (!active && index <= currentPhase && !(index === 3 && failed)) ? 'done'
        : index === currentPhase ? (active ? 'current' : 'attention') : 'pending';
      return <li key={phase.key} className={`is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
        <span className="agent-stage-dot">{state === 'done' ? <Check size={10} strokeWidth={3} /> : null}</span>{phase.short}
      </li>;
    })}</ol>}

    {!!questionItems.length && <ul className="agent-run-questions" aria-label="Question progress">{questionItems.map(item => {
      const state = item.status === 'ready' ? 'ready' : item.status === 'failed' ? 'failed' : item.status === 'generating' ? 'working' : 'queued';
      const text = item.status === 'ready' ? 'Checked' : item.status === 'failed' ? 'Needs attention' : tools[item.phase || ''] || 'Queued';
      return <li key={item.index} className={`is-${state}`} title={`Question ${item.index + 1} · ${text}`}>
        {state === 'working' ? <Loader2 size={11} className="spin" /> : state === 'ready' ? <Check size={11} strokeWidth={3} /> : state === 'failed' ? <AlertTriangle size={11} /> : null}
        <span>Q{item.index + 1}</span>
      </li>;
    })}</ul>}

    <details className="agent-run-details" aria-label="Task steps">
      <summary><span className="authoring-progress-metrics">{session.run || steps.length ? `${active ? 'Working' : 'Worked'} for ${elapsedLabel(finish - start)} · ` : ''}{tokenUsageLabel(session.run?.tokenUsage)}</span>
        <span className="agent-run-toggle">{active ? 'Steps' : 'Saved steps'} <ChevronDown size={13} /></span></summary>
      <div className="agent-run-body">
        {operations.length > 0 && groups.map((rows, index) => {
          const questionRows = index === 3 && questionItems.length;
          if (!rows.length && !questionRows) return null;
          return <section key={phases[index].key} className="agent-phase" aria-label={phases[index].title}>
            <h4>{phases[index].title}</h4>
            <ol aria-label="Recorded operations">
              {rows.filter(row => !(questionRows && /^Question \d+ ·/.test(row.op.label))).map(row => <OperationRow key={row.op.id} row={row} active={active} />)}
              {!!questionRows && questionItems.map(item => {
                const ops = questionOps(item.index);
                const status = item.status === 'ready' ? 'completed' : item.status === 'failed' ? 'failed' : item.status === 'generating' ? 'running' : 'queued';
                return <li key={`q${item.index}`} className={`agent-step is-${status}`}>
                  <span className="agent-step-icon"><StatusIcon status={status} active={active} /></span>
                  <div className="agent-step-question">
                    <div className="agent-step-line"><span>Question {item.index + 1} · {item.status === 'ready' ? 'Checked' : item.status === 'failed' ? 'Needs attention' : tools[item.phase || ''] || 'Queued'}</span>
                      <span className="agent-step-time">{item.durationMs != null ? elapsedLabel(item.durationMs) : ''}</span></div>
                    {(item.attempts || 0) > 1 && <small>{generation ? `Automatic rework used (1 of 1)${repairLabels[item.repairStrategy || ''] ? ` · ${repairLabels[item.repairStrategy!]}` : ''}` : 'Reworked automatically after a failed check'}</small>}
                    {item.message && <p>{item.message}</p>}
                    {!!ops.length && <ul>{ops.flatMap(op => [op, ...operations.filter(child => child.parentId === op.id)]).map(op => <li key={op.id} className={`is-${op.status}`}>
                      <StatusIcon status={op.status} active={active} /><span>{sentence(op.label.replace(/^Question \d+ · /, ''))}</span>
                      {op.durationMs != null && <span className="agent-step-time">{elapsedLabel(op.durationMs)}</span>}</li>)}</ul>}
                  </div>
                </li>;
              })}
            </ol>
          </section>;
        })}
        {!operations.length && !!legacy.length && <ol className="agent-phase" aria-label="Recorded steps">{legacy.map((step, index) => <li key={index} className="agent-step is-completed">
          <span className="agent-step-icon"><Check size={13} /></span>
          <details><summary><span>{sentence(stepLabels[step.name] || step.name.replaceAll('-', ' ').replaceAll('_', ' '))}</span></summary><p>{step.text}</p><small>{new Date(step.createdAt).toLocaleTimeString()}{step.updates > 1 ? ` · ${step.updates} progress updates` : ''}</small></details>
        </li>)}</ol>}
        {!operations.length && !legacy.length && generation && <ol className="agent-phase" aria-label="Recorded steps">{generation.items.map(item => <li key={item.index} className="agent-step">
          <span className="agent-step-icon"><StatusIcon status={item.status === 'ready' ? 'completed' : item.status} active={active} /></span>
          <div className="agent-step-question"><div className="agent-step-line"><span>Question {item.index + 1} · {item.status === 'ready' ? 'Checked' : item.status === 'failed' ? 'Needs attention' : tools[item.phase || ''] || 'Queued'}</span></div>
            {(item.attempts || 0) > 1 && <small>Automatic rework used (1 of 1){repairLabels[item.repairStrategy || ''] ? ` · ${repairLabels[item.repairStrategy!]}` : ''}</small>}
            {item.message && <p>{item.message}</p>}</div>
        </li>)}</ol>}
        <div className="agent-run-usage">
          <TokenUsageDetails usage={session.run?.tokenUsage} label="This execution" />
          {session.tokenUsage && <details className="authoring-conversation-usage" aria-label="Conversation token usage">
            <summary>Conversation total · {tokenUsageLabel(session.tokenUsage)}</summary>
            <TokenUsageDetails usage={session.tokenUsage} label="All executions in this conversation" />
          </details>}
        </div>
        <p className="agent-run-note">Recorded actions and checks. AI review can be wrong; inspect the question and its sources before sharing.</p>
      </div>
    </details>
  </section>;
}
