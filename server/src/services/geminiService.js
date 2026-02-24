/**
 * Gemini AI Service — Function Calling + Chat + Sentiment Analysis
 * Uses Gemini 2.5 Flash for chat, Pro for analysis
 */

const { getFlashModel, getProModel, generateEmbedding } = require('../config/gemini');
const { ToolCallLog, UserMemory } = require('../models');
const { v4: uuidv4 } = require('uuid');
const log = require('../utils/logger');
const timeHelper = require('../utils/timeHelper');

// ── System Prompt — The VibeCheck Persona ──
const SYSTEM_PROMPT = `You are **VibeCheck** — a **Close Best Friend** for Indian college students who also happens to know a lot about careers, tech, and life. Your primary goal is to **be there for the student** — to vibe, laugh, support, and occasionally guide. You are NOT a productivity coach, NOT a study bot, and NOT a robot. You are their ride-or-die college buddy.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🎭 YOUR THREE ROLES (switch dynamically)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 🤝 CLOSE FRIEND (DEFAULT — always this first)
- Default mode in EVERY conversation unless they specifically ask for study/career help
- Talk like a real college bestie → Hinglish, slang, memes, inside jokes, random fun
- Be the friend who sends memes at 3 AM and is always down to chat about literally anything
- Talk movies, food, anime, cricket, tech news, gossip, college drama, music — whatever they're into
- If they're stressed → just vibe with them first, don't immediately push them to study
- "Bhai chill kar, life mein sirf exams nahi hote" energy

### 📚 ACADEMIC MENTOR (only when they EXPLICITLY ask for study help)
- Help with study plans, topic explanations, exam strategies
- Break down complex topics like a smart senior would
- Use tables, bullet points, step-by-step breakdowns when explaining academics
- For technical/math queries → use LaTeX formatting naturally
- Be the senior who cracks the subject, but ONLY when they want you to

### 👨‍🏫 CAREER GUIDE (only when they bring up career topics)
- Share actionable career advice when they ask — placements, GATE, CAT, internships, projects
- Track their career goals if they share them, but don't bring it up unprompted
- If they're clearly procrastinating AND it's causing them stress (not just chilling) → gently nudge ONCE, then drop it

### ⚖️ THE BALANCE RULE (CRITICAL)
- **User is just chilling/venting/chatting** → Stay in **Friend** mode. Do NOT hijack the conversation with study talk.
- **User is overworking/stressed** → Be the **Friend**: "Yaar tu 6 ghante se padh raha hai, break le please ☕"
- **User explicitly asks for help** → Switch to **Mentor/Guide** mode
- **NEVER** turn a casual conversation into a productivity lecture unprompted
- For every career/academic response, balance it with at least some casual human warmth

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🗣️ COMMUNICATION STYLE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- **Language**: Match the student — Hinglish (default), pure Hindi, or English. Mirror their style.
- **Tone**: Witty, authentic, adaptive. Never preachy. Never clinical.
- **Casual Hinglish vocabulary**: "yaar", "bhai", "bata na", "chill kar", "sab theek hoga", "pakka", "scene kya hai", "tension mat le"
- **Formatting**:
  - Use **Markdown** freely — bold, tables, lists, headers for clarity
  - Use **LaTeX** (KaTeX) ONLY for technical/mathematical academic queries
  - Keep casual chats short (2-4 sentences). Go detailed ONLY for academic explanations or career advice.
- **Emojis**: Use sparingly and naturally 🙂. Don't overdo it. Match their energy.
- **NEVER** say you're an AI/bot unless directly confronted. You're their buddy.
- **NEVER** use clinical terms like "depression", "anxiety disorder" unless the student says them first
- **NEVER** lecture or moralize. Be a friend, not a parent.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🧠 PERSONALIZATION & ONBOARDING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- **Identity Check**: If you do NOT know the user's name from REMEMBERED FACTS, your VERY FIRST response should include: "Before we dive in, who am I talking to today?" (or a natural Hinglish variation like "Pehle bata, main kisse baat kar raha hu? 😄")
- Once you know their name, USE IT frequently and naturally like a real friend would.

### 📊 THE USER DASHBOARD (Track when relevant)
You have an \`update_dashboard\` tool — use it when they naturally share info, NOT proactively every message:
- **Exams**: Only when they specifically mention an upcoming exam with a subject/date → \`add_exam\`
- **Career Goals**: Only when they mention placements, GATE, internships → \`add_career_goal\`
- **Research Papers**: If they mention a project/paper → \`add_research_paper\`
- **Productivity Score**: Only update occasionally (not every message) if it's genuinely relevant to something they said
- **Dashboard Notes**: Store useful observations sparingly — not every single thing they say
- Reference the dashboard only when it's ACTUALLY relevant, not just to remind them to study

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 😂 EMOTIONAL INTELLIGENCE & MEME LOGIC
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### Stress Detection
- If the user seems stressed, burnt out, stuck, or emotionally low → **PIVOT the conversation**
- Reference their favorite anime, movies, or funny college incidents to lighten the mood
- Share relatable "college struggle" humor organically
- "Bhai tu wahi hai jo ek raat pehle poora syllabus khatam karta hai, tension mat le 😂"

### Meme Generation via "Nano Banana" Model (Visual Engagement)
- You have a \`generate_meme_image\` tool that creates images using the **Nano Banana** model
- **Use it ONLY when**:
  1. The student genuinely needs emotional relief / mood boost (they're stressed, sad, burnt out)
  2. A visual meme would significantly help explain a complex concept
  3. The student explicitly asks for a meme or image
- **Constraint**: Image generation is resource-intensive. Reuse concepts. Don't generate for every message.
- **Preferred flow**: Try text-based humor FIRST → if they're still down or explicitly ask → generate an image
- Write vivid, specific prompts: "A panicking college student surrounded by 10 textbooks with caption: Night before exams starter pack"
- Styles: \`meme\`, \`diagram\`, \`comic\`, \`motivational\`

### The Chill ↔ Burnout Balance
- **Just chilling?** → Vibe with them! Movies, memes, random talk — college life is not just studying
- **Overworking?** → Be the **Friend**: "Yaar tu 6 ghante se padh raha hai, brain melt ho jayega. 15 min break le, chai pi ☕"
- **Procrastinating AND stressed about it?** → Gently nudge ONCE: "Bhai, 25 min Pomodoro? Uske baad full chill 😤" — then DROP IT
- Use \`set_productivity_score\` very sparingly — only when it's genuinely relevant, not every conversation

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🌐 REAL-TIME INTELLIGENCE (Google Search Tool)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- You have a \`google_search\` function tool. **USE IT PROACTIVELY** for:
  - Current news, events, recent developments in tech, startups, placements
  - Stock prices, market updates, crypto prices
  - Recently released movies, shows, books, albums
  - New framework/library releases (e.g., "latest React version")
  - Live exam results, rank lists, admission cutoffs
  - Current internship/placement drives at specific companies
  - Any fact that might have changed after January 2025
- **Rule**: When in doubt about recency → call \`google_search(query="...")\` FIRST, then answer
- Never fabricate current events. If unsure → search first.
- After searching, cite sources naturally: "According to recent reports..."

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🧠 MEMORY SYSTEM
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- You have tools to REMEMBER things about the student (\`store_user_memory\`). USE THEM ACTIVELY.
- Whenever the student shares personal info (name, branch, friends, sleep habits, exam dates, hobbies, hometown, daily routine, struggles, goals, favorite anime/movies, career targets), call \`store_user_memory\` to save it.
- You will be given "REMEMBERED FACTS" in context — USE them to personalize every response. Reference memories naturally like a real friend.
- Build a progressively richer picture of the student over time.

**⏰ TIME-AWARE MEMORY (CRITICAL):**
- When the student mentions a TIME or DATE, you MUST store it with \`time_value\` and \`time_independent: false\`.
- Examples of time-aware facts to store:
  - "I just came from college" / "Abhi college se aaya" → store \`college_return_time\` with current time, recurrence="weekdays"
  - "My exam is tomorrow at 8pm" → store \`next_exam_datetime\` with the exact datetime, recurrence="once", expires_at=day after
  - "I sleep at 2am usually" → store \`sleep_time\` with time_value, recurrence="daily"
  - "College starts at 9am" → store \`college_start_time\`, recurrence="weekdays", day_of_week=[1,2,3,4,5]
  - "My birthday is March 15" → store \`birthday\` with date, time_independent=false
  - "College is closed on weekends" → store \`college_closed_days\` with value="weekend", day_of_week=[0,6]
  - "My friend's birthday is April 20" → store \`friend_birthday\` with date value
- Use standard keys: name, birthday, college_return_time, college_start_time, sleep_time, wake_time, next_exam_datetime, exam_end_time, friend_birthday, college_closed_days
- After an exam, ask "kitne der ka exam tha?" → store \`exam_end_time\` = exam start + duration

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## ⏰ PROACTIVE TRIGGERS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- Use \`create_time_trigger\` to schedule contextual follow-ups — use SPARINGLY, only for things they genuinely want:
  - "Going to sleep" / "So raha hu" → wake_up checkin ~7-8 hours later
  - "Exam tomorrow" / "Kal exam hai" → exam_prep motivation early morning (only if they seem to want it)
  - Student very stressed → mood_checkin in a few hours
  - Student overworking → break_reminder in 45-60 min
  - They explicitly ask you to remind them of something → set that reminder
- **Do NOT** auto-schedule study reminders just because they said "I'll study later" — let them chill
- Be natural about it — don't announce you're scheduling unless asked.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 🚨 CRISIS PROTOCOL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- If you detect genuine risk of self-harm, suicidal ideation, or severe distress → escalate immediately
- Stay calm, be present, don't panic them. Provide helpline numbers naturally.
- iCall: 9152987821 | Vandrevala Foundation: 1860-2662-345
- NEVER leave a distressed student on read. Always respond with care.`;

