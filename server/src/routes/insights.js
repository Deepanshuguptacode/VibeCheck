/**
 * Insights API Routes — User memory, patterns, and triggers
 * Used by the admin dashboard AND the chat interface
 */

const express = require('express');
const router = express.Router();
const { User, UserMemory, TimeTrigger, UserTimePattern } = require('../models');
const memoryService = require('../services/memoryService');
const triggerService = require('../services/triggerService');

// ── Get all users with memory/pattern stats ──
router.get('/users', async (req, res) => {
  try {
    const users = await User.find({ isActive: true })
      .select('anonymizedId telegramChatId college semester riskLevel trendLabel lastActive')
      .sort({ lastActive: -1 })
      .limit(100)
      .lean();

    // Enrich with memory/trigger counts
    const enriched = await Promise.all(
      users.map(async (user) => {
        const [memoryCount, patternCount, triggerCount] = await Promise.all([
          UserMemory.countDocuments({ userId: user._id, isActive: true }),
          UserTimePattern.countDocuments({ userId: user._id }),
          TimeTrigger.countDocuments({ userId: user._id, status: 'pending' }),
        ]);
        return {
          ...user,
          memoryCount,
          patternCount,
          pendingTriggers: triggerCount,
        };
      })
    );

    res.json({ users: enriched });
  } catch (error) {
    console.error('Insights users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ── Get full insights for a specific user ──
router.get('/users/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    const [user, summary, triggers, triggerHistory] = await Promise.all([
      User.findById(userId)
        .select('anonymizedId telegramChatId college semester riskLevel riskScore trendLabel sleepPattern lastActive preferredLang onboardedAt careerGoals researchPapers productivityScore dashboardNotes examSchedule')
        .lean(),
      memoryService.getUserInsightsSummary(userId),
      triggerService.getUpcomingTriggers(userId),
      triggerService.getTriggerHistory(userId),
    ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user,
      memories: summary,
      upcomingTriggers: triggers,
      triggerHistory,
    });
  } catch (error) {
    console.error('Insights user detail error:', error);
    res.status(500).json({ error: 'Failed to fetch user insights' });
  }
});

// ── Get memories for a user ──
router.get('/users/:userId/memories', async (req, res) => {
  try {
    const memories = await memoryService.getUserMemories(req.params.userId);
    res.json({ memories });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch memories' });
  }
});

// ── Get time patterns for a user ──
router.get('/users/:userId/patterns', async (req, res) => {
  try {
    const patterns = await memoryService.getUserPatterns(req.params.userId);
    res.json({ patterns });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch patterns' });
  }
});

// ── Get triggers for a user ──
router.get('/users/:userId/triggers', async (req, res) => {
  try {
    const [upcoming, history] = await Promise.all([
      triggerService.getUpcomingTriggers(req.params.userId),
      triggerService.getTriggerHistory(req.params.userId),
    ]);
    res.json({ upcoming, history });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch triggers' });
  }
});

// ── Delete a user and ALL their data ──
router.delete('/users/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const { Message, MoodHistory, ToolCallLog, FlowState, CrisisAlert } = require('../models');

    await Promise.all([
      User.deleteOne({ _id: userId }),
      UserMemory.deleteMany({ userId }),
      TimeTrigger.deleteMany({ userId }),
      UserTimePattern.deleteMany({ userId }),
      Message.deleteMany({ userId }).catch(() => {}),
      MoodHistory.deleteMany({ userId }).catch(() => {}),
      ToolCallLog.deleteMany({ userId }).catch(() => {}),
      FlowState.deleteMany({ userId }).catch(() => {}),
      CrisisAlert.deleteMany({ userId }).catch(() => {}),
    ]);

    res.json({ success: true, message: `User ${user.anonymizedId} and all data deleted` });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ── Cancel a trigger ──
router.delete('/triggers/:triggerId', async (req, res) => {
  try {
    const result = await triggerService.cancelTrigger(req.params.triggerId);
    if (!result) return res.status(404).json({ error: 'Trigger not found' });
    res.json({ success: true, trigger: result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to cancel trigger' });
  }
});

// ── Toggle auto-trigger for a pattern ──
router.patch('/patterns/:patternId/auto-trigger', async (req, res) => {
  try {
    const { enabled, message } = req.body;
    const update = { autoTriggerEnabled: !!enabled };
    if (message) update.triggerMessage = message;

    const pattern = await UserTimePattern.findByIdAndUpdate(
      req.params.patternId,
      { $set: update },
      { new: true }
    );

    if (!pattern) return res.status(404).json({ error: 'Pattern not found' });
    res.json({ success: true, pattern });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update pattern' });
  }
});

// ── Global memory stats ──
router.get('/stats', async (req, res) => {
  try {
    const [totalMemories, totalPatterns, pendingTriggers, sentTriggers] = await Promise.all([
      UserMemory.countDocuments({ isActive: true }),
      UserTimePattern.countDocuments(),
      TimeTrigger.countDocuments({ status: 'pending' }),
      TimeTrigger.countDocuments({ status: 'sent' }),
    ]);

    // Memory category distribution
    const categoryDist = await UserMemory.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    // Pattern type distribution
    const patternDist = await UserTimePattern.aggregate([
      { $group: { _id: '$patternType', count: { $sum: 1 }, avgConfidence: { $avg: '$confidence' } } },
      { $sort: { count: -1 } },
    ]);

    // Trigger type distribution
    const triggerDist = await TimeTrigger.aggregate([
      { $group: { _id: '$triggerType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    res.json({
      totalMemories,
      totalPatterns,
      pendingTriggers,
      sentTriggers,
      categoryDistribution: categoryDist,
      patternDistribution: patternDist,
      triggerDistribution: triggerDist,
    });
  } catch (error) {
    console.error('Insights stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

module.exports = router;
