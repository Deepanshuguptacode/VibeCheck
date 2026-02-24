/**
 * Rule Generation Service — AI-Powered Per-User Rule Customization
 * ─────────────────────────────────────────────────────────────────
 * Uses Gemini 2.5 Pro to analyze a user's conversations, memories, and
 * schedule, then generates/modifies personalized chatbot rules.
 *
 * Called:
 *   - Daily at 2 AM IST (cron)
 *   - Manually via admin button
 *
 * The LLM receives the current global rules + existing user rules +
 * user context, and returns a JSON array of rule operations (add/modify/delete).
 */

const { getProModel } = require('../config/gemini');
const { User, UserMemory, UserChatbotRule, Message, UserTimePattern } = require('../models');
const { CHATBOT_RULES, RULE_ENGINE_CONFIG } = require('../config/chatbotRules');
const timeHelper = require('../utils/timeHelper');
const log = require('../utils/logger');

// ═══════════════════════════════════════
//  CONTEXT BUILDERS
// ═══════════════════════════════════════

/**
 * Build a rich context string about a user for the LLM
 */
const buildUserContext = async (userId) => {
  // 1. User profile
  const user = await User.findById(userId).lean();
  if (!user) return null;

  // 2. All memories
  const memories = await UserMemory.find({ userId, isActive: true }).lean();
  const memoryText = memories.map(m => {
    let line = `  - [${m.category}] ${m.key}: ${m.value} (confidence: ${m.confidence})`;
    if (m.timeValue) {
      const t = new Date(m.timeValue);
      line += ` | time: ${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
    }
    if (m.dayOfWeek && m.dayOfWeek.length > 0) {
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      line += ` | days: ${m.dayOfWeek.map(d => days[d]).join(', ')}`;
    }
    if (m.recurrenceType) line += ` | recurrence: ${m.recurrenceType}`;
    return line;
  }).join('\n');

  // 3. Recent conversations (last 50 messages)
  const recentMessages = await Message.find({ userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  const conversationText = recentMessages.reverse().map(m => {
    const dir = m.direction === 'incoming' ? 'User' : 'Bot';
    return `  ${dir}: ${(m.text || '').substring(0, 200)}`;
  }).join('\n');

  // 4. Time patterns
  const patterns = await UserTimePattern.find({ userId }).lean();
  const patternText = patterns.map(p => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `  - ${p.patternType}: ${p.timeSlot || ''} (${p.dayOfWeek?.map(d => days[d]).join(', ') || 'any'}) confidence: ${p.confidence}`;
  }).join('\n');

  // 5. Existing user rules
  const existingRules = await UserChatbotRule.getAllUserRules(userId);
  const existingRulesText = existingRules.map(r =>
    `  - [${r.ruleId}] "${r.name}" (priority: ${r.priority}, enabled: ${r.enabled}, source: ${r.source}) — ${r.description || 'no description'}`
  ).join('\n');

  return {
    user,
    context: `
═══ USER PROFILE ═══
ID: ${userId}
Anonymous ID: ${user.anonymizedId || 'N/A'}
College: ${user.college || 'Unknown'}
Semester: ${user.semester || 'Unknown'}
Risk Level: ${user.riskLevel || 'low'}
Trend: ${user.trendLabel || 'stable'}

═══ USER MEMORIES (${memories.length} facts) ═══
${memoryText || '  (no memories yet)'}

═══ RECENT CONVERSATIONS (last ${recentMessages.length} msgs) ═══
${conversationText || '  (no messages yet)'}

═══ TIME PATTERNS (${patterns.length}) ═══
${patternText || '  (no patterns detected)'}

═══ EXISTING USER-SPECIFIC RULES (${existingRules.length}) ═══
${existingRulesText || '  (none yet)'}
`,
    existingRules,
  };
};

/**
 * Format global rules as context for LLM
 */
const formatGlobalRules = () => {
  return CHATBOT_RULES.map(r => `  - [${r.id}] "${r.name}" (P${r.priority}, ${r.category}) — ${r.description}`).join('\n');
};

// ═══════════════════════════════════════
//  LLM GENERATION PROMPT
// ═══════════════════════════════════════

const GENERATION_PROMPT = `You are an expert chatbot rule engine designer for "VibeCheck", a mental health support app for Indian college students. The bot speaks in Hinglish (Hindi+English mix).

You are given a user's profile, memories, recent conversations, time patterns, and existing rules. Your job is to generate/modify PERSONALIZED chatbot rules for this specific user.

═══ IMPORTANT CONSTRAINTS ═══
1. Rules fire proactively — the bot initiates conversation, NOT the user
2. Each rule has conditions (ALL must be true = AND logic)
3. Messages must be in natural Hinglish — like a close friend talking
4. Max 8 custom rules per user (quality over quantity)
5. Don't duplicate what global rules already handle unless you need to CUSTOMIZE the message/timing
6. Focus on what makes THIS user unique based on their memories and conversations
7. Use memory_time_match for routine-based rules (adapts to stored times)
8. Use time_match for fixed-time rules
9. Rules should feel personal — reference what the user actually told the bot

═══ AVAILABLE CONDITION TYPES ═══
{
  "memory_exists": { "category": "string", "key": "string" },
  "memory_value": { "category": "string", "key": "string", "operator": "eq|neq|contains|not_contains", "value": "string" },
  "time_match": { "hour_min": 0-23, "hour_max": 0-23 },
  "day_match": { "days": [0-6] },  // 0=Sunday
  "day_exclude": { "days": [0-6] },
  "date_match": { "key_category": "string", "key_name": "string" },
  "days_until": { "key_category": "string", "key_name": "string", "min": number, "max": number },
  "memory_time_match": { "category": "string", "key": "string", "window_minutes": number },
  "no_recent_message": { "hours": number },
  "search_events": { "query_template": "string with {{date}} {{month}} {{year}} {{day}} placeholders" }
}

═══ MEMORY CATEGORIES ═══
personal_info, daily_routine, academic, social, interests, mood_patterns, health, preferences, goals, financial

═══ AVAILABLE TRIGGER TYPES ═══
sleep_checkin, wake_up, study_reminder, mood_checkin, break_reminder, exam_prep, custom, pattern_learned, rule_engine

═══ GLOBAL RULES (already active for all users) ═══
{GLOBAL_RULES}

═══ INSTRUCTIONS ═══
Analyze the user's data and return a JSON array of rule operations. Each operation is:

{
  "action": "add" | "modify" | "delete",
  "rule": {  // required for add/modify
    "ruleId": "user_custom_<descriptive_id>",
    "name": "Short Name",
    "description": "What this rule does and why for this user",
    "priority": 50,
    "category": "routine|academic|social|wellness|interest|custom",
    "enabled": true,
    "conditions": [ { "type": "...", "params": { ... } } ],
    "cooldown_hours": 22,
    "relevance_threshold": 0.70,
    "message_template": "Hinglish message with {{fact.key}} placeholders",
    "fallback_message": "Fallback if template fails",
    "trigger_type": "custom",
    "recurrence": null | "daily" | "weekdays" | "weekends" | "weekly"
  },
  "ruleId": "id_to_delete",  // required for delete
  "reasoning": "Why you're making this change"
}

Think about:
- User's specific interests (games, anime, cricket, music, coding, etc.)
- Academic patterns (exam stress, study habits, specific subjects)
- Social dynamics (friends mentioned, relationship updates)
- Health/wellness patterns (sleep issues, stress triggers)
- Goals and aspirations (GATE, placements, projects)
- Emotional patterns from conversations
- Specific times/days that matter to this user

CRITICAL: Your entire response must be a raw JSON array — no markdown, no code fences, no explanation text.
Start your response directly with [ and end with ].
If no rules are needed, return an empty array: []

Example valid response:
[
  {
    "action": "add",
    "rule": {
      "ruleId": "user_custom_gate_prep",
      "name": "GATE Study Reminder",
      "description": "Remind user about GATE preparation in the evening",
      "priority": 75,
      "category": "academic",
      "enabled": true,
      "conditions": [
        { "type": "memory_exists", "params": { "category": "goals", "key": "gate_exam" } },
        { "type": "time_match", "params": { "hour_min": 18, "hour_max": 20 } },
        { "type": "no_recent_message", "params": { "hours": 5 } }
      ],
      "cooldown_hours": 22,
      "relevance_threshold": 0.70,
      "message_template": "Bhai {{fact.name}}, GATE prep ka kya scene hai? 📚 Aaj kuch padha?",
      "fallback_message": "GATE prep yaad hai na? Aaj thodi padhai kar le! 📚",
      "trigger_type": "study_reminder",
      "recurrence": "weekdays"
    },
    "reasoning": "User mentioned GATE exam as a goal and studies in the evening"
  }
]`;

// ═══════════════════════════════════════
//  JSON PARSER — handles all Gemini output formats
// ═══════════════════════════════════════

/**
 * Robustly extract and parse a JSON array from Gemini output.
 * Handles: raw JSON, ```json blocks, ``` blocks, JSON objects wrapping arrays,
 * and partial/prefix text before the JSON.
 * @param {string} text - raw LLM response text
 * @param {string} userId - for logging
 * @returns {Array|null}
 */
const parseJSONResponse = (text, userId) => {
  if (!text) return null;

  // 1. Strip markdown code fences (```json ... ``` or ``` ... ```)
  let cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/, '')
    .replace(/\s*```\s*$/, '')
    .trim();

  // 2. Try direct JSON.parse on cleaned text
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      // Unwrap if model returned { operations: [...] } or { rules: [...] }
      const arr = parsed.operations || parsed.rules || parsed.data || Object.values(parsed)[0];
      if (Array.isArray(arr)) return arr;
      return [parsed]; // single operation wrapped in object
    }
  } catch {}

  // 3. Try extracting a JSON array from anywhere in the text
  const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      const parsed = JSON.parse(arrayMatch[0]);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 4. Try extracting a JSON object from anywhere in the text
  const objectMatch = cleaned.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try {
      const parsed = JSON.parse(objectMatch[0]);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') return [parsed];
    } catch {}
  }

  // 5. Try finding the first '[' and parsing from there
  const bracketIdx = cleaned.indexOf('[');
  if (bracketIdx !== -1) {
    try {
      const slice = cleaned.slice(bracketIdx);
      const parsed = JSON.parse(slice);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }

  return null;
};

