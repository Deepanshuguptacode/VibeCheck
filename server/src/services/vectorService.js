/**
 * Vector DB Service — Pinecone + MongoDB Atlas Vector Search
 * Primary: Pinecone (free Starter plan — 100K vectors)
 * Fallback: MongoDB Atlas Vector Search / text search
 */

const mongoose = require('mongoose');
const { Pinecone } = require('@pinecone-database/pinecone');
const { Message } = require('../models');
const { generateEmbedding } = require('../config/gemini');
const log = require('../utils/logger');

let pineconeIndex = null;

/**
 * Initialize Pinecone client
 */
const initPinecone = async () => {
  if (!process.env.PINECONE_API_KEY) {
    log.warn('Vector', 'PINECONE_API_KEY not set — using MongoDB fallback');
    return false;
  }

  try {
    const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const indexName = process.env.PINECONE_INDEX || 'vibecheck-embeddings';

    // Check if index exists, create if not
    const indexes = await pc.listIndexes();
    const indexExists = indexes?.indexes?.some(i => i.name === indexName);

    if (!indexExists) {
      log.system(`Creating Pinecone index: ${indexName}`);
      await pc.createIndex({
        name: indexName,
        dimension: 3072, // gemini-embedding-001 outputs 3072 dims
        metric: 'cosine',
        spec: {
          serverless: {
            cloud: 'aws',
            region: 'us-east-1',
          },
        },
      });
      // Wait for index to be ready
      log.system('Waiting for Pinecone index to be ready...');
      await new Promise(resolve => setTimeout(resolve, 10000));
    }

    pineconeIndex = pc.index(indexName);
    log.system(`Pinecone initialized ✅ (index: ${indexName})`);
    return true;
  } catch (error) {
    log.error('Pinecone', 'Init failed — using MongoDB fallback', error);
    pineconeIndex = null;
    return false;
  }
};

/**
 * Store a message with its embedding vector
 */
const storeMessageEmbedding = async (messageId, text, userId) => {
  try {
    const startTime = Date.now();
    const embedding = await generateEmbedding(text);
    log.vector('Embedding generated', `${embedding.length} dims in ${Date.now() - startTime}ms`);

    // Always store in MongoDB
    await Message.findByIdAndUpdate(messageId, { embedding });

    // Also store in Pinecone if available
    if (pineconeIndex) {
      try {
        await pineconeIndex.upsert([{
          id: messageId.toString(),
          values: embedding,
          metadata: {
            userId: userId.toString(),
            text: text.substring(0, 400), // Pinecone metadata limit
            direction: 'incoming',
            createdAt: new Date().toISOString(),
          },
        }]);
        log.vector('Pinecone upsert', `id=${messageId}`);
      } catch (pcErr) {
        log.error('Pinecone', 'Upsert failed (MongoDB still has it)', pcErr);
      }
    }

    return { success: true, dimensions: embedding.length, pinecone: !!pineconeIndex };
  } catch (error) {
    log.error('Vector', 'Embedding storage failed', error);
    return { success: false, error: error.message };
  }
};

/**
 * Find semantically similar past messages for a user
 * Tries Pinecone first, then MongoDB Atlas Vector Search, then text search
 */
