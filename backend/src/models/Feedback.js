const mongoose = require('mongoose');

const aspectSchema = new mongoose.Schema(
  {
    aspect: {
      type: String,
      required: true,
      trim: true,
    },
    sentiment: {
      type: String,
      enum: ['positive', 'neutral', 'negative'],
      required: true,
    },
  },
  { _id: false }
);

const feedbackSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  product: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    required: true,
    trim: true,
  },
  text: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000,
  },
  rating: {
    type: Number,
    min: 1,
    max: 5,
  },
  status: {
    type: String,
    enum: ['analyzed', 'pending_analysis'],
    default: 'pending_analysis',
  },
  sentiment: {
    type: String,
    enum: ['positive', 'neutral', 'negative'],
  },
  aspects: {
    type: [aspectSchema],
    default: [],
  },
  issue: {
    type: String,
    trim: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

feedbackSchema.index({ userId: 1, product: 1, category: 1 });

const Feedback = mongoose.model('Feedback', feedbackSchema);

module.exports = Feedback;
