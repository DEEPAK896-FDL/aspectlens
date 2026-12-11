const express = require('express');
const { authenticate } = require('../middleware/auth');
const { aiRateLimit } = require('../middleware/rateLimit');
const analyticsController = require('../controllers/analyticsController');

function createAnalyticsRouter() {
  const router = express.Router();

  router.use(authenticate);

  router.get('/heatmap', analyticsController.heatmap);
  router.get('/summary', aiRateLimit, analyticsController.summary);

  return router;
}

module.exports = { createAnalyticsRouter };