// ═══════════════════════════════════════
//  RULE GENERATION CORE
// ═══════════════════════════════════════

/**
 * Generate/modify rules for a single user using Gemini 2.5 Pro
 * @param {string} userId
 * @returns {{ added: number, modified: number, deleted: number, rules: Array }}
 */
const generateRulesForUser = async (userId) => {
  try {
    log.system(`🧠 RuleGen: Generating rules for user ${userId}`);

    // Build context
    const userCtx = await buildUserContext(userId);
    if (!userCtx) {
      log.warn('RuleGen', `User ${userId} not found`);
      return { added: 0, modified: 0, deleted: 0, rules: [], error: 'User not found' };
    }

    // Skip users with very little data
    const memCount = await UserMemory.countDocuments({ userId, isActive: true });
    const msgCount = await Message.countDocuments({ userId });
    if (memCount < 2 && msgCount < 5) {
      log.system(`  ⏭️ Skipping user ${userId} — insufficient data (${memCount} memories, ${msgCount} messages)`);
      return { added: 0, modified: 0, deleted: 0, rules: [], skipped: true };
    }

    // Build prompt
    const prompt = GENERATION_PROMPT
      .replace('{GLOBAL_RULES}', formatGlobalRules())
      + '\n\n═══ USER DATA ═══\n' + userCtx.context;

    // Call Gemini 2.5 Pro
    const model = getProModel();
    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 16384, // Increased — 4096 was too small for multi-rule JSON output
      },
    });

    const responseText = result.response.text().trim();
    let operations = parseJSONResponse(responseText, userId);

    if (!operations) {
      log.warn('RuleGen', `Could not parse LLM response for user ${userId}. Raw response:\n${responseText}`);
      return { added: 0, modified: 0, deleted: 0, rules: [], error: 'LLM response parse error' };
    }

    // Process operations
    let added = 0, modified = 0, deleted = 0;
    const processedRules = [];

    for (const op of operations) {
      try {
        if (op.action === 'delete' && op.ruleId) {
          await UserChatbotRule.findOneAndDelete({ userId, ruleId: op.ruleId });
          deleted++;
          log.system(`  🗑️ Deleted rule: ${op.ruleId}`);
        } else if (op.action === 'add' && op.rule) {
          // Validate and sanitize
          const ruleData = sanitizeRule(op.rule);
          ruleData.source = 'llm_generated';
          ruleData.lastModifiedBy = 'llm';
          ruleData.llmReasoning = op.reasoning || null;

          const existing = await UserChatbotRule.findOne({ userId, ruleId: ruleData.ruleId });
          if (existing) {
            // If admin created/modified, don't overwrite — mark as llm_modified
            if (existing.source === 'admin_created' || existing.source === 'admin_modified') {
              log.system(`  ⏭️ Skipped rule ${ruleData.ruleId} — admin-owned`);
              continue;
            }
          }

          await UserChatbotRule.upsertRule(userId, ruleData);
          added++;
          processedRules.push(ruleData);
          log.system(`  ✅ Added rule: ${ruleData.ruleId} — "${ruleData.name}"`);
        } else if (op.action === 'modify' && op.rule) {
          const ruleData = sanitizeRule(op.rule);
          const existing = await UserChatbotRule.findOne({ userId, ruleId: ruleData.ruleId });

          // Don't modify admin-created rules
          if (existing && (existing.source === 'admin_created' || existing.source === 'admin_modified')) {
            log.system(`  ⏭️ Skipped modify ${ruleData.ruleId} — admin-owned`);
            continue;
          }

          ruleData.source = existing ? 'llm_modified' : 'llm_generated';
          ruleData.lastModifiedBy = 'llm';
          ruleData.llmReasoning = op.reasoning || null;
          await UserChatbotRule.upsertRule(userId, ruleData);
          modified++;
          processedRules.push(ruleData);
          log.system(`  ✏️ Modified rule: ${ruleData.ruleId}`);
        }
      } catch (opErr) {
        log.warn('RuleGen', `Failed to process operation for user ${userId}: ${opErr.message}`);
      }
    }

    log.system(`🧠 RuleGen: User ${userId} — +${added} added, ~${modified} modified, -${deleted} deleted`);
    return { added, modified, deleted, rules: processedRules };
  } catch (error) {
    log.error('RuleGen', `Generation failed for user ${userId}`, error);
    return { added: 0, modified: 0, deleted: 0, rules: [], error: error.message };
  }
};

