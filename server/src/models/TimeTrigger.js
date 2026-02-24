/**
 * TimeTrigger Model — Scheduled proactive messages
 * Created by LLM via function calling during conversations
 * Processed by cron job every minute
 */

const mongoose = require('mongoose');
const timeHelper = require('../utils/timeHelper');

const timeTriggerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    triggerType: {
      type: String,
      enum: [
        'sleep_checkin',      // "Going to sleep" → check after wake time
        'wake_up',            // Morning wake-up greeting
        'study_reminder',     // "Exam tomorrow" → remind to study
        'mood_checkin',       // General mood follow-up after X hours
        'break_reminder',     // Remind to take a break during study session
        'exam_prep',          // Exam-day morning motivation
        'custom',             // LLM-decided custom trigger
        'pattern_learned',    // Auto-detected from user's time patterns
        'rule_engine',        // Created by the proactive rule engine
      ],
      required: true,
    },
    triggerAt: {
      type: Date,
      required: true,
      index: true,
    },
    message: {
      type: String,
      required: true,
      // The message to send to the user
    },
    context: {
      type: String,
      // Why this trigger was created (for logging/debugging)
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'cancelled', 'failed'],
      default: 'pending',
      index: true,
    },
    channel: {
      type: String,
      enum: ['telegram', 'web', 'both'],
      default: 'telegram',
    },
    sentAt: Date,
    failReason: String,
    recurring: {
      type: Boolean,
      default: false,
    },
    recurrencePattern: {
      type: String,
      enum: ['daily', 'weekdays', 'weekends', 'weekly', null],
      default: null,
    },
    createdBy: {
      type: String,
      enum: ['llm', 'system', 'pattern_engine', 'rule_engine'],
      default: 'llm',
    },
  },
  {
    timestamps: true,
  }
);

// Index for the cron job: find pending triggers that are due
timeTriggerSchema.index({ status: 1, triggerAt: 1 });

// Static: get pending triggers that are due now
timeTriggerSchema.statics.getDueTriggers = async function () {
  return this.find({
    status: 'pending',
    triggerAt: { $lte: timeHelper.getCurrentTime() },
  })
    .populate('userId', 'telegramChatId anonymizedId isActive')
    .lean();
};

// Static: create a trigger from LLM function call
timeTriggerSchema.statics.createFromLLM = async function (userId, triggerType, triggerAt, message, context = '', channel = 'telegram', recurring = false, recurrencePattern = null) {
  return this.create({
    userId,
    triggerType,
    triggerAt: new Date(triggerAt),
    message,
    context,
    channel,
    recurring,
    recurrencePattern,
    createdBy: 'llm',
  });
};

// Static: get upcoming triggers for a user
timeTriggerSchema.statics.getUpcoming = async function (userId, limit = 10) {
  return this.find({
    userId,
    status: 'pending',
    triggerAt: { $gte: timeHelper.getCurrentTime() },
  })
    .sort({ triggerAt: 1 })
    .limit(limit)
    .lean();
};

// Static: cancel all pending triggers for a user
timeTriggerSchema.statics.cancelAll = async function (userId) {
  return this.updateMany(
    { userId, status: 'pending' },
    { $set: { status: 'cancelled' } }
  );
};

module.exports = mongoose.model('TimeTrigger', timeTriggerSchema);
