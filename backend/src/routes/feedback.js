const express = require('express');
const { authenticate } = require('../middleware/auth');
const { aiRateLimit } = require('../middleware/rateLimit');
const feedbackController = require('../controllers/feedbackController');

function createFeedbackRouter() {
  const router = express.Router();

  router.use(authenticate);

  router.get('/', feedbackController.list);
  router.post('/', aiRateLimit, feedbackController.create);
  router.post('/retry-pending', aiRateLimit, feedbackController.retryPending);
  router.put('/:id', feedbackController.update);
  router.delete('/:id', feedbackController.remove);

  return router;
}

module.exports = { createFeedbackRouter };