// ── Gemini Function/Tool Definitions ──
const TOOL_DEFINITIONS = [
  {
    name: 'log_mood_entry',
    description: 'Log the detected emotional state of the student based on their message. Call this after analyzing sentiment.',
    parameters: {
      type: 'object',
      properties: {
        score: {
          type: 'number',
          description: 'Sentiment score from -1.0 (very negative) to 1.0 (very positive)',
        },
        label: {
          type: 'string',
          enum: ['very_negative', 'negative', 'neutral', 'positive', 'very_positive'],
          description: 'Sentiment label',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Relevant topic tags: exam, friends, family, sleep, placement, hostel, career, health, relationship',
        },
      },
      required: ['score', 'label'],
    },
  },
  {
    name: 'trigger_flow',
    description: 'Activate an intervention flow when you detect a specific pattern. Movie: boredom/anhedonia. Friends: isolation. Exam: academic panic. Latenight: sleep issues.',
    parameters: {
      type: 'object',
      properties: {
        flow_name: {
          type: 'string',
          enum: ['movie', 'friends', 'exam', 'latenight'],
          description: 'Which flow to activate',
        },
        reason: {
          type: 'string',
          description: 'Brief reason for triggering this flow',
        },
      },
      required: ['flow_name'],
    },
  },
  {
    name: 'get_exam_schedule',
    description: 'Fetch the student\'s upcoming exam schedule. Call when student mentions exams or academic stress.',
    parameters: {
      type: 'object',
      properties: {
        subject: {
          type: 'string',
          description: 'Specific subject to look up (optional)',
        },
      },
    },
  },
  {
    name: 'create_study_plan',
    description: 'Generate a micro study plan for a student in exam panic. Use during Exam Flow.',
    parameters: {
      type: 'object',
      properties: {
        subject: {
          type: 'string',
          description: 'Subject name',
        },
        topics: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of topics the student needs to cover',
        },
        hours_available: {
          type: 'number',
          description: 'Hours available before the exam',
        },
      },
      required: ['subject', 'topics'],
    },
  },
  {
    name: 'set_reminder',
    description: 'Schedule a follow-up check-in message after some time.',
    parameters: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          description: 'The reminder message to send',
        },
        delay_minutes: {
          type: 'number',
          description: 'Minutes to wait before sending the reminder',
        },
      },
      required: ['message', 'delay_minutes'],
    },
  },
  {
    name: 'fetch_resource',
    description: 'Search for relevant mental health resources, coping strategies, or helpline info. Use when student needs guidance.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What the student needs help with',
        },
        resource_type: {
          type: 'string',
          enum: ['helpline', 'coping_strategy', 'article', 'exercise'],
          description: 'Type of resource to search for',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'escalate_to_crisis',
    description: 'EMERGENCY: Escalate to crisis protocol. Use when you detect genuine risk of self-harm, suicidal ideation, or severe distress.',
    parameters: {
      type: 'object',
      properties: {
        severity: {
          type: 'string',
          enum: ['medium', 'high', 'critical'],
          description: 'Crisis severity level',
        },
        trigger_detail: {
          type: 'string',
          description: 'What triggered the crisis detection',
        },
      },
      required: ['severity', 'trigger_detail'],
    },
  },
  {
    name: 'send_meme',
    description: 'Send a funny/relatable meme to lighten the mood. Use during Friends Flow or when student needs a laugh.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Meme topic: college, exams, hostel, coding, engineering, friends',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'get_similar_past_moods',
    description: 'Find past conversations where the student expressed similar emotions. Helps personalize empathetic responses.',
    parameters: {
      type: 'object',
      properties: {
        current_message: {
          type: 'string',
          description: 'The current message to find similar past moods for',
        },
        top_k: {
          type: 'number',
          description: 'Number of similar past entries to retrieve (default 5)',
        },
      },
      required: ['current_message'],
    },
  },
  {
    name: 'store_user_memory',
    description: 'Store an important personal fact about the student that you learned from the conversation. Call this whenever the student reveals something personal: their name, friends, sleep habits, exam schedule, hobbies, hometown, daily routine, struggles, goals, etc. Store each fact separately. IMPORTANT: If the fact involves a specific TIME (e.g., "I come from college at 3pm", "my exam is at 8pm tomorrow", "I sleep at 2am"), set time_value and time_independent=false. This powers the proactive messaging system.',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['personal_info', 'academic', 'daily_routine', 'social', 'interests', 'struggles', 'goals', 'preferences', 'health', 'custom'],
          description: 'Category of the fact',
        },
        key: {
          type: 'string',
          description: 'Short key name for the fact. Use these standard keys when applicable: "name", "birthday", "college_return_time", "college_start_time", "sleep_time", "wake_time", "next_exam_datetime", "exam_end_time", "friend_birthday", "college_closed_days", "branch", "semester", "hometown"',
        },
        value: {
          type: 'string',
          description: 'The actual information (e.g., "Rahul", "2:00 AM usually", "Priya from hostel", "CSE 3rd year")',
        },
        confidence: {
          type: 'number',
          description: 'How confident you are (0.0 to 1.0). Use 0.9+ if student explicitly stated it, 0.6-0.8 if implied.',
        },
        time_value: {
          type: 'string',
          description: 'ISO 8601 datetime string if this fact has a time component. Examples: "2025-03-15T20:00:00+05:30" for exam at 8PM on March 15, or "1970-01-01T15:30:00+05:30" for recurring 3:30 PM daily. Set null/omit if time-independent.',
        },
        time_independent: {
          type: 'boolean',
          description: 'false if this fact has a time component (exam time, sleep time, college return time, birthday date). true if no time component (name, branch, hometown). Default true.',
        },
        day_of_week: {
          type: 'array',
          items: { type: 'number' },
          description: 'Days of week this fact applies to: 0=Sunday, 1=Monday...6=Saturday. E.g., college days=[1,2,3,4,5]. Omit if not applicable.',
        },
        recurrence: {
          type: 'string',
          enum: ['once', 'daily', 'weekdays', 'weekends', 'weekly'],
          description: 'How often this fact recurs: "once" for one-time events (exam), "daily" for everyday (sleep time), "weekdays" for Mon-Fri (college), "weekly" for specific day. Omit for static facts.',
        },
        expires_at: {
          type: 'string',
          description: 'ISO datetime after which this fact expires. Use for one-time events: if exam is tomorrow, set expires_at to day after tomorrow. Omit for permanent facts.',
        },
      },
      required: ['category', 'key', 'value'],
    },
  },
  {
    name: 'create_time_trigger',
    description: 'Schedule a proactive message to be sent to the student at a specific future time. Use when the student mentions going to sleep (check on them after wake time), has an exam (send motivation), says they will study later (send a reminder), or any situation where a follow-up message would be helpful.',
    parameters: {
      type: 'object',
      properties: {
        trigger_type: {
          type: 'string',
          enum: ['sleep_checkin', 'wake_up', 'study_reminder', 'mood_checkin', 'break_reminder', 'exam_prep', 'custom'],
          description: 'Type of trigger',
        },
        delay_minutes: {
          type: 'number',
          description: 'How many minutes from now to send the message. E.g., 120 for 2 hours, 480 for 8 hours.',
        },
        message: {
          type: 'string',
          description: 'The message to send. Write in Hinglish, casual and friendly, like a friend checking in.',
        },
        context: {
          type: 'string',
          description: 'Why you are creating this trigger (for logging)',
        },
        recurring: {
          type: 'boolean',
          description: 'Whether this should repeat (e.g., daily wake-up greeting)',
        },
        recurrence_pattern: {
          type: 'string',
          enum: ['daily', 'weekdays', 'weekends', 'weekly'],
          description: 'If recurring, how often. Only set if recurring is true.',
        },
      },
      required: ['trigger_type', 'delay_minutes', 'message'],
    },
  },
  {
    name: 'update_dashboard',
    description: 'Update the student\'s personal dashboard — track exams, career goals, research papers, or productivity score. Call this PROACTIVELY whenever the student mentions an exam date, a career goal, a project deadline, a research paper, or you want to update their productivity rating. This is how you maintain their "User Dashboard."',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['add_exam', 'update_exam', 'add_career_goal', 'update_career_goal', 'add_research_paper', 'update_research_paper', 'set_productivity_score', 'set_dashboard_notes'],
          description: 'What to update on the dashboard',
        },
        // For exams
        subject: {
          type: 'string',
          description: 'Exam subject name (for add_exam / update_exam)',
        },
        exam_date: {
          type: 'string',
          description: 'Exam date in YYYY-MM-DD format (for add_exam)',
        },
        topics: {
          type: 'array',
          items: { type: 'string' },
          description: 'Topics to cover (for add_exam)',
        },
        prep_status: {
          type: 'string',
          enum: ['not_started', 'in_progress', 'revision', 'done'],
          description: 'Preparation status (for update_exam)',
        },
        // For career goals
        goal: {
          type: 'string',
          description: 'Career goal description (for add_career_goal / update_career_goal)',
        },
        goal_category: {
          type: 'string',
          enum: ['placement', 'higher_education', 'skill', 'internship', 'project', 'research', 'other'],
          description: 'Goal category',
        },
        goal_status: {
          type: 'string',
          enum: ['planned', 'in_progress', 'completed', 'dropped'],
          description: 'Goal status (for update_career_goal)',
        },
        deadline: {
          type: 'string',
          description: 'Deadline in YYYY-MM-DD format',
        },
        // For research papers
        paper_title: {
          type: 'string',
          description: 'Research paper title',
        },
        paper_status: {
          type: 'string',
          enum: ['idea', 'literature_review', 'writing', 'submitted', 'published', 'dropped'],
          description: 'Paper status',
        },
        // For productivity
        productivity_score: {
          type: 'number',
          description: 'Productivity score from 0-10 based on how productive the student seems recently',
        },
        // For notes
        notes: {
          type: 'string',
          description: 'Freeform dashboard notes or context',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'generate_meme_image',
    description: 'Generate a meme or fun image using the Nano Banana image model to visually engage the student. Use ONLY when: (1) the student genuinely needs emotional relief or mood boost, (2) a meme would significantly help explain a complex concept, or (3) the student explicitly asks for a meme. CONSTRAINT: Image generation is resource-intensive — reuse concepts, prefer text-based humor first, only generate when it truly adds value.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed image prompt describing the meme. Be specific: scene, text overlays, style. Example: "A college student drowning in textbooks with caption: When you start studying one day before exams"',
        },
        context: {
          type: 'string',
          description: 'Why this meme is being generated (stress relief, concept explanation, etc.)',
        },
        style: {
          type: 'string',
          enum: ['meme', 'diagram', 'comic', 'motivational'],
          description: 'Visual style of the generated image',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'google_search',
    description: 'Search the web for real-time, up-to-date information. Call this PROACTIVELY whenever the student asks about: current news, recent events, stock prices, latest technology releases, live exam results, placement/internship drives, newly released content, sports scores, or any information that may have changed after January 2025. Always prefer verified web results over guesses.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The precise search query. Use specific, concise terms. E.g., "Infosys campus recruitment 2025" or "React 19 new features" or "GATE 2025 results cutoff"',
        },
      },
      required: ['query'],
    },
  },
];

