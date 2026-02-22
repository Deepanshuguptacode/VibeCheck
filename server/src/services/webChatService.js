/**
 * Web Chat Service — Processes messages from the web interface
 * Same pipeline as Telegram but sends responses via Socket.IO
 */

const { User, Message } = require('../models');
const geminiService = require('./geminiService');
const crisisService = require('./crisisService');
const flowService = require('./flowService');
const vectorService = require('./vectorService');
const { executeTool } = require('./toolExecutor');
const memoryService = require('./memoryService');
const log = require('../utils/logger');
const crypto = require('crypto');

/**
 * Process a web chat message — identical pipeline to Telegram
 * @param {string} sessionId - Unique web session ID (used as pseudo chatId)
 * @param {string} text - User message text
 * @param {Object} io - Socket.IO instance
 * @param {Object} socket - The user's socket connection
 * @returns {Object} Response with text and optional photo
 */
const processWebMessage = async (sessionId, text, io, socket) => {
  if (!text || !text.trim()) return { text: '', photo: null };

  const pipelineStart = Date.now();

  try {
    log.divider('WEB CHAT PIPELINE');
    log.incoming('Web', sessionId, text);

    // ── Step 1: Get or create web user ──
    log.pipeline(1, 11, 'Get/Create Web User');
    const user = await getOrCreateWebUser(sessionId);
    if (!user) {
      return { text: 'Error creating user session. Please refresh.', photo: null };
    }
    log.db('User loaded', `id=${user._id} consent=${user.consentGiven} risk=${user.riskLevel}`);

    // Handle commands
    if (text.startsWith('/')) {
      log.system(`Command detected: ${text}`);
      const cmdResponse = await handleWebCommand(text, user);
      return { text: cmdResponse, photo: null };
    }

    // Auto-consent for web users (they accepted by using the chat)
    if (!user.consentGiven) {
      user.consentGiven = true;
      user.consentDate = new Date();
      await user.save();
      log.system('Web user auto-consented');
    }

    // ── Step 2: Crisis Keyword Scan (Tier 1 — <5ms) ──
    log.pipeline(2, 11, 'Crisis Keyword Scan');
    const crisisScanStart = Date.now();
    const crisisScan = crisisService.keywordScan(text);
    log.perf('Crisis scan', Date.now() - crisisScanStart);

    if (crisisScan.isCrisis) {
      log.crisis(crisisScan.severity, user._id, `Keyword match: "${crisisScan.matchedPhrase}"`);

      // Create alert
      await crisisService.createCrisisAlert(
        user._id,
        crisisScan.severity,
        'keyword',
        `Matched: "${crisisScan.matchedPhrase}" in web message`,
        io
      );

      // Save messages
      await Message.create({ userId: user._id, direction: 'incoming', text, sentimentLabel: 'very_negative', sentimentScore: -0.9, topics: ['crisis'] });
      const crisisResponse = crisisService.getCrisisResponse(crisisScan.severity);
      await Message.create({ userId: user._id, direction: 'outgoing', text: crisisResponse });

      return { text: crisisResponse, photo: null };
    }
    log.system('No crisis keywords detected ✓');

    // ── Step 3: Save incoming message ──
    log.pipeline(3, 11, 'Save incoming message to DB');
    const savedMessage = await Message.create({
      userId: user._id,
      direction: 'incoming',
      text,
      metadata: { source: 'web', sessionId },
    });
    log.db('Message saved', `id=${savedMessage._id}`);

    // ── Step 4: Get conversation history ──
    log.pipeline(4, 11, 'Load conversation history');
    const history = await Message.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();
    history.reverse();
    log.db('History loaded', `${history.length} messages`);

    // ── Step 5: Check active flow ──
    log.pipeline(5, 11, 'Check active flow');
    const flowState = await flowService.getFlowState(user._id);
    if (flowState) {
      log.flow('Active', flowState.flowName, user._id, `step=${flowState.currentStep}`);
    } else {
      log.system('No active flow');
    }

    // ── Step 6: Send to Gemini ──
    log.pipeline(6, 11, 'Gemini AI chat');
    const geminiStart = Date.now();
    const geminiResult = await geminiService.chat(user, text, history, flowState);
    log.perf('Gemini response', Date.now() - geminiStart);
    log.gemini('Response', { textLen: geminiResult.text?.length, functionCalls: geminiResult.functionCalls.length });

    // ── Step 7: Execute function calls ──
    log.pipeline(7, 11, `Execute ${geminiResult.functionCalls.length} function calls`);
    let responseText = geminiResult.text;
    let photoToSend = null;

    for (const fc of geminiResult.functionCalls) {
      log.tool(fc.name, fc.args);
      const toolResult = await executeTool(fc, user._id, io);
      log.tool(fc.name, null, toolResult.result);

      if (toolResult.responseText) {
        responseText = toolResult.responseText;
      }
      if (toolResult.sendPhoto) {
        photoToSend = toolResult.sendPhoto;
      }
    }

    // ── Step 8: Advance flow if active ──
    log.pipeline(8, 11, 'Advance flow');
    if (flowState) {
      const flowAdvance = await flowService.advanceFlow(user._id, text);
      if (flowAdvance?.prompt && !responseText) {
        responseText = flowAdvance.prompt;
        log.flow('Advanced', flowState.flowName, user._id, 'next prompt available');
      }
    }

    // ── Step 9: Response ready ──
    log.pipeline(9, 11, 'Response ready');
    log.outgoing('Web', user._id, responseText);

    // ── Step 10: Save outgoing message ──
    log.pipeline(10, 11, 'Save outgoing message');
    if (responseText) {
      await Message.create({
        userId: user._id,
        direction: 'outgoing',
        text: responseText,
      });
      log.db('Outgoing saved', `for user ${user._id}`);
    }

    // ── Step 11: Background — Sentiment analysis + embedding + memory ──
    log.pipeline(11, 11, 'Background: sentiment + embedding + memory');
    setImmediate(async () => {
      try {
        const sentStart = Date.now();
        const sentiment = await geminiService.analyzeSentiment(text);
        log.perf('Sentiment analysis', Date.now() - sentStart);
        log.sentiment(user._id, sentiment.score, sentiment.label, sentiment.topics);

        await Message.findByIdAndUpdate(savedMessage._id, {
          sentimentScore: sentiment.score,
          sentimentLabel: sentiment.label,
          intent: sentiment.intent,
          topics: sentiment.topics,
        });

        const embStart = Date.now();
        await vectorService.storeMessageEmbedding(savedMessage._id, text, user._id);
        log.perf('Embedding stored', Date.now() - embStart);

        // Record time pattern from message timestamp
        await memoryService.recordTimePattern(user._id);

        // Check if it's time for memory extraction (every ~8 messages)
        const shouldExtract = await memoryService.shouldExtractMemory(user._id);
        if (shouldExtract) {
          log.system('🧠 Memory extraction interval reached — extracting...');
          await memoryService.extractMemories(user._id);
        }
      } catch (err) {
        log.error('Background', 'Processing failed', err);
      }
    });

    // Update last active
    user.lastActive = new Date();
    await user.save();

    log.perf('TOTAL WEB PIPELINE', Date.now() - pipelineStart);
    log.divider('END WEB PIPELINE');

    return { text: responseText || '', photo: photoToSend };
  } catch (error) {
    log.error('WebChat', 'Message processing failed', error);
    return { text: 'Yaar thoda technical issue aa gaya 😅 Ek min mein try kar!', photo: null };
  }
};

