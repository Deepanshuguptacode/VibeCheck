const rateLimit = require('express-rate-limit');

// General API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Telegram webhook rate limiter (generous — Telegram sends many messages)
const webhookLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 60, // 60 messages per minute (enough for a busy bot)
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Rate limit per chat ID
    return req.body?.message?.chat?.id || req.ip;
  },
  message: { error: 'Message rate limit exceeded' },
});

// Auth endpoints (strict — prevent brute force)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10, // 10 login attempts per 15 min
  standardHeaders: true,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
});

module.exports = { apiLimiter, webhookLimiter, authLimiter };
