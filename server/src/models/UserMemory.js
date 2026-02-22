/**
 * UserMemory Model — Stores learned facts about users
 * Extracted by LLM every ~8 messages via function calling
 * Powers the "interaction-first" memory system
 */

const mongoose = require('mongoose');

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
    grouped[mem.category].push(`${mem.key}: ${mem.value}`);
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
userMemorySchema.statics.upsertMemory = async function (userId, category, key, value, confidence = 0.8, source = 'llm_extraction', extractedFrom = '') {
  return this.findOneAndUpdate(
    { userId, category, key },
    {
      $set: {
        value,
        confidence,
        source,
        extractedFrom,
        lastConfirmed: new Date(),
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
};

module.exports = mongoose.model('UserMemory', userMemorySchema);
