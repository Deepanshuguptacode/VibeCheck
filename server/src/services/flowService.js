/**
 * Flow Engine — State Machine for 4 Intervention Flows
 *
 * Movie Flow:    Detects anhedonia → suggests short clips
 * Friends Flow:  Detects isolation → nudges social connection via memes
 * Exam Flow:     Detects academic panic → creates micro study plans
 * Late Night Flow: Detects sleep deprivation → gentle sleep nudges
 */

const { User, FlowState, MoodHistory } = require('../models');
const { sessionStore } = require('../config/redis');
const geminiService = require('./geminiService');

// ── Flow Step Definitions ──

const FLOW_STEPS = {
  movie: {
    0: {
      prompt: 'Kuch dekh raha hai lately? Ya sab boring lag raha hai? 🎬',
      nextStep: 1,
    },
    1: {
      // Gemini evaluates response — if confirms boredom → step 2
      prompt: null, // Dynamic — Gemini generates based on response
      nextStep: 2,
    },
    2: {
      prompt: 'Ek 8-min clip hai — bohot funny hai. Dekh ke bata kaisa laga! No commitment, bas timepass 😄',
      nextStep: 3,
    },
    3: {
      // Follow-up next day
      prompt: 'Dekha wo clip? Kaisa laga? 😁',
      nextStep: null, // Flow ends
    },
  },

  friends: {
    0: {
      prompt: 'Yaar, bata group mein kya scene hai? Sab changa? 👥',
      nextStep: 1,
    },
    1: {
      prompt: null, // Dynamic based on response
      nextStep: 2,
    },
    2: {
      // Send meme + nudge to share
      prompt: 'Ye dekh 😂 Isko forward kar apne kisi dost ko — just for fun! Kabhi kabhi ek meme bhi baat shuru kar deti hai.',
      sendMeme: true,
      nextStep: 3,
    },
    3: {
      prompt: 'Bheja kisi ko? Kya bola usne? 😄',
      nextStep: null,
    },
  },

  exam: {
    0: {
      prompt: null, // Dynamic — Gemini detects subject from conversation
      nextStep: 1,
    },
    1: {
      // Get topics student needs help with
      prompt: 'Okay okay ruk — saans le pehle 🧘 Ab bata, konse topics bache hain?',
      nextStep: 2,
    },
    2: {
      // Generate and send study plan
      prompt: null, // Study plan generated dynamically
      generatePlan: true,
      nextStep: 3,
    },
    3: {
      // Set reminder + check-in
      prompt: null, // Reminder generated dynamically
      setReminder: true,
      nextStep: 4,
    },
    4: {
      // Post-exam check
      prompt: 'Exam kaisa gaya?? 🤞',
      nextStep: null,
    },
  },

  latenight: {
    0: {
      prompt: 'Aye! Tu bhi jaag raha hai? 🌙 Kya chal raha hai itni raat ko?',
      nextStep: 1,
    },
    1: {
      // Gemini classifies sub-intent: studying / anxious / entertainment / insomnia
      prompt: null,
      nextStep: 2,
    },
    2: {
      // Response based on sub-intent
      prompt: null, // Dynamic
      nextStep: 3,
    },
    3: {
      // Sleep nudge
      prompt: 'Chal yaar ab phone rakh aur so ja 😴 Kal fresh feel karega. Good night! 🌙',
      nextStep: null,
    },
  },
};

/**
 * Activate a new flow for a user
 */
const activateFlow = async (userId, flowName, reason = '') => {
  try {
    const user = await User.findById(userId);
    if (!user) return null;

    // Don't activate if same flow is already active
    if (user.flowState.activeFlow === flowName) {
      return user.flowState;
    }

    // Get current mood for pre-flow score
    const latestMood = await MoodHistory.findOne({ userId })
      .sort({ date: -1 })
      .lean();

    // Create flow state record
    const flowState = await FlowState.create({
      userId,
      flowName,
      currentStep: 0,
      preMoodScore: latestMood?.score || 0,
      interventionData: { reason },
    });

    // Update user's active flow
    user.flowState = {
      activeFlow: flowName,
      currentStep: 0,
      flowData: { flowStateId: flowState._id, reason },
      startedAt: new Date(),
    };
    await user.save();

    // Cache flow state in Redis for fast access
    await sessionStore.set(
      `flow:${userId}`,
      {
        flowName,
        currentStep: 0,
        flowStateId: flowState._id.toString(),
        startedAt: Date.now(),
      },
      86400 // 24 hour TTL
    );

    return {
      flowName,
      currentStep: 0,
      initialPrompt: FLOW_STEPS[flowName]?.[0]?.prompt || null,
      flowStateId: flowState._id,
    };
  } catch (error) {
    console.error('❌ Flow activation error:', error);
    return null;
  }
};

