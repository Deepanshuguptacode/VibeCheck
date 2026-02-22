/**
 * Telegram Bot Service
 * Handles all Telegram-specific logic: message processing, sending, keyboards
 */

const TelegramBot = require('node-telegram-bot-api');
const { User, Message } = require('../models');
const geminiService = require('./geminiService');
const crisisService = require('./crisisService');
const flowService = require('./flowService');
const vectorService = require('./vectorService');
const { executeTool } = require('./toolExecutor');
const memoryService = require('./memoryService');
const log = require('../utils/logger');

let bot = null;
let io = null; // Socket.IO instance

/**
 * Initialize Telegram bot in polling mode (works on localhost, no webhook needed)
 */
const initBot = (socketIO) => {
  io = socketIO;

  bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, {
    polling: {
      interval: 1000,      // Poll every 1 second
      autoStart: true,
      params: {
        timeout: 10,       // Long-poll timeout
        allowed_updates: ['message', 'callback_query'],
      },
    },
  });

  // Attach message handler directly — polling delivers messages here
  bot.on('message', async (msg) => {
    try {
      if (msg.text) {
        await processMessage(msg);
      }
    } catch (err) {
      log.error('Telegram', 'Polling message handler error', err);
    }
  });

  bot.on('polling_error', (err) => {
    log.error('Telegram', `Polling error: ${err.code} — ${err.message}`);
  });

  log.system('Telegram bot initialized ✅ (polling mode)');
  return bot;
};

/**
 * Get the bot instance
 */
const getBot = () => bot;

/**
 * Main message processing pipeline
 * This is the core function that processes every incoming Telegram message
 */
const processMessage = async (telegramMessage) => {
  const chatId = telegramMessage.chat.id;
  const text = telegramMessage.text;
  const messageId = telegramMessage.message_id;
  // Extract Telegram identity metadata
  const telegramFrom = telegramMessage.from || {};
  const telegramFirstName = telegramFrom.first_name || telegramFrom.username || null;

  // Ignore non-text messages for now
  if (!text) return;

  const pipelineStart = Date.now();

  try {
    log.divider('TELEGRAM MESSAGE PIPELINE');
    log.incoming('Telegram', chatId, text);

    // ── Step 1: Get or create user ──
    log.pipeline(1, 11, 'Get/Create User');
    const user = await getOrCreateUser(chatId);
    if (!user) return;
    log.db('User loaded', `id=${user._id} consent=${user.consentGiven} risk=${user.riskLevel}`);

    // Auto-seed the user's Telegram name into memory if not already stored
    if (telegramFirstName) {
      try {
        const { UserMemory } = require('../models');
        const existing = await UserMemory.findOne({ userId: user._id, key: 'name', isActive: true });
        if (!existing) {
          await UserMemory.upsertMemory(user._id, 'personal_info', 'name', telegramFirstName, 0.95, 'auto-seeded from Telegram profile');
          log.db('Memory seeded', `name=${telegramFirstName}`);
        }
      } catch (e) {
        // Non-critical — continue without seeding
      }
    }

    // Handle commands
    if (text.startsWith('/')) {
      log.system(`Command detected: ${text}`);
      await handleCommand(chatId, text, user);
      return;
    }

    // Check consent
    if (!user.consentGiven) {
      log.warn('Telegram', `User ${chatId} hasn't given consent yet`);
      await sendConsentPrompt(chatId);
      return;
    }

    // ── Step 2: Crisis Keyword Scan (Tier 1 — <5ms) ──
    log.pipeline(2, 11, 'Crisis Keyword Scan');
    const crisisScanStart = Date.now();
    const crisisScan = crisisService.keywordScan(text);
    log.perf('Crisis scan', Date.now() - crisisScanStart);
    if (crisisScan.isCrisis) {
      log.crisis(crisisScan.severity, user._id, `Keyword match: "${crisisScan.matchedPhrase}"`);
      await handleCrisis(chatId, user, crisisScan, text);
      return;
    }
    log.system('No crisis keywords detected ✓');

    // ── Step 3: Save incoming message ──
    log.pipeline(3, 11, 'Save incoming message to DB');
    const savedMessage = await Message.create({
      userId: user._id,
      direction: 'incoming',
      text,
      metadata: { telegramMessageId: messageId },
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
        log.flow('Advanced', flowState.flowName, user._id, `next prompt available`);
      }
    }

    // ── Step 9: Send response ──
    log.pipeline(9, 11, 'Send response');
    if (photoToSend) {
      log.outgoing('Telegram', user._id, `[PHOTO] ${responseText || '😂'}`);
      await sendPhoto(chatId, photoToSend, responseText || '😂');
      // Photo caption already contains the text — don't send text separately
    } else if (responseText) {
      log.outgoing('Telegram', user._id, responseText);
      await sendMessage(chatId, responseText);
    }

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

        // Store embedding for vector search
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

    log.perf('TOTAL PIPELINE', Date.now() - pipelineStart);
    log.divider('END PIPELINE');
  } catch (error) {
    log.error('Telegram', 'Message processing failed', error);
    await sendMessage(chatId, 'Yaar thoda technical issue aa gaya 😅 Ek min mein try kar!');
  }
};

