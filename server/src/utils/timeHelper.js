/**
 * Time Helper — Centralized time provider
 * ──────────────────────────────────────────
 * All services should use `getCurrentTime()` instead of `new Date()`.
 * This enables the admin to override time for testing the rules engine.
 *
 * Override is stored in-memory (resets on server restart) and can be
 * set/cleared via the admin API.
 */

// In-memory time override — stores an OFFSET so the clock keeps ticking
// _offsetMs = (desired time - wall-clock time at the moment override was set)
let _offsetMs = null;

/**
 * Get the current time (respects admin override).
 * When overridden, the clock keeps advancing at real speed — only the
 * starting point shifts.
 * @returns {Date}
 */
const getCurrentTime = () => {
  if (_offsetMs !== null) {
    return new Date(Date.now() + _offsetMs);
  }
  return new Date();
};

/**
 * Get current time in IST (Indian Standard Time)
 * @returns {Date} — Date object representing IST
 */
const getCurrentIST = () => {
  const now = getCurrentTime();
  // Convert to IST: UTC + 5:30
  const istOffset = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istOffset);
};

/**
 * Get IST hour (0-23) and minute (0-59)
 * @returns {{ hour: number, minute: number, dayOfWeek: number, date: number, month: number, year: number }}
 */
const getISTComponents = () => {
  const ist = getCurrentIST();
  return {
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
    dayOfWeek: ist.getUTCDay(), // 0=Sun, 6=Sat
    date: ist.getUTCDate(),
    month: ist.getUTCMonth() + 1, // 1-12
    year: ist.getUTCFullYear(),
  };
};

/**
 * Set admin time override for testing.
 * Stores an offset so the clock keeps ticking from the desired moment.
 * @param {string|Date|null} time — ISO string, Date, or null to clear
 */
const setTimeOverride = (time) => {
  if (time === null || time === undefined) {
    _offsetMs = null;
    console.log('🕐 Time override cleared — using real time');
    return null;
  }
  const desired = new Date(time).getTime();
  _offsetMs = desired - Date.now();
  const display = new Date(Date.now() + _offsetMs).toISOString();
  console.log(`🕐 Time override set to: ${display}  (offset ${_offsetMs > 0 ? '+' : ''}${Math.round(_offsetMs / 60000)} min)`);
  return display;
};

/**
 * Get the current time override (or null if using real time)
 * @returns {string|null}
 */
const getTimeOverride = () => {
  if (_offsetMs === null) return null;
  return new Date(Date.now() + _offsetMs).toISOString();
};

/**
 * Check if a given date (IST) is today
 * @param {Date|string} dateToCheck
 * @returns {boolean}
 */
const isToday = (dateToCheck) => {
  const target = new Date(dateToCheck);
  const now = getCurrentIST();
  return (
    target.getUTCDate() === now.getUTCDate() &&
    target.getUTCMonth() === now.getUTCMonth() &&
    target.getUTCFullYear() === now.getUTCFullYear()
  );
};

/**
 * Calculate days until a target date (from IST today)
 * @param {Date|string} targetDate
 * @returns {number} — can be negative if target is in the past
 */
const daysUntil = (targetDate) => {
  const target = new Date(targetDate);
  const now = getCurrentIST();
  // Zero out the time for date-only comparison
  const targetDay = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  const todayDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((targetDay - todayDay) / (24 * 60 * 60 * 1000));
};

/**
 * Check if a date matches today's month+day (for birthdays, annual events)
 * @param {string} dateStr — "MM-DD", "DD/MM", "YYYY-MM-DD", or parseable date
 * @returns {boolean}
 */
const matchesMonthDay = (dateStr) => {
  if (!dateStr) return false;
  const now = getCurrentIST();
  const todayMonth = now.getUTCMonth() + 1;
  const todayDate = now.getUTCDate();

  // Try MM-DD or DD-MM formats
  const dashMatch = dateStr.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (dashMatch) {
    const [, a, b] = dashMatch;
    // Heuristic: if first number > 12, it's DD-MM
    if (parseInt(a) > 12) {
      return parseInt(a) === todayDate && parseInt(b) === todayMonth;
    }
    // Otherwise assume MM-DD
    return parseInt(a) === todayMonth && parseInt(b) === todayDate;
  }

  // Try full date parsing
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.getUTCMonth() + 1 === todayMonth && parsed.getUTCDate() === todayDate;
  }

  return false;
};

/**
 * Parse a time string like "3:30 PM", "15:30", "8pm" into { hour, minute }
 * @param {string} timeStr
 * @returns {{ hour: number, minute: number }|null}
 */
const parseTimeString = (timeStr) => {
  if (!timeStr) return null;

  // "3:30 PM", "03:30PM", "3:30pm"
  const match12 = timeStr.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)/i);
  if (match12) {
    let hour = parseInt(match12[1]);
    const minute = parseInt(match12[2] || '0');
    const period = match12[3].toLowerCase();
    if (period === 'pm' && hour !== 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    return { hour, minute };
  }

  // "15:30", "8:00"
  const match24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    return { hour: parseInt(match24[1]), minute: parseInt(match24[2]) };
  }

  // "8pm", "10am"
  const matchSimple = timeStr.match(/^(\d{1,2})\s*(am|pm)$/i);
  if (matchSimple) {
    let hour = parseInt(matchSimple[1]);
    const period = matchSimple[2].toLowerCase();
    if (period === 'pm' && hour !== 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    return { hour, minute: 0 };
  }

  return null;
};

module.exports = {
  getCurrentTime,
  getCurrentIST,
  getISTComponents,
  setTimeOverride,
  getTimeOverride,
  isToday,
  daysUntil,
  matchesMonthDay,
  parseTimeString,
};
