const { env, requireEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { connectRedis, createCache } = require('./config/redis');
const { createAiService } = require('./services/aiService');
const { createApp } = require('./app');

async function startServer() {
  requireEnv(['MONGO_URI', 'JWT_SECRET']);

  await connectDB(env.MONGO_URI);
  const redisClient = await connectRedis(env.REDIS_URL);
  const cache = createCache(redisClient);
  const ai = createAiService();

  const app = createApp({ ai, cache });

  const server = app.listen(env.PORT, () => {
    console.log(`AspectLens backend listening on port ${env.PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await cache.disconnect();
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