/**
 * Handle crisis detection
 */
const handleCrisis = async (chatId, user, crisisScan, originalText) => {
  try {
    // Create crisis alert
    await crisisService.createCrisisAlert(
      user._id,
      crisisScan.severity,
      'keyword',
      `Matched: "${crisisScan.matchedPhrase}" in message`,
      io
    );

    // Send crisis response
    const response = crisisService.getCrisisResponse(crisisScan.severity);
    await sendMessage(chatId, response);

    // Log the message
    await Message.create({
      userId: user._id,
      direction: 'incoming',
      text: originalText,
      sentimentLabel: 'very_negative',
      sentimentScore: -0.9,
      topics: ['crisis'],
      flowTriggered: 'none',
    });

    await Message.create({
      userId: user._id,
      direction: 'outgoing',
      text: response,
    });
  } catch (error) {
    console.error('❌ Crisis handling error:', error);
    // Always send something in a crisis
    const fallback = crisisService.getCrisisResponse('high');
    await sendMessage(chatId, fallback);
  }
};

/**
 * Handle bot commands
 */
const handleCommand = async (chatId, text, user) => {
  const command = text.split(' ')[0].toLowerCase();

  switch (command) {
    case '/start':
      if (user.consentGiven) {
        await sendMessage(
          chatId,
          'Hey! Wapas aa gaya? 😄 Bata kya scene hai!'
        );
      } else {
        await sendConsentPrompt(chatId);
      }
      break;

    case '/consent':
      user.consentGiven = true;
      user.consentDate = new Date();
      await user.save();
      await sendMessage(
        chatId,
        'Thanks yaar! 🙌 Ab baat karte hain freely. Main hoon tera college buddy — VibeCheck. Bata, kya chal raha hai life mein?'
      );
      break;

    case '/help':
      await sendMessage(
        chatId,
        `*VibeCheck Commands:*\n\n` +
          `/start — Start/restart conversation\n` +
          `/help — Show this help\n` +
          `/mood — Tell me how you're feeling\n` +
          `/exam — Add an upcoming exam\n` +
          `/resources — Mental health resources\n` +
          `/deletedata — Delete all your data\n` +
          `/stop — Pause notifications\n\n` +
          `Or just talk to me like a friend! 😊`,
        { parse_mode: 'Markdown' }
      );
      break;

    case '/mood':
      await sendMessage(
        chatId,
        'Aaj kaisa feel ho raha hai? Scale of 1-10 bata, ya bas apne words mein bata de 🙂'
      );
      break;

    case '/exam':
      await sendMessage(
        chatId,
        'Bata konsa exam hai aur kab hai? (e.g., "DBMS 25 March")\nMain yaad rakh lunga aur time pe remind karunga! 📚'
      );
      break;

    case '/resources':
      const resources = vectorService.getCuratedResources('mental health help support', null);
      const formatted = resources
        .map((r) => {
          if (r.contact) return `📞 *${r.title}*: ${r.contact}\n   ${r.description}`;
          return `💡 *${r.title}*\n   ${r.description}`;
        })
        .join('\n\n');
      await sendMessage(chatId, `*Helpful Resources:*\n\n${formatted}`, {
        parse_mode: 'Markdown',
      });
      break;

    case '/deletedata':
      await sendMessage(
        chatId,
        '⚠️ Ye tera saara data delete kar dega — conversations, mood history, sab kuch. Are you sure?\n\nType "DELETE CONFIRM" to proceed.',
      );
      break;

    case '/stop':
      user.isActive = false;
      await user.save();
      await sendMessage(
        chatId,
        'Okay yaar, main proactive messages band kar deta hoon. Jab bhi baat karni ho, /start bol dena. Take care! 💛'
      );
      break;

    default:
      await sendMessage(chatId, 'Ye command samajh nahi aaya 😅 /help try kar!');
  }
};

