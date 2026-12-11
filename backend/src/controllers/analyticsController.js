const { z } = require('zod');
const analyticsService = require('../services/analyticsService');

const analyticsQuerySchema = z.object({
  product: z.string().trim().optional(),
  category: z.string().trim().optional(),
});

async function heatmap(req, res, next) {
  try {
    const { product, category } = analyticsQuerySchema.parse(req.query);
    const result = await analyticsService.getHeatmap({
      userId: req.user.id,
      product,
      category,
      cache: req.app.locals.cache,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function summary(req, res, next) {
  try {
    const { product, category } = analyticsQuerySchema.parse(req.query);
    const result = await analyticsService.getSummary({
      userId: req.user.id,
      product,
      category,
      ai: req.app.locals.ai,
      cache: req.app.locals.cache,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = { heatmap, summary };
