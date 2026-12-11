/**
 * Cache Strategy (AspectLens Analytics):
 * - Pattern: Cache-aside. Callers check Redis first via `getJson(key)`; on a miss,
 *   they compute the result from MongoDB / Gemini and populate Redis via `setJson(key, data, 300)`.
 * - TTL: 300 seconds (5 minutes) by default so stale aggregates expire naturally.
 * - Per-user keys: All analytics keys are scoped by `userId`:
 *   `analytics:{userId}:{product}:{category}:heatmap|summary`
 * - Invalidation: Whenever a user creates, updates, deletes, or retries feedback,
 *   `delByPrefix(userId)` iterates with `SCAN` (`analytics:{userId}:*`) and deletes
 *   matching keys without blocking Redis (never uses `KEYS`).
 * - Fail-open: Any Redis or JSON error is logged server-side and treated as a cache
 *   miss (`null` / `false`), so requests always succeed against the primary database.
 */

const DEFAULT_TTL_SECONDS = 300;

function buildAnalyticsKey({ userId, product, category, type }) {
  const safeProduct = product && String(product).trim() ? String(product).trim() : 'all';
  const safeCategory = category && String(category).trim() ? String(category).trim() : 'all';
  return `analytics:${userId}:${safeProduct}:${safeCategory}:${type}`;
}

function createCacheService(cache) {
  async function getJson(key) {
    if (!cache || typeof cache.get !== 'function') {
      return null;
    }

    try {
      const raw = await cache.get(key);
      if (raw === null || raw === undefined) {
        return null;
      }
      return JSON.parse(raw);
    } catch (err) {
      console.error('Cache getJson error (treating as miss):', err.message);
      return null;
    }
  }

  async function setJson(key, value, ttlSeconds = DEFAULT_TTL_SECONDS) {
    if (!cache || typeof cache.set !== 'function') {
      return false;
    }

    try {
      const serialized = JSON.stringify(value);
      return await cache.set(key, serialized, ttlSeconds);
    } catch (err) {
      console.error('Cache setJson error (ignoring):', err.message);
      return false;
    }
  }

  async function delByPrefix(userId) {
    if (!cache || typeof cache.scan !== 'function' || typeof cache.del !== 'function') {
      return 0;
    }

    const pattern = `analytics:${userId}:*`;
    let cursor = '0';
    let deletedCount = 0;

    try {
      do {
        const result = await cache.scan(cursor, pattern, 100);
        if (!Array.isArray(result) || result.length < 2) {
          break;
        }
        const [nextCursor, keys] = result;
        cursor = String(nextCursor);

        if (Array.isArray(keys)) {
          for (const key of keys) {
            const ok = await cache.del(key);
            if (ok) deletedCount += 1;
          }
        }
      } while (cursor !== '0');
    } catch (err) {
      console.error('Cache delByPrefix error (ignoring):', err.message);
    }

    return deletedCount;
  }

  return {
    getJson,
    setJson,
    delByPrefix,
  };
}

module.exports = {
  DEFAULT_TTL_SECONDS,
  buildAnalyticsKey,
  createCacheService,
};
