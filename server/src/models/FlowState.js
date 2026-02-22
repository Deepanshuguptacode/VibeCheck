const mongoose = require('mongoose');

const flowStateSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    flowName: {
      type: String,
      enum: ['movie', 'friends', 'exam', 'latenight'],
      required: true,
    },
    currentStep: {
      type: Number,
      default: 0,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: Date,
    outcome: {
      type: String,
      enum: ['positive', 'neutral', 'negative', 'abandoned', 'in_progress'],
      default: 'in_progress',
    },
    interventionData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
      // Stores flow-specific data:
      //   movie: { clipSuggested, genre, watched, reaction }
      //   friends: { memeSent, sharedWithFriend, followUpResponse }
      //   exam: { subject, topics, studyPlan, hoursAvailable, postExamReaction }
      //   latenight: { subIntent, pomodoroSet, sleepNudgeSent }
    },
    abTestGroup: {
      type: String,
      default: 'control',
    },
    preMoodScore: Number,
    postMoodScore: Number,
  },
  {
    timestamps: true,
  }
);

flowStateSchema.index({ userId: 1, flowName: 1, createdAt: -1 });
flowStateSchema.index({ flowName: 1, outcome: 1 }); // For A/B testing queries

module.exports = mongoose.model('FlowState', flowStateSchema);
