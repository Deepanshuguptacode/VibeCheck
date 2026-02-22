const mongoose = require('mongoose');
const crypto = require('crypto');

const userSchema = new mongoose.Schema(
  {
    anonymizedId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    telegramChatId: {
      type: String,
      required: true,
      unique: true,
      // Stored as SHA-256 hash in production
    },
    college: {
      type: String,
      default: 'unknown',
    },
    semester: {
      type: Number,
      min: 1,
      max: 10,
      default: 1,
    },
    preferredLang: {
      type: String,
      enum: ['en', 'hi', 'hinglish'],
      default: 'hinglish',
    },
    riskLevel: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
    },
    riskScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    trendLabel: {
      type: String,
      enum: ['improving', 'stable', 'declining', 'rapid_decline'],
      default: 'stable',
    },
    sleepPattern: {
      type: String,
      enum: ['healthy', 'irregular', 'consistent_late', 'unknown'],
      default: 'unknown',
    },
    lastActive: {
      type: Date,
      default: Date.now,
    },
    consentGiven: {
      type: Boolean,
      default: false,
    },
    consentDate: Date,
    flowState: {
      activeFlow: {
        type: String,
        enum: ['none', 'movie', 'friends', 'exam', 'latenight'],
        default: 'none',
      },
      currentStep: { type: Number, default: 0 },
      flowData: { type: mongoose.Schema.Types.Mixed, default: {} },
      startedAt: Date,
    },
    examSchedule: [
      {
        subject: String,
        date: Date,
        topics: [String],
        prepStatus: {
          type: String,
          enum: ['not_started', 'in_progress', 'revision', 'done'],
          default: 'not_started',
        },
      },
    ],
    careerGoals: [
      {
        goal: String,
        category: {
          type: String,
          enum: ['placement', 'higher_education', 'skill', 'internship', 'project', 'research', 'other'],
          default: 'other',
        },
        status: {
          type: String,
          enum: ['planned', 'in_progress', 'completed', 'dropped'],
          default: 'planned',
        },
        deadline: Date,
        notes: String,
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    researchPapers: [
      {
        title: String,
        status: {
          type: String,
          enum: ['idea', 'literature_review', 'writing', 'submitted', 'published', 'dropped'],
          default: 'idea',
        },
        deadline: Date,
        notes: String,
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    productivityScore: {
      type: Number,
      min: 0,
      max: 10,
      default: 5,
    },
    dashboardNotes: {
      type: String,
      default: '',
    },
    onboardedAt: {
      type: Date,
      default: Date.now,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    deletedAt: Date,
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual: days since last active
userSchema.virtual('daysSinceActive').get(function () {
  return Math.floor((Date.now() - this.lastActive) / (1000 * 60 * 60 * 24));
});

// Static: create anonymized ID from telegram chat ID
userSchema.statics.createAnonymizedId = function (telegramChatId) {
  const salt = process.env.JWT_ACCESS_SECRET || 'vibecheck-salt';
  return crypto
    .createHash('sha256')
    .update(`${telegramChatId}:${salt}`)
    .digest('hex')
    .substring(0, 16);
};

// Index for DS queries
userSchema.index({ riskLevel: 1, lastActive: -1 });
userSchema.index({ isActive: 1, lastActive: -1 });

module.exports = mongoose.model('User', userSchema);
