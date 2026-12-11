const Redis = require('ioredis');
const { env } = require('./env');

function createNoopCache() {
  return {
    isReady: () => false,
    get: async () => null,
    set: async () => false,
    del: async () => false,
    scan: async () => ['0', []],
    incr: async () => null,
    expire: async () => false,
    disconnect: async () => {},
  };
}

async function connectRedis(url = env.REDIS_URL) {
  if (!url) {
    console.warn('REDIS_URL not set; continuing without Redis cache');
    return null;
  }

  const client = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: 500,
    retryStrategy: (times) => {
      if (times > 2) return null;
      return Math.min(times * 200, 1000);
    },
  });

  client.on('error', (err) => {
    console.error('Redis error:', err.message);
  });

  try {
    await client.connect();
    console.log('Redis connected');
    return client;
  } catch (err) {
    console.warn(`Redis unavailable (${err.message}); continuing without Redis cache`);
    try {
      client.disconnect();
    } catch {
      // ignore cleanup errors
    }
    return null;
  }
}

function createCache(client) {
  if (!client) {
    return createNoopCache();
  }

  return {
    isReady: () => client.status === 'ready',
    async get(key) {
      if (client.status !== 'ready') return null;
      try {
        return await client.get(key);
      } catch (err) {
        console.error('Redis get failed:', err.message);
        return null;
      }
    },
    async set(key, value, ttlSeconds) {
      if (client.status !== 'ready') return false;
      try {
        if (ttlSeconds) {
          await client.set(key, value, 'EX', ttlSeconds);
        } else {
          await client.set(key, value);
        }
        return true;
      } catch (err) {
        console.error('Redis set failed:', err.message);
        return false;
      }
    },
    async del(key) {
      if (client.status !== 'ready') return false;
      try {
        await client.del(key);
        return true;
      } catch (err) {
        console.error('Redis del failed:', err.message);
        return false;
      }
    },
    async scan(cursor = '0', matchPattern = '*', count = 100) {
      if (client.status !== 'ready') return ['0', []];
      try {
        return await client.scan(cursor, 'MATCH', matchPattern, 'COUNT', count);
      } catch (err) {
        console.error('Redis scan failed:', err.message);
        return ['0', []];
      }
    },
    async incr(key) {
      if (client.status !== 'ready') return null;
      try {
        return await client.incr(key);
      } catch (err) {
        console.error('Redis incr failed:', err.message);
        return null;
      }
    },
    async expire(key, ttlSeconds) {
      if (client.status !== 'ready') return false;
      try {
        await client.expire(key, ttlSeconds);
        return true;
      } catch (err) {
        console.error('Redis expire failed:', err.message);
        return false;
      }
    },
    async disconnect() {
      try {
        await client.quit();
      } catch {
        client.disconnect();
      }
    },
  };
}

module.exports = { connectRedis, createCache, createNoopCache };
