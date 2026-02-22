/**
 * Data Science Service Routes
 * Internal API for the Python DS microservice to read/write data
 */

const express = require('express');
const router = express.Router();
const { User, MoodHistory, Message, FlowState, CrisisAlert } = require('../models');

// Simple API key auth for internal service communication
const dsAuth = (req, res, next) => {
  // In production, use a proper service-to-service auth
  // For dev, allow all or use a simple key
  const key = req.headers['x-ds-api-key'];
  if (process.env.NODE_ENV === 'production' && key !== process.env.DS_API_KEY) {
    return res.status(403).json({ error: 'Unauthorized DS service request' });
  }
  next();
};

router.use(dsAuth);

// ── Get active users for nightly analysis ──
router.get('/active-users', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const users = await User.find({
      isActive: true,
      lastActive: { $gte: since },
    })
      .select('_id anonymizedId riskLevel riskScore trendLabel sleepPattern semester lastActive')
      .lean();

    res.json({ users, count: users.length });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active users' });
  }
});

// ── Get mood history for a user ──
router.get('/users/:id/mood-data', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const moods = await MoodHistory.find({
      userId: req.params.id,
      date: { $gte: since },
    })
      .sort({ date: 1 })
      .lean();

    res.json({ moods });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch mood data' });
  }
});

// ── Get message timestamps for sleep analysis ──
router.get('/users/:id/timestamps', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 14;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const messages = await Message.find({
      userId: req.params.id,
      direction: 'incoming',
      createdAt: { $gte: since },
    })
      .select('createdAt')
      .sort({ createdAt: 1 })
      .lean();

    const timestamps = messages.map((m) => m.createdAt.toISOString());
    res.json({ timestamps });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch timestamps' });
  }
});

// ── Get message topics for isolation scoring ──
router.get('/users/:id/topics', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 14;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const messages = await Message.find({
      userId: req.params.id,
      direction: 'incoming',
      createdAt: { $gte: since },
    })
      .select('topics sentimentScore createdAt')
      .sort({ createdAt: 1 })
      .lean();

    res.json({ messages });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch topics' });
  }
});

// ── Get session frequency data ──
router.get('/users/:id/sessions', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const sessions = await Message.aggregate([
      {
        $match: {
          userId: require('mongoose').Types.ObjectId.createFromHexString(req.params.id),
          direction: 'incoming',
          createdAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({ sessions });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch session data' });
  }
});

// ── Write back computed risk scores ──
router.post('/write-scores', async (req, res) => {
  try {
    const { scores } = req.body;
    // scores: [{ userId, riskScore, riskLevel, trendLabel, sleepPattern }]

    if (!Array.isArray(scores)) {
      return res.status(400).json({ error: 'scores must be an array' });
    }

    let updated = 0;
    for (const score of scores) {
      const updateFields = {};
      if (score.riskScore !== undefined) updateFields.riskScore = score.riskScore;
      if (score.riskLevel) updateFields.riskLevel = score.riskLevel;
      if (score.trendLabel) updateFields.trendLabel = score.trendLabel;
      if (score.sleepPattern) updateFields.sleepPattern = score.sleepPattern;

      await User.findByIdAndUpdate(score.userId, updateFields);
      updated++;
    }

    res.json({ updated, total: scores.length });
  } catch (error) {
    res.status(500).json({ error: 'Failed to write scores' });
  }
});

// ── Write institution insights ──
router.post('/write-insights', async (req, res) => {
  try {
    const { InstitutionInsight } = require('../models');
    const insight = await InstitutionInsight.create(req.body);
    res.status(201).json({ insight });
  } catch (error) {
    res.status(500).json({ error: 'Failed to write insights' });
  }
});

// ── Get flow state history for A/B testing ──
router.get('/flow-history', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const flows = await FlowState.find({
      createdAt: { $gte: since },
      completedAt: { $ne: null },
    })
      .select('flowName outcome abTestGroup preMoodScore postMoodScore createdAt completedAt')
      .lean();

    res.json({ flows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch flow history' });
  }
});

module.exports = router;