/**
 * Sanitize a rule from LLM output — enforce valid types/ranges
 */
const sanitizeRule = (rule) => {
  const validCategories = ['routine', 'academic', 'social', 'festival', 'wellness', 'interest', 'custom'];
  const validConditionTypes = [
    'memory_exists', 'memory_value', 'time_match', 'day_match',
    'day_exclude', 'date_match', 'days_until', 'memory_time_match',
    'no_recent_message', 'search_events',
  ];
  const validTriggerTypes = [
    'sleep_checkin', 'wake_up', 'study_reminder', 'mood_checkin',
    'break_reminder', 'exam_prep', 'custom', 'pattern_learned', 'rule_engine',
  ];

  return {
    ruleId: String(rule.ruleId || `user_custom_${Date.now()}`).substring(0, 80),
    name: String(rule.name || 'Unnamed Rule').substring(0, 120),
    description: String(rule.description || '').substring(0, 500),
    priority: Math.min(100, Math.max(1, parseInt(rule.priority) || 50)),
    category: validCategories.includes(rule.category) ? rule.category : 'custom',
    enabled: rule.enabled !== false,
    conditions: (rule.conditions || [])
      .filter(c => validConditionTypes.includes(c?.type))
      .map(c => ({ type: c.type, params: c.params || {} }))
      .slice(0, 6), // Max 6 conditions per rule
    cooldown_hours: Math.min(999, Math.max(0, parseFloat(rule.cooldown_hours) || 22)),
    relevance_threshold: Math.min(1, Math.max(0, parseFloat(rule.relevance_threshold) || 0.70)),
    message_template: String(rule.message_template || 'Hey! Kya scene hai?').substring(0, 1000),
    fallback_message: rule.fallback_message ? String(rule.fallback_message).substring(0, 500) : null,
    trigger_type: validTriggerTypes.includes(rule.trigger_type) ? rule.trigger_type : 'custom',
    recurrence: ['daily', 'weekdays', 'weekends', 'weekly'].includes(rule.recurrence) ? rule.recurrence : null,
    _suppress_rules: Array.isArray(rule._suppress_rules) ? rule._suppress_rules.slice(0, 5) : [],
  };
};

