const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { env } = require('./config/env');
const { createNoopCache } = require('./config/redis');
const { createHealthRouter } = require('./routes/health');
const { createAuthRouter } = require('./routes/auth');
const { createAdminRouter } = require('./routes/admin');
const { createFeedbackRouter } = require('./routes/feedback');
const { createAnalyticsRouter } = require('./routes/analytics');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp({ ai = null, cache = createNoopCache() } = {}) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: '10kb' }));

  app.locals.ai = ai;
  app.locals.cache = cache;

  app.use('/health', createHealthRouter({ cache }));
  app.use('/api/auth', createAuthRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/feedback', createFeedbackRouter());
  app.use('/api/analytics', createAnalyticsRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
