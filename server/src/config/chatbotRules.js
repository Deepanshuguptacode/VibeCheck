/**
 * ChatBot Rules Configuration
 * ─────────────────────────────
 * Defines ALL proactive messaging rules. The rule engine evaluates these
 * every hour (or on-demand) against a user's stored memories/facts and
 * current time context to decide WHAT to say and WHEN.
 *
 * Rule anatomy:
 *   id           — unique rule identifier
 *   name         — human-readable name
 *   description  — what this rule does
 *   priority     — higher = evaluated first (1-100)
 *   category     — grouping: routine | event | academic | social | wellness | festival
 *   enabled      — toggle on/off from admin panel
 *
 *   conditions    — array of condition objects that ALL must be true (AND logic)
 *     .type       — "memory_exists" | "memory_value" | "time_match" | "day_match" |
 *                   "date_match" | "days_until" | "no_recent_message" | "search_events"
 *     .params     — type-specific parameters
 *
 *   cooldown_hours — minimum hours between consecutive firings of this rule per user
 *   relevance_threshold — 0.0-1.0, rule fires only if computed relevance >= this (default 0.70)
 *   message_template — Hinglish message template. Supports {{fact.key}} placeholders
 *   fallback_message — if template rendering fails
 *   trigger_type     — maps to TimeTrigger.triggerType
 *   recurrence       — null | "daily" | "weekdays" | "weekends" | "weekly"
 *
 * Condition type reference:
 *
 *  memory_exists { category, key }
 *    → true if user has an active memory with this category+key
 *
 *  memory_value { category, key, operator, value }
 *    → compares memory value: "eq", "neq", "contains", "not_contains"
 *
 *  time_match { hour_min, hour_max }
 *    → true if current IST hour is within [hour_min, hour_max]
 *
 *  day_match { days }
 *    → days: array of 0-6 (0=Sunday). True if today is in the list.
 *
 *  day_exclude { days }
 *    → exclude these days (e.g., weekends). True if today is NOT in the list.
 *
 *  date_match { key_category, key_name }
 *    → true if today matches the date stored in memory[category][key] (birthday etc.)
 *
 *  days_until { key_category, key_name, min, max }
 *    → true if the event date is min..max days away from today
 *
 *  memory_time_match { category, key, window_minutes }
 *    → true if the current IST time is within window_minutes of the time stored in
 *       that memory's timeValue field. Adapts to each user's actual learned schedule.
 *       Returns false if the memory doesn't exist yet (stays dormant).
 *
 *  no_recent_message { hours }
 *    → true if bot hasn't sent a proactive message to this user in last N hours
 *
 *  search_events { query_template }
 *    → always true; used to trigger a Google Search for this week's events/festivals.
 *       query_template can use {{date}} {{day}} {{month}} {{year}} placeholders.
 */

