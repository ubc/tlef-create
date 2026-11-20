import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { h5pEditorApi, type H5PStudioContent } from '../../services/api';

/** Course navigation shares activity identity, without implying a lossless reverse conversion. */
export default function CourseStudioActivities({ courseId, learningObjects }: {
  courseId: string;
  learningObjects: Array<{ id: string; name: string }>;
}) {
  const [contents, setContents] = useState<H5PStudioContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let active = true;
    setContents([]); setLoading(true); setError(false);
    void h5pEditorApi.listContents({ folderId: courseId }).then(response => {
      if (active) setContents(response.data?.contents || []);
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [courseId, retry]);
  if (!loading && !error && contents.length === 0) {
    return (
      <details className="course-workspace-studio">
        <summary>Linked Studio activities · 0</summary>
        <p>In a Quiz, open <strong>Preview &amp; Export</strong> and choose <strong>Advanced H5P Editor</strong> to create a linked Studio activity.</p>
      </details>
    );
  }

  const recentActivities = [...contents].sort((first, second) =>
    Date.parse(second.lastEditedAt || second.updatedAt) - Date.parse(first.lastEditedAt || first.updatedAt)
  );
  const visibleActivities = showAll ? recentActivities : recentActivities.slice(0, 3);

  return (
    <section className="course-workspace-studio" aria-labelledby="course-studio-title" tabIndex={0}>
      <h3 id="course-studio-title">Linked Studio activities{!loading && !error && ` · ${contents.length}`}</h3>
      {loading && <p role="status">Loading course activities…</p>}
      {error && <p role="alert">Course activities could not be loaded. <button className="btn btn-secondary" onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
      {visibleActivities.length > 0 && (
        <ul className="course-studio-list" id="course-studio-list">
          {visibleActivities.map(content => {
            const source = learningObjects.find(object => object.id === content.quizId);
            return (
              <li className="course-studio-row" key={content.contentId}>
                <div className="course-studio-row-name">
                  <Link className="course-studio-activity-link" to={`/h5p-studio?contentId=${encodeURIComponent(content.contentId)}`}>
                    {content.title}
                  </Link>
                  {source && (
                    <Link className="course-studio-source-link" to={`/course/${encodeURIComponent(courseId)}/quiz/${encodeURIComponent(source.id)}?tab=review`}>
                      {source.name}
                    </Link>
                  )}
                </div>
                <span className={`status-badge ${content.status === 'ready' ? 'status-complete' : 'status-empty'}`}>
                  {content.status === 'ready' ? 'Saved' : 'Draft'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {recentActivities.length > 3 && (
        <button type="button" className="btn btn-ghost" aria-expanded={showAll} aria-controls="course-studio-list" onClick={() => setShowAll(value => !value)}>
          {showAll ? 'Show fewer' : `Show all ${recentActivities.length} activities`}
        </button>
      )}
    </section>
  );
}
