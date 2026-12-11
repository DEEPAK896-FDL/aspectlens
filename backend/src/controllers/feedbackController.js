const mongoose = require('mongoose');
const { z } = require('zod');
const feedbackService = require('../services/feedbackService');

const listQuerySchema = z.object({
  product: z.string().trim().optional(),
  category: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

const createBodySchema = z.object({
  product: z.string().trim().min(1, 'Product is required').max(100),
  category: z.string().trim().min(1, 'Category is required').max(100),
  text: z.string().trim().min(1, 'Text is required').max(1000, 'Text must be at most 1000 characters'),
  rating: z.number().int().min(1).max(5).optional(),
});

const updateBodySchema = createBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const idParamSchema = z.object({
  id: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid feedback ID'),
});

async function list(req, res, next) {
  try {
    const query = listQuerySchema.parse(req.query);
    const result = await feedbackService.listFeedback({
      userId: req.user.id,
      ...query,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const data = createBodySchema.parse(req.body);
    const result = await feedbackService.createFeedback({
      userId: req.user.id,
      data,
      ai: req.app.locals.ai,
      cache: req.app.locals.cache,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function retryPending(req, res, next) {
  try {
    const result = await feedbackService.retryPending({
      userId: req.user.id,
      ai: req.app.locals.ai,
      cache: req.app.locals.cache,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const { id } = idParamSchema.parse(req.params);
    const data = updateBodySchema.parse(req.body);
    const feedback = await feedbackService.updateFeedback({
      id,
      userId: req.user.id,
      data,
      cache: req.app.locals.cache,
    });
    res.status(200).json(feedback);
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = idParamSchema.parse(req.params);
    const result = await feedbackService.deleteFeedback({
      id,
      userId: req.user.id,
      cache: req.app.locals.cache,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  create,
  retryPending,
  update,
  remove,
};
