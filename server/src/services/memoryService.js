/**
 * Memory Service — Interaction-First Memory System
 * 
 * Every ~8 messages, triggers an LLM call to extract personal facts.
 * Also learns time patterns from message timestamps.
 * Feeds memory context back into future conversations.
 */

const { UserMemory, UserTimePattern, Message } = require('../models');
const { getFlashModel } = require('../config/gemini');
const { sessionStore } = require('../config/redis');
const log = require('../utils/logger');

// How many messages between memory extraction calls
const EXTRACTION_INTERVAL = 8;

/**
 * Check if it's time to extract memories for this user
 * Uses Redis counter to track messages since last extraction
 * @returns {boolean}
 */
const shouldExtractMemory = async (userId) => {
  const key = `memory_counter:${userId}`;
  const count = await sessionStore.incr(key);

  // Set TTL of 24 hours on the counter (resets daily regardless)
  if (count === 1) {
    await sessionStore.expire(key, 86400);
  }

  if (count >= EXTRACTION_INTERVAL) {
    // Reset counter
    await sessionStore.set(key, 0, 86400);
    return true;
  }

  return false;
};

/**
 * Extract personal information from recent conversation using LLM
 * This is the core "learn about user" function
 * @param {string} userId - User's MongoDB ID
 * @returns {Array} Extracted memories
 */
const extractMemories = async (userId) => {
  try {
    log.system(`🧠 Memory extraction triggered for user ${userId}`);
    const extractStart = Date.now();

    // Get last 15 messages for context
    const recentMessages = await Message.find({ userId })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();
    recentMessages.reverse();

    if (recentMessages.length < 3) {
      log.system('Not enough messages for memory extraction');
      return [];
    }

    // Get existing memories to avoid duplicates
    const existingMemories = await UserMemory.getMemories(userId);
    const existingContext = existingMemories.length > 0
      ? `\nALREADY KNOWN:\n${existingMemories.map(m => `- [${m.category}] ${m.key}: ${m.value}`).join('\n')}`
      : '';

    // Format conversation for LLM
    const convoText = recentMessages
      .map(m => `${m.direction === 'incoming' ? 'Student' : 'VibeCheck'}: ${m.text}`)
      .join('\n');

    const prompt = `Analyze this conversation between VibeCheck (an AI college buddy) and an Indian college student. Extract any NEW personal information, facts, preferences, or patterns about the student.
${existingContext}

CONVERSATION:
${convoText}

Return a JSON array of facts. Each fact should have:
- category: one of "personal_info", "academic", "daily_routine", "social", "interests", "struggles", "goals", "preferences", "health", "custom"
- key: short key name (e.g., "name", "sleep_time", "best_friend", "branch", "exam_fear")
- value: the information (e.g., "Rahul", "2:00 AM usually", "Priya from hostel", "CSE 3rd year")
- confidence: 0.0 to 1.0 — how confident are you about this fact

RULES:
- Only extract facts the student ACTUALLY said or strongly implied. Don't guess.
- If a fact was ALREADY KNOWN (listed above), only include it if the value has CHANGED.
- Extract time-related patterns: sleep time, wake time, study time, active hours.
- Extract relationship info: friends' names, family situation, relationship status.
- Extract academic info: branch, semester, subjects they're studying, exams.
- Extract struggles: what bothers them, recurring complaints, triggers.
- Extract preferences: language style, humor, music/movie tastes.
- Return an EMPTY array [] if no new facts found.
- Return ONLY valid JSON array, nothing else.`;

    const model = getFlashModel();
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();

    // Parse JSON
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      log.warn('Memory', 'No valid JSON array in extraction response');
      return [];
    }

    const facts = JSON.parse(jsonMatch[0]);
    log.system(`🧠 Extracted ${facts.length} new facts`);

    // Store each fact
    const stored = [];
    for (const fact of facts) {
      if (!fact.category || !fact.key || !fact.value) continue;

      try {
        const memory = await UserMemory.upsertMemory(
          userId,
          fact.category,
          fact.key,
          fact.value,
          fact.confidence || 0.8,
          'llm_extraction',
          convoText.substring(0, 200)
        );
        stored.push(memory);
        log.system(`  📌 [${fact.category}] ${fact.key}: ${fact.value} (${(fact.confidence * 100).toFixed(0)}%)`);
      } catch (err) {
        log.warn('Memory', `Failed to store fact ${fact.key}: ${err.message}`);
      }
    }

    log.perf('Memory extraction', Date.now() - extractStart);
    return stored;
  } catch (error) {
    log.error('Memory', 'Extraction failed', error);
    return [];
  }
};