/**
 * Advance a flow to the next step
 */
const advanceFlow = async (userId, userMessage) => {
  try {
    // Get current flow from Redis (fast) or DB (fallback)
    let flowData = await sessionStore.get(`flow:${userId}`);

    if (!flowData) {
      const user = await User.findById(userId);
      if (!user || user.flowState.activeFlow === 'none') return null;

      flowData = {
        flowName: user.flowState.activeFlow,
        currentStep: user.flowState.currentStep,
        flowStateId: user.flowState.flowData?.flowStateId,
      };
    }

    const { flowName, currentStep, flowStateId } = flowData;
    const stepConfig = FLOW_STEPS[flowName]?.[currentStep];

    if (!stepConfig) {
      // Flow completed
      await completeFlow(userId, flowStateId, 'neutral');
      return null;
    }

    const nextStep = stepConfig.nextStep;

    if (nextStep === null) {
      // This is the last step
      await completeFlow(userId, flowStateId, 'positive');
      return { completed: true, flowName };
    }

    // Advance step
    const newFlowData = {
      ...flowData,
      currentStep: nextStep,
    };

    // Update Redis
    await sessionStore.set(`flow:${userId}`, newFlowData, 86400);

    // Update MongoDB
    await User.findByIdAndUpdate(userId, {
      'flowState.currentStep': nextStep,
    });

    if (flowStateId) {
      await FlowState.findByIdAndUpdate(flowStateId, {
        currentStep: nextStep,
      });
    }

    const nextStepConfig = FLOW_STEPS[flowName]?.[nextStep];
    return {
      flowName,
      currentStep: nextStep,
      prompt: nextStepConfig?.prompt || null,
      sendMeme: nextStepConfig?.sendMeme || false,
      generatePlan: nextStepConfig?.generatePlan || false,
      setReminder: nextStepConfig?.setReminder || false,
    };
  } catch (error) {
    console.error('❌ Flow advance error:', error);
    return null;
  }
};

/**
 * Complete a flow and record outcome
 */
const completeFlow = async (userId, flowStateId, outcome = 'neutral') => {
  try {
    // Clear flow state
    await sessionStore.del(`flow:${userId}`);

    await User.findByIdAndUpdate(userId, {
      'flowState.activeFlow': 'none',
      'flowState.currentStep': 0,
      'flowState.flowData': {},
    });

    // Get post-flow mood for comparison
    const latestMood = await MoodHistory.findOne({ userId })
      .sort({ date: -1 })
      .lean();

    if (flowStateId) {
      await FlowState.findByIdAndUpdate(flowStateId, {
        completedAt: new Date(),
        outcome,
        postMoodScore: latestMood?.score || 0,
      });
    }

    return { completed: true, outcome };
  } catch (error) {
    console.error('❌ Flow completion error:', error);
  }
};

/**
 * Get the current flow state for a user
 */
const getFlowState = async (userId) => {
  // Try Redis first
  const cached = await sessionStore.get(`flow:${userId}`);
  if (cached) return cached;

  // Fallback to DB
  const user = await User.findById(userId).lean();
  if (!user || user.flowState.activeFlow === 'none') return null;

  return {
    flowName: user.flowState.activeFlow,
    currentStep: user.flowState.currentStep,
    flowStateId: user.flowState.flowData?.flowStateId,
  };
};

module.exports = {
  activateFlow,
  advanceFlow,
  completeFlow,
  getFlowState,
  FLOW_STEPS,
};
