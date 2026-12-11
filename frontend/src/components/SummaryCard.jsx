export default function SummaryCard({ data, loading, error, onGenerate }) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>AI Issue Summary</h2>
          <span className="muted-text">Summarizes up to 30 recent issue notes</span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onGenerate}
          disabled={loading}
        >
          {loading ? 'Generating...' : 'Generate summary'}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {!loading && !error && !data && (
        <p className="state-text">
          Click &ldquo;Generate summary&rdquo; to synthesize top recurring issues for the current filters.
        </p>
      )}

      {!loading && !error && data && (
        <div className="summary-content">
          <p className="summary-text">{data.summary}</p>
          {Array.isArray(data.topIssues) && data.topIssues.length > 0 && (
            <div>
              <h3 className="subheading">Top Issues ({data.issueCount} analyzed)</h3>
              <ul className="issue-list">
                {data.topIssues.map((issue, idx) => (
                  <li key={`${issue}-${idx}`}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
