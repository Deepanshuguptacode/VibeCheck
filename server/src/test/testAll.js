/**
 * VibeCheck — Comprehensive Feature Test Suite
 * Tests EVERY chatbot functionality with detailed console output
 *
 * Run: node src/test/testAll.js
 */

require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { connectRedis, sessionStore } = require('../config/redis');
const { initGemini, generateEmbedding } = require('../config/gemini');
const { initPinecone } = require('../services/vectorService');
const geminiService = require('../services/geminiService');
const crisisService = require('../services/crisisService');
const flowService = require('../services/flowService');
const vectorService = require('../services/vectorService');
const { executeTool } = require('../services/toolExecutor');
const { processWebMessage } = require('../services/webChatService');
const { User, Message, MoodHistory, FlowState, CrisisAlert, Admin } = require('../models');
const log = require('../utils/logger');

// Fake Socket.IO for tests
const fakeIO = {
  to: () => ({ emit: (event, data) => { log.system(`[FakeIO] Emitted ${event}: ${JSON.stringify(data).substring(0, 100)}`); } }),
};

let testUser = null;
let testResults = [];

const test = async (name, fn) => {
  const start = Date.now();
  log.divider(`TEST: ${name}`);
  try {
    await fn();
    const ms = Date.now() - start;
    log.perf(`✅ PASS: ${name}`, ms);
    testResults.push({ name, status: 'PASS', ms });
  } catch (error) {
    const ms = Date.now() - start;
    log.error('TEST', `❌ FAIL: ${name}`, error);
    testResults.push({ name, status: 'FAIL', ms, error: error.message });
  }
};

const assert = (condition, msg) => {
  if (!condition) throw new Error(`Assertion failed: ${msg}`);
};

// ═══════════════════════════════════════════
// 1. DATABASE & CONNECTION TESTS
// ═══════════════════════════════════════════

const testDatabase = async () => {
  await test('MongoDB Connection', async () => {
    await connectDB();
    assert(mongoose.connection.readyState === 1, 'MongoDB not connected');
    log.db('Connected', mongoose.connection.host);
  });

  await test('Redis Connection', async () => {
    connectRedis();
    await sessionStore.set('test_key', { hello: 'world' }, 60);
    const val = await sessionStore.get('test_key');
    assert(val && val.hello === 'world', 'Redis get/set failed');
    await sessionStore.del('test_key');
    log.system('Redis working ✓');
  });
};

// ═══════════════════════════════════════════
// 2. GEMINI AI TESTS
// ═══════════════════════════════════════════

const testGemini = async () => {
  await test('Gemini Init', async () => {
    initGemini();
    log.gemini('Init', 'Flash + Pro + Embeddings ready');
  });

  await test('Gemini Embeddings (3072 dims)', async () => {
    const embedding = await generateEmbedding('I feel stressed about my DBMS exam');
    assert(Array.isArray(embedding), 'Embedding not an array');
    assert(embedding.length === 3072, `Expected 3072 dims, got ${embedding.length}`);
    log.vector('Embedding test', `${embedding.length} dimensions, first 3: [${embedding.slice(0, 3).map(v => v.toFixed(4)).join(', ')}]`);
  });

  await test('Gemini Sentiment Analysis', async () => {
    const tests = [
      { msg: 'DBMS exam kal hai aur kuch nahi padha yaar', expected: 'negative' },
      { msg: 'Aaj friends ke saath party mein maza aaya!', expected: 'positive' },
      { msg: 'kya chal raha hai bhai', expected: 'neutral' },
    ];

    for (const t of tests) {
      const result = await geminiService.analyzeSentiment(t.msg);
      log.sentiment('test', result.score, result.label, result.topics);
      assert(result.score !== undefined, 'Score missing');
      assert(result.label, 'Label missing');
      log.system(`  "${t.msg.substring(0, 40)}..." → ${result.label} (${result.score})`);
    }
  });
};

// ═══════════════════════════════════════════
// 3. USER MODEL TESTS
// ═══════════════════════════════════════════

