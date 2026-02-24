/**
 * Proactive Scheduler — Rules-Based Messaging Engine
 * ────────────────────────────────────────────────────
 * Evaluates CHATBOT_RULES against each user's stored memories and current
 * time context. When conditions are met and relevance exceeds threshold,
 * creates a TimeTrigger for immediate delivery.
 *
 * Called every 30 minutes by cron job.
 *
 * Flow:
 *   1. Get all active users
 *   2. For each user: load memories → evaluate rules (sorted by priority)
 *   3. Check conditions (AND logic), cooldowns, DND, daily caps
 *   4. Handle _suppress_rules to prevent lower-priority rules from firing
 *   5. Render message template with {{fact.key}} placeholders
 *   6. Create TimeTrigger for qualified rules (max max_rules_per_cycle per user)
 */

const { User, UserMemory, TimeTrigger, Message, UserChatbotRule } = require('../models');
const { CHATBOT_RULES, RULE_ENGINE_CONFIG } = require('../config/chatbotRules');
const { sessionStore } = require('../config/redis');
const timeHelper = require('../utils/timeHelper');
const log = require('../utils/logger');

// ═══════════════════════════════════════
//  CONDITION EVALUATORS
// ═══════════════════════════════════════

/**
 * Evaluate a single condition against user memories and time context
 * @param {Object} condition - { type, params }
 * @param {Map} memoryMap - category:key → memory doc
 * @param {Object} timeCtx - { hour, minute, dayOfWeek, date, month, year }
 * @param {string} userId
 * @returns {{ met: boolean, data: any }}
 */
const evaluateCondition = async (condition, memoryMap, timeCtx, userId) => {
  const { type, params } = condition;

  switch (type) {
    case 'memory_exists': {
      const key = `${params.category}:${params.key}`;
      return { met: memoryMap.has(key), data: memoryMap.get(key) };
    }

    case 'memory_value': {
      const key = `${params.category}:${params.key}`;
      const mem = memoryMap.get(key);
      if (!mem) return { met: false };
      const val = (mem.value || '').toLowerCase();
      const target = (params.value || '').toLowerCase();

      switch (params.operator) {
        case 'eq':           return { met: val === target, data: mem };
        case 'neq':          return { met: val !== target, data: mem };
        case 'contains':     return { met: val.includes(target), data: mem };
        case 'not_contains': return { met: !val.includes(target), data: mem };
        default:             return { met: false };
      }
    }

    case 'time_match': {
      const { hour_min, hour_max } = params;
      const met = timeCtx.hour >= hour_min && timeCtx.hour <= hour_max;
      return { met };
    }

    case 'day_match': {
      const met = params.days.includes(timeCtx.dayOfWeek);
      return { met };
    }

    case 'day_exclude': {
      const met = !params.days.includes(timeCtx.dayOfWeek);
      return { met };
    }

    case 'date_match': {
      // Check if a memory's value matches today's month+day (e.g., birthday)
      const key = `${params.key_category}:${params.key_name}`;
      const mem = memoryMap.get(key);
      if (!mem) return { met: false };
      const met = timeHelper.matchesMonthDay(mem.value);
      return { met, data: mem };
    }

    case 'days_until': {
      const key = `${params.key_category}:${params.key_name}`;
      const mem = memoryMap.get(key);
      if (!mem || !mem.timeValue) return { met: false };
      const days = timeHelper.daysUntil(mem.timeValue);
      const met = days >= params.min && days <= params.max;
      return { met, data: { ...mem, daysUntil: days } };
    }

    case 'memory_time_match': {
      // True if the current IST time is within window_minutes of the stored memory's timeValue
      // This makes rules adapt to the user's actual stored schedule (wake time, sleep time, etc.)
      const key = `${params.category}:${params.key}`;
      const mem = memoryMap.get(key);
      if (!mem || !mem.timeValue) return { met: false }; // no memory yet — stay dormant

      const timeVal = new Date(mem.timeValue);
      const nowIST = timeHelper.getCurrentIST();

      // Compare hours+minutes only — timeValue is a stored clock time (not a specific date)
      const nowMinutes = nowIST.getUTCHours() * 60 + nowIST.getUTCMinutes();
      const memMinutes = timeVal.getUTCHours() * 60 + timeVal.getUTCMinutes();

      // Handle midnight wrap-around (e.g., sleep_time = 01:30, current = 00:50)
      let diff = Math.abs(nowMinutes - memMinutes);
      if (diff > 720) diff = 1440 - diff; // unwrap through midnight

      const window = params.window_minutes || 30;
      return { met: diff <= window, data: mem };
    }

    case 'no_recent_message': {
      // Check if bot hasn't proactively messaged this user in last N hours
      const since = new Date(timeHelper.getCurrentTime().getTime() - params.hours * 60 * 60 * 1000);
      const recentProactive = await Message.findOne({
        userId,
        direction: 'outgoing',
        createdAt: { $gte: since },
        $or: [
          { 'metadata.source': 'trigger' },
          { 'metadata.source': 'rule_engine' },
        ],
      }).lean();
      return { met: !recentProactive };
    }

    case 'search_events': {
      // Google Search condition — we set met=true (the search itself provides data)
      // Actual search is performed during message rendering
      return { met: true, data: { query_template: params.query_template } };
    }

    default:
      log.warn('RuleEngine', `Unknown condition type: ${type}`);
      return { met: false };
  }
};

