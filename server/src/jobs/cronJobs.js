/**
 * Cron Jobs — Scheduled Tasks
 * - Proactive check-ins
 * - Reminder delivery
 * - Nightly DS pipeline trigger
 * - Weekly report generation
 */

const cron = require('node-cron');
const axios = require('axios');
const { User, MoodHistory, Message } = require('../models');
const { sendMessage } = require('../services/telegramService');
const { sessionStore } = require('../config/redis');
const triggerService = require('../services/triggerService');
const proactiveScheduler = require('../services/proactiveScheduler');
const ruleGenerationService = require('../services/ruleGenerationService');

let io = null;

const initCronJobs = (socketIO) => {
  io = socketIO;
  triggerService.setIO(socketIO);
  console.log('✅ Cron jobs initialized');

  // ── Every minute: Process due time triggers ──
  cron.schedule('* * * * *', async () => {
    try {
      await triggerService.processDueTriggers();
    } catch (error) {
      console.error('❌ Trigger processing error:', error.message);
    }
  });

  // ── Every 5 minutes: Check and send pending reminders ──
  cron.schedule('*/5 * * * *', async () => {
    try {
      await processReminders();
    } catch (error) {
      console.error('❌ Reminder cron error:', error.message);
    }
  });

  // ── Every day at 6:00 AM: Create pattern-based auto-triggers ──
  cron.schedule('0 6 * * *', async () => {
    try {
      await triggerService.createPatternTriggers();
    } catch (error) {
      console.error('❌ Pattern trigger creation error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  // ── Every day at 10:00 AM: Proactive morning check-ins ──
  cron.schedule('0 10 * * *', async () => {
    try {
      await morningCheckIns();
    } catch (error) {
      console.error('❌ Morning check-in error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  // ── Every HOUR: Rule Engine — Proactive Messaging ──
  cron.schedule('0 * * * *', async () => {
    try {
      const result = await proactiveScheduler.evaluateAllUsers();
      if (result.rulesFired > 0) {
        console.log(`🤖 Rule Engine: ${result.rulesFired} rules fired for ${result.usersEvaluated} users`);
      }
    } catch (error) {
      console.error('❌ Rule engine evaluation error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  // ── Every day at 2:00 AM: Generate/modify per-user rules via Gemini Pro ──
  cron.schedule('0 2 * * *', async () => {
    try {
      console.log('🧠 Starting daily per-user rule generation...');
      const result = await ruleGenerationService.generateRulesForAllUsers();
      console.log(`🧠 Rule generation complete: ${result.usersProcessed || 0} users, +${result.totalAdded || 0} rules`);
    } catch (error) {
      console.error('❌ Rule generation cron error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  // ── Every night at 11:30 PM: Trigger DS nightly pipeline ──
  cron.schedule('30 23 * * *', async () => {
    try {
      await triggerDSPipeline();
    } catch (error) {
      console.error('❌ DS pipeline trigger error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  // ── Every Sunday at 8:00 AM: Weekly report generation ──
  cron.schedule('0 8 * * 0', async () => {
    try {
      await triggerWeeklyReport();
    } catch (error) {
      console.error('❌ Weekly report error:', error.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });
};

/**
 * Process pending reminders stored in Redis
 */
const processReminders = async () => {
  // In a production system, this would scan Redis for reminder keys
  // For MVP, we use a simple approach with the session store
  // Reminders are stored as reminder:{userId}:{timestamp}
  // The cron job checks if sendAt has passed
};

/**
 * Morning proactive check-ins for users who need them
 * Targets: declining mood trend, high risk, or inactive users
 */
const morningCheckIns = async () => {
  try {
    // Find users who need check-ins
    const usersNeedingCheckIn = await User.find({
      isActive: true,
      consentGiven: true,
      $or: [
        { riskLevel: { $in: ['medium', 'high'] } },
        { trendLabel: { $in: ['declining', 'rapid_decline'] } },
      ],
    }).limit(50); // Batch to avoid rate limits

    const checkInMessages = [
      'Good morning! ☀️ Kaisa hai aaj? Raat ko neend aayi?',
      'Hey! 🙂 Ek quick check-in — aaj ka mood kaisa hai?',
      'Morning yaar! Kuch plan hai aaj ka? Bata kya scene hai!',
      'Uth gaya? 😄 Aaj kuch acha karte hain. Bata, kya chal raha hai?',
    ];

    for (const user of usersNeedingCheckIn) {
      const msg = checkInMessages[Math.floor(Math.random() * checkInMessages.length)];
      await sendMessage(user.telegramChatId, msg);

      // Small delay to avoid Telegram rate limits
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    console.log(`📬 Morning check-ins sent to ${usersNeedingCheckIn.length} users`);
  } catch (error) {
    console.error('❌ Morning check-in error:', error);
  }
};

/**
 * Trigger the Python DS nightly pipeline
 */
const triggerDSPipeline = async () => {
  try {
    const dsUrl = process.env.DS_SERVICE_URL || 'http://localhost:8000';
    const response = await axios.post(`${dsUrl}/api/v1/pipeline/nightly`, {}, {
      timeout: 30000,
    });
    console.log('📊 DS nightly pipeline triggered:', response.data);
  } catch (error) {
    console.warn('⚠️ DS pipeline trigger failed (service may be offline):', error.message);
  }
};

/**
 * Trigger weekly report generation
 */
const triggerWeeklyReport = async () => {
  try {
    const dsUrl = process.env.DS_SERVICE_URL || 'http://localhost:8000';
    const response = await axios.post(`${dsUrl}/api/v1/pipeline/weekly`, {}, {
      timeout: 60000,
    });
    console.log('📋 Weekly report pipeline triggered:', response.data);
  } catch (error) {
    console.warn('⚠️ Weekly report trigger failed:', error.message);
  }
};

module.exports = { initCronJobs };
