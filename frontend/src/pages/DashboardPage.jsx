import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getFriendlyErrorMessage } from '../api';
import Heatmap from '../components/Heatmap';
import SentimentBreakdown from '../components/SentimentBreakdown';
import SummaryCard from '../components/SummaryCard';

export default function DashboardPage() {
  const navigate = useNavigate();
  const storedUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      return null;
    }
  })();

  const [productFilter, setProductFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);

  const [feedbackData, setFeedbackData] = useState({ items: [], total: 0, totalPages: 1 });
  const [feedbackLoading, setFeedbackLoading] = useState(true);
  const [feedbackError, setFeedbackError] = useState('');

  const [heatmapData, setHeatmapData] = useState({
    aspects: [],
    sentimentBreakdown: { positive: 0, neutral: 0, negative: 0 },
  });
  const [heatmapLoading, setHeatmapLoading] = useState(true);
  const [heatmapError, setHeatmapError] = useState('');

  const [summaryData, setSummaryData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');

  const [form, setForm] = useState({
    product: '',
    category: '',
    rating: '',
    text: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState({ type: '', text: '' });
  const [retrying, setRetrying] = useState(false);

  const fetchFeedback = useCallback(async () => {
    setFeedbackLoading(true);
    setFeedbackError('');
    try {
      const { data } = await api.get('/api/feedback', {
        params: {
          product: productFilter.trim() || undefined,
          category: categoryFilter.trim() || undefined,
          page,
          limit: 10,
        },
      });
      setFeedbackData(data);
    } catch (err) {
      setFeedbackError(getFriendlyErrorMessage(err, 'Failed to load feedback.'));
    } finally {
      setFeedbackLoading(false);
    }
  }, [productFilter, categoryFilter, page]);

  const fetchHeatmap = useCallback(async () => {
    setHeatmapLoading(true);
    setHeatmapError('');
    try {
      const { data } = await api.get('/api/analytics/heatmap', {
        params: {
          product: productFilter.trim() || undefined,
          category: categoryFilter.trim() || undefined,
        },
      });
      setHeatmapData(data);
    } catch (err) {
      setHeatmapError(getFriendlyErrorMessage(err, 'Failed to load analytics heatmap.'));
    } finally {
      setHeatmapLoading(false);
    }
  }, [productFilter, categoryFilter]);

  useEffect(() => {
    fetchFeedback();
  }, [fetchFeedback]);

  useEffect(() => {
    fetchHeatmap();
    setSummaryData(null);
    setSummaryError('');
  }, [fetchHeatmap]);

  function handleLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login', { replace: true });
  }

  async function handleCreateFeedback(e) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitMessage({ type: '', text: '' });

    try {
      const payload = {
        product: form.product.trim(),
        category: form.category.trim(),
        text: form.text.trim(),
        ...(form.rating !== '' ? { rating: Number(form.rating) } : {}),
      };
      const { data } = await api.post('/api/feedback', payload);
      setForm({ product: '', category: '', rating: '', text: '' });

      if (data.warning) {
        setSubmitMessage({ type: 'warning', text: data.warning });
      } else {
        setSubmitMessage({ type: 'success', text: 'Feedback submitted and analyzed.' });
      }

      setPage(1);
      await Promise.all([fetchFeedback(), fetchHeatmap()]);
    } catch (err) {
      setSubmitMessage({
        type: 'error',
        text: getFriendlyErrorMessage(err, 'Failed to submit feedback.'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryPending() {
    setRetrying(true);
    setSubmitMessage({ type: '', text: '' });
    try {
      const { data } = await api.post('/api/feedback/retry-pending');
      setSubmitMessage({
        type: data.failed > 0 ? 'warning' : 'success',
        text: `Retried ${data.totalPending} pending item(s): ${data.analyzed} analyzed, ${data.failed} still pending.`,
      });
      await Promise.all([fetchFeedback(), fetchHeatmap()]);
    } catch (err) {
      setSubmitMessage({
        type: 'error',
        text: getFriendlyErrorMessage(err, 'Retry failed.'),
      });
    } finally {
      setRetrying(false);
    }
  }

  async function handleDelete(id) {
    try {
      await api.delete(`/api/feedback/${id}`);
      await Promise.all([fetchFeedback(), fetchHeatmap()]);
    } catch (err) {
      setFeedbackError(getFriendlyErrorMessage(err, 'Failed to delete feedback.'));
    }
  }

  async function handleGenerateSummary() {
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const { data } = await api.get('/api/analytics/summary', {
        params: {
          product: productFilter.trim() || undefined,
          category: categoryFilter.trim() || undefined,
        },
      });
      setSummaryData(data);
    } catch (err) {
      setSummaryError(getFriendlyErrorMessage(err, 'Failed to generate AI summary.'));
    } finally {
      setSummaryLoading(false);
    }
  }

  const hasPending = feedbackData.items.some((item) => item.status === 'pending_analysis');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-left">
            <span className="brand-mark">AspectLens</span>
            <span className="muted-text">AI Feedback Analyzer</span>
          </div>
          <div className="topbar-right">
            {storedUser?.email && <span className="user-pill">{storedUser.email}</span>}
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="card filter-bar">
          <div className="filter-inputs">
            <label className="field inline-field">
              <span>Product</span>
              <input
                type="text"
                value={productFilter}
                onChange={(e) => {
                  setProductFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="All products (e.g. Phone X)"
              />
            </label>
            <label className="field inline-field">
              <span>Category</span>
              <input
                type="text"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="All categories (e.g. Hardware)"
              />
            </label>
          </div>
          {(productFilter || categoryFilter) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setProductFilter('');
                setCategoryFilter('');
                setPage(1);
              }}
            >
              Clear filters
            </button>
          )}
        </section>

        <div className="analytics-grid">
          <Heatmap
            aspects={heatmapData.aspects}
            loading={heatmapLoading}
            error={heatmapError}
          />
          <div className="analytics-side">
            <SentimentBreakdown
              breakdown={heatmapData.sentimentBreakdown}
              loading={heatmapLoading}
            />
            <SummaryCard
              data={summaryData}
              loading={summaryLoading}
              error={summaryError}
              onGenerate={handleGenerateSummary}
            />
          </div>
        </div>

        <div className="workspace-grid">
          <section className="card">
            <div className="card-header">
              <h2>Add Feedback</h2>
            </div>
            <form onSubmit={handleCreateFeedback} className="stack-form">
              <label className="field">
                <span>Product</span>
                <input
                  type="text"
                  required
                  value={form.product}
                  onChange={(e) => setForm({ ...form, product: e.target.value })}
                  placeholder="e.g. Phone X"
                />
              </label>

              <div className="form-row">
                <label className="field">
                  <span>Category</span>
                  <input
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="e.g. Hardware"
                  />
                </label>

                <label className="field">
                  <span>Rating (optional)</span>
                  <select
                    value={form.rating}
                    onChange={(e) => setForm({ ...form, rating: e.target.value })}
                  >
                    <option value="">No rating</option>
                    <option value="5">5 - Excellent</option>
                    <option value="4">4 - Good</option>
                    <option value="3">3 - Okay</option>
                    <option value="2">2 - Poor</option>
                    <option value="1">1 - Terrible</option>
                  </select>
                </label>
              </div>

              <label className="field">
                <span>Feedback ({form.text.length}/1000)</span>
                <textarea
                  rows={4}
                  required
                  maxLength={1000}
                  value={form.text}
                  onChange={(e) => setForm({ ...form, text: e.target.value })}
                  placeholder="Share customer feedback to extract aspects and sentiment..."
                />
              </label>

              {submitMessage.text && (
                <div className={`alert alert-${submitMessage.type}`}>{submitMessage.text}</div>
              )}

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Analyzing...' : 'Submit Feedback'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2>Feedback List</h2>
                <span className="muted-text">{feedbackData.total} total item(s)</span>
              </div>
              {hasPending && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleRetryPending}
                  disabled={retrying}
                >
                  {retrying ? 'Retrying...' : 'Retry pending'}
                </button>
              )}
            </div>

            {feedbackLoading && <p className="state-text">Loading feedback...</p>}
            {!feedbackLoading && feedbackError && (
              <div className="alert alert-error">{feedbackError}</div>
            )}
            {!feedbackLoading && !feedbackError && feedbackData.items.length === 0 && (
              <p className="state-text">No feedback found for the current filters.</p>
            )}

            {!feedbackLoading && !feedbackError && feedbackData.items.length > 0 && (
              <>
                <ul className="feedback-list">
                  {feedbackData.items.map((item) => (
                    <li key={item._id} className="feedback-item">
                      <div className="feedback-meta">
                        <div className="feedback-tags">
                          <span className="tag">{item.product}</span>
                          <span className="tag tag-muted">{item.category}</span>
                          {item.rating && <span className="tag tag-muted">{item.rating}/5</span>}
                          {item.status === 'pending_analysis' ? (
                            <span className="badge badge-pending">pending analysis</span>
                          ) : (
                            item.sentiment && (
                              <span className={`badge badge-${item.sentiment}`}>
                                {item.sentiment}
                              </span>
                            )
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn-link-danger"
                          onClick={() => handleDelete(item._id)}
                        >
                          Delete
                        </button>
                      </div>

                      <p className="feedback-text">{item.text}</p>

                      {item.issue && (
                        <p className="feedback-issue">
                          <strong>Issue:</strong> {item.issue}
                        </p>
                      )}

                      {Array.isArray(item.aspects) && item.aspects.length > 0 && (
                        <div className="aspect-chips">
                          {item.aspects.map((a, idx) => (
                            <span key={`${a.aspect}-${idx}`} className={`chip chip-${a.sentiment}`}>
                              {a.aspect} · {a.sentiment}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>

                <div className="pagination">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="muted-text">
                    Page {page} of {feedbackData.totalPages || 1}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page >= (feedbackData.totalPages || 1)}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