// ═══════════════════════════════════════
//  RELEVANCE SCORER
// ═══════════════════════════════════════

/**
 * Compute relevance score for a rule based on condition match data richness
 * Higher when more conditions matched with richer data
 * @param {Object} rule
 * @param {Array} conditionResults
 * @param {Map} memoryMap
 * @returns {number} 0.0 - 1.0
 */
const computeRelevance = (rule, conditionResults, memoryMap) => {
  let score = 0.5; // base score if all conditions met

  // Boost for each condition with data
  for (const result of conditionResults) {
    if (result.data) score += 0.1;
  }

  // Boost if user has a name stored (we can personalize)
  if (memoryMap.has('personal_info:name')) score += 0.05;

  // Boost based on rule priority (higher priority = slightly higher relevance)
  score += (rule.priority / 100) * 0.15;

  // Boost for high-priority categories
  if (rule.category === 'academic') score += 0.05;
  if (rule.category === 'social' && rule.id.includes('birthday')) score += 0.1;

  // Cap at 1.0
  return Math.min(1.0, score);
};

// ═══════════════════════════════════════
//  MESSAGE RENDERER
// ═══════════════════════════════════════

/**
 * Render a message template by replacing {{fact.key}} with actual memory values
 * @param {string} template
 * @param {Map} memoryMap - category:key → memory doc
 * @param {Object} extraData - additional data like event_info
 * @returns {string}
 */
const renderMessage = (template, memoryMap, extraData = {}) => {
  if (!template) return null;

  let message = template;

  // Replace {{fact.key}} placeholders — search all categories for that key
  message = message.replace(/\{\{fact\.(\w+)\}\}/g, (match, key) => {
    // Search through all memory entries for this key
    for (const [mapKey, mem] of memoryMap.entries()) {
      if (mapKey.endsWith(`:${key}`)) {
        return mem.value;
      }
    }
    return ''; // Remove placeholder if not found
  });

  // Replace {{event_info}}, {{event_name}}, etc.
  for (const [key, value] of Object.entries(extraData)) {
    message = message.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value || '');
  }

  // Clean up any remaining placeholders
  message = message.replace(/\{\{[^}]+\}\}/g, '').trim();

  return message;
};

// ═══════════════════════════════════════
//  COOLDOWN & THROTTLE CHECKS
// ═══════════════════════════════════════

/**
 * Check if a rule is on cooldown for a user (uses Redis)
 * @param {string} userId
 * @param {string} ruleId
 * @param {number} cooldownHours
 * @returns {boolean} true if on cooldown (should NOT fire)
 */
