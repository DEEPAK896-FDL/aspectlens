const adminService = require('../services/adminService');

async function getStats(req, res, next) {
  try {
    const stats = await adminService.getStats();
    res.status(200).json(stats);
  } catch (err) {
    next(err);
  }
}

module.exports = { getStats };
