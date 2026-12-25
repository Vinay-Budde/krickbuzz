import { metrics } from './metricsService.js';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

/**
 * CacheService with TTL, explicit invalidation, and singleflight stampede protection.
 * Uses in-memory L1 cache by default and is ready to front Redis L2 cache when REDIS_URL is enabled.
 */
class CacheService {
  private memory = new Map<string, MemoryCacheEntry>();
  private inflight = new Map<string, Promise<unknown>>();
  private readonly MAX_MEMORY_ENTRIES = 1000;

  async get<T>(key: string): Promise<T | null> {
    const entry = this.memory.get(key);
    if (!entry) {
      metrics.incCacheMiss();
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.memory.delete(key);
      metrics.incCacheMiss();
      return null;
    }
    metrics.incCacheHit();
    return JSON.parse(entry.value) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds = 5): Promise<void> {
    if (this.memory.size >= this.MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey) this.memory.delete(oldestKey);
    }
    this.memory.set(key, {
      value: JSON.stringify(value),
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.memory.delete(key);
  }

  async delPrefix(prefix: string): Promise<void> {
    for (const key of this.memory.keys()) {
      if (key.startsWith(prefix)) {
        this.memory.delete(key);
      }
    }
  }

  /**
   * Singleflight loader prevents cache stampedes when hundreds of clients
   * request the same expired scoreboard or leaderboard simultaneously.
   */
  async getOrLoad<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const existingPromise = this.inflight.get(key) as Promise<T> | undefined;
    if (existingPromise) {
      return existingPromise;
    }

    const promise = loader()
      .then(async (result) => {
        await this.set(key, result, ttlSeconds);
        return result;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  invalidateMatch(matchId: string): void {
    void this.del(`scoreboard:${matchId}`);
    void this.del(`leaderboard:${matchId}`);
    void this.del(`matches:list`);
  }
}

export const cacheService = new CacheService();