const findSimilarMessages = async (text, userId, topK = 5) => {
  try {
    const queryEmbedding = await generateEmbedding(text);

    // Try Pinecone first
    if (pineconeIndex) {
      try {
        log.vector('Pinecone query', `user=${userId} topK=${topK}`);
        const results = await pineconeIndex.query({
          vector: queryEmbedding,
          topK,
          filter: { userId: userId.toString() },
          includeMetadata: true,
        });

        if (results.matches?.length > 0) {
          log.vector('Pinecone results', `${results.matches.length} matches`);
          return results.matches.map(m => ({
            _id: m.id,
            text: m.metadata?.text,
            score: m.score,
            createdAt: m.metadata?.createdAt,
          }));
        }
      } catch (pcErr) {
        log.warn('Pinecone', `Query failed, falling back: ${pcErr.message}`);
      }
    }

    // Try MongoDB Atlas Vector Search
    try {
      const results = await Message.aggregate([
        {
          $vectorSearch: {
            index: 'message_vector_index',
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: topK * 10,
            limit: topK,
            filter: {
              userId: new mongoose.Types.ObjectId(userId),
              direction: 'incoming',
            },
          },
        },
        {
          $project: {
            text: 1,
            sentimentScore: 1,
            sentimentLabel: 1,
            topics: 1,
            createdAt: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ]);

      if (results.length > 0) {
        log.vector('Atlas Vector Search results', `${results.length} matches`);
        return results;
      }
    } catch (atlasErr) {
      log.warn('Vector', `Atlas vector search unavailable: ${atlasErr.message}`);
    }

    // Fallback to text search
    return fallbackTextSearch(text, userId, topK);
  } catch (error) {
    log.error('Vector', 'Search failed completely', error);
    return fallbackTextSearch(text, userId, topK);
  }
};

/**
 * Fallback text search when vector search is not configured
 * Uses basic MongoDB text matching
 */
const fallbackTextSearch = async (text, userId, topK = 5) => {
  try {
    log.vector('Fallback text search', `keywords from "${text.substring(0, 40)}..."`);
    const keywords = text
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .slice(0, 5);

    if (keywords.length === 0) return [];

    const regex = keywords.map((k) => new RegExp(k, 'i'));

    const results = await Message.find({
      userId: new mongoose.Types.ObjectId(userId),
      direction: 'incoming',
      $or: regex.map((r) => ({ text: r })),
    })
      .sort({ createdAt: -1 })
      .limit(topK)
      .select('text sentimentScore sentimentLabel topics createdAt')
      .lean();

    log.vector('Fallback results', `${results.length} matches`);
    return results;
  } catch (error) {
    log.error('Vector', 'Fallback search failed', error);
    return [];
  }
};

/**
 * Search for relevant resources (coping strategies, helplines, etc.)
 * In Phase 1, uses a static resource collection with vector search
 */
const searchResources = async (query, resourceType = null) => {
  try {
    const queryEmbedding = await generateEmbedding(query);

    // For MVP, return curated resources based on keywords
    // Vector search on a resources collection can be added when populated
    const resources = getCuratedResources(query, resourceType);
    return resources;
  } catch (error) {
    console.error('❌ Resource search error:', error.message);
    return getCuratedResources(query, resourceType);
  }
};

/**
 * Curated mental health resources (MVP — no vector search needed)
 */
const getCuratedResources = (query, type) => {
  const allResources = [
    {
      type: 'helpline',
      title: 'Vandrevala Foundation Helpline',
      description: '24/7 free mental health support',
      contact: '1860-2662-345',
      language: 'English, Hindi',
    },
    {
      type: 'helpline',
      title: 'iCall (TISS Mumbai)',
      description: 'Professional counseling for youth',
      contact: '9152987821',
      language: 'English, Hindi, Marathi',
    },
    {
      type: 'helpline',
      title: 'AASRA',
      description: '24/7 crisis intervention',
      contact: '9820466726',
      language: 'English, Hindi',
    },
    {
      type: 'coping_strategy',
      title: 'Box Breathing (4-4-4-4)',
      description: 'Breathe in 4 sec, hold 4 sec, out 4 sec, hold 4 sec. Repeat 4 times. Works for panic attacks.',
      tags: ['anxiety', 'panic', 'breathing'],
    },
    {
      type: 'coping_strategy',
      title: '5-4-3-2-1 Grounding',
      description: '5 things you see, 4 you touch, 3 you hear, 2 you smell, 1 you taste. Brings you to present.',
      tags: ['anxiety', 'grounding', 'overwhelm'],
    },
    {
      type: 'coping_strategy',
      title: 'Brain Dump Journaling',
      description: 'Write everything in your head for 10 minutes. No rules, no grammar. Just dump it out.',
      tags: ['stress', 'overthinking', 'anxiety'],
    },
    {
      type: 'exercise',
      title: 'Progressive Muscle Relaxation',
      description: 'Tense each muscle group for 5 sec, then release. Start from toes, go up to head. 10 min total.',
      tags: ['sleep', 'tension', 'relaxation'],
    },
    {
      type: 'exercise',
      title: '10-Minute Walk',
      description: 'Just walk. No phone, no music. Notice your surroundings. Scientifically proven to reduce cortisol.',
      tags: ['stress', 'energy', 'mood'],
    },
    {
      type: 'article',
      title: 'Exam Anxiety is Normal',
      description: 'Most toppers feel anxious too. The key is channeling it into preparation, not paralysis. Focus on what you CAN do in the time you have.',
      tags: ['exam', 'anxiety', 'performance'],
    },
    {
      type: 'article',
      title: 'Sleep Hygiene Basics',
      description: 'No screens 30 min before bed. Room should be dark and cool. Same sleep time daily. Your brain needs 7-8 hours to consolidate what you studied.',
      tags: ['sleep', 'health', 'study'],
    },
  ];

  let filtered = allResources;

  if (type) {
    filtered = filtered.filter((r) => r.type === type);
  }

  // Simple keyword matching for MVP
  const keywords = query.toLowerCase().split(/\s+/);
  const scored = filtered.map((r) => {
    const text = `${r.title} ${r.description} ${(r.tags || []).join(' ')}`.toLowerCase();
    const matchCount = keywords.filter((k) => text.includes(k)).length;
    return { ...r, relevance: matchCount };
  });

  return scored
    .filter((r) => r.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 3);
};

module.exports = {
  initPinecone,
  storeMessageEmbedding,
  findSimilarMessages,
  searchResources,
  getCuratedResources,
};
