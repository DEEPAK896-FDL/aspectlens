const mongoose = require('mongoose');
const User = require('../models/User');

async function getStats() {
  const totalUsers = await User.countDocuments();

  const Feedback = mongoose.models.Feedback;
  if (!Feedback) {
    return {
      totalUsers,
      totalFeedback: 0,
      countsBySentiment: {
        positive: 0,
        neutral: 0,
        negative: 0,
      },
    };
  }

  const [totalFeedback, sentimentAgg] = await Promise.all([
    Feedback.countDocuments(),
    Feedback.aggregate([
      { $group: { _id: '$sentiment', count: { $sum: 1 } } },
    ]),
  ]);

  const countsBySentiment = {
    positive: 0,
    neutral: 0,
    negative: 0,
  };

  for (const entry of sentimentAgg) {
    if (entry._id && Object.prototype.hasOwnProperty.call(countsBySentiment, entry._id)) {
      countsBySentiment[entry._id] = entry.count;
    }
  }

  return {
    totalUsers,
    totalFeedback,
    countsBySentiment,
  };
}

module.exports = { getStats };
