const mongoose = require('mongoose');
const Feedback = require('../models/Feedback');
const { AppError } = require('../middleware/errorHandler');
const { AIServiceError } = require('./aiService');
const { buildAnalyticsKey, createCacheService } = require('./cacheService');

function shapeHeatmapRows(aggRows) {
  const byAspect = new Map();

  for (const row of Array.isArray(aggRows) ? aggRows : []) {
    const aspect = row?._id?.aspect;
    const sentiment = row?._id?.sentiment;
    const count = Number(row?.count) || 0;

    if (!aspect || !['positive', 'neutral', 'negative'].includes(sentiment)) {
      continue;
    }

    if (!byAspect.has(aspect)) {
      byAspect.set(aspect, {
        aspect,
        positive: 0,
        neutral: 0,
        negative: 0,
        total: 0,
      });
    }

    const entry = byAspect.get(aspect);
    entry[sentiment] += count;
    entry.total += count;
  }

  return Array.from(byAspect.values()).sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.aspect.localeCompare(b.aspect);
  });
}

function shapeSentimentBreakdown(aggRows) {
  const counts = {
    positive: 0,
    neutral: 0,
    negative: 0,
  };

  for (const row of Array.isArray(aggRows) ? aggRows : []) {
    const sentiment = row?._id;
    const count = Number(row?.count) || 0;
    if (sentiment && Object.prototype.hasOwnProperty.call(counts, sentiment)) {
      counts[sentiment] += count;
    }
  }

  return counts;
}

function buildMatchFilter({ userId, product, category }) {
  const match = {
    userId: mongoose.Types.ObjectId.isValid(userId)
      ? new mongoose.Types.ObjectId(userId)
      : userId,
    status: 'analyzed',
  };

  if (product) {
    match.product = product;
  }
  if (category) {
    match.category = category;
  }

  return match;
}

async function getHeatmap({ userId, product, category, cache }) {
  const cacheService = createCacheService(cache);
  const cacheKey = buildAnalyticsKey({ userId, product, category, type: 'heatmap' });

  const cached = await cacheService.getJson(cacheKey);
  if (cached) {
    return cached;
  }

  const match = buildMatchFilter({ userId, product, category });

  const [aspectAgg, sentimentAgg] = await Promise.all([
    Feedback.aggregate([
      { $match: match },
      { $unwind: '$aspects' },
      {
        $group: {
          _id: {
            aspect: '$aspects.aspect',
            sentiment: '$aspects.sentiment',
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Feedback.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$sentiment',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const result = {
    aspects: shapeHeatmapRows(aspectAgg),
    sentimentBreakdown: shapeSentimentBreakdown(sentimentAgg),
  };

  await cacheService.setJson(cacheKey, result);
  return result;
}

async function getSummary({ userId, product, category, ai, cache }) {
  const cacheService = createCacheService(cache);
  const cacheKey = buildAnalyticsKey({ userId, product, category, type: 'summary' });

  const cached = await cacheService.getJson(cacheKey);
  if (cached) {
    return cached;
  }

  if (!ai || typeof ai.summarizeIssues !== 'function') {
    throw new AppError('AI service is currently unavailable', 503, 'AI_UNAVAILABLE');
  }

  const match = buildMatchFilter({ userId, product, category });
  match.issue = { $exists: true, $nin: ['', null] };

  const docs = await Feedback.find(match)
    .sort({ createdAt: -1 })
    .limit(30)
    .select('issue');

  const issues = docs
    .map((doc) => (typeof doc.issue === 'string' ? doc.issue.trim() : ''))
    .filter(Boolean);

  let aiResult;
  try {
    aiResult = await ai.summarizeIssues(issues);
  } catch (err) {
    if (err instanceof AIServiceError || err?.name === 'AIServiceError') {
      throw new AppError('AI service is currently unavailable', 503, 'AI_UNAVAILABLE');
    }
    throw err;
  }

  const result = {
    summary: aiResult.summary,
    topIssues: aiResult.topIssues,
    issueCount: issues.length,
  };

  await cacheService.setJson(cacheKey, result);
  return result;
}

module.exports = {
  shapeHeatmapRows,
  shapeSentimentBreakdown,
  getHeatmap,
  getSummary,
};
