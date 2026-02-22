/**
 * VibeCheck — Main Server Application
 * AI-Powered Mental Health Support for Indian College Students
 */

require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');

// Config
const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');
const { initGemini } = require('./config/gemini');

// Routes
const webhookRoutes = require('./routes/webhook');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const dsRoutes = require('./routes/ds');
const chatRoutes = require('./routes/chat');

// Middleware
const { apiLimiter } = require('./middleware/rateLimiter');

// Services
const { initBot } = require('./services/telegramService');
const { initCronJobs } = require('./jobs/cronJobs');
const { processWebMessage, getWebChatHistory } = require('./services/webChatService');
const { initPinecone } = require('./services/vectorService');
const log = require('./utils/logger');

const app = express();
const server = http.createServer(app);

// ── Socket.IO Setup ──
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  },
});

// Socket.IO auth and room management
io.on('connection', (socket) => {
  log.system(`Socket connected: ${socket.id}`);

  // Admin joins the admins room for crisis alerts
  socket.on('admin:join', (data) => {
    socket.join('admins');
    log.system(`Admin joined crisis alert room: ${socket.id}`);
  });

  // ── Web Chat via Socket.IO ──
  socket.on('chat:join', async (data) => {
    const sessionId = data?.sessionId || socket.id;
    socket.sessionId = sessionId;
    socket.join(`chat:${sessionId}`);
    log.system(`Web chat session joined: ${sessionId}`);

    // Send chat history
    const history = await getWebChatHistory(sessionId);
    socket.emit('chat:history', { history });
  });

  socket.on('chat:message', async (data) => {
    const sessionId = socket.sessionId || socket.id;
    const text = data?.text;
    if (!text || !text.trim()) return;

    log.incoming('WebSocket', sessionId, text);

    // Send typing indicator
    socket.emit('chat:typing', { typing: true });

    try {
      const response = await processWebMessage(sessionId, text, io, socket);

      socket.emit('chat:typing', { typing: false });
      socket.emit('chat:response', {
        text: response.text,
        photo: response.photo,
        time: new Date().toISOString(),
      });

      log.outgoing('WebSocket', sessionId, response.text);
    } catch (err) {
      socket.emit('chat:typing', { typing: false });
      socket.emit('chat:response', {
        text: 'Yaar technical issue aa gaya 😅 Try again!',
        time: new Date().toISOString(),
      });
      log.error('WebSocket', 'Chat message failed', err);
    }
  });

  socket.on('disconnect', () => {
    log.system(`Socket disconnected: ${socket.id}`);
  });
});

// Make io accessible to routes/services
app.set('io', io);

// ── Core Middleware ──
app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(morgan('dev'));

// ── Routes ──

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'vibecheck-server',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Telegram webhook (no API rate limiter — has its own)
app.use('/webhook', webhookRoutes);

// Admin auth
app.use('/api/v1/admin', authRoutes);

// Admin dashboard API
app.use('/api/v1/dashboard', apiLimiter, adminRoutes);

// Data Science internal API
app.use('/api/v1/ds', dsRoutes);

// Web Chat API
app.use('/api/v1/chat', chatRoutes);

// User Insights API (memory, patterns, triggers)
const insightsRoutes = require('./routes/insights');
app.use('/api/v1/insights', insightsRoutes);

// ── 404 Handler ──
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ── Global Error Handler ──
app.use((err, req, res, next) => {
  log.error('Express', 'Unhandled error', err);
  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// ── Startup ──
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    // 1. Connect to MongoDB
    await connectDB();

    // 2. Connect to Redis
    connectRedis();

    // 3. Initialize Gemini AI
    initGemini();

    // 4. Initialize Pinecone Vector DB
    await initPinecone();

    // 5. Initialize Telegram Bot
    initBot(io);

    // 6. Start Cron Jobs
    initCronJobs(io);

    // 6. Start HTTP server
    server.listen(PORT, () => {
      log.divider('VIBECHECK SERVER STARTED');
      log.system(`Server running on port ${PORT}`);
      log.system(`Environment: ${process.env.NODE_ENV || 'development'}`);
      log.system(`Health check: http://localhost:${PORT}/health`);
      log.system(`Webhook: POST /webhook/telegram`);
      log.system(`Web Chat: Socket.IO + /api/v1/chat/*`);
      log.system(`Admin API: /api/v1/dashboard/*`);
      log.system(`DS API: /api/v1/ds/*`);
      log.divider('');
    });
  } catch (error) {
    log.error('Server', 'Startup failed', error);
    process.exit(1);
  }
};

startServer();

module.exports = { app, server };