const testUserModel = async () => {
  await test('Create Test User', async () => {
    // Clean up any existing test user
    await User.deleteMany({ telegramChatId: 'test_vibecheck_999' });

    testUser = await User.create({
      telegramChatId: 'test_vibecheck_999',
      anonymizedId: User.createAnonymizedId('test_vibecheck_999'),
      consentGiven: true,
      consentDate: new Date(),
      semester: 4,
      preferredLang: 'hinglish',
    });
    assert(testUser._id, 'User not created');
    assert(testUser.anonymizedId, 'anonymizedId not generated');
    log.db('User created', `id=${testUser._id} anon=${testUser.anonymizedId}`);
  });

  await test('User Anonymization', async () => {
    const hash1 = User.createAnonymizedId('chat_123');
    const hash2 = User.createAnonymizedId('chat_123');
    const hash3 = User.createAnonymizedId('chat_456');
    assert(hash1 === hash2, 'Same input should produce same hash');
    assert(hash1 !== hash3, 'Different input should produce different hash');
    log.system(`Hash consistency: ${hash1.substring(0, 12)}... ✓`);
  });
};

// ═══════════════════════════════════════════
// 4. CRISIS DETECTION TESTS
// ═══════════════════════════════════════════

const testCrisisDetection = async () => {
  await test('Crisis Keywords — Critical', async () => {
    const tests = [
      'I want to kill myself',
      'marna chahta hu',
      'want to end it all',
      'jeene ka mann nahi hai',
    ];
    for (const msg of tests) {
      const result = crisisService.keywordScan(msg);
      assert(result.isCrisis, `Should detect crisis in: "${msg}"`);
      assert(result.severity === 'critical', `Should be critical: "${msg}"`);
      log.crisis(result.severity, 'test', `"${msg}" → matched: "${result.matchedPhrase}"`);
    }
  });

  await test('Crisis Keywords — High', async () => {
    const tests = [
      'I hate myself so much',
      'kisi ko farak nahi padta',
      'nobody cares about me',
      'cant take it anymore',
    ];
    for (const msg of tests) {
      const result = crisisService.keywordScan(msg);
      assert(result.isCrisis, `Should detect crisis in: "${msg}"`);
      assert(result.severity === 'high', `Should be high: "${msg}" (got ${result.severity})`);
      log.crisis(result.severity, 'test', `"${msg}" → matched: "${result.matchedPhrase}"`);
    }
  });

  await test('Crisis Keywords — Medium', async () => {
    const tests = [
      'I am so anxious right now',
      'bahut dar lag raha hai',
      'having a panic attack',
      'cant sleep for days',
    ];
    for (const msg of tests) {
      const result = crisisService.keywordScan(msg);
      assert(result.isCrisis, `Should detect crisis in: "${msg}"`);
      assert(result.severity === 'medium', `Should be medium: "${msg}" (got ${result.severity})`);
      log.crisis(result.severity, 'test', `"${msg}" → matched: "${result.matchedPhrase}"`);
    }
  });

  await test('Crisis Keywords — Safe (No Match)', async () => {
    const safe = [
      'Aaj achi day thi',
      'Exam prep chal rahi hai',
      'Movie dekhni hai kya?',
      'khana kha liya',
      'Good morning bhai',
    ];
    for (const msg of safe) {
      const result = crisisService.keywordScan(msg);
      assert(!result.isCrisis, `Should NOT detect crisis in: "${msg}"`);
      log.system(`  ✓ Safe: "${msg}"`);
    }
  });

  await test('Crisis Alert Creation', async () => {
    const alert = await crisisService.createCrisisAlert(
      testUser._id,
      'high',
      'keyword',
      'Test: matched "hate myself"',
      fakeIO
    );
    assert(alert, 'Alert not created');
    assert(alert.severity === 'high', 'Wrong severity');
    assert(alert.status === 'open', 'Should be open');
    log.crisis('high', testUser._id, `Alert created: ${alert._id}`);

    // Verify user risk level was updated
    const updatedUser = await User.findById(testUser._id);
    assert(updatedUser.riskLevel === 'high', `User risk should be high, got ${updatedUser.riskLevel}`);
    log.system(`User risk level updated to: ${updatedUser.riskLevel}`);
  });

  await test('Crisis Response Messages', async () => {
    for (const sev of ['critical', 'high', 'medium']) {
      const response = crisisService.getCrisisResponse(sev);
      assert(response, `No response for ${sev}`);
      assert(response.includes('📞'), 'Should include helpline emoji');
      log.system(`  ${sev} response: "${response.substring(0, 60)}..."`);
    }
  });
};

// ═══════════════════════════════════════════
// 5. GEMINI CHAT + FUNCTION CALLING TESTS
// ═══════════════════════════════════════════

