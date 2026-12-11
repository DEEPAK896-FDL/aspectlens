export default function SentimentBreakdown({ breakdown, loading }) {
  const positive = breakdown?.positive || 0;
  const neutral = breakdown?.neutral || 0;
  const negative = breakdown?.negative || 0;
  const total = positive + neutral + negative;

  const pct = (val) => (total > 0 ? Math.round((val / total) * 100) : 0);

  return (
    <section className="card">
      <div className="card-header">
        <h2>Sentiment Breakdown</h2>
        <span className="muted-text">{total} analyzed</span>
      </div>

      {loading ? (
        <p className="state-text">Loading sentiment breakdown...</p>
      ) : total === 0 ? (
        <p className="state-text">No analyzed feedback yet.</p>
      ) : (
        <div className="breakdown-list">
          <div className="breakdown-item">
            <div className="breakdown-label">
              <span className="badge badge-positive">Positive</span>
              <span>{positive} ({pct(positive)}%)</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill fill-positive" style={{ width: `${pct(positive)}%` }} />
            </div>
          </div>

          <div className="breakdown-item">
            <div className="breakdown-label">
              <span className="badge badge-neutral">Neutral</span>
              <span>{neutral} ({pct(neutral)}%)</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill fill-neutral" style={{ width: `${pct(neutral)}%` }} />
            </div>
          </div>

          <div className="breakdown-item">
            <div className="breakdown-label">
              <span className="badge badge-negative">Negative</span>
              <span>{negative} ({pct(negative)}%)</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill fill-negative" style={{ width: `${pct(negative)}%` }} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