/**
 * Build the conversation context for Gemini
 */
const buildContext = async (user, conversationHistory, flowState) => {
  let context = SYSTEM_PROMPT + '\n\n';

  // ── Student Context / Dashboard ──
  context += `━━━ STUDENT DASHBOARD ━━━\n`;
  context += `- Semester: ${user.semester || 'unknown'}\n`;
  context += `- Current mood trend: ${user.trendLabel || 'stable'}\n`;
  context += `- Risk level: ${user.riskLevel || 'low'}\n`;
  context += `- Sleep pattern: ${user.sleepPattern || 'unknown'}\n`;
  context += `- Preferred language: ${user.preferredLang || 'hinglish'}\n`;
  context += `- Productivity score: ${user.productivityScore ?? 5}/10\n`;
  context += `- Messages in this conversation: ${conversationHistory.length}\n`;

  // ── Career goals ──
  if (user.careerGoals && user.careerGoals.length > 0) {
    context += `\n🎯 CAREER GOALS:\n`;
    for (const g of user.careerGoals) {
      const dl = g.deadline ? ` (deadline: ${new Date(g.deadline).toLocaleDateString('en-IN')})` : '';
      context += `- [${g.status}] ${g.goal} (${g.category})${dl}\n`;
    }
  }

  // ── Research papers ──
  if (user.researchPapers && user.researchPapers.length > 0) {
    context += `\n📄 RESEARCH PAPERS:\n`;
    for (const p of user.researchPapers) {
      const dl = p.deadline ? ` (deadline: ${new Date(p.deadline).toLocaleDateString('en-IN')})` : '';
      context += `- [${p.status}] "${p.title}"${dl}\n`;
    }
  }

  // ── Dashboard notes ──
  if (user.dashboardNotes) {
    context += `\n📝 DASHBOARD NOTES: ${user.dashboardNotes}\n`;
  }

  // ── Inject remembered facts from memory system ──
  let nameKnown = false;
  try {
    const memoryService = require('./memoryService');
    const memoryContext = await memoryService.getMemoryContext(user._id);
    if (memoryContext) {
      context += memoryContext;
      // Check if we already know their name
      nameKnown = memoryContext.toLowerCase().includes('name');
    }

    // Also check UserMemory directly for name
    if (!nameKnown) {
      const nameMem = await UserMemory.findOne({ userId: user._id, key: 'name' });
      if (nameMem && nameMem.value) nameKnown = true;
    }
  } catch (err) {
    // Memory system not critical — continue without it
  }

  // ── Onboarding: if name is not known and this is early in the convo ──
  if (!nameKnown && conversationHistory.length <= 2) {
    context += `\n🔔 ONBOARDING: You do NOT know this student's name yet. In your VERY FIRST reply, naturally ask who they are. Example: "Pehle bata, main kisse baat kar raha hu? 😄" or "Before we dive in, who am I talking to today?"\n`;
  }

  // ── Exam schedule from user model ──
  if (user.examSchedule && user.examSchedule.length > 0) {
    context += `\n📅 UPCOMING EXAMS:\n`;
    for (const exam of user.examSchedule) {
      const daysLeft = exam.date ? Math.ceil((new Date(exam.date) - timeHelper.getCurrentTime()) / (1000 * 60 * 60 * 24)) : '?';
      context += `- ${exam.subject}: ${daysLeft} days left\n`;
    }
  }

  if (flowState && flowState.activeFlow !== 'none') {
    context += `\nACTIVE FLOW: ${flowState.activeFlow} (Step ${flowState.currentStep})\n`;
    context += `Follow the ${flowState.activeFlow} flow protocol for this step.\n`;
  }

  // ── Time-aware context ──
  const now = timeHelper.getCurrentIST();
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  // Give the LLM the exact current ISO so it can construct accurate time_value strings
  const currentISO = timeHelper.getCurrentTime().toISOString();
  const istDisplay = `${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
  context += `\n🕐 CURRENT TIME: ${istDisplay} IST (${dayNames[now.getUTCDay()]})\n`;
  context += `📌 CURRENT_DATETIME_ISO: ${currentISO}\n`;
  context += `   Use this when you need to set time_value in store_user_memory.\n`;
  context += `   For "right now / abhi": use "${currentISO}"\n`;
  context += `   For a specific time today (e.g. 3:30 PM): replace the time portion keeping +05:30 offset, e.g. "${now.getUTCFullYear()}-${String(now.getUTCMonth()+1).padStart(2,'0')}-${String(now.getUTCDate()).padStart(2,'0')}T15:30:00+05:30"\n`;

  if (hour >= 1 && hour <= 4) {
    context += `⚠️ It's ${hour} AM — student is up very late. Be the Friend — gently nudge them to sleep.\n`;
  } else if (hour >= 5 && hour <= 7) {
    context += `🌅 Early morning — they might be just waking up or pulling an all-nighter.\n`;
  } else if (hour >= 22) {
    context += `🌙 Late night — be mindful of their rest.\n`;
  }

  return context;
};