/**
 * Record user's message timestamp to learn time patterns
 * Called on every incoming message
 */
const recordTimePattern = async (userId) => {
  try {
    const now = new Date();
    // Convert to IST
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istTime = new Date(now.getTime() + istOffset);
    const hour = istTime.getUTCHours();
    const minute = istTime.getUTCMinutes();
    const dayOfWeek = istTime.getUTCDay();

    // Determine pattern type based on time
    let patternType = 'active_hours';
    if (hour >= 0 && hour <= 5) {
      patternType = 'sleep_time'; // Very late = probably their sleep window
    } else if (hour >= 6 && hour <= 9) {
      patternType = 'wake_time';
    } else if (hour >= 14 && hour <= 18) {
      patternType = 'study_time'; // Afternoon study block
    } else if (hour >= 22 && hour <= 23) {
      patternType = 'chat_peak'; // Late night chatting
    }

    await UserTimePattern.recordObservation(userId, patternType, hour, minute, dayOfWeek);

    // Also always record as active_hours if it's a different type
    if (patternType !== 'active_hours') {
      await UserTimePattern.recordObservation(userId, 'active_hours', hour, minute, dayOfWeek);
    }

    // Record chat_peak for all messages (to find when they chat most)
    await UserTimePattern.recordObservation(userId, 'chat_peak', hour, minute, dayOfWeek);
  } catch (err) {
    // Non-critical — don't let it break the pipeline
    log.warn('TimePattern', `Recording failed: ${err.message}`);
  }
};

/**
 * Get memory context string for injecting into Gemini's system prompt
 * Called before every Gemini chat call
 */
const getMemoryContext = async (userId) => {
  try {
    return await UserMemory.getMemoryContext(userId);
  } catch (err) {
    log.warn('Memory', `Context fetch failed: ${err.message}`);
    return '';
  }
};

/**
 * Get all memories for admin dashboard / user insights
 */
const getUserMemories = async (userId) => {
  try {
    return await UserMemory.getMemories(userId);
  } catch (err) {
    log.error('Memory', 'getUserMemories failed', err);
    return [];
  }
};

/**
 * Get time patterns for a user
 */
const getUserPatterns = async (userId) => {
  try {
    return await UserTimePattern.getPatterns(userId);
  } catch (err) {
    log.error('Memory', 'getUserPatterns failed', err);
    return [];
  }
};

/**
 * Get a summary of user insights for dashboard
 */
const getUserInsightsSummary = async (userId) => {
  try {
    const [memories, patterns] = await Promise.all([
      UserMemory.getMemories(userId),
      UserTimePattern.getPatterns(userId),
    ]);

    // Group memories by category
    const memoryGroups = {};
    for (const mem of memories) {
      if (!memoryGroups[mem.category]) memoryGroups[mem.category] = [];
      memoryGroups[mem.category].push({
        key: mem.key,
        value: mem.value,
        confidence: mem.confidence,
        lastConfirmed: mem.lastConfirmed,
      });
    }

    // Format patterns
    const formattedPatterns = patterns.map(p => ({
      type: p.patternType,
      hour: p.hourOfDay,
      minute: p.minuteOfDay,
      confidence: p.confidence,
      samples: p.sampleCount,
      days: p.dayOfWeek,
      autoTrigger: p.autoTriggerEnabled,
    }));

    return {
      totalFacts: memories.length,
      categories: memoryGroups,
      patterns: formattedPatterns,
    };
  } catch (err) {
    log.error('Memory', 'Insights summary failed', err);
    return { totalFacts: 0, categories: {}, patterns: [] };
  }
};

module.exports = {
  shouldExtractMemory,
  extractMemories,
  recordTimePattern,
  getMemoryContext,
  getUserMemories,
  getUserPatterns,
  getUserInsightsSummary,
  EXTRACTION_INTERVAL,
};