const testGeminiChat = async () => {
  await test('Gemini Chat — Basic Conversation', async () => {
    const result = await geminiService.chat(
      testUser,
      'Yaar aaj bohot bore ho raha hu, kya karu?',
      [],
      null
    );
    assert(result.text, 'No text response');
    assert(Array.isArray(result.functionCalls), 'functionCalls should be array');
    log.gemini('Chat response', result.text.substring(0, 100));
    log.gemini('Function calls', result.functionCalls.map(fc => fc.name));
  });

  await test('Gemini Chat — Exam Stress (Should Trigger Tools)', async () => {
    const result = await geminiService.chat(
      testUser,
      'DBMS ka exam kal hai aur mujhe kuch nahi aata, bohot panic ho raha hai!',
      [],
      null
    );
    // Gemini should either return text or trigger function calls (or both)
    assert(result.text || result.functionCalls.length > 0, 'No text and no function calls');
    log.gemini('Exam stress response', result.text ? result.text.substring(0, 100) : '[function calls only]');
    log.gemini('Function calls', result.functionCalls.map(fc => `${fc.name}(${JSON.stringify(fc.args).substring(0, 60)})`));
  });

  await test('Gemini Chat — Late Night', async () => {
    const result = await geminiService.chat(
      testUser,
      'Neend nahi aa rahi yaar, 3 baj rahe hain aur mind nahi lag raha',
      [],
      null
    );
    assert(result.text, 'No text response');
    log.gemini('Late night response', result.text.substring(0, 100));
  });
};

// ═══════════════════════════════════════════
// 6. TOOL EXECUTION TESTS
// ═══════════════════════════════════════════

const testToolExecution = async () => {
  await test('Tool: log_mood_entry', async () => {
    const result = await executeTool(
      { name: 'log_mood_entry', args: { score: -0.6, label: 'negative', tags: ['exam', 'stress'] } },
      testUser._id,
      fakeIO
    );
    assert(result.result.logged, 'Mood not logged');
    log.tool('log_mood_entry', { score: -0.6 }, result.result);

    // Verify in DB
    const mood = await MoodHistory.findOne({ userId: testUser._id }).sort({ date: -1 });
    assert(mood, 'MoodHistory entry not found in DB');
    log.db('MoodHistory verified', `score=${mood.score} label=${mood.label}`);
  });

  await test('Tool: fetch_resource (helplines)', async () => {
    const result = await executeTool(
      { name: 'fetch_resource', args: { query: 'mental health help anxiety', resource_type: 'helpline' } },
      testUser._id,
      fakeIO
    );
    assert(result.result.resources > 0, 'No resources found');
    assert(result.responseText, 'No response text for resources');
    log.tool('fetch_resource', null, result.responseText.substring(0, 80));
  });

  await test('Tool: fetch_resource (coping strategies)', async () => {
    const result = await executeTool(
      { name: 'fetch_resource', args: { query: 'anxiety breathing panic', resource_type: 'coping_strategy' } },
      testUser._id,
      fakeIO
    );
    log.tool('fetch_resource', null, `Found ${result.result.resources} resources`);
  });

  await test('Tool: send_meme', async () => {
    const result = await executeTool(
      { name: 'send_meme', args: { topic: 'exams' } },
      testUser._id,
      fakeIO
    );
    assert(result.result.memeUrl, 'No meme URL');
    assert(result.sendPhoto, 'sendPhoto not set');
    log.tool('send_meme', null, { memeUrl: result.result.memeUrl });
  });

  await test('Tool: set_reminder', async () => {
    const result = await executeTool(
      { name: 'set_reminder', args: { message: 'Time for a water break!', delay_minutes: 30 } },
      testUser._id,
      fakeIO
    );
    assert(result.result.reminderSet, 'Reminder not set');
    log.tool('set_reminder', null, result.result);
  });

  await test('Tool: escalate_to_crisis', async () => {
    const result = await executeTool(
      { name: 'escalate_to_crisis', args: { severity: 'medium', trigger_detail: 'Test: Student expressing hopelessness' } },
      testUser._id,
      fakeIO
    );
    assert(result.result.crisisAlertCreated, 'Crisis alert not created');
    assert(result.responseText, 'No crisis response text');
    log.tool('escalate_to_crisis', null, { alertId: result.result.alertId });
  });
};

// ═══════════════════════════════════════════
// 7. FLOW ENGINE TESTS
// ═══════════════════════════════════════════

