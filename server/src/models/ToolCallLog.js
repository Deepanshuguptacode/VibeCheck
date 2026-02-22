const mongoose = require('mongoose');

const toolCallLogSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    toolName: {
      type: String,
      required: true,
    },
    parameters: {
      type: mongoose.Schema.Types.Mixed,
    },
    result: {
      type: mongoose.Schema.Types.Mixed,
    },
    success: {
      type: Boolean,
      default: true,
    },
    errorMessage: String,
    latencyMs: {
      type: Number,
    },
  },
  {
    timestamps: true,
  }
);

toolCallLogSchema.index({ userId: 1, createdAt: -1 });
toolCallLogSchema.index({ toolName: 1, createdAt: -1 });

module.exports = mongoose.model('ToolCallLog', toolCallLogSchema);
