function createFakeCache() {
  const store = new Map();
  const expiries = new Map();

  return {
    store,
    expiries,
    isReady: () => true,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value, ttlSeconds) {
      store.set(key, value);
      if (ttlSeconds) expiries.set(key, ttlSeconds);
      return true;
    },
    async del(key) {
      expiries.delete(key);
      return store.delete(key);
    },
    async scan(cursor, matchPattern) {
      const prefix = matchPattern.endsWith('*') ? matchPattern.slice(0, -1) : matchPattern;
      const matched = Array.from(store.keys()).filter((k) => k.startsWith(prefix));
      if (cursor === '0' && matched.length > 1) {
        return ['1', matched.slice(0, 1)];
      }
      return ['0', matched];
    },
    async incr(key) {
      const next = (Number(store.get(key)) || 0) + 1;
      store.set(key, String(next));
      return next;
    },
    async expire(key, ttlSeconds) {
      expiries.set(key, ttlSeconds);
      return true;
    },
    async disconnect() {},
  };
}

module.exports = { createFakeCache };
