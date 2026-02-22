/**
 * UserTimePattern Model — Learned time-based patterns
 * Auto-detected from message timestamps and conversation content
 * Powers proactive "message first" behavior
 */

const mongoose = require('mongoose');

const userTimePatternSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patternType: {
      type: String,
      enum: [
        'active_hours',       // When user is typically active
        'sleep_time',         // Usual sleep time
        'wake_time',          // Usual wake time
        'study_time',         // When user typically studies
        'stress_peak',        // When user tends to feel stressed
        'chat_peak',          // When user chats most
        'inactive_gap',       // Longest typical gap between messages
      ],
      required: true,
    },
    hourOfDay: {
      type: Number,
      min: 0,
      max: 23,
      // Primary hour for this pattern (IST)
    },
    minuteOfDay: {
      type: Number,
      min: 0,
      max: 59,
      default: 0,
    },
    dayOfWeek: {
      type: [Number],
      // 0=Sun, 1=Mon, ... 6=Sat. Empty = every day
      default: [],
    },
    confidence: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.5,
    },
    sampleCount: {
      type: Number,
      default: 1,
      // How many data points contributed to this pattern
    },
    lastOccurrence: {
      type: Date,
      default: Date.now,
    },
    autoTriggerEnabled: {
      type: Boolean,
      default: false,
      // Whether we should auto-create triggers based on this pattern
    },
    triggerMessage: {
      type: String,
      // Default message to send when this pattern triggers
    },
  },
  {
    timestamps: true,
  }
);

// Compound index
userTimePatternSchema.index({ userId: 1, patternType: 1 });

// Static: update or create a pattern based on observed data
userTimePatternSchema.statics.recordObservation = async function (userId, patternType, hourOfDay, minuteOfDay = 0, dayOfWeek = null) {
  const existing = await this.findOne({ userId, patternType });

  if (existing) {
    // Running average of time
    const totalSamples = existing.sampleCount + 1;
    const avgHour = Math.round((existing.hourOfDay * existing.sampleCount + hourOfDay) / totalSamples);
    const avgMinute = Math.round((existing.minuteOfDay * existing.sampleCount + minuteOfDay) / totalSamples);

    // Increase confidence as more samples come in (caps at 0.95)
    const newConfidence = Math.min(0.95, 0.3 + (totalSamples * 0.05));

    const update = {
      hourOfDay: avgHour,
      minuteOfDay: avgMinute,
      sampleCount: totalSamples,
      confidence: newConfidence,
      lastOccurrence: new Date(),
    };

    if (dayOfWeek !== null && !existing.dayOfWeek.includes(dayOfWeek)) {
      update.$addToSet = { dayOfWeek };
    }

    return this.findByIdAndUpdate(existing._id, { $set: update }, { new: true });
  }

  return this.create({
    userId,
    patternType,
    hourOfDay,
    minuteOfDay,
    dayOfWeek: dayOfWeek !== null ? [dayOfWeek] : [],
    confidence: 0.3,
    sampleCount: 1,
  });
};

// Static: get all patterns for a user
userTimePatternSchema.statics.getPatterns = async function (userId) {
  return this.find({ userId }).sort({ patternType: 1 }).lean();
};

// Static: get high-confidence patterns for auto-triggering
userTimePatternSchema.statics.getAutoTriggerPatterns = async function (userId) {
  return this.find({
    userId,
    confidence: { $gte: 0.6 },
    autoTriggerEnabled: true,
  }).lean();
};

module.exports = mongoose.model('UserTimePattern', userTimePatternSchema);
