const Feedback = require('../models/Feedback');
const { AppError } = require('../middleware/errorHandler');
const { AIServiceError } = require('./aiService');
const { createCacheService } = require('./cacheService');

async function invalidateUserCache(cache, userId) {
  if (!cache) return;
  await createCacheService(cache).delByPrefix(userId);
}

async function listFeedback({ userId, product, category, page = 1, limit = 10 }) {
  const filter = { userId };
  if (product) {
    filter.product = product;
  }
  if (category) {
    filter.category = category;
  }

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Feedback.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Feedback.countDocuments(filter),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function createFeedback({ userId, data, ai, cache }) {
  const baseDoc = {
    userId,
    product: data.product,
    category: data.category,
    text: data.text,
    ...(data.rating !== undefined ? { rating: data.rating } : {}),
  };

  if (ai && typeof ai.analyzeFeedback === 'function') {
    try {
      const analysis = await ai.analyzeFeedback(data.text);
      const feedback = await Feedback.create({
        ...baseDoc,
        status: 'analyzed',
        sentiment: analysis.sentiment,
        aspects: analysis.aspects,
        issue: analysis.issue,
      });
      await invalidateUserCache(cache, userId);
      return { feedback };
    } catch (err) {
      if (!(err instanceof AIServiceError || err?.name === 'AIServiceError')) {
        throw err;
      }
    }
  }

  const feedback = await Feedback.create({
    ...baseDoc,
    status: 'pending_analysis',
  });

  await invalidateUserCache(cache, userId);

  return {
    feedback,
    warning: 'AI unavailable, queued for retry',
  };
}

async function retryPending({ userId, ai, cache }) {
  const pendingItems = await Feedback.find({
    userId,
    status: 'pending_analysis',
  })
    .sort({ createdAt: 1 })
    .skip(0)
    .limit(50);

  let analyzed = 0;
  let failed = 0;
  const items = [];

  for (const item of pendingItems) {
    if (!ai || typeof ai.analyzeFeedback !== 'function') {
      failed += 1;
      continue;
    }

    try {
      const analysis = await ai.analyzeFeedback(item.text);
      const updated = await Feedback.findOneAndUpdate(
        { _id: item._id, userId },
        {
          $set: {
            status: 'analyzed',
            sentiment: analysis.sentiment,
            aspects: analysis.aspects,
            issue: analysis.issue,
          },
        },
        { new: true, runValidators: true }
      );
      analyzed += 1;
      if (updated) {
        items.push(updated);
      }
    } catch (err) {
      if (err instanceof AIServiceError || err?.name === 'AIServiceError') {
        failed += 1;
      } else {
        throw err;
      }
    }
  }

  if (analyzed > 0) {
    await invalidateUserCache(cache, userId);
  }

  return {
    totalPending: pendingItems.length,
    analyzed,
    failed,
    items,
  };
}

async function updateFeedback({ id, userId, data, cache }) {
  const updated = await Feedback.findOneAndUpdate(
    { _id: id, userId },
    { $set: data },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new AppError('Feedback not found', 404, 'NOT_FOUND');
  }

  await invalidateUserCache(cache, userId);

  return updated;
}

async function deleteFeedback({ id, userId, cache }) {
  const deleted = await Feedback.findOneAndDelete({ _id: id, userId });

  if (!deleted) {
    throw new AppError('Feedback not found', 404, 'NOT_FOUND');
  }

  await invalidateUserCache(cache, userId);

  return { deleted: true, id };
}

module.exports = {
  listFeedback,
  createFeedback,
  retryPending,
  updateFeedback,
  deleteFeedback,
};
