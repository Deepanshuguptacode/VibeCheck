/**
 * UserMemory Model — Stores learned facts about users
 * Extracted by LLM every ~8 messages via function calling
 * Powers the "interaction-first" memory system
 */

const mongoose = require('mongoose');
const timeHelper = require('../utils/timeHelper');

const userMemorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        'personal_info',     // name, age, hometown, etc.
        'academic',          // college, branch, semester, subjects
        'daily_routine',     // sleep time, wake time, study time, food habits
        'social',            // friends, relationships, family details
        'interests',         // hobbies, music, movies, sports
        'struggles',         // recurring problems, triggers, fears
        'goals',             // career goals, exam targets, personal milestones
        'preferences',       // communication style, language, humor type
        'health',            // physical health, exercise, diet
        'custom',            // anything else important
      ],
      required: true,
      index: true,
    },
    key: {
      type: String,
      required: true,
      // e.g., "name", "sleep_time", "best_friend", "branch"
    },
    value: {
      type: String,
      required: true,
      // e.g., "Rahul", "2:00 AM", "Priya from hostel", "CSE"
    },
    confidence: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.8,
      // How confident the LLM is about this fact
    },
    source: {
      type: String,
      enum: ['llm_extraction', 'user_explicit', 'pattern_detection'],
      default: 'llm_extraction',
    },
    extractedFrom: {
      type: String,
      // Brief context of the message that led to this extraction
    },
    lastConfirmed: {
      type: Date,
      default: Date.now,
      // Last time this fact was re-confirmed in conversation
    },
    isActive: {
      type: Boolean,
      default: true,
      // Set to false if the fact is outdated or contradicted
    },

    // ── Time-aware fields for rules engine ──

    timeValue: {
      type: Date,
      default: null,
      // The specific time/date associated with this fact
      // e.g., "college return at 3:30 PM" → 15:30 today, "exam on May 10 8PM" → May 10 20:00
      // null means the fact is time-independent (like "name" or "branch")
    },
    timeIndependent: {
      type: Boolean,
      default: true,
      // true  → fact has no time component (name, branch, hometown)
      // false → fact has a time component (college_return_time, exam date, sleep_time)
    },
    dayOfWeek: {
      type: [Number],
      default: [],
      // 0=Sunday, 1=Monday, ..., 6=Saturday
      // e.g., college days = [1,2,3,4,5] (Mon-Fri)
      // Empty = every day or not applicable
    },
    recurrenceType: {
      type: String,
      enum: ['once', 'daily', 'weekdays', 'weekends', 'weekly', null],
      default: null,
      // How often this fact repeats:
      // null  → static fact (name, branch)
      // once  → one-time event (exam on May 10)
      // daily → every day (morning walk at 7 AM)
      // weekdays → Mon-Fri (college at 9 AM)
      // weekends → Sat-Sun
      // weekly → specific day each week (cricket practice on Saturday)
    },
    expiresAt: {
      type: Date,
      default: null,
      // Auto-expire this fact after a certain date
      // e.g., "exam tomorrow" → expires day after tomorrow
      // null = never expires
    },
  },
  {
    timestamps: true,
  }
);

// Compound index: one key per category per user (upsert-friendly)
userMemorySchema.index({ userId: 1, category: 1, key: 1 });

// Static: get all active memories for a user
userMemorySchema.statics.getMemories = async function (userId) {
  return this.find({ userId, isActive: true })
    .sort({ category: 1, updatedAt: -1 })
    .lean();
};

// Static: get memories formatted as context string for LLM
userMemorySchema.statics.getMemoryContext = async function (userId) {
  const memories = await this.find({ userId, isActive: true }).lean();
  if (memories.length === 0) return '';

  const grouped = {};
  for (const mem of memories) {
    if (!grouped[mem.category]) grouped[mem.category] = [];
    let factLine = `${mem.key}: ${mem.value}`;
    // Append time info if fact is time-dependent
    if (!mem.timeIndependent && mem.timeValue) {
      const t = new Date(mem.timeValue);
      factLine += ` (at ${t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })})`;
    }
    if (mem.recurrenceType && mem.recurrenceType !== 'once') {
      factLine += ` [${mem.recurrenceType}]`;
    }
    if (mem.dayOfWeek && mem.dayOfWeek.length > 0) {
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      factLine += ` [${mem.dayOfWeek.map(d => dayNames[d]).join(', ')}]`;
    }
    grouped[mem.category].push(factLine);
  }

  let context = '\nREMEMBERED FACTS ABOUT THIS STUDENT:\n';
  for (const [cat, facts] of Object.entries(grouped)) {
    context += `[${cat.replace(/_/g, ' ').toUpperCase()}]\n`;
    for (const fact of facts) {
      context += `- ${fact}\n`;
    }
  }

  return context;
};

// Static: upsert a memory (update if key exists, create if not)
// Accepts optional time-aware fields: timeValue, timeIndependent, dayOfWeek, recurrenceType, expiresAt
userMemorySchema.statics.upsertMemory = async function (userId, category, key, value, confidence = 0.8, source = 'llm_extraction', extractedFrom = '', timeOpts = {}) {
  const updateFields = {
    value,
    confidence,
    source,
    extractedFrom,
    lastConfirmed: new Date(),
    isActive: true,
  };

  // Merge time-aware fields if provided
  if (timeOpts.timeValue !== undefined) {
    updateFields.timeValue = timeOpts.timeValue ? new Date(timeOpts.timeValue) : null;
    updateFields.timeIndependent = false;
  }
  if (timeOpts.timeIndependent !== undefined) {
    updateFields.timeIndependent = timeOpts.timeIndependent;
  }
  if (timeOpts.dayOfWeek !== undefined) {
    updateFields.dayOfWeek = timeOpts.dayOfWeek;
  }
  if (timeOpts.recurrenceType !== undefined) {
    updateFields.recurrenceType = timeOpts.recurrenceType;
  }
  if (timeOpts.expiresAt !== undefined) {
    updateFields.expiresAt = timeOpts.expiresAt ? new Date(timeOpts.expiresAt) : null;
  }

  return this.findOneAndUpdate(
    { userId, category, key },
    { $set: updateFields },
    { upsert: true, new: true }
  );
};

// Static: get time-aware memories (for rule engine)
userMemorySchema.statics.getTimeAwareMemories = async function (userId) {
  const now = timeHelper.getCurrentTime();
  return this.find({
    userId,
    isActive: true,
    timeIndependent: false,
    $or: [
      { expiresAt: null },
      { expiresAt: { $gte: now } },
    ],
  }).lean();
};

// Static: expire old one-time memories past their expiresAt
userMemorySchema.statics.cleanExpired = async function () {
  const now = timeHelper.getCurrentTime();
  return this.updateMany(
    {
      isActive: true,
      expiresAt: { $ne: null, $lt: now },
    },
    { $set: { isActive: false } }
  );
};

module.exports = mongoose.model('UserMemory', userMemorySchema);