const isOnCooldown = async (userId, ruleId, cooldownHours) => {
  const key = `rule_cooldown:${userId}:${ruleId}`;
  const exists = await sessionStore.get(key);
  return !!exists;
};

/**
 * Set cooldown for a rule after it fires
 */
const setCooldown = async (userId, ruleId, cooldownHours) => {
  const key = `rule_cooldown:${userId}:${ruleId}`;
  await sessionStore.set(key, '1', Math.ceil(cooldownHours * 60 * 60));
};

/**
 * Get how many proactive messages were sent to user today
 */
const getMessageCountToday = async (userId) => {
  const key = `rule_msg_count:${userId}:${timeHelper.getCurrentTime().toISOString().split('T')[0]}`;
  const count = await sessionStore.get(key);
  return parseInt(count) || 0;
};

/**
 * Increment today's proactive message count
 */
const incrementMessageCount = async (userId) => {
  const key = `rule_msg_count:${userId}:${timeHelper.getCurrentTime().toISOString().split('T')[0]}`;
  const count = await sessionStore.incr(key);
  if (count === 1) {
    await sessionStore.expire(key, 86400); // expire in 24 hours
  }
  return count;
};

/**
 * Check minimum gap between proactive messages
 */
const hasMinGap = async (userId) => {
  const key = `rule_last_sent:${userId}`;
  const lastSent = await sessionStore.get(key);
  if (!lastSent) return true;
  const elapsed = (timeHelper.getCurrentTime().getTime() - parseInt(lastSent)) / (60 * 1000);
  return elapsed >= RULE_ENGINE_CONFIG.min_gap_minutes;
};

/**
 * Record that a proactive message was sent
 */
const recordLastSent = async (userId) => {
  const key = `rule_last_sent:${userId}`;
  await sessionStore.set(key, timeHelper.getCurrentTime().getTime().toString(), RULE_ENGINE_CONFIG.min_gap_minutes * 60 + 60);
};

// ═══════════════════════════════════════
//  GOOGLE SEARCH FOR EVENTS
// ═══════════════════════════════════════

/**
 * Search for events/festivals (with caching)
 * @param {string} queryTemplate
 * @returns {string|null} - event info string or null
 */
const searchEvents = async (queryTemplate) => {
  try {
    const { date, month, year } = timeHelper.getISTComponents();
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const { dayOfWeek } = timeHelper.getISTComponents();

    const query = queryTemplate
      .replace('{{date}}', date)
      .replace('{{month}}', monthNames[month - 1])
      .replace('{{year}}', year)
      .replace('{{day}}', dayNames[dayOfWeek]);

    // Check Redis cache first
    const cacheKey = `event_search:${query}`;
    const cached = await sessionStore.get(cacheKey);
    if (cached) {
      return cached === 'null' ? null : cached;
    }

    // Use Gemini Google Search grounding
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: query + '. Give a brief 1-2 line answer. If no events/festivals found, respond with "NONE".' }] }],
          tools: [{ google_search: {} }],
        }),
      }
    );

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!text || text.toUpperCase().includes('NONE') || text.length < 10) {
      await sessionStore.set(cacheKey, 'null', RULE_ENGINE_CONFIG.search_cache_minutes * 60);
      return null;
    }

    // Cache the result
    await sessionStore.set(cacheKey, text, RULE_ENGINE_CONFIG.search_cache_minutes * 60);
    return text;
  } catch (err) {
    log.warn('RuleEngine', `Event search failed: ${err.message}`);
    return null;
  }
};

// ═══════════════════════════════════════
//  RULE EVALUATOR (CORE)
// ═══════════════════════════════════════

/**
 * Evaluate all rules for a single user
 * @param {string} userId
 * @returns {Array} - rules that fired
 */
