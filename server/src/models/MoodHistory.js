const mongoose = require('mongoose');

const moodHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
    },
    score: {
      type: Number,
      min: -1,
      max: 1,
      required: true,
    },
    label: {
      type: String,
      enum: [
        'very_negative',
        'negative',
        'neutral',
        'positive',
        'very_positive',
      ],
      required: true,
    },
    trigger: {
      type: String,
      default: 'conversation',
    },
    source: {
      type: String,
      enum: ['gemini', 'ds-layer', 'self-report'],
      default: 'gemini',
    },
    tags: [String],
  },
  {
    timestamps: true,
  }
);

// Compound index for time-series queries
moodHistorySchema.index({ userId: 1, date: -1 });

// TTL: Keep 90 days of mood history, archive older
moodHistorySchema.index({ date: 1 }, { expireAfterSeconds: 7776000 }); // 90 days

module.exports = mongoose.model('MoodHistory', moodHistorySchema);
