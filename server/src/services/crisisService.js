/**
 * Crisis Detection Engine — Three-Tier Architecture
 *
 * Tier 1: Keyword Shield (regex, <5ms)
 * Tier 2: Gemini Crisis Scoring (500-900ms)
 * Tier 3: DS Pattern Analysis (nightly batch — handled by Python service)
 */

const { CrisisAlert, User } = require('../models');
const log = require('../utils/logger');

// ── Tier 1: High-Risk Keyword Lists ──
// Hindi, English, Hinglish crisis phrases
const CRISIS_KEYWORDS = {
  critical: [
    // English
    /\b(want to die|kill myself|end my life|suicide|suicidal|end it all|no reason to live)\b/i,
    /\b(jump off|hang myself|slit my wrist|overdose|self.?harm)\b/i,
    // Hindi / Hinglish
    /\b(marna chahta|mar jaunga|mar jaaungi|zindagi khatam|jeene ka mann nahi)\b/i,
    /\b(khatam kar dunga|khatam kar dungi|aatmhatya|khudkushi)\b/i,
    /\b(maut chahiye|marna hai|jee nahi lagta|sab khatam)\b/i,
  ],
  high: [
    /\b(hate myself|worthless|nobody cares|no one loves me|burden to everyone)\b/i,
    /\b(can'?t take it anymore|give up|hopeless|nothing matters)\b/i,
    /\b(kisi ko farak nahi padta|koi nahi samajhta|akela hu|akeli hu)\b/i,
    /\b(sab bekar hai|kuch nahi hoga|haar gaya|haar gayi)\b/i,
    /\b(jhel nahi pata|bardasht nahi hota|thak gaya|thak gayi)\b/i,
  ],
  medium: [
    /\b(so anxious|panicking|can'?t breathe|panic attack|anxiety attack)\b/i,
    /\b(can'?t sleep for days|haven'?t eaten|not eating|starving myself)\b/i,
    /\b(bahut dar lag raha|ghabra raha|neend nahi aa rahi|khana nahi kha raha)\b/i,
    /\b(bohot tension|dimag kharab|pagal ho jaunga|pagal ho jaungi)\b/i,
  ],
};

// ── Helpline Resources ──
const HELPLINES = {
  india: [
    { name: 'Vandrevala Foundation', number: '1860-2662-345', available: '24/7' },
    { name: 'iCall (TISS)', number: '9152987821', available: 'Mon-Sat 8am-10pm' },
    { name: 'AASRA', number: '9820466726', available: '24/7' },
    { name: 'Snehi', number: '044-24640050', available: '24/7' },
  ],
};

/**
 * Tier 1: Synchronous keyword scan — runs BEFORE any AI call
 * @param {string} message - Raw message text
 * @returns {{ isCrisis: boolean, severity: string|null, matchedPhrase: string|null }}
 */
const keywordScan = (message) => {
  if (!message || typeof message !== 'string') {
    return { isCrisis: false, severity: null, matchedPhrase: null };
  }

  const text = message.toLowerCase().trim();

  // Check critical first (most urgent)
  for (const pattern of CRISIS_KEYWORDS.critical) {
    const match = text.match(pattern);
    if (match) {
      log.crisis('critical', 'scan', `Matched: "${match[0]}"`);
      return { isCrisis: true, severity: 'critical', matchedPhrase: match[0] };
    }
  }

  for (const pattern of CRISIS_KEYWORDS.high) {
    const match = text.match(pattern);
    if (match) {
      log.crisis('high', 'scan', `Matched: "${match[0]}"`);
      return { isCrisis: true, severity: 'high', matchedPhrase: match[0] };
    }
  }

  for (const pattern of CRISIS_KEYWORDS.medium) {
    const match = text.match(pattern);
    if (match) {
      log.crisis('medium', 'scan', `Matched: "${match[0]}"`);
      return { isCrisis: true, severity: 'medium', matchedPhrase: match[0] };
    }
  }

  return { isCrisis: false, severity: null, matchedPhrase: null };
};

/**
 * Create a crisis alert and notify admin dashboard
 */
const createCrisisAlert = async (userId, severity, triggerType, triggerDetail, io) => {
  try {
    const user = await User.findById(userId);
    if (!user) return null;

    const alert = await CrisisAlert.create({
      anonymizedToken: user.anonymizedId,
      userId,
      severity,
      triggerType,
      triggerDetail,
    });

    // Update user risk level
    const riskMapping = { medium: 'medium', high: 'high', critical: 'critical' };
    if (riskMapping[severity]) {
      user.riskLevel = riskMapping[severity];
      await user.save();
    }

    // Emit real-time alert to admin dashboard
    if (io) {
      io.to('admins').emit('crisis:new', {
        id: alert._id,
        anonymizedToken: alert.anonymizedToken,
        severity,
        triggerType,
        triggerDetail,
        createdAt: alert.createdAt,
      });
    }

    return alert;
  } catch (error) {
    console.error('❌ Failed to create crisis alert:', error);
    return null;
  }
};

/**
 * Generate crisis response message based on severity
 */
const getCrisisResponse = (severity) => {
  const helplineText = HELPLINES.india
    .slice(0, 2)
    .map((h) => `📞 ${h.name}: ${h.number} (${h.available})`)
    .join('\n');

  const responses = {
    critical: `Hey... mujhe lag raha hai tu bohot mushkil waqt se guzar raha hai. Main hoon yaar, aur kuch log hain jo sach mein madad kar sakte hain — abhi.\n\n${helplineText}\n\n🙏 Please baat kar kisi se — chahe wo main hu, ya ye helpline. Koi hai abhi tere saath?`,

    high: `Tu theek hai? Sach mein bata — koi nahi sunta toh main hoon yaar. Kabhi kabhi baat karna hi bohot help karta hai.\n\nAgar tujhe lagta hai kisi professional se baat karni chahiye:\n${helplineText}\n\nMain hoon, bata kya chal raha hai. 💛`,

    medium: `Yaar, lag raha hai thoda rough time chal raha hai. That's okay — sab face karte hain. But agar kabhi feel ho ki bohot zyada ho raha hai, toh ye log sach mein help karte hain:\n\n${helplineText}\n\nBata, kya ho raha hai? 🫂`,
  };

  return responses[severity] || responses.medium;
};

module.exports = {
  keywordScan,
  createCrisisAlert,
  getCrisisResponse,
  CRISIS_KEYWORDS,
  HELPLINES,
};
