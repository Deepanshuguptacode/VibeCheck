/**
 * Admin Dashboard API Routes
 * All routes require admin JWT authentication
 */

const express = require('express');
const router = express.Router();
const { authMiddleware, requireRole } = require('../middleware/auth');
const { validate, paginationSchema, crisisResolveSchema } = require('../middleware/validator');
const {
  User,
  Message,
  MoodHistory,
  CrisisAlert,
  FlowState,
  InstitutionInsight,
} = require('../models');

// All routes require authentication
router.use(authMiddleware);

// ── Dashboard Overview ──
router.get('/overview', async (req, res) => {
  try {
    const collegeId = req.admin.collegeId;

    const [
      totalUsers,
      activeUsers,
      riskDistribution,
      openCrises,
      recentFlows,
    ] = await Promise.all([
      User.countDocuments({ isActive: true }),
      User.countDocuments({
        isActive: true,
        lastActive: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      }),
      User.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$riskLevel', count: { $sum: 1 } } },
      ]),
      CrisisAlert.countDocuments({ status: 'open' }),
      FlowState.aggregate([
        {
          $match: {
            createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
          },
        },
        { $group: { _id: '$flowName', count: { $sum: 1 } } },
      ]),
    ]);

    const riskMap = { low: 0, medium: 0, high: 0, critical: 0 };
    riskDistribution.forEach((r) => {
      riskMap[r._id] = r.count;
    });

    const flowMap = { movie: 0, friends: 0, exam: 0, latenight: 0 };
    recentFlows.forEach((f) => {
      flowMap[f._id] = f.count;
    });

    res.json({
      totalUsers,
      activeUsers,
      riskDistribution: riskMap,
      openCrises,
      flowDistribution: flowMap,
    });
  } catch (error) {
    console.error('❌ Overview error:', error);
    res.status(500).json({ error: 'Failed to fetch overview' });
  }
});

// ── User Profile (Anonymized) ──
router.get('/users/:id/profile', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-telegramChatId -__v')
      .lean();

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// ── User Mood History ──
router.get('/users/:id/mood-history', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const history = await MoodHistory.find({
      userId: req.params.id,
      date: { $gte: since },
    })
      .sort({ date: 1 })
      .lean();

    res.json({ history, days });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch mood history' });
  }
});

// ── Crisis Alerts List ──
router.get('/crisis-alerts', validate(paginationSchema, 'query'), async (req, res) => {
  try {
    const { page = 1, limit = 20, severity, status } = req.query;

    const filter = {};
    if (severity) filter.severity = severity;
    if (status) filter.status = status;

    const [alerts, total] = await Promise.all([
      CrisisAlert.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      CrisisAlert.countDocuments(filter),
    ]);

    res.json({
      alerts,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch crisis alerts' });
  }
});

// ── Resolve Crisis Alert ──
router.patch(
  '/crisis/:id/resolve',
  requireRole('counselor', 'super_admin'),
  validate(crisisResolveSchema),
  async (req, res) => {
    try {
      const alert = await CrisisAlert.findById(req.params.id);
      if (!alert) {
        return res.status(404).json({ error: 'Alert not found' });
      }

      alert.status = 'resolved';
      alert.resolvedAt = new Date();
      alert.counselorId = req.admin._id;
      alert.resolutionNotes = req.body.resolutionNotes;
      await alert.save();

      // Update user risk level if resolved
      await User.findByIdAndUpdate(alert.userId, { riskLevel: 'medium' });

      res.json({ alert });
    } catch (error) {
      res.status(500).json({ error: 'Failed to resolve alert' });
    }
  }
);

// ── Acknowledge Crisis Alert ──
router.patch('/crisis/:id/acknowledge', async (req, res) => {
  try {
    const alert = await CrisisAlert.findByIdAndUpdate(
      req.params.id,
      {
        status: 'acknowledged',
        acknowledgedAt: new Date(),
        counselorId: req.admin._id,
      },
      { new: true }
    );

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    res.json({ alert });
  } catch (error) {
    res.status(500).json({ error: 'Failed to acknowledge alert' });
  }
});

// ── Institutional Insights ──
router.get('/insights', async (req, res) => {
  try {
    const weeks = parseInt(req.query.weeks) || 4;
    const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);

    const insights = await InstitutionInsight.find({
      collegeId: req.admin.collegeId,
      weekOf: { $gte: since },
    })
      .sort({ weekOf: -1 })
      .lean();

    res.json({ insights, weeks });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch insights' });
  }
});

// ── Mood Trends (Aggregated) ──
router.get('/analytics/mood-trends', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const trends = await MoodHistory.aggregate([
      { $match: { date: { $gte: since } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$date' },
          },
          avgScore: { $avg: '$score' },
          count: { $sum: 1 },
          negativeCount: {
            $sum: {
              $cond: [{ $lt: ['$score', -0.3] }, 1, 0],
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({ trends, days });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch mood trends' });
  }
});

// ── Flow Analytics ──
router.get('/analytics/flows', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [distribution, outcomes] = await Promise.all([
      FlowState.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$flowName', count: { $sum: 1 } } },
      ]),
      FlowState.aggregate([
        { $match: { createdAt: { $gte: since }, completedAt: { $ne: null } } },
        {
          $group: {
            _id: { flow: '$flowName', outcome: '$outcome' },
            count: { $sum: 1 },
            avgPreMood: { $avg: '$preMoodScore' },
            avgPostMood: { $avg: '$postMoodScore' },
          },
        },
      ]),
    ]);

    res.json({ distribution, outcomes, days });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch flow analytics' });
  }
});

// ── Risk Scores List ──
router.get('/risk-scores', async (req, res) => {
  try {
    const users = await User.find({ isActive: true })
      .select('anonymizedId riskLevel riskScore trendLabel sleepPattern lastActive semester')
      .sort({ riskScore: -1 })
      .limit(100)
      .lean();

    res.json({ users });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch risk scores' });
  }
});

module.exports = router;