const evaluateRulesForUser = async (userId) => {
  try {
    const timeCtx = timeHelper.getISTComponents();

    // DND check
    if (timeCtx.hour >= RULE_ENGINE_CONFIG.dnd_hours.start && timeCtx.hour < RULE_ENGINE_CONFIG.dnd_hours.end) {
      return [];
    }

    // Daily message cap check
    const todayCount = await getMessageCountToday(userId);
    if (todayCount >= RULE_ENGINE_CONFIG.max_messages_per_day) {
      return [];
    }

    // Min gap check
    if (!(await hasMinGap(userId))) {
      return [];
    }

    // Load user memories into a Map: "category:key" → memory doc
    const memories = await UserMemory.find({ userId, isActive: true }).lean();
    const memoryMap = new Map();
    for (const mem of memories) {
      memoryMap.set(`${mem.category}:${mem.key}`, mem);
    }

    // Load per-user custom rules from DB and merge with global rules
    const userCustomRules = await UserChatbotRule.getUserRules(userId);
    const allRules = [
      ...CHATBOT_RULES.map(r => ({ ...r, _source: 'global' })),
      ...userCustomRules.map(r => ({ ...r, id: r.ruleId, _source: 'user' })),
    ];

    // Sort rules by priority (descending)
    const sortedRules = allRules
      .filter(r => r.enabled)
      .sort((a, b) => b.priority - a.priority);

    // Track which rules are suppressed
    const suppressedRuleIds = new Set();
    const firedRules = [];
    let cycleCount = 0;

    for (const rule of sortedRules) {
      // Skip if max rules per cycle reached
      if (cycleCount >= RULE_ENGINE_CONFIG.max_rules_per_cycle) break;

      // Skip if this rule is suppressed
      if (suppressedRuleIds.has(rule.id)) continue;

      // Skip if on cooldown
      if (await isOnCooldown(userId, rule.id, rule.cooldown_hours)) continue;

      // Evaluate ALL conditions (AND logic)
      let allMet = true;
      const conditionResults = [];
      let searchData = null;

      for (const condition of rule.conditions) {
        const result = await evaluateCondition(condition, memoryMap, timeCtx, userId);
        conditionResults.push(result);

        if (!result.met) {
          allMet = false;
          break;
        }

        // Capture search_events data for later
        if (condition.type === 'search_events') {
          searchData = result.data;
        }
      }

      if (!allMet) continue;

      // If this is a suppression-only rule, suppress target rules but don't fire
      if (rule._suppress_rules && rule._suppress_rules.length > 0) {
        for (const ruleId of rule._suppress_rules) {
          suppressedRuleIds.add(ruleId);
        }
        // If this rule has no message_template, it's a pure suppressor
        if (!rule.message_template) continue;
      }

      // Compute relevance
      const relevance = computeRelevance(rule, conditionResults, memoryMap);
      const threshold = rule.relevance_threshold || RULE_ENGINE_CONFIG.default_relevance_threshold;

      if (relevance < threshold) continue;

      // Handle search_events — perform actual search for event data
      let extraData = {};
      if (searchData) {
        const eventInfo = await searchEvents(searchData.query_template);
        if (!eventInfo && !rule.fallback_message) {
          // Skip if search returned nothing and there's no fallback
          continue;
        }
        if (eventInfo) {
          extraData.event_info = eventInfo;
          // Try to extract event name from the first line
          const firstLine = eventInfo.split('\n')[0].split('.')[0].trim();
          extraData.event_name = firstLine.length < 50 ? firstLine : 'this festival';
        }
      }

      // Render message
      let message = renderMessage(rule.message_template, memoryMap, extraData);
      if (!message && rule.fallback_message) {
        message = renderMessage(rule.fallback_message, memoryMap, extraData);
      }
      if (!message) continue;

      // Create the trigger for immediate delivery
      const user = await User.findById(userId).lean();
      if (!user || !user.isActive) continue;

      const channel = user.telegramChatId?.startsWith('web_') ? 'web' : 'telegram';

      await TimeTrigger.create({
        userId,
        triggerType: rule.trigger_type || 'custom',
        triggerAt: timeHelper.getCurrentTime(), // immediate
        message,
        context: `Rule: ${rule.id} (relevance: ${relevance.toFixed(2)})`,
        channel,
        recurring: false, // recurrence handled by rule engine re-evaluation
        createdBy: 'rule_engine',
      });

      // Record the firing
      await setCooldown(userId, rule.id, rule.cooldown_hours);
      await incrementMessageCount(userId);
      await recordLastSent(userId);

      firedRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        relevance,
        message: message.substring(0, 80),
      });

      cycleCount++;

      log.system(`  🎯 Rule fired: ${rule.id} for user ${user.anonymizedId || userId} (relevance: ${relevance.toFixed(2)})`);
    }

    return firedRules;
  } catch (error) {
    log.error('RuleEngine', `Evaluation failed for user ${userId}`, error);
    return [];
  }
};

