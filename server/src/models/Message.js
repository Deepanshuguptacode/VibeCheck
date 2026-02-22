const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ['incoming', 'outgoing'],
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    sentimentScore: {
      type: Number,
      min: -1,
      max: 1,
      default: 0,
    },
    sentimentLabel: {
      type: String,
      enum: [
        'very_negative',
        'negative',
        'neutral',
        'positive',
        'very_positive',
      ],
      default: 'neutral',
    },
    intent: {
      type: String,
      default: 'general',
    },
    topics: [
      {
        type: String,
        enum: [
          'exam',
          'friends',
          'family',
          'sleep',
          'food',
          'health',
          'relationship',
          'placement',
          'hostel',
          'homesick',
          'career',
          'finance',
          'general',
          'crisis',
        ],
      },
    ],
    flowTriggered: {
      type: String,
      enum: ['none', 'movie', 'friends', 'exam', 'latenight'],
      default: 'none',
    },
    embedding: {
      type: [Number],
      // 768-dimensional vector from Gemini text-embedding-004
      // Stored for MongoDB Atlas Vector Search
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for efficient conversation retrieval
messageSchema.index({ userId: 1, createdAt: -1 });

// Index for DS layer timestamp analysis
messageSchema.index({ userId: 1, direction: 1, createdAt: -1 });

// Atlas Vector Search index is created via Atlas UI/CLI, not Mongoose
// The field 'embedding' is used for vector search queries

module.exports = mongoose.model('Message', messageSchema);