/**
 * Get or create a user for web chat sessions
 * Uses sessionId as a pseudo telegramChatId
 */
const getOrCreateWebUser = async (sessionId) => {
  try {
    const webId = `web_${sessionId}`;

    let user = await User.findOne({ telegramChatId: webId });
    if (!user) {
      const anonymizedId = crypto.createHash('sha256').update(webId).digest('hex').slice(0, 16);
      user = await User.create({
        telegramChatId: webId,
        anonymizedId: `web_${anonymizedId}`,
        consentGiven: true, // Web users consent by using the chat
        consentDate: new Date(),
      });
      log.system(`New web user onboarded: web_${anonymizedId}`);
    }

    return user;
  } catch (error) {
    log.error('WebChat', 'User creation failed', error);
    return null;
  }
};

/**
 * Handle commands in web chat
 */
const handleWebCommand = async (text, user) => {
  const command = text.split(' ')[0].toLowerCase();

  switch (command) {
    case '/start':
      return 'Hey! 😄 Main hoon VibeCheck — tera AI college buddy. Bata kya scene hai!';
    case '/help':
      return '🛠️ Commands:\n/start — Naya conversation\n/mood — Apna mood bata\n/exam — Exam add kar\n/resources — Mental health resources\n\nYa bas normally baat kar mere se! 😊';
    case '/mood':
      return 'Aaj kaisa feel ho raha hai? Scale of 1-10 bata, ya bas apne words mein bata de 🙂';
    case '/exam':
      return 'Bata konsa exam hai aur kab hai? (e.g., "DBMS 25 March")\nMain yaad rakh lunga! 📚';
    case '/resources':
      return '📞 Vandrevala Foundation: 1860-2662-345 (24/7)\n📞 iCall (TISS): 9152987821\n📞 AASRA: 9820466726 (24/7)\n\n💡 Box Breathing: Breathe in 4s, hold 4s, out 4s. Repeat.\n💡 5-4-3-2-1 Grounding: 5 things you see, 4 touch, 3 hear, 2 smell, 1 taste.';
    default:
      return 'Ye command samajh nahi aaya 😅 /help try kar!';
  }
};

/**
 * Get chat history for a web session
 */
const getWebChatHistory = async (sessionId) => {
  try {
    const webId = `web_${sessionId}`;
    const user = await User.findOne({ telegramChatId: webId });
    if (!user) return [];

    const messages = await Message.find({ userId: user._id })
      .sort({ createdAt: 1 })
      .limit(50)
      .select('direction text createdAt')
      .lean();

    return messages.map(m => ({
      role: m.direction === 'incoming' ? 'user' : 'bot',
      text: m.text,
      time: m.createdAt,
    }));
  } catch (error) {
    log.error('WebChat', 'History load failed', error);
    return [];
  }
};

module.exports = {
  processWebMessage,
  getOrCreateWebUser,
  getWebChatHistory,
};
