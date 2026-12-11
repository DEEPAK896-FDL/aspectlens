function getCellStyle(count, total, type) {
  const share = total > 0 ? count / total : 0;
  const alpha = count === 0 ? 0.06 : Number((0.15 + share * 0.75).toFixed(2));

  const colors = {
    positive: `rgba(16, 185, 129, ${alpha})`,
    neutral: `rgba(100, 116, 139, ${alpha})`,
    negative: `rgba(239, 68, 68, ${alpha})`,
  };

  return {
    backgroundColor: colors[type],
    color: share > 0.55 && type !== 'neutral' ? '#0f172a' : '#0f172a',
  };
}

export default function Heatmap({ aspects = [], loading, error }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Aspect Sentiment Heatmap</h2>
        <span className="muted-text">Intensity reflects share of aspect mentions</span>
      </div>

      {loading && <p className="state-text">Loading heatmap...</p>}
      {!loading && error && <div className="alert alert-error">{error}</div>}
      {!loading && !error && aspects.length === 0 && (
        <p className="state-text">No analyzed aspect data yet for the selected filters.</p>
      )}

      {!loading && !error && aspects.length > 0 && (
        <div className="heatmap-grid" role="table" aria-label="Aspect sentiment heatmap">
          <div className="heatmap-row heatmap-head" role="row">
            <div className="heatmap-cell heatmap-aspect" role="columnheader">Aspect</div>
            <div className="heatmap-cell" role="columnheader">Positive</div>
            <div className="heatmap-cell" role="columnheader">Neutral</div>
            <div className="heatmap-cell" role="columnheader">Negative</div>
            <div className="heatmap-cell" role="columnheader">Total</div>
          </div>

          {aspects.map((row) => (
            <div className="heatmap-row" role="row" key={row.aspect}>
              <div className="heatmap-cell heatmap-aspect" role="rowheader">
                {row.aspect}
              </div>
              <div
                className="heatmap-cell heatmap-value"
                role="cell"
                style={getCellStyle(row.positive, row.total, 'positive')}
                title={`${row.positive} of ${row.total} (${Math.round((row.positive / row.total) * 100)}%)`}
              >
                {row.positive}
              </div>
              <div
                className="heatmap-cell heatmap-value"
                role="cell"
                style={getCellStyle(row.neutral, row.total, 'neutral')}
                title={`${row.neutral} of ${row.total} (${Math.round((row.neutral / row.total) * 100)}%)`}
              >
                {row.neutral}
              </div>
              <div
                className="heatmap-cell heatmap-value"
                role="cell"
                style={getCellStyle(row.negative, row.total, 'negative')}
                title={`${row.negative} of ${row.total} (${Math.round((row.negative / row.total) * 100)}%)`}
              >
                {row.negative}
              </div>
              <div className="heatmap-cell heatmap-total" role="cell">
                {row.total}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