// ═══════════════════════════════════════
//  MAIN ENTRY — EVALUATE ALL USERS
// ═══════════════════════════════════════

/**
 * Run the rule engine for ALL active users
 * Called by cron every 30 minutes
 */
const evaluateAllUsers = async () => {
  try {
    log.system('🤖 Rule Engine: Starting evaluation cycle');
    const startTime = Date.now();
    const timeCtx = timeHelper.getISTComponents();

    // Clean expired memories first
    await UserMemory.cleanExpired();

    // Get all active users with Telegram
    const users = await User.find({
      isActive: true,
      consentGiven: true,
      telegramChatId: { $exists: true, $ne: null },
    }).select('_id anonymizedId').lean();

    let totalFired = 0;
    const results = [];

    for (const user of users) {
      try {
        const fired = await evaluateRulesForUser(user._id);
        if (fired.length > 0) {
          totalFired += fired.length;
          results.push({ userId: user.anonymizedId, rules: fired });
        }
      } catch (err) {
        log.warn('RuleEngine', `Error evaluating user ${user.anonymizedId}: ${err.message}`);
      }

      // Small delay between users to avoid hammering DB
      await new Promise(r => setTimeout(r, 100));
    }

    const elapsed = Date.now() - startTime;
    log.system(`🤖 Rule Engine: Cycle complete — ${users.length} users evaluated, ${totalFired} rules fired in ${elapsed}ms`);
    log.system(`   IST Time: ${timeCtx.hour}:${String(timeCtx.minute).padStart(2, '0')} | Day: ${timeCtx.dayOfWeek}`);

    return { usersEvaluated: users.length, rulesFired: totalFired, results, elapsed };
  } catch (error) {
    log.error('RuleEngine', 'evaluateAllUsers failed', error);
    return { usersEvaluated: 0, rulesFired: 0, results: [], error: error.message };
  }
};

/**
 * Manually trigger rule evaluation for a specific user (for admin/testing)
 */
const evaluateForUser = async (userId) => {
  return await evaluateRulesForUser(userId);
};

/**
 * Get rule engine status and stats
 */
const getStatus = async () => {
  const timeCtx = timeHelper.getISTComponents();
  const override = timeHelper.getTimeOverride();

  return {
    currentIST: `${timeCtx.hour}:${String(timeCtx.minute).padStart(2, '0')}`,
    dayOfWeek: timeCtx.dayOfWeek,
    date: `${timeCtx.year}-${String(timeCtx.month).padStart(2, '0')}-${String(timeCtx.date).padStart(2, '0')}`,
    timeOverride: override,
    totalRules: CHATBOT_RULES.length,
    enabledRules: CHATBOT_RULES.filter(r => r.enabled).length,
    config: RULE_ENGINE_CONFIG,
    isDND: timeCtx.hour >= RULE_ENGINE_CONFIG.dnd_hours.start && timeCtx.hour < RULE_ENGINE_CONFIG.dnd_hours.end,
  };
};

module.exports = {
  evaluateAllUsers,
  evaluateForUser,
  getStatus,
  // Exported for testing
  evaluateCondition,
  computeRelevance,
  renderMessage,
  searchEvents,
};
