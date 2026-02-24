/**
 * Trigger Service — Manages proactive time-based messaging
 * 
 * Processes pending triggers, sends messages via Telegram/Socket.IO,
 * handles recurring triggers, and creates pattern-based auto-triggers.
 */

const { TimeTrigger, UserTimePattern, User, Message } = require('../models');
const { sendMessage } = require('./telegramService');
const timeHelper = require('../utils/timeHelper');
const log = require('../utils/logger');

let ioInstance = null;

/**
 * Set the Socket.IO instance for web notifications
 */
const setIO = (io) => {
  ioInstance = io;
};

/**
 * Process all due triggers — called by cron job every minute
 * @returns {number} Number of triggers processed
 */
const processDueTriggers = async () => {
  try {
    const dueTriggers = await TimeTrigger.getDueTriggers();

    if (dueTriggers.length === 0) return 0;

    log.system(`⏰ Processing ${dueTriggers.length} due trigger(s)`);
    let sent = 0;

    for (const trigger of dueTriggers) {
      try {
        const user = trigger.userId;

        // Skip if user is inactive or deleted
        if (!user || !user.isActive) {
          await TimeTrigger.findByIdAndUpdate(trigger._id, {
            status: 'cancelled',
            failReason: 'User inactive or not found',
          });
          continue;
        }

        // Send via appropriate channel
        let success = false;

        if (trigger.channel === 'telegram' || trigger.channel === 'both') {
          if (user.telegramChatId && !user.telegramChatId.startsWith('web_')) {
            try {
              await sendMessage(user.telegramChatId, trigger.message);
              success = true;
              log.system(`  📨 Telegram trigger sent to ${user.anonymizedId}: ${trigger.triggerType}`);
            } catch (err) {
              log.warn('Trigger', `Telegram send failed: ${err.message}`);
            }
          }
        }

        if (trigger.channel === 'web' || trigger.channel === 'both') {
          if (user.telegramChatId?.startsWith('web_')) {
            // Always save to DB so it appears in chat history
            await Message.create({
              userId: user._id || trigger.userId,
              direction: 'outgoing',
              text: trigger.message,
              metadata: { source: 'trigger', triggerType: trigger.triggerType, triggerId: trigger._id },
            });

            // Also emit via socket if user is currently connected
            if (ioInstance) {
              const sessionId = user.telegramChatId.replace('web_', '');
              ioInstance.to(`chat:${sessionId}`).emit('chat:trigger', {
                text: trigger.message,
                triggerType: trigger.triggerType,
                time: new Date(),
              });
            }
            success = true;
            log.system(`  📨 Web trigger sent to ${user.anonymizedId}: ${trigger.triggerType}`);
          }
        }

        // Update trigger status
        if (success) {
          await TimeTrigger.findByIdAndUpdate(trigger._id, {
            status: 'sent',
            sentAt: new Date(),
          });
          sent++;

          // If recurring, create the next occurrence
          if (trigger.recurring && trigger.recurrencePattern) {
            await createNextRecurrence(trigger);
          }
        } else {
          await TimeTrigger.findByIdAndUpdate(trigger._id, {
            status: 'failed',
            failReason: 'No valid channel available',
          });
        }
      } catch (err) {
        log.error('Trigger', `Processing trigger ${trigger._id} failed`, err);
        await TimeTrigger.findByIdAndUpdate(trigger._id, {
          status: 'failed',
          failReason: err.message,
        });
      }
    }

    log.system(`⏰ Triggers processed: ${sent}/${dueTriggers.length} sent`);
    return sent;
  } catch (error) {
    log.error('Trigger', 'processDueTriggers failed', error);
    return 0;
  }
};

/**
 * Create the next occurrence of a recurring trigger
 */
const createNextRecurrence = async (trigger) => {
  try {
    const nextTime = new Date(trigger.triggerAt);

    switch (trigger.recurrencePattern) {
      case 'daily':
        nextTime.setDate(nextTime.getDate() + 1);
        break;
      case 'weekdays':
        do {
          nextTime.setDate(nextTime.getDate() + 1);
        } while (nextTime.getDay() === 0 || nextTime.getDay() === 6);
        break;
      case 'weekends':
        do {
          nextTime.setDate(nextTime.getDate() + 1);
        } while (nextTime.getDay() !== 0 && nextTime.getDay() !== 6);
        break;
      case 'weekly':
        nextTime.setDate(nextTime.getDate() + 7);
        break;
      default:
        return; // Unknown pattern, don't recur
    }

    await TimeTrigger.create({
      userId: trigger.userId._id || trigger.userId,
      triggerType: trigger.triggerType,
      triggerAt: nextTime,
      message: trigger.message,
      context: `Recurring from trigger ${trigger._id}`,
      channel: trigger.channel,
      recurring: true,
      recurrencePattern: trigger.recurrencePattern,
      createdBy: trigger.createdBy,
    });

    log.system(`  🔄 Next recurrence created for ${trigger.triggerType} at ${nextTime.toISOString()}`);
  } catch (err) {
    log.warn('Trigger', `Creating next recurrence failed: ${err.message}`);
  }
};