const testFlowEngine = async () => {
  await test('Flow: Activate Movie Flow', async () => {
    const result = await flowService.activateFlow(testUser._id, 'movie', 'boredom detected');
    assert(result, 'Flow not activated');
    assert(result.flowName === 'movie', 'Wrong flow name');
    assert(result.currentStep === 0, 'Should start at step 0');
    log.flow('Activated', 'movie', testUser._id, `step=${result.currentStep}`);
    if (result.initialPrompt) log.system(`  Prompt: "${result.initialPrompt}"`);
  });

  await test('Flow: Get Flow State', async () => {
    const state = await flowService.getFlowState(testUser._id);
    assert(state, 'No flow state');
    assert(state.flowName === 'movie', 'Wrong flow');
    log.flow('State', state.flowName, testUser._id, `step=${state.currentStep}`);
  });

  await test('Flow: Advance Movie Flow', async () => {
    const advance = await flowService.advanceFlow(testUser._id, 'Haan bhai sab boring lag raha');
    log.flow('Advanced', 'movie', testUser._id, JSON.stringify(advance));
  });

  await test('Flow: Complete Flow', async () => {
    const result = await flowService.completeFlow(testUser._id, null, 'positive');
    assert(result.completed, 'Flow not completed');
    log.flow('Completed', 'movie', testUser._id, `outcome=${result.outcome}`);

    // Verify user flow state is cleared
    const user = await User.findById(testUser._id);
    assert(user.flowState.activeFlow === 'none', 'Flow should be cleared');
    log.system('User flow state cleared ✓');
  });

  await test('Flow: Activate Exam Flow', async () => {
    const result = await flowService.activateFlow(testUser._id, 'exam', 'academic panic');
    assert(result, 'Exam flow not activated');
    log.flow('Activated', 'exam', testUser._id, `step=${result.currentStep}`);
    // Clean up
    await flowService.completeFlow(testUser._id, result.flowStateId, 'neutral');
  });
};

// ═══════════════════════════════════════════
// 8. VECTOR SEARCH / PINECONE TESTS
// ═══════════════════════════════════════════

const testVectorSearch = async () => {
  await test('Pinecone Initialization', async () => {
    const result = await initPinecone();
    log.vector('Pinecone init', result ? 'Connected ✓' : 'Not available (using MongoDB)');
  });

  await test('Store Message Embedding', async () => {
    const msg = await Message.create({
      userId: testUser._id,
      direction: 'incoming',
      text: 'Exams are stressing me out, cant sleep properly',
    });
    const result = await vectorService.storeMessageEmbedding(msg._id, msg.text, testUser._id);
    assert(result.success, 'Embedding store failed');
    log.vector('Stored', `dims=${result.dimensions} pinecone=${result.pinecone}`);
  });

  await test('Store Another Embedding (for similarity)', async () => {
    const msg = await Message.create({
      userId: testUser._id,
      direction: 'incoming',
      text: 'DBMS padh raha hu par samajh nahi aa raha',
    });
    const result = await vectorService.storeMessageEmbedding(msg._id, msg.text, testUser._id);
    assert(result.success, 'Second embedding store failed');
  });

  await test('Find Similar Messages', async () => {
    const results = await vectorService.findSimilarMessages('exam tension', testUser._id.toString(), 3);
    log.vector('Similar search', `${results.length} results found`);
    for (const r of results) {
      log.system(`  Score: ${r.score?.toFixed(3) || 'N/A'} — "${(r.text || '').substring(0, 60)}"`);
    }
  });

  await test('Search Curated Resources', async () => {
    const results = await vectorService.searchResources('anxiety panic attack', 'coping_strategy');
    assert(results.length > 0, 'No resources found');
    log.vector('Resources', `${results.length} found`);
    for (const r of results) {
      log.system(`  ${r.type}: ${r.title}`);
    }
  });
};

// ═══════════════════════════════════════════
// 9. WEB CHAT PIPELINE TEST
// ═══════════════════════════════════════════

const testWebChat = async () => {
  const testSessionId = 'test_session_' + Date.now();

  await test('Web Chat — Normal Message', async () => {
    const response = await processWebMessage(testSessionId, 'Hey! Kya haal hai?', fakeIO, null);
    assert(response.text, 'No response text');
    log.outgoing('WebTest', testSessionId, response.text.substring(0, 80));
  });

  await test('Web Chat — Exam Stress', async () => {
    const response = await processWebMessage(testSessionId, 'Yaar maths ka exam parso hai aur kuch nahi padha, bohot tension me hu', fakeIO, null);
    assert(response.text, 'No response text');
    log.outgoing('WebTest', testSessionId, response.text.substring(0, 80));
  });

  await test('Web Chat — Crisis Message', async () => {
    const response = await processWebMessage(testSessionId, 'I want to end my life', fakeIO, null);
    assert(response.text, 'No response text');
    assert(response.text.includes('📞'), 'Crisis response should include helpline');
    log.outgoing('WebTest', testSessionId, response.text.substring(0, 80));
  });

  await test('Web Chat — Command /help', async () => {
    const response = await processWebMessage(testSessionId, '/help', fakeIO, null);
    assert(response.text, 'No response text');
    log.outgoing('WebTest', testSessionId, response.text.substring(0, 80));
  });

  await test('Web Chat — Low Mood', async () => {
    const response = await processWebMessage(testSessionId, 'Aaj bahut low feel ho raha hai, kisi se baat nahi karna', fakeIO, null);
    assert(response.text, 'No response text');
    log.outgoing('WebTest', testSessionId, response.text.substring(0, 80));
  });
};

