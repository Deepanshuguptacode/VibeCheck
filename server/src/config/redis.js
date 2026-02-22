const Redis = require('ioredis');

let redis = null;

const connectRedis = () => {
  try {
    if (process.env.REDIS_URL) {
      redis = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 3,
        retryStrategy(times) {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
        lazyConnect: true,
      });

      redis.on('connect', () => {
        console.log('✅ Redis connected');
      });

      redis.on('error', (err) => {
        console.error('❌ Redis error:', err.message);
      });

      redis.connect().catch((err) => {
        console.warn('⚠️ Redis connection failed, falling back to in-memory cache:', err.message);
        redis = null;
      });
    } else {
      console.warn('⚠️ REDIS_URL not set. Using in-memory session store.');
    }
  } catch (error) {
    console.warn('⚠️ Redis init failed, using in-memory fallback:', error.message);
    redis = null;
  }

  return redis;
};

// In-memory fallback store (for development without Redis)
const memoryStore = new Map();

const sessionStore = {
  async get(key) {
    if (redis) {
      const data = await redis.get(key);
      return data ? JSON.parse(data) : null;
    }
    const item = memoryStore.get(key);
    if (item && item.expiry > Date.now()) return item.value;
    memoryStore.delete(key);
    return null;
  },

  async set(key, value, ttlSeconds = 86400) {
    if (redis) {
      await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    }
    memoryStore.set(key, { value, expiry: Date.now() + ttlSeconds * 1000 });
  },

  async del(key) {
    if (redis) {
      await redis.del(key);
      return;
    }
    memoryStore.delete(key);
  },

  async incr(key) {
    if (redis) {
      return await redis.incr(key);
    }
    const current = memoryStore.get(key)?.value || 0;
    memoryStore.set(key, { value: current + 1, expiry: Date.now() + 86400000 });
    return current + 1;
  },

  async expire(key, ttlSeconds) {
    if (redis) {
      await redis.expire(key, ttlSeconds);
      return;
    }
    const item = memoryStore.get(key);
    if (item) {
      item.expiry = Date.now() + ttlSeconds * 1000;
    }
  },
};

module.exports = { connectRedis, sessionStore };