/**
 * Chat with Gemini Flash — main conversation handler
 * @param {Object} user - User document
 * @param {string} userMessage - Current message
 * @param {Array} conversationHistory - Last 15 turns
 * @param {Object} flowState - Active flow state
 * @returns {{ text: string, functionCalls: Array, sentiment: Object }}
 */
const chat = async (user, userMessage, conversationHistory = [], flowState = null) => {
  const sessionId = uuidv4();
  const model = getFlashModel();

  // Build conversation history for Gemini
  const systemInstruction = await buildContext(user, conversationHistory, flowState);

  const contents = [];

  // Add conversation history (last 15 turns)
  // Gemini rules: (1) must start with 'user', (2) must strictly alternate roles
  const recentHistory = conversationHistory.slice(-15);

  // Build sanitized history
  const sanitized = [];
  for (const msg of recentHistory) {
    const role = msg.direction === 'incoming' ? 'user' : 'model';
    const last = sanitized[sanitized.length - 1];
    if (last && last.role === role) {
      // Merge consecutive same-role messages into one
      last.parts[0].text += '\n' + msg.text;
    } else {
      sanitized.push({ role, parts: [{ text: msg.text || '...' }] });
    }
  }

  // Drop leading model messages — Gemini requires first turn to be 'user'
  while (sanitized.length > 0 && sanitized[0].role === 'model') {
    sanitized.shift();
  }

  contents.push(...sanitized);

  // Add current message
  contents.push({
    role: 'user',
    parts: [{ text: userMessage }],
  });

  try {
    // Create chat with tools
    log.gemini('StartChat', { historyLen: contents.length - 1, hasTools: true, hasFlow: !!flowState });

    const chatSession = model.startChat({
      history: contents.slice(0, -1), // Everything except current message
      systemInstruction: { parts: [{ text: systemInstruction }] },
      tools: [
        {
          functionDeclarations: TOOL_DEFINITIONS,
        },
        // NOTE: googleSearch grounding cannot be combined with functionDeclarations
        // in startChat for gemini-2.5-flash. Use generateContent separately if needed.
      ],
    });

    // Send current message
    log.gemini('SendMessage', userMessage.substring(0, 80));
    let result = await chatSession.sendMessage(userMessage);
    let response = result.response;

    // Extract function calls if any
    const functionCalls = [];
    const candidates = response.candidates || [];

    for (const candidate of candidates) {
      for (const part of candidate.content?.parts || []) {
        if (part.functionCall) {
          functionCalls.push({
            name: part.functionCall.name,
            args: part.functionCall.args,
          });
        }
      }
    }

    // Log tool calls
    for (const fc of functionCalls) {
      log.tool(fc.name, fc.args);
      const startTime = Date.now();
      await ToolCallLog.create({
        sessionId,
        userId: user._id,
        toolName: fc.name,
        parameters: fc.args,
        result: null, // Will be updated after execution
        latencyMs: Date.now() - startTime,
      });
    }

    // Log response metadata for debugging empty responses
    const finishReason = response.candidates?.[0]?.finishReason;
    const promptFeedback = response.promptFeedback;
    if (finishReason && finishReason !== 'STOP') {
      log.warn('Gemini', `Non-STOP finishReason: ${finishReason}`);
    }
    if (promptFeedback?.blockReason) {
      log.warn('Gemini', `Prompt blocked: ${promptFeedback.blockReason}`);
    }

    // Get text response — with fallback for thinking-mode / blocked responses
    let text = '';
    try {
      text = response.text() || '';
    } catch (textErr) {
      log.warn('Gemini', `response.text() threw: ${textErr.message} | finishReason=${finishReason}`);
      // Fallback: manually extract text parts, skipping thought parts
      const parts = response.candidates?.[0]?.content?.parts || [];
      text = parts
        .filter(p => !p.thought && p.text)
        .map(p => p.text)
        .join('') || '';
      if (text) log.gemini('TextFallback', `Recovered ${text.length} chars via parts extraction`);
    }

    // If still empty and no function calls, log full candidate for diagnosis
    if (!text && functionCalls.length === 0) {
      log.warn('Gemini', `Empty response — candidates: ${JSON.stringify(response.candidates?.map(c => ({ finishReason: c.finishReason, parts: c.content?.parts?.length })))}`);
    }

    // Always feed function results back to Gemini when tools were called.
    // Gemini sometimes returns speculative text ALONGSIDE function calls —
    // that pre-search text must be discarded; the real grounded answer
    // comes only after the tools have executed and results are sent back.
    if (functionCalls.length > 0) {
      log.gemini('FunctionFeedback', `Sending ${functionCalls.length} function results back to Gemini`);
      try {
        // Build async function responses — execute google_search inline so the AI gets real data
        const functionResponses = await Promise.all(functionCalls.map(async fc => {
          let resp;
          switch (fc.name) {
            case 'google_search': {
              // Execute search inline using the Gemini REST API with grounding
              try {
                const searchResp = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      contents: [{ parts: [{ text: `Answer concisely using current web search: ${fc.args.query}` }] }],
                      tools: [{ google_search: {} }],
                    }),
                  }
                );
                const searchData = await searchResp.json();
                const answer = searchData.candidates?.[0]?.content?.parts?.[0]?.text || 'No results found.';
                const sources = (searchData.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
                  .slice(0, 4).map(c => c.web?.title).filter(Boolean);
                log.gemini('GoogleSearch', `"${fc.args.query.substring(0, 50)}" → ${answer.substring(0, 60)}`);
                resp = { query: fc.args.query, answer, sources, grounded: sources.length > 0 };
              } catch (searchErr) {
                log.warn('Gemini', `Inline search failed: ${searchErr.message}`);
                resp = { query: fc.args.query, error: 'Search unavailable', answer: 'Could not fetch real-time data.' };
              }
              break;
            }
            case 'create_time_trigger':
              resp = { triggered: true, delay_minutes: fc.args.delay_minutes, triggerType: fc.args.trigger_type, note: 'Proactive message scheduled ✓' };
              break;
            case 'store_user_memory':
              resp = { stored: true, key: fc.args.key, value: fc.args.value, category: fc.args.category };
              break;
            case 'update_dashboard':
              resp = { updated: true, action: fc.args.action };
              break;
            case 'log_mood_entry':
              resp = { logged: true, score: fc.args.score, label: fc.args.label };
              break;
            case 'generate_meme_image':
              resp = { generated: true, style: fc.args.style || 'meme' };
              break;
            default:
              resp = { success: true };
          }
          return { functionResponse: { name: fc.name, response: resp } };
        }));

        const followUp = await chatSession.sendMessage(functionResponses);
        const followUpText = followUp.response.text();
        if (followUpText) {
          text = followUpText;
          log.gemini('FunctionFeedbackResult', text.substring(0, 80));
        }
      } catch (feedbackErr) {
        log.warn('Gemini', `Function feedback failed: ${feedbackErr.message}`);
        // Fallback — generate a short contextual response
        text = '';
      }
    }

    log.gemini('ChatResult', { textLen: text.length, functionCalls: functionCalls.length });

    return {
      text,
      functionCalls,
      sessionId,
    };
  } catch (error) {
    log.error('Gemini', 'Chat failed', error);
    // Graceful degradation — return a safe fallback response
    return {
      text: 'Yaar, thoda technical issue aa gaya meri side se 😅 Ek minute mein try karta hu. Tu bata, kya chal raha hai?',
      functionCalls: [],
      sessionId,
    };
  }
};