/**
 * Get or create user from Telegram chat ID
 */
const getOrCreateUser = async (chatId) => {
  try {
    const chatIdStr = chatId.toString();

    let user = await User.findOne({ telegramChatId: chatIdStr });

    if (!user) {
      const anonymizedId = User.createAnonymizedId(chatIdStr);
      user = await User.create({
        telegramChatId: chatIdStr,
        anonymizedId,
      });
      log.system(`New user onboarded: ${anonymizedId}`);
    }

    return user;
  } catch (error) {
    log.error('User', 'Creation failed', error);
    return null;
  }
};

/**
 * Send consent prompt to new users
 */
const sendConsentPrompt = async (chatId) => {
  await sendMessage(
    chatId,
    `Hey! 👋 Main hoon *VibeCheck* — tera AI college buddy.\n\n` +
      `Main tere saath casual baat karunga, exam reminders dunga, aur agar kabhi low feel ho toh support bhi.\n\n` +
      `🔒 *Privacy:*\n` +
      `- Tera naam ya identity kisi ko nahi dikhegi\n` +
      `- Data encrypted hai\n` +
      `- Kabhi bhi /deletedata se sab delete kar sakta hai\n\n` +
      `Shuru karne ke liye /consent type kar!\n` +
      `Zyada jaankaari ke liye /help type kar.`,
    { parse_mode: 'Markdown' }
  );
};

/**
 * Send a text message via Telegram
 */
const sendMessage = async (chatId, text, options = {}) => {
  if (!bot) {
    console.error('❌ Bot not initialized');
    return;
  }

  try {
    // Telegram has 4096 char limit
    if (text.length > 4000) {
      const chunks = text.match(/.{1,4000}/gs) || [text];
      for (const chunk of chunks) {
        await bot.sendMessage(chatId, chunk, options);
      }
    } else {
      await bot.sendMessage(chatId, text, options);
    }
  } catch (error) {
    log.error('Telegram', 'Send message failed', error);
  }
};

/**
 * Send a photo via Telegram.
 * @param {string|Buffer} photo - A URL string OR a Buffer (for AI-generated images)
 */
const sendPhoto = async (chatId, photo, caption = '') => {
  if (!bot) return;

  try {
    if (Buffer.isBuffer(photo)) {
      // AI-generated image — send as multipart file upload
      await bot.sendPhoto(chatId, photo, { caption }, { filename: 'image.png', contentType: 'image/png' });
    } else {
      // URL string — Telegram fetches it directly
      await bot.sendPhoto(chatId, photo, { caption });
    }
  } catch (error) {
    log.error('Telegram', 'Photo send failed', error);
    // Fallback to text
    await sendMessage(chatId, caption || '😂');
  }
};

module.exports = {
  initBot,
  getBot,
  processMessage,
  sendMessage,
  sendPhoto,
  getOrCreateUser,
};