/**
 * Create pattern-based auto-triggers for users with high-confidence patterns
 * Called by a daily cron job
 */
const createPatternTriggers = async () => {
  try {
    // Find all patterns with auto-trigger enabled and high confidence
    const patterns = await UserTimePattern.find({
      autoTriggerEnabled: true,
      confidence: { $gte: 0.6 },
    }).populate('userId', '_id telegramChatId isActive');

    let created = 0;

    for (const pattern of patterns) {
      if (!pattern.userId?.isActive) continue;

      // Check if a trigger already exists for today at this time
      const today = timeHelper.getCurrentTime();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      const existingToday = await TimeTrigger.findOne({
        userId: pattern.userId._id,
        triggerType: 'pattern_learned',
        triggerAt: { $gte: today, $lt: tomorrow },
        status: 'pending',
      });

      if (existingToday) continue; // Already have one for today

      // Create trigger at the pattern's time
      const triggerAt = timeHelper.getCurrentTime();
      // Set to IST time
      const istOffset = 5.5 * 60;
      triggerAt.setUTCHours(pattern.hourOfDay - Math.floor(istOffset / 60));
      triggerAt.setUTCMinutes(pattern.minuteOfDay - (istOffset % 60));
      triggerAt.setSeconds(0, 0);

      // If the time has already passed today, skip
      if (triggerAt < timeHelper.getCurrentTime()) continue;

      const message = pattern.triggerMessage || getDefaultPatternMessage(pattern.patternType);

      await TimeTrigger.create({
        userId: pattern.userId._id,
        triggerType: 'pattern_learned',
        triggerAt,
        message,
        context: `Auto-trigger from ${pattern.patternType} pattern (confidence: ${pattern.confidence.toFixed(2)})`,
        channel: pattern.userId.telegramChatId?.startsWith('web_') ? 'web' : 'telegram',
        createdBy: 'pattern_engine',
      });

      created++;
    }

    if (created > 0) {
      log.system(`🧠 Created ${created} pattern-based triggers`);
    }
    return created;
  } catch (error) {
    log.error('Trigger', 'createPatternTriggers failed', error);
    return 0;
  }
};

/**
 * Get default message for each pattern type
 */
const getDefaultPatternMessage = (patternType) => {
  const messages = {
    active_hours: 'Hey! 😊 Kya scene hai aaj?',
    sleep_time: 'Yaar so ja ab 😴 Kal baat karte hain. Good night! 🌙',
    wake_time: 'Good morning! ☀️ Aaj kaisa feel ho raha hai?',
    study_time: 'Study time! 📚 Aaj kya padh raha hai? Bata, main help karta hu!',
    stress_peak: 'Hey, sab theek? 🙂 Thoda break le le agar overwhelmed feel ho raha hai.',
    chat_peak: 'Kya chal raha hai yaar? Bata! 😄',
    inactive_gap: 'Kaafi time ho gaya! Sab theek hai na? Bas check kar raha tha 💛',
  };
  return messages[patternType] || 'Hey! Kya scene hai? 😊';
};

/**
 * Get upcoming triggers for a user (for dashboard/insights)
 */
const getUpcomingTriggers = async (userId, limit = 10) => {
  try {
    return await TimeTrigger.getUpcoming(userId, limit);
  } catch (err) {
    log.error('Trigger', 'getUpcomingTriggers failed', err);
    return [];
  }
};

/**
 * Get trigger history for a user
 */
const getTriggerHistory = async (userId, limit = 20) => {
  try {
    return await TimeTrigger.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  } catch (err) {
    log.error('Trigger', 'getTriggerHistory failed', err);
    return [];
  }
};

/**
 * Cancel a specific trigger
 */
const cancelTrigger = async (triggerId) => {
  try {
    return await TimeTrigger.findByIdAndUpdate(triggerId, { status: 'cancelled' }, { new: true });
  } catch (err) {
    log.error('Trigger', 'cancelTrigger failed', err);
    return null;
  }
};

module.exports = {
  setIO,
  processDueTriggers,
  createPatternTriggers,
  getUpcomingTriggers,
  getTriggerHistory,
  cancelTrigger,
  getDefaultPatternMessage,
};