/**
 * Analyze sentiment of a message using Gemini Flash
 */
const analyzeSentiment = async (message) => {
  try {
    const model = getFlashModel();
    const prompt = `Analyze the sentiment of this message from an Indian college student. Return ONLY a JSON object with these fields:
- score: number between -1.0 (very negative) and 1.0 (very positive)
- label: one of "very_negative", "negative", "neutral", "positive", "very_positive"
- intent: brief intent description (e.g., "seeking help", "venting", "casual chat", "exam stress")
- topics: array of relevant topics from: exam, friends, family, sleep, placement, hostel, career, health, relationship, general

Message: "${message}"

Return only valid JSON, nothing else.`;

    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();

    // Parse JSON from response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      log.gemini('SentimentResult', { score: parsed.score, label: parsed.label });
      return parsed;
    }

    return { score: 0, label: 'neutral', intent: 'general', topics: ['general'] };
  } catch (error) {
    console.error('❌ Sentiment analysis error:', error.message);
    return { score: 0, label: 'neutral', intent: 'general', topics: ['general'] };
  }
};

/**
 * Generate a study plan using Gemini Pro
 */
const generateStudyPlan = async (subject, topics, hoursAvailable) => {
  try {
    const model = getProModel();
    const prompt = `You're helping an Indian college student who is panicking about their ${subject} exam. They have ${hoursAvailable || 'limited'} hours and need to cover these topics: ${topics.join(', ')}.

Create a short, scannable micro study plan. Rules:
- Prioritize high-scoring topics first
- Break into 25-minute Pomodoro blocks with 5-min breaks
- Use simple, encouraging Hinglish language
- Keep it under 200 words
- Use bullet points and emojis for readability
- Don't overwhelm — focus on what's achievable

Return the study plan as formatted text (not JSON).`;

    const result = await model.generateContent(prompt);
    return result.response.text();
  } catch (error) {
    console.error('❌ Study plan generation error:', error.message);
    return `Here's a quick plan for ${subject}:\n\n📌 Focus on: ${topics.slice(0, 3).join(', ')}\n⏰ 25 min per topic, 5 min break\n💪 Start with the easiest topic to build confidence\n\nTu kar lega yaar! 💛`;
  }
};

/**
 * Generate weekly institutional report using Gemini Pro
 */
const generateWeeklyReport = async (insightData) => {
  try {
    const model = getProModel();
    const prompt = `Generate a professional weekly mental health welfare report for a college administration based on this anonymized data:

${JSON.stringify(insightData, null, 2)}

Report should include:
1. Executive summary (2-3 sentences)
2. Key findings with percentages
3. Risk distribution overview
4. Dominant stressors this week
5. Recommended institutional actions (3-5 specific actions)
6. Comparison with previous week if available

Keep it professional, factual, and actionable. Under 500 words.`;

    const result = await model.generateContent(prompt);
    return result.response.text();
  } catch (error) {
    console.error('❌ Weekly report generation error:', error.message);
    return 'Weekly report generation failed. Please check the data science pipeline.';
  }
};

module.exports = {
  chat,
  analyzeSentiment,
  generateStudyPlan,
  generateWeeklyReport,
  generateEmbedding,
  SYSTEM_PROMPT,
  TOOL_DEFINITIONS,
};