// ═══════════════════════════════════════
//  BATCH — ALL USERS
// ═══════════════════════════════════════

/**
 * Generate rules for ALL active users (daily cron job)
 */
const generateRulesForAllUsers = async () => {
  try {
    log.system('🧠 RuleGen: Starting daily rule generation for all users');
    const startTime = Date.now();

    const users = await User.find({
      isActive: true,
      consentGiven: true,
      telegramChatId: { $exists: true, $ne: null },
    }).select('_id anonymizedId').lean();

    let totalAdded = 0, totalModified = 0, totalDeleted = 0;
    let processed = 0, skipped = 0, errors = 0;

    for (const user of users) {
      try {
        const result = await generateRulesForUser(user._id);
        if (result.skipped) {
          skipped++;
        } else if (result.error) {
          errors++;
        } else {
          totalAdded += result.added;
          totalModified += result.modified;
          totalDeleted += result.deleted;
          processed++;
        }
      } catch (err) {
        log.warn('RuleGen', `Error for user ${user.anonymizedId}: ${err.message}`);
        errors++;
      }

      // Rate limit — wait between users to avoid Gemini quota
      await new Promise(r => setTimeout(r, 2000));
    }

    const elapsed = Date.now() - startTime;
    log.system(`🧠 RuleGen: Complete — ${processed} users processed, ${skipped} skipped, ${errors} errors`);
    log.system(`   +${totalAdded} added, ~${totalModified} modified, -${totalDeleted} deleted in ${elapsed}ms`);

    return {
      usersProcessed: processed,
      usersSkipped: skipped,
      errors,
      totalAdded,
      totalModified,
      totalDeleted,
      elapsed,
    };
  } catch (error) {
    log.error('RuleGen', 'Batch generation failed', error);
    return { error: error.message };
  }
};

module.exports = {
  generateRulesForUser,
  generateRulesForAllUsers,
  buildUserContext,
  sanitizeRule,
  parseJSONResponse,
};