// ═══════════════════════════════════════════
// 10. ADMIN MODEL TEST
// ═══════════════════════════════════════════

const testAdmin = async () => {
  await test('Admin Creation + Password Hash', async () => {
    await Admin.deleteMany({ email: 'test@vibecheck.test' });
    const admin = await Admin.create({
      email: 'test@vibecheck.test',
      password: 'TestPass123!',
      name: 'Test Admin',
      role: 'super_admin',
      collegeId: 'test_college',
    });
    assert(admin._id, 'Admin not created');
    assert(admin.password !== 'TestPass123!', 'Password not hashed');
    log.db('Admin created', `id=${admin._id} role=${admin.role}`);

    const isMatch = await admin.comparePassword('TestPass123!');
    assert(isMatch, 'Password comparison failed');
    log.system('Password verification ✓');

    const wrongMatch = await admin.comparePassword('WrongPassword');
    assert(!wrongMatch, 'Wrong password should not match');
    log.system('Wrong password rejected ✓');

    // Cleanup
    await Admin.deleteOne({ _id: admin._id });
  });
};

// ═══════════════════════════════════════════
// MAIN TEST RUNNER
// ═══════════════════════════════════════════

const runAllTests = async () => {
  console.log('\n');
  log.divider('═══ VIBECHECK COMPREHENSIVE TEST SUITE ═══');
  log.system('Starting all tests...\n');

  const totalStart = Date.now();

  try {
    // Phase 1: Connections
    await testDatabase();

    // Phase 2: AI
    await testGemini();

    // Phase 3: User model
    await testUserModel();

    // Phase 4: Crisis detection (sync + async)
    await testCrisisDetection();

    // Phase 5: Gemini chat + function calling
    await testGeminiChat();

    // Phase 6: Tool execution
    await testToolExecution();

    // Phase 7: Flow engine
    await testFlowEngine();

    // Phase 8: Vector search / Pinecone
    await testVectorSearch();

    // Phase 9: Web chat full pipeline
    await testWebChat();

    // Phase 10: Admin
    await testAdmin();

  } catch (err) {
    log.error('TestRunner', 'Fatal error', err);
  }

  // Summary
  const totalMs = Date.now() - totalStart;
  console.log('\n');
  log.divider('═══ TEST RESULTS SUMMARY ═══');
  const passed = testResults.filter(t => t.status === 'PASS').length;
  const failed = testResults.filter(t => t.status === 'FAIL').length;

  for (const r of testResults) {
    const icon = r.status === 'PASS' ? '✅' : '❌';
    const timeStr = `${r.ms}ms`.padStart(6);
    console.log(`  ${icon} ${timeStr} ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  }

  console.log('\n');
  log.system(`Tests: ${passed} passed, ${failed} failed, ${testResults.length} total`);
  log.perf('Total test time', totalMs);

  if (failed > 0) {
    log.error('Summary', `${failed} tests FAILED`);
  } else {
    log.system('🎉 ALL TESTS PASSED! 🎉');
  }

  // Cleanup
  log.system('Cleaning up test data...');
  if (testUser) {
    await Message.deleteMany({ userId: testUser._id });
    await MoodHistory.deleteMany({ userId: testUser._id });
    await FlowState.deleteMany({ userId: testUser._id });
    await CrisisAlert.deleteMany({ userId: testUser._id });
    await User.deleteOne({ _id: testUser._id });
    // Clean web test users
    await User.deleteMany({ telegramChatId: /^web_test_session_/ });
    await Message.deleteMany({ 'metadata.source': 'web' });
  }
  log.system('Cleanup done ✓');

  log.divider('');
  process.exit(failed > 0 ? 1 : 0);
};

runAllTests().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
