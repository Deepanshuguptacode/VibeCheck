/**
 * Tool Executor — Executes Gemini function calls
 * Bridges Gemini's decisions with actual server-side actions
 */

const { User, MoodHistory, Message } = require('../models');
const crisisService = require('./crisisService');
const flowService = require('./flowService');
const vectorService = require('./vectorService');
const geminiService = require('./geminiService');
const memoryService = require('./memoryService');
const timeHelper = require('../utils/timeHelper');

// Imgflip template library — generates fresh meme images via Imgflip API
// Templates: { id, text0 (top), text1 (bottom) }
const IMGFLIP_TEMPLATES = {
  exams: [
    { id: '61579',     text0: 'One does not simply',       text1: 'Study the whole semester lmaoo' },
    { id: '181913649', text0: 'Studying regularly',        text1: 'All-nighter before exam 😤' },
    { id: '4087833',   text0: 'Me waiting for results',    text1: '' },
  ],
  coding: [
    { id: '135256802', text0: 'Me & Stack Overflow',       text1: 'Fixing every bug together' },
    { id: '181913649', text0: 'Writing clean code',        text1: 'Pasta code at 3 AM 🍝' },
    { id: '87743020',  text0: 'Fix the bug',               text1: 'Add 3 more bugs' },
  ],
  hostel: [
    { id: '181913649', text0: 'Getting a home-cooked meal', text1: 'Eating mess food daily 😭' },
    { id: '100777631', text0: 'Is this',                   text1: 'What hygiene?' },
  ],
  friends: [
    { id: '217743513', text0: 'Share notes',               text1: 'UNO draw 25' },
    { id: '135256802', text0: 'Me & my bestie',            text1: 'Sharing attendance' },
  ],
  college: [
    { id: '181913649', text0: 'Going to 8 AM lecture',     text1: 'Skipping and watching Netflix 💀' },
    { id: '131087935', text0: 'Attendance',                text1: 'Running away from me' },
  ],
  engineering: [
    { id: '61579',     text0: 'One does not simply',       text1: 'Graduate from engineering without crying' },
    { id: '181913649', text0: 'Sleep',                     text1: 'Assignments at midnight' },
  ],
  stress: [
    { id: '80707627',  text0: 'Me looking at my syllabus', text1: '' },
    { id: '4087833',   text0: 'My brain during exams',     text1: '' },
  ],
  default: [
    { id: '181913649', text0: 'College expectations',      text1: 'College reality 💀' },
    { id: '87743020',  text0: 'Sleep 8 hours',             text1: 'Watch 1 more episode' },
  ],
};

/**
 * Generate a meme image via Imgflip public API.
 * Uses the anonymous imgflip_hubot account (rate-limited but free).
 * Returns the hosted image URL on success, null on failure.
 */