const CHATBOT_RULES = [

  // ═══════════════════════════════════════
  //  DAILY ROUTINE RULES
  // ═══════════════════════════════════════

  {
    id: 'morning_greeting',
    name: 'Morning Greeting',
    description: 'Say good morning near the user\'s learned wake-up time',
    priority: 90,
    category: 'routine',
    enabled: true,
    conditions: [
      // Fire near the user's actual stored wake_time (± 45 min) — learned from chat
      // If no wake_time memory exists yet, this rule stays dormant until learned
      { type: 'memory_time_match', params: { category: 'daily_routine', key: 'wake_time', window_minutes: 45 } },
      { type: 'no_recent_message', params: { hours: 10 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.65,
    message_template: 'Good morning {{fact.name}}! ☀️ Aaj ka kya plan hai?',
    fallback_message: 'Good morning! ☀️ Kya scene hai aaj?',
    trigger_type: 'wake_up',
    recurrence: 'daily',
  },

  {
    id: 'college_return_checkin',
    name: 'College Return Check-in',
    description: 'Ask how college went, firing near the user\'s stored college_return_time',
    priority: 85,
    category: 'routine',
    enabled: true,
    conditions: [
      // Fires when current time matches stored college_return_time (± 40 min)
      // Time is learned automatically when user says "I just came from college"
      // No day assumptions — fires any day the user's stored return time matches
      { type: 'memory_time_match', params: { category: 'daily_routine', key: 'college_return_time', window_minutes: 40 } },
      { type: 'no_recent_message', params: { hours: 4 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.70,
    message_template: 'Aaj college kaisa raha {{fact.name}}? 🏫 Kuch interesting hua?',
    fallback_message: 'College kaisa raha aaj? Bata! 😄',
    trigger_type: 'custom',
    recurrence: 'daily',
  },

  {
    id: 'weekend_no_college',
    name: 'Weekend — No College Messages',
    description: 'On weekends, skip college-related check-ins if user said college is closed',
    priority: 95, // higher priority so it suppresses college rules
    category: 'routine',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'academic', key: 'college_closed_days' } },
      { type: 'memory_value', params: { category: 'academic', key: 'college_closed_days', operator: 'contains', value: 'weekend' } },
      { type: 'day_match', params: { days: [0, 6] } },
    ],
    cooldown_hours: 999, // never fire — this is a suppression rule
    relevance_threshold: 1.0,
    message_template: null, // suppressor, no message
    fallback_message: null,
    trigger_type: null,
    _suppress_rules: ['college_return_checkin', 'college_start_motivation'],
  },

  {
    id: 'college_start_motivation',
    name: 'College Start Motivation',
    description: 'Send motivation near the user\'s stored college_start_time',
    priority: 80,
    category: 'routine',
    enabled: true,
    conditions: [
      // Fires 45 min before/after user's stored college_start_time — learned from chat
      // No day assumptions — fires any day the user has college at that time
      { type: 'memory_time_match', params: { category: 'daily_routine', key: 'college_start_time', window_minutes: 45 } },
      { type: 'no_recent_message', params: { hours: 10 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.70,
    message_template: 'Chal {{fact.name}}, college ka time ho raha hai! 🚀 Aaj kya classes hain?',
    fallback_message: 'College ka time! Aaj kya scene hai class mein? 📚',
    trigger_type: 'custom',
    recurrence: 'daily',
  },

  {
    id: 'sleep_reminder',
    name: 'Sleep Reminder',
    description: 'Remind user to sleep near their actual stored sleep_time — learned automatically',
    priority: 75,
    category: 'wellness',
    enabled: true,
    conditions: [
      // Fires within 30 min of user's stored sleep_time
      // sleep_time is learned when user says "so raha hu"/"going to sleep" repeatedly at similar times
      { type: 'memory_time_match', params: { category: 'daily_routine', key: 'sleep_time', window_minutes: 30 } },
      { type: 'no_recent_message', params: { hours: 3 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.65,
    message_template: 'Yaar {{fact.name}}, so ja na ab 😴 Kal baat karte hain. Good night! 🌙',
    fallback_message: 'Good night yaar! So ja ab, kal milte hain 🌙',
    trigger_type: 'sleep_checkin',
    recurrence: 'daily',
  },

  // ═══════════════════════════════════════
  //  ACADEMIC / EXAM RULES
  // ═══════════════════════════════════════

  {
    id: 'exam_prep_30min_before',
    name: 'Exam Prep — 30 min before',
    description: 'Check exam preparation 30 minutes before a scheduled exam',
    priority: 98,
    category: 'academic',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'academic', key: 'next_exam_datetime' } },
      { type: 'days_until', params: { key_category: 'academic', key_name: 'next_exam_datetime', min: 0, max: 0 } },
      { type: 'no_recent_message', params: { hours: 1 } },
    ],
    cooldown_hours: 4,
    relevance_threshold: 0.80,
    message_template: 'Bhai {{fact.name}}, exam ka time aa raha hai! 💪 Preparation kaisi chal rahi hai? kitne der ka exam hai btw?',
    fallback_message: 'Exam time! All the best bhai! 💪 Preparation kaisi rahi?',
    trigger_type: 'exam_prep',
    recurrence: null,
  },

  {
    id: 'exam_followup_after',
    name: 'Exam Follow-up — After exam',
    description: 'Ask how the exam went after the exam duration',
    priority: 97,
    category: 'academic',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'academic', key: 'exam_end_time' } },
      { type: 'no_recent_message', params: { hours: 1 } },
    ],
    cooldown_hours: 12,
    relevance_threshold: 0.85,
    message_template: 'Exam khatam hua? 🎉 Kaisa gaya {{fact.name}}? Sab likh paaya?',
    fallback_message: 'Exam ho gaya? Kaisa gaya bata! 🎉',
    trigger_type: 'custom',
    recurrence: null,
  },

  {
    id: 'exam_tomorrow_evening',
    name: 'Exam Tomorrow — Evening Prep',
    description: 'The evening before an exam, check on preparation',
    priority: 92,
    category: 'academic',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'academic', key: 'next_exam_datetime' } },
      { type: 'days_until', params: { key_category: 'academic', key_name: 'next_exam_datetime', min: 1, max: 1 } },
      { type: 'time_match', params: { hour_min: 19, hour_max: 21 } },
      { type: 'no_recent_message', params: { hours: 3 } },
    ],
    cooldown_hours: 20,
    relevance_threshold: 0.75,
    message_template: 'Yaar {{fact.name}}, kal exam hai na? 📝 Prep kaisi chal rahi hai? Kuch doubt hai toh bata!',
    fallback_message: 'Kal exam hai! Kaise chal raha hai padhai? Any doubts? 📚',
    trigger_type: 'exam_prep',
    recurrence: null,
  },

  // ═══════════════════════════════════════
  //  BIRTHDAY & SOCIAL RULES
  // ═══════════════════════════════════════

  {
    id: 'user_birthday',
    name: 'User Birthday Wish',
    description: 'Wish the user happy birthday on their birthday',
    priority: 99,
    category: 'social',
    enabled: true,
    conditions: [
      { type: 'date_match', params: { key_category: 'personal_info', key_name: 'birthday' } },
      { type: 'time_match', params: { hour_min: 0, hour_max: 0 } }, // midnight
      { type: 'no_recent_message', params: { hours: 12 } },
    ],
    cooldown_hours: 24,
    relevance_threshold: 0.95,
    message_template: '🎉🎂 HAPPY BIRTHDAY {{fact.name}}!!! 🥳🎈 Bohot sara pyaar aur good vibes tere liye! Aaj ka din tera hai, full enjoy kar! Party kab de raha hai? 😄🎁',
    fallback_message: '🎂 Happy Birthday!!! 🥳 Enjoy the day to the fullest! 🎉',
    trigger_type: 'custom',
    recurrence: null,
  },

  {
    id: 'friend_birthday',
    name: 'Friend Birthday Reminder',
    description: 'Remind user about their friend\'s birthday',
    priority: 88,
    category: 'social',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'social', key: 'friend_birthday' } },
      { type: 'date_match', params: { key_category: 'social', key_name: 'friend_birthday' } },
      { type: 'time_match', params: { hour_min: 8, hour_max: 10 } },
    ],
    cooldown_hours: 24,
    relevance_threshold: 0.80,
    message_template: 'Hey {{fact.name}}! Tere friend ka birthday hai aaj 🎂 Wish kiya kya? 😄',
    fallback_message: 'Yaad hai? Tere friend ka birthday hai aaj! 🎂 Wish kar de!',
    trigger_type: 'custom',
    recurrence: null,
  },

  // ═══════════════════════════════════════
  //  FESTIVAL & EVENT RULES (Google Search)
  // ═══════════════════════════════════════

  {
    id: 'weekly_events_fetch',
    name: 'Weekly Events & Festivals',
    description: 'Fetch upcoming Indian festivals/events for this week using Google Search',
    priority: 70,
    category: 'festival',
    enabled: true,
    conditions: [
      { type: 'time_match', params: { hour_min: 9, hour_max: 11 } },
      { type: 'no_recent_message', params: { hours: 8 } },
      { type: 'search_events', params: { query_template: 'Indian festivals and events this week {{date}} {{month}} {{year}} list' } },
    ],
    cooldown_hours: 20,
    relevance_threshold: 0.70,
    message_template: 'Hey {{fact.name}}! {{event_info}} 🎉 Kya plan hai tere liye?',
    fallback_message: null, // skip if search returns nothing
    trigger_type: 'custom',
    recurrence: 'daily',
  },

  {
    id: 'festival_day_wish',
    name: 'Festival Day Wish',
    description: 'Wish the user on festival days discovered from search',
    priority: 86,
    category: 'festival',
    enabled: true,
    conditions: [
      { type: 'time_match', params: { hour_min: 8, hour_max: 10 } },
      { type: 'search_events', params: { query_template: 'is today a holiday or festival in India {{date}} {{month}} {{year}}' } },
      { type: 'no_recent_message', params: { hours: 12 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.72,
    message_template: '{{event_info}} 🎉 Happy {{event_name}} {{fact.name}}! Kaise celebrate kar raha hai?',
    fallback_message: null,
    trigger_type: 'custom',
    recurrence: null,
  },

  // ═══════════════════════════════════════
  //  WELLNESS / MOOD CHECK-IN RULES
  // ═══════════════════════════════════════

  {
    id: 'afternoon_checkin',
    name: 'Afternoon Casual Check-in',
    description: 'Casual afternoon check-in — just vibing',
    priority: 50,
    category: 'wellness',
    enabled: true,
    conditions: [
      { type: 'time_match', params: { hour_min: 14, hour_max: 16 } },
      { type: 'no_recent_message', params: { hours: 5 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.60,
    message_template: 'Kya scene hai {{fact.name}}? 😄 Lunch ho gaya? Bata kya chal raha!',
    fallback_message: 'Hey! Kya scene hai? Bata kya chal raha! 😄',
    trigger_type: 'mood_checkin',
    recurrence: 'daily',
  },

  {
    id: 'evening_vibes',
    name: 'Evening Vibe Check',
    description: 'Evening casual message — movies, food, fun topics',
    priority: 55,
    category: 'wellness',
    enabled: true,
    conditions: [
      { type: 'time_match', params: { hour_min: 19, hour_max: 21 } },
      { type: 'no_recent_message', params: { hours: 4 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.60,
    message_template: 'Evening vibes! 🌙 {{fact.name}}, aaj kuch dekha ya ghuma? Bata scene kya hai!',
    fallback_message: 'Evening! Kya plan hai aaj raat ka? 😊',
    trigger_type: 'mood_checkin',
    recurrence: 'daily',
  },

  {
    id: 'inactivity_checkin',
    name: 'Inactivity Check-in',
    description: 'If user hasn\'t chatted in a while, reach out',
    priority: 40,
    category: 'wellness',
    enabled: true,
    conditions: [
      { type: 'no_recent_message', params: { hours: 24 } },
      { type: 'time_match', params: { hour_min: 11, hour_max: 13 } },
    ],
    cooldown_hours: 20,
    relevance_threshold: 0.65,
    message_template: 'Hey {{fact.name}}! Kaafi time ho gaya yaar, sab theek? 💛 Bas check kar raha tha!',
    fallback_message: 'Hey! Kaafi time ho gaya, sab theek hai na? Bas check kar raha tha 💛',
    trigger_type: 'mood_checkin',
    recurrence: null,
  },

  // ═══════════════════════════════════════
  //  INTEREST-BASED RULES
  // ═══════════════════════════════════════

  {
    id: 'anime_new_episode',
    name: 'Anime Interest — Weekly Check',
    description: 'If user watches anime, chat about it on weekends',
    priority: 45,
    category: 'social',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'interests', key: 'anime' } },
      { type: 'day_match', params: { days: [6] } }, // Saturday
      { type: 'time_match', params: { hour_min: 18, hour_max: 20 } },
      { type: 'no_recent_message', params: { hours: 6 } },
    ],
    cooldown_hours: 160, // once a week
    relevance_threshold: 0.68,
    message_template: 'Weekend hai {{fact.name}}! 🍿 Koi naya anime episode dekha? {{fact.anime}} ka kya scene hai?',
    fallback_message: 'Weekend hai! Kuch anime dekha iss week? 🍿',
    trigger_type: 'custom',
    recurrence: 'weekly',
  },

  {
    id: 'cricket_match_check',
    name: 'Cricket Match — If user likes cricket',
    description: 'Check for cricket matches if user is interested',
    priority: 60,
    category: 'social',
    enabled: true,
    conditions: [
      { type: 'memory_exists', params: { category: 'interests', key: 'cricket' } },
      { type: 'time_match', params: { hour_min: 13, hour_max: 15 } },
      { type: 'search_events', params: { query_template: 'India cricket match today {{date}} {{month}} {{year}}' } },
      { type: 'no_recent_message', params: { hours: 6 } },
    ],
    cooldown_hours: 22,
    relevance_threshold: 0.70,
    message_template: 'Bhai {{fact.name}}! {{event_info}} 🏏 Dekh raha hai kya?',
    fallback_message: null,
    trigger_type: 'custom',
    recurrence: null,
  },

];

// ═══════════════════════════════════════
//  GLOBAL CONFIG
// ═══════════════════════════════════════

const RULE_ENGINE_CONFIG = {
  // Default relevance threshold — rules with relevance below this don't fire
  default_relevance_threshold: 0.70,

  // Max proactive messages per user per day
  max_messages_per_day: 6,

  // Minimum gap between any two proactive messages to same user (minutes)
  min_gap_minutes: 60,

  // Hours considered "do not disturb" (no proactive messages)
  dnd_hours: { start: 0, end: 6 }, // midnight to 6 AM

  // How often the rule engine runs (cron interval)
  evaluation_interval_minutes: 60,

  // Google Search cache duration (minutes) — avoid re-searching same queries
  search_cache_minutes: 360, // 6 hours

  // Maximum rules that can fire per evaluation cycle per user
  max_rules_per_cycle: 2,
};

module.exports = {
  CHATBOT_RULES,
  RULE_ENGINE_CONFIG,
};
