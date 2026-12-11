const express = require('express');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const adminController = require('../controllers/adminController');

function createAdminRouter() {
  const router = express.Router();

  router.get('/stats', authenticate, requireRole('admin'), adminController.getStats);

  return router;
}

module.exports = { createAdminRouter };
