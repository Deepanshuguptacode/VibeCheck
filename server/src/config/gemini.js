const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');

let genAI = null;
let flashModel = null;
let proModel = null;
let embeddingModel = null;

const initGemini = () => {
  if (!process.env.GEMINI_API_KEY) {
    console.error('❌ GEMINI_API_KEY not set');
    process.exit(1);
  }

  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

  // Safety settings tuned for mental health context
  const safetySettings = [
    {
      category: HarmCategory.HARM_CATEGORY_HARASSMENT,
      threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
    },
    {
      category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
      threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
    },
    {
      category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
      threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
    },
    {
      category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
      threshold: HarmBlockThreshold.BLOCK_NONE, // Allow students to discuss feelings freely
    },
  ];

  // Gemini 2.5 Flash — Primary chat model (fast, cost-efficient)
  // thinkingBudget:0 disables thinking mode — prevents empty visible text responses in chat
  flashModel = genAI.getGenerativeModel({
    model: 'gemini-2.5-flash',
    safetySettings,
    generationConfig: {
      temperature: 0.85,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 1024,
      thinkingConfig: {
        thinkingBudget: 0,
      },
    },
  });

  // Gemini 2.5 Pro — Heavy analysis (weekly reports, crisis scoring)
  proModel = genAI.getGenerativeModel({
    model: 'gemini-2.5-pro',
    safetySettings,
    generationConfig: {
      temperature: 0.4,
      topP: 0.9,
      topK: 30,
      maxOutputTokens: 16384,
    },
  });

  // Embedding model for Vector DB
  embeddingModel = genAI.getGenerativeModel({
    model: 'gemini-embedding-001',
  });

  console.log('✅ Gemini AI initialized (Flash + Pro + Embeddings)');
};

const getFlashModel = () => flashModel;
const getProModel = () => proModel;
const getEmbeddingModel = () => embeddingModel;

/**
 * Generate embedding vector for a text string
 * @param {string} text - Text to embed
 * @returns {Promise<number[]>} 768-dimensional vector
 */
const generateEmbedding = async (text) => {
  const result = await embeddingModel.embedContent(text);
  return result.embedding.values;
};

module.exports = {
  initGemini,
  getFlashModel,
  getProModel,
  getEmbeddingModel,
  generateEmbedding,
};
