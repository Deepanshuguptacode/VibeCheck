const mongoose = require('mongoose');

const institutionInsightSchema = new mongoose.Schema(
  {
    collegeId: {
      type: String,
      required: true,
      index: true,
    },
    weekOf: {
      type: Date,
      required: true,
    },
    clusterCount: {
      type: Number,
      default: 0,
    },
    clusters: [
      {
        clusterId: Number,
        size: Number,
        avgRiskScore: Number,
        dominantStressor: String,
        description: String, // Gemini-generated label
        sentimentAvg: Number,
      },
    ],
    avgRiskScore: {
      type: Number,
      default: 0,
    },
    dominantStressors: [String],
    reportText: {
      type: String, // Gemini 2.5 Pro generated narrative
    },
    totalActiveUsers: Number,
    crisisCount: Number,
    flowDistribution: {
      movie: { type: Number, default: 0 },
      friends: { type: Number, default: 0 },
      exam: { type: Number, default: 0 },
      latenight: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
  }
);

institutionInsightSchema.index({ collegeId: 1, weekOf: -1 });

module.exports = mongoose.model('InstitutionInsight', institutionInsightSchema);
