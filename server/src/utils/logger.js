/**
 * VibeCheck Logger — Colorized console logging with timestamps
 * Provides structured, readable logs for every subsystem
 */

const COLORS = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
  bgBlue: '\x1b[44m',
  bgMagenta: '\x1b[45m',
  bgCyan: '\x1b[46m',
};

const timestamp = () => {
  const now = new Date();
  return now.toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' }) +
    '.' + String(now.getMilliseconds()).padStart(3, '0');
};

const pad = (str, len = 12) => str.padEnd(len);

const log = {
  // ── Core system logs ──
  system(msg, data) {
    console.log(`${COLORS.cyan}[${timestamp()}]${COLORS.reset} ${COLORS.bright}⚙️  SYSTEM ${COLORS.reset} ${msg}`, data !== undefined ? data : '');
  },

  // ── Incoming message ──
  incoming(source, userId, text) {
    const preview = text?.substring(0, 80) || '(empty)';
    console.log(
      `${COLORS.green}[${timestamp()}]${COLORS.reset} ${COLORS.bright}📩 IN ${COLORS.reset}    ` +
      `${COLORS.dim}[${source}]${COLORS.reset} ` +
      `User:${COLORS.yellow}${userId?.toString().slice(-6)}${COLORS.reset} ` +
      `"${COLORS.white}${preview}${COLORS.reset}"`
    );
  },

  // ── Outgoing message ──
  outgoing(dest, userId, text) {
    const preview = text?.substring(0, 80) || '(empty)';
    console.log(
      `${COLORS.blue}[${timestamp()}]${COLORS.reset} ${COLORS.bright}📤 OUT${COLORS.reset}    ` +
      `${COLORS.dim}[${dest}]${COLORS.reset} ` +
      `User:${COLORS.yellow}${userId?.toString().slice(-6)}${COLORS.reset} ` +
      `"${COLORS.cyan}${preview}${COLORS.reset}"`
    );
  },

  // ── Crisis detection ──
  crisis(severity, userId, detail) {
    const sev = severity.toUpperCase();
    const color = severity === 'critical' ? COLORS.bgRed : severity === 'high' ? COLORS.red : COLORS.yellow;
    console.log(
      `${color}[${timestamp()}] 🚨 CRISIS  [${sev}]${COLORS.reset} ` +
      `User:${COLORS.yellow}${userId?.toString().slice(-6)}${COLORS.reset} ` +
      `${detail}`
    );
  },

  // ── Gemini AI ──
  gemini(action, detail) {
    console.log(
      `${COLORS.magenta}[${timestamp()}]${COLORS.reset} ${COLORS.bright}🤖 GEMINI${COLORS.reset}  ` +
      `${action}: ${COLORS.dim}${typeof detail === 'object' ? JSON.stringify(detail) : detail}${COLORS.reset}`
    );
  },

  // ── Function call / tool execution ──
  tool(toolName, args, result) {
    console.log(
      `${COLORS.cyan}[${timestamp()}]${COLORS.reset} ${COLORS.bright}🔧 TOOL  ${COLORS.reset}  ` +
      `${COLORS.white}${toolName}${COLORS.reset}(${COLORS.dim}${JSON.stringify(args || {}).substring(0, 100)}${COLORS.reset})` +
      (result ? ` → ${COLORS.green}${typeof result === 'object' ? JSON.stringify(result).substring(0, 80) : result}${COLORS.reset}` : '')
    );
  },

  // ── Flow engine ──
  flow(action, flowName, userId, detail) {
    console.log(
      `${COLORS.yellow}[${timestamp()}]${COLORS.reset} ${COLORS.bright}🌊 FLOW  ${COLORS.reset}  ` +
      `${action} ${COLORS.white}${flowName}${COLORS.reset} ` +
      `User:${COLORS.yellow}${userId?.toString().slice(-6)}${COLORS.reset}` +
      (detail ? ` — ${COLORS.dim}${detail}${COLORS.reset}` : '')
    );
  },

  // ── Vector / Embedding ──
  vector(action, detail) {
    console.log(
      `${COLORS.blue}[${timestamp()}]${COLORS.reset} ${COLORS.bright}📐 VECTOR${COLORS.reset}  ` +
      `${action}: ${COLORS.dim}${detail}${COLORS.reset}`
    );
  },

  // ── Sentiment ──
  sentiment(userId, score, label, topics) {
    const emoji = score > 0.3 ? '😊' : score < -0.3 ? '😟' : '😐';
    console.log(
      `${COLORS.green}[${timestamp()}]${COLORS.reset} ${COLORS.bright}${emoji} MOOD  ${COLORS.reset}  ` +
      `User:${COLORS.yellow}${userId?.toString().slice(-6)}${COLORS.reset} ` +
      `Score:${COLORS.white}${score?.toFixed(2)}${COLORS.reset} ` +
      `Label:${COLORS.dim}${label}${COLORS.reset} ` +
      `Topics:${COLORS.dim}[${(topics || []).join(',')}]${COLORS.reset}`
    );
  },

  // ── Database operations ──
  db(action, detail) {
    console.log(
      `${COLORS.green}[${timestamp()}]${COLORS.reset} ${COLORS.bright}💾 DB    ${COLORS.reset}  ` +
      `${action}: ${COLORS.dim}${detail}${COLORS.reset}`
    );
  },

  // ── Errors ──
  error(module, msg, err) {
    console.error(
      `${COLORS.red}[${timestamp()}] ❌ ERROR  [${module}]${COLORS.reset} ` +
      `${msg}`,
      err?.message || err || ''
    );
  },

  // ── Warnings ──
  warn(module, msg) {
    console.warn(
      `${COLORS.yellow}[${timestamp()}] ⚠️  WARN   [${module}]${COLORS.reset} ${msg}`
    );
  },

  // ── Performance / timing ──
  perf(label, ms) {
    const color = ms < 500 ? COLORS.green : ms < 2000 ? COLORS.yellow : COLORS.red;
    console.log(
      `${color}[${timestamp()}]${COLORS.reset} ${COLORS.bright}⏱️  PERF  ${COLORS.reset}  ` +
      `${label}: ${color}${ms}ms${COLORS.reset}`
    );
  },

  // ── Divider for readability ──
  divider(label) {
    console.log(
      `${COLORS.dim}──────────────── ${label || ''} ────────────────${COLORS.reset}`
    );
  },

  // ── Pipeline step tracking ──
  pipeline(step, total, detail) {
    console.log(
      `${COLORS.cyan}[${timestamp()}]${COLORS.reset} ${COLORS.bright}📋 STEP ${step}/${total}${COLORS.reset} ${detail}`
    );
  },
};

module.exports = log;
