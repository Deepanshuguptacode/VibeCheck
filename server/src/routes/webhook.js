/**
 * Telegram Webhook Route
 * POST /webhook/telegram — Entry point for all student messages
 */

const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { webhookLimiter } = require('../middleware/rateLimiter');
const { processMessage } = require('../services/telegramService');

// Telegram webhook endpoint
router.post(
  '/telegram',
  webhookLimiter,
  telegramAuth,
  async (req, res) => {
    try {
      // Immediately respond to Telegram (within 60s requirement)
      res.status(200).json({ ok: true });

      const update = req.body;

      // Handle text messages
      if (update.message && update.message.text) {
        await processMessage(update.message);
      }

      // Handle callback queries (inline keyboard buttons)
      if (update.callback_query) {
        // Future: handle inline button responses
        console.log('📲 Callback query:', update.callback_query.data);
      }
    } catch (error) {
      console.error('❌ Webhook processing error:', error);
      // Don't send error to Telegram — already responded 200
    }
  }
);

module.exports = router;
