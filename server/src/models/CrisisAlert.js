const mongoose = require('mongoose');

const crisisAlertSchema = new mongoose.Schema(
  {
    anonymizedToken: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      required: true,
    },
    triggerType: {
      type: String,
      enum: ['keyword', 'gemini', 'ds-pattern', 'manual'],
      required: true,
    },
    triggerDetail: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['open', 'acknowledged', 'in_progress', 'resolved', 'false_positive'],
      default: 'open',
    },
    counselorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
    acknowledgedAt: Date,
    resolvedAt: Date,
    resolutionNotes: String,
    studentConsented: {
      type: Boolean,
      default: false,
    },
    botResponseSent: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

crisisAlertSchema.index({ status: 1, severity: 1, createdAt: -1 });
crisisAlertSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('CrisisAlert', crisisAlertSchema);