async function generateImgflipMeme(templateId, text0 = '', text1 = '') {
  try {
    const params = new URLSearchParams({
      template_id: templateId,
      username: 'imgflip_hubot',
      password: 'imgflip_hubot',
      text0: text0.substring(0, 120),
      text1: text1.substring(0, 120),
    });

    const res = await fetch('https://api.imgflip.com/caption_image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    const data = await res.json();
    if (data.success) {
      return data.data.url; // e.g. https://i.imgflip.com/XXXX.png
    }
    console.warn(`⚠️ Imgflip API error: ${data.error_message}`);
    return null;
  } catch (err) {
    console.warn(`⚠️ Imgflip fetch failed: ${err.message}`);
    return null;
  }
}

/**
 * Execute a single tool call from Gemini
 * @returns {{ result: any, responseText: string|null }}
 */
const executeTool = async (toolCall, userId, io) => {
  const { name, args } = toolCall;

  try {
    switch (name) {
      case 'log_mood_entry':
        return await handleLogMood(userId, args);

      case 'trigger_flow':
        return await handleTriggerFlow(userId, args);

      case 'get_exam_schedule':
        return await handleGetExamSchedule(userId, args);

      case 'create_study_plan':
        return await handleCreateStudyPlan(userId, args);

      case 'set_reminder':
        return await handleSetReminder(userId, args);

      case 'fetch_resource':
        return await handleFetchResource(args);

      case 'escalate_to_crisis':
        return await handleEscalateCrisis(userId, args, io);

      case 'send_meme':
        return await handleSendMeme(args);

      case 'get_similar_past_moods':
        return await handleGetSimilarMoods(userId, args);

      case 'store_user_memory':
        return await handleStoreUserMemory(userId, args);

      case 'create_time_trigger':
        return await handleCreateTimeTrigger(userId, args);

      case 'update_dashboard':
        return await handleUpdateDashboard(userId, args);

      case 'generate_meme_image':
        return await handleGenerateMemeImage(userId, args);

      case 'google_search':
        return await handleGoogleSearch(args);

      default:
        console.warn(`⚠️ Unknown tool: ${name}`);
        return { result: { error: 'Unknown tool' }, responseText: null };
    }
  } catch (error) {
    console.error(`❌ Tool execution error (${name}):`, error.message);
    return { result: { error: error.message }, responseText: null };
  }
};

// ── Tool Handlers ──

async function handleLogMood(userId, args) {
  const { score, label, tags = [] } = args;

  await MoodHistory.create({
    userId,
    date: new Date(),
    score,
    label,
    tags,
    source: 'gemini',
  });

  return { result: { logged: true, score, label }, responseText: null };
}

async function handleTriggerFlow(userId, args) {
  const { flow_name, reason } = args;
  const flowResult = await flowService.activateFlow(userId, flow_name, reason);

  if (flowResult?.initialPrompt) {
    return {
      result: { flowActivated: flow_name },
      responseText: flowResult.initialPrompt,
    };
  }

  return { result: { flowActivated: flow_name }, responseText: null };
}

async function handleGetExamSchedule(userId, args) {
  const user = await User.findById(userId).lean();
  const schedule = user?.examSchedule || [];

  if (args.subject) {
    const filtered = schedule.filter((e) =>
      e.subject.toLowerCase().includes(args.subject.toLowerCase())
    );
    return { result: { exams: filtered }, responseText: null };
  }

  // Return upcoming exams (within next 14 days)
  const now = timeHelper.getCurrentTime();
  const twoWeeks = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const upcoming = schedule.filter((e) => new Date(e.date) >= now && new Date(e.date) <= twoWeeks);

  return { result: { exams: upcoming }, responseText: null };
}

async function handleCreateStudyPlan(userId, args) {
  const { subject, topics, hours_available } = args;
  const plan = await geminiService.generateStudyPlan(subject, topics || [], hours_available);

  return {
    result: { planGenerated: true, subject },
    responseText: `📚 *${subject} Quick Plan:*\n\n${plan}`,
  };
}

async function handleSetReminder(userId, args) {
  const { message, delay_minutes } = args;

  // Store reminder in memory/Redis for the cron job to pick up
  const { sessionStore } = require('../config/redis');
  const reminderId = `reminder:${userId}:${Date.now()}`;
  await sessionStore.set(
    reminderId,
    {
      userId: userId.toString(),
      message,
      sendAt: Date.now() + (delay_minutes || 120) * 60 * 1000,
    },
    (delay_minutes || 120) * 60 + 60 // TTL slightly longer than delay
  );

  return {
    result: { reminderSet: true, delay: delay_minutes },
    responseText: null,
  };
}

async function handleFetchResource(args) {
  const { query, resource_type } = args;
  const resources = await vectorService.searchResources(query, resource_type);

  if (resources.length === 0) {
    return { result: { resources: [] }, responseText: null };
  }

  const formatted = resources
    .map((r) => {
      if (r.type === 'helpline') {
        return `📞 *${r.title}*: ${r.contact}\n   ${r.description}`;
      }
      return `💡 *${r.title}*\n   ${r.description}`;
    })
    .join('\n\n');

  return {
    result: { resources: resources.length },
    responseText: formatted,
  };
}

async function handleEscalateCrisis(userId, args, io) {
  const { severity, trigger_detail } = args;

  const alert = await crisisService.createCrisisAlert(
    userId,
    severity,
    'gemini',
    trigger_detail,
    io
  );

  const crisisResponse = crisisService.getCrisisResponse(severity);

  return {
    result: { crisisAlertCreated: true, alertId: alert?._id },
    responseText: crisisResponse,
  };
}

async function handleSendMeme(args) {
  const { topic } = args;
  const templates = IMGFLIP_TEMPLATES[topic] || IMGFLIP_TEMPLATES.default;
  const tpl = templates[Math.floor(Math.random() * templates.length)];

  const memeUrl = await generateImgflipMeme(tpl.id, tpl.text0, tpl.text1);

  if (!memeUrl) {
    // Fallback: return text description only
    return {
      result: { memeUrl: null, fallback: true },
      responseText: `${tpl.text0}\n\n${tpl.text1} 💀`,
    };
  }

  return {
    result: { memeUrl },
    responseText: null,
    sendPhoto: memeUrl,
  };
}

async function handleGetSimilarMoods(userId, args) {
  const { current_message, top_k = 5 } = args;
  const similar = await vectorService.findSimilarMessages(current_message, userId, top_k);

  if (similar.length === 0) {
    return { result: { similarMessages: [] }, responseText: null };
  }

  // Format for Gemini context
  const context = similar.map((m) => ({
    text: m.text?.substring(0, 200),
    mood: m.sentimentLabel,
    date: m.createdAt,
  }));

  return { result: { similarMessages: context }, responseText: null };
}

async function handleStoreUserMemory(userId, args) {
  const { category, key, value, confidence = 0.8, time_value, time_independent, day_of_week, recurrence, expires_at } = args;

  try {
    const { UserMemory } = require('../models');

    // ── Resolve time_value accurately using override-aware clock ──
    let resolvedTimeValue = null;

    if (time_value !== undefined && time_value !== null && time_value !== '') {
      const raw = String(time_value).trim().toLowerCase();

      // Check for "now" / "current" / empty-ish values
      if (['now', 'current', 'abhi', 'right now', 'currently'].includes(raw)) {
        resolvedTimeValue = timeHelper.getCurrentTime().toISOString();
      } else {
        // Try parsing as ISO string or date
        const parsed = new Date(time_value);
        if (!isNaN(parsed.getTime())) {
          resolvedTimeValue = parsed.toISOString();
        } else {
          // Try parsing simple time expressions like "3pm", "3:30 PM", "15:30"
          const timeParts = timeHelper.parseTimeString(time_value);
          if (timeParts) {
            // Build an IST date for today (override-aware) at that clock time
            const ist = timeHelper.getCurrentIST();
            ist.setUTCHours(timeParts.hour, timeParts.minute, 0, 0);
            // Convert back from IST representation to real UTC
            const utcMs = ist.getTime() - (5.5 * 60 * 60 * 1000);
            resolvedTimeValue = new Date(utcMs).toISOString();
          } else {
            // Last resort — just store what we got
            resolvedTimeValue = time_value;
          }
        }
      }
    }

    // If fact is time-dependent but no time_value provided, fall back to "now"
    if (!resolvedTimeValue && time_independent === false) {
      resolvedTimeValue = timeHelper.getCurrentTime().toISOString();
    }

    // Build time options object
    const timeOpts = {};
    if (resolvedTimeValue) {
      timeOpts.timeValue = resolvedTimeValue;
    }
    if (time_independent !== undefined) {
      timeOpts.timeIndependent = time_independent;
    }
    if (day_of_week !== undefined && Array.isArray(day_of_week)) {
      timeOpts.dayOfWeek = day_of_week;
    }
    if (recurrence !== undefined) {
      timeOpts.recurrenceType = recurrence;
    }
    if (expires_at !== undefined && expires_at !== null) {
      timeOpts.expiresAt = expires_at;
    }

    await UserMemory.upsertMemory(userId, category, key, value, confidence, 'llm_extraction', '', timeOpts);

    const timeInfo = resolvedTimeValue ? ` (time: ${resolvedTimeValue}, recurrence: ${recurrence || 'none'})` : '';
    console.log(`🧠 Memory stored: [${category}] ${key} = ${value}${timeInfo}`);
    return { result: { stored: true, category, key, value, hasTime: !!resolvedTimeValue }, responseText: null };
  } catch (err) {
    console.error(`❌ Memory store failed:`, err.message);
    return { result: { stored: false, error: err.message }, responseText: null };
  }
}

async function handleCreateTimeTrigger(userId, args) {
  const { trigger_type, delay_minutes, message, context = '', recurring = false, recurrence_pattern = null } = args;

  try {
    // Validate delay_minutes — must be a positive number
    const delayMins = Math.max(1, parseFloat(delay_minutes) || 5); // min 1 minute
    const triggerAt = new Date(timeHelper.getCurrentTime().getTime() + delayMins * 60 * 1000);

    // Detect channel based on user type
    const { TimeTrigger, User } = require('../models');
    const user = await User.findById(userId).lean();
    const channel = user?.telegramChatId?.startsWith('web_') ? 'web' : 'telegram';

    const trigger = await TimeTrigger.createFromLLM(
      userId,
      trigger_type,
      triggerAt,
      message,
      context,
      channel,
      recurring,
      recurrence_pattern
    );

    console.log(`⏰ Trigger created: ${trigger_type} at ${triggerAt.toISOString()} — "${message.substring(0, 50)}"`);
    return {
      result: {
        triggerCreated: true,
        triggerType: trigger_type,
        scheduledFor: triggerAt.toISOString(),
        triggerId: trigger._id,
      },
      responseText: null,
    };
  } catch (err) {
    console.error(`❌ Trigger creation failed:`, err.message);
    return { result: { triggerCreated: false, error: err.message }, responseText: null };
  }
}

// ── Dashboard Update Handler ──

async function handleUpdateDashboard(userId, args) {
  const { action } = args;
  const { User } = require('../models');

  try {
    const user = await User.findById(userId);
    if (!user) return { result: { error: 'User not found' }, responseText: null };

    switch (action) {
      case 'add_exam': {
        const exam = {
          subject: args.subject || 'Unknown Subject',
          date: args.exam_date ? new Date(args.exam_date) : null,
          topics: args.topics || [],
          prepStatus: args.prep_status || 'not_started',
        };
        user.examSchedule.push(exam);
        await user.save();
        console.log(`📊 Dashboard: Added exam — ${exam.subject}`);
        return { result: { updated: true, action, subject: exam.subject }, responseText: null };
      }

      case 'update_exam': {
        const examIdx = user.examSchedule.findIndex(
          (e) => e.subject.toLowerCase().includes((args.subject || '').toLowerCase())
        );
        if (examIdx >= 0) {
          if (args.prep_status) user.examSchedule[examIdx].prepStatus = args.prep_status;
          if (args.exam_date) user.examSchedule[examIdx].date = new Date(args.exam_date);
          if (args.topics) user.examSchedule[examIdx].topics = args.topics;
          await user.save();
          console.log(`📊 Dashboard: Updated exam — ${args.subject}`);
          return { result: { updated: true, action, subject: args.subject }, responseText: null };
        }
        return { result: { updated: false, error: `Exam "${args.subject}" not found` }, responseText: null };
      }

      case 'add_career_goal': {
        const goal = {
          goal: args.goal || 'Untitled Goal',
          category: args.goal_category || 'other',
          status: args.goal_status || 'planned',
          deadline: args.deadline ? new Date(args.deadline) : null,
          notes: args.notes || '',
          updatedAt: new Date(),
        };
        user.careerGoals.push(goal);
        await user.save();
        console.log(`📊 Dashboard: Added career goal — ${goal.goal}`);
        return { result: { updated: true, action, goal: goal.goal }, responseText: null };
      }

      case 'update_career_goal': {
        const goalIdx = user.careerGoals.findIndex(
          (g) => g.goal.toLowerCase().includes((args.goal || '').toLowerCase())
        );
        if (goalIdx >= 0) {
          if (args.goal_status) user.careerGoals[goalIdx].status = args.goal_status;
          if (args.deadline) user.careerGoals[goalIdx].deadline = new Date(args.deadline);
          if (args.notes) user.careerGoals[goalIdx].notes = args.notes;
          user.careerGoals[goalIdx].updatedAt = new Date();
          await user.save();
          console.log(`📊 Dashboard: Updated career goal — ${args.goal}`);
          return { result: { updated: true, action, goal: args.goal }, responseText: null };
        }
        return { result: { updated: false, error: `Goal "${args.goal}" not found` }, responseText: null };
      }

      case 'add_research_paper': {
        const paper = {
          title: args.paper_title || 'Untitled Paper',
          status: args.paper_status || 'idea',
          deadline: args.deadline ? new Date(args.deadline) : null,
          notes: args.notes || '',
          updatedAt: new Date(),
        };
        user.researchPapers.push(paper);
        await user.save();
        console.log(`📊 Dashboard: Added research paper — ${paper.title}`);
        return { result: { updated: true, action, title: paper.title }, responseText: null };
      }

      case 'update_research_paper': {
        const paperIdx = user.researchPapers.findIndex(
          (p) => p.title.toLowerCase().includes((args.paper_title || '').toLowerCase())
        );
        if (paperIdx >= 0) {
          if (args.paper_status) user.researchPapers[paperIdx].status = args.paper_status;
          if (args.deadline) user.researchPapers[paperIdx].deadline = new Date(args.deadline);
          if (args.notes) user.researchPapers[paperIdx].notes = args.notes;
          user.researchPapers[paperIdx].updatedAt = new Date();
          await user.save();
          console.log(`📊 Dashboard: Updated research paper — ${args.paper_title}`);
          return { result: { updated: true, action, title: args.paper_title }, responseText: null };
        }
        return { result: { updated: false, error: `Paper "${args.paper_title}" not found` }, responseText: null };
      }

      case 'set_productivity_score': {
        user.productivityScore = Math.max(0, Math.min(10, args.productivity_score || 5));
        await user.save();
        console.log(`📊 Dashboard: Productivity score → ${user.productivityScore}/10`);
        return { result: { updated: true, action, score: user.productivityScore }, responseText: null };
      }

      case 'set_dashboard_notes': {
        user.dashboardNotes = args.notes || '';
        await user.save();
        console.log(`📊 Dashboard: Notes updated`);
        return { result: { updated: true, action }, responseText: null };
      }

      default:
        return { result: { error: `Unknown dashboard action: ${action}` }, responseText: null };
    }
  } catch (err) {
    console.error(`❌ Dashboard update failed:`, err.message);
    return { result: { updated: false, error: err.message }, responseText: null };
  }
}

// ── Meme Image Generation Handler (Nano Banana Model) ──

async function handleGenerateMemeImage(userId, args) {
  const { prompt, context: memeContext = '', style = 'meme' } = args;

  try {
    console.log(`🎨 AI image generation: "${prompt.substring(0, 60)}..." (style: ${style})`);

    const stylePrefix = {
      meme: 'Funny college meme image:',
      diagram: 'Clear educational diagram:',
      comic: 'Comic strip panel:',
      motivational: 'Motivational poster:',
    }[style] || 'Image:';

    const fullPrompt = `${stylePrefix} ${prompt}. Make it vibrant, relatable to Indian college students, high quality.`;

    // Call Gemini image generation via REST — gemini-2.5-flash-image returns base64 inlineData
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: fullPrompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || `HTTP ${response.status}`);
    }

    const parts = data.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(p => p.inlineData);
    const textPart  = parts.find(p => p.text);

    if (imagePart) {
      // Convert base64 PNG → Buffer — Telegram accepts Buffer directly via multipart upload
      const imageBuffer = Buffer.from(imagePart.inlineData.data, 'base64');
      console.log(`🖼️  Image generated: ${imageBuffer.length} bytes`);

      // Log for analytics
      const { ToolCallLog } = require('../models');
      await ToolCallLog.create({
        sessionId: `meme_${Date.now()}`,
        userId,
        toolName: 'generate_meme_image',
        parameters: { prompt: fullPrompt.substring(0, 100), style },
        result: { generated: true, bytes: imageBuffer.length },
        latencyMs: 0,
      }).catch(() => {});

      return {
        result: { generated: true, style, bytes: imageBuffer.length },
        responseText: textPart?.text || null,
        sendPhoto: imageBuffer, // Buffer — sent as multipart upload to Telegram
      };
    }

    // No image part returned — fall back to Imgflip API
    console.warn('⚠️  No image in Gemini response, falling back to Imgflip');
    throw new Error('No inlineData in response');

  } catch (err) {
    console.warn(`⚠️  AI image failed (${err.message}), falling back to Imgflip`);

    // Imgflip fallback — keyword-match to template
    const kw = prompt.toLowerCase();
    let memeKey = 'default';
    if (kw.includes('exam') || kw.includes('study') || kw.includes('test') || kw.includes('syllabus')) memeKey = 'exams';
    else if (kw.includes('code') || kw.includes('program') || kw.includes('bug') || kw.includes('debug')) memeKey = 'coding';
    else if (kw.includes('stress') || kw.includes('panic') || kw.includes('cry') || kw.includes('burnout')) memeKey = 'stress';
    else if (kw.includes('hostel') || kw.includes('mess') || kw.includes('room')) memeKey = 'hostel';
    else if (kw.includes('friend') || kw.includes('group') || kw.includes('notes')) memeKey = 'friends';
    else if (kw.includes('college') || kw.includes('campus') || kw.includes('lecture')) memeKey = 'college';
    else if (kw.includes('engineer') || kw.includes('engg') || kw.includes('btech')) memeKey = 'engineering';

    const templates = IMGFLIP_TEMPLATES[memeKey] || IMGFLIP_TEMPLATES.default;
    const tpl = templates[Math.floor(Math.random() * templates.length)];
    const memeUrl = await generateImgflipMeme(tpl.id, tpl.text0, tpl.text1).catch(() => null);

    if (!memeUrl) {
      return {
        result: { generated: false, fallback: 'text' },
        responseText: `*${tpl.text0}*\n\n_${tpl.text1}_ 💀`,
      };
    }

    return {
      result: { generated: false, fallback: 'imgflip', imageUrl: memeUrl },
      responseText: null,
      sendPhoto: memeUrl,
    };
  }
}

