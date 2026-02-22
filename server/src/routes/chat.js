/**
 * Web Chat Routes — REST + Socket.IO for browser-based chatbot
 * GET  /api/v1/chat/history?sessionId=xxx — Get chat history
 * POST /api/v1/chat/send — Send a message (REST fallback)
 */

const express = require('express');
const router = express.Router();
const { processWebMessage, getWebChatHistory } = require('../services/webChatService');
const log = require('../utils/logger');

// Get chat history for a session
router.get('/history', async (req, res) => {
  try {
    const { sessionId } = req.query;
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId required' });
    }

    const history = await getWebChatHistory(sessionId);
    res.json({ history });
  } catch (error) {
    log.error('ChatRoute', 'History fetch failed', error);
    res.status(500).json({ error: 'Failed to load history' });
  }
});

// REST endpoint for sending messages (fallback for Socket.IO)
router.post('/send', async (req, res) => {
  try {
    const { sessionId, text } = req.body;
    if (!sessionId || !text) {
      return res.status(400).json({ error: 'sessionId and text required' });
    }

    const io = req.app.get('io');
    const response = await processWebMessage(sessionId, text, io, null);
    res.json({ response });
  } catch (error) {
    log.error('ChatRoute', 'Send failed', error);
    res.status(500).json({ error: 'Failed to process message' });
  }
});

module.exports = router;
