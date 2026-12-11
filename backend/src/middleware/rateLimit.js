function createRateLimiter({ windowSeconds = 60, maxRequests = 10, prefix = 'ratelimit:ai' } = {}) {
  return async (req, res, next) => {
    const cache = req.app?.locals?.cache;
    const userId = req.user?.id;

    if (!cache || typeof cache.incr !== 'function' || !userId) {
      return next();
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const windowBucket = Math.floor(nowSeconds / windowSeconds);
    const key = `${prefix}:${userId}:${windowBucket}`;

    try {
      const count = await cache.incr(key);
      if (count === null || count === undefined) {
        return next();
      }

      if (count === 1 && typeof cache.expire === 'function') {
        await cache.expire(key, windowSeconds);
      }

      if (count > maxRequests) {
        const retryAfter = Math.max(1, windowSeconds - (nowSeconds % windowSeconds));
        res.set('Retry-After', String(retryAfter));
        return res.status(429).json({
          error: {
            message: 'Rate limit exceeded. Please try again later.',
            code: 'RATE_LIMIT_EXCEEDED',
          },
        });
      }

      return next();
    } catch (err) {
      console.error('Rate limiter error (failing open):', err.message);
      return next();
    }
  };
}

const aiRateLimit = createRateLimiter({
  windowSeconds: 60,
  maxRequests: 10,
  prefix: 'ratelimit:ai',
});

module.exports = { createRateLimiter, aiRateLimit };