// ── Google Search Handler (Real-Time Grounding via REST API) ──

async function handleGoogleSearch(args) {
  const { query } = args;
  if (!query) return { result: { error: 'No query provided' }, responseText: null };

  const API_KEY = process.env.GEMINI_API_KEY;
  // Use gemini-2.5-flash — fast, supports google_search grounding
  const SEARCH_MODEL = 'gemini-2.5-flash';

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${SEARCH_MODEL}:generateContent?key=${API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Answer this accurately using current web search results. Be concise and factual.\n\nQuery: ${query}` }] }],
          tools: [{ google_search: {} }],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Google Search REST error:', data.error?.message);
      return { result: { error: data.error?.message || 'Search failed', query }, responseText: null };
    }

    const answerText = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No results found for this query.';
    const groundingChunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = groundingChunks.slice(0, 4).map(c => c.web?.title).filter(Boolean);

    console.log(`🔍 Google Search: "${query.substring(0, 60)}" → ${answerText.substring(0, 80)}...`);

    return {
      result: {
        query,
        answer: answerText,
        sources,
        grounded: groundingChunks.length > 0,
      },
      responseText: null,
    };
  } catch (err) {
    console.error('Google Search handler error:', err.message);
    return { result: { error: err.message, query }, responseText: null };
  }
}

module.exports = { executeTool };
