const express = require('express');
const mongoose = require('mongoose');

function createHealthRouter({ cache } = {}) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const redisConnected = Boolean(cache && typeof cache.isReady === 'function' && cache.isReady());

    res.status(200).json({
      status: 'ok',
      db: dbConnected ? 'connected' : 'disconnected',
      redis: redisConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

module.exports = { createHealthRouter };
