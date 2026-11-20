import { useState } from 'react';
import type { QuestionGenerationJob } from '../../services/api';

export default function GenerationJobStatus({ job, busy, message, onRefresh, onCloseUnregistered, onRetry, onStop }: {
  job: QuestionGenerationJob | null;
  busy: boolean;
  message: string | null;
  onRefresh: () => Promise<void>;
  onCloseUnregistered?: () => Promise<void>;
  onRetry?: () => void;
  onStop?: () => Promise<void>;
}) {
  const [stopping, setStopping] = useState(false);
  if (!job && !busy && !message) return null;
  const status = job?.status;
  const savedQuestions = job?.skipAiReview ? 'Generated questions' : 'Checked questions';
  return (
    <div className="generation-preserved-note" role="status" style={{ padding: '12px 16px', marginBottom: 16 }}>
      <strong>{status === 'succeeded' ? 'Generation saved.' : status === 'partial' ? `${savedQuestions} saved; some need attention.` : busy ? 'Generation task status' : 'Saved questions preserved.'}</strong>{' '}
      {message || (busy
        ? job ? `${job.completedQuestions} of ${job.totalQuestions} questions prepared. ${status === 'committing' ? `Saving ${savedQuestions.toLowerCase()}.` : 'You can leave or refresh this page; this task will be recovered automatically.'}` : 'Checking the saved task status…'
        : status === 'succeeded' ? `All ${job?.totalQuestions} questions were saved together.` : job?.message || 'The batch was not published. Review your saved questions before starting a new task.')}
      {job?.skipAiReview && <p>Optional AI review was turned off for this batch. Required activity checks still apply.</p>}
      {!busy && status !== 'succeeded' && job?.items.some(item => item.status === 'failed') && (
        <ul>{job.items.filter(item => item.status === 'failed').slice(0, 3).map(item => (
          <li key={item.questionId}>Question {item.index + 1}: {item.message || 'The draft could not be completed.'}</li>
        ))}</ul>
      )}
      {message && <button type="button" className="btn btn-secondary" onClick={() => void onRefresh()} style={{ marginLeft: 12 }}>Check task status</button>}
      {onCloseUnregistered && <button type="button" className="btn btn-secondary" onClick={() => void onCloseUnregistered()} style={{ marginLeft: 12 }}>Close unregistered request</button>}
      {busy && status === 'running' && onStop && (
        <button type="button" className="btn btn-outline" disabled={stopping} style={{ marginLeft: 12 }}
          onClick={async () => {
            setStopping(true);
            try { await onStop(); } finally { setStopping(false); }
          }}>
          {stopping ? 'Stopping…' : 'Stop generation'}
        </button>
      )}
      {onRetry && <button type="button" className="btn btn-secondary" onClick={onRetry}>Retry unfinished questions</button>}
    </div>
  );
}
