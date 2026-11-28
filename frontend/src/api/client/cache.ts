// In-memory cache with TTL, retrieval timestamp, and promise deduplication

interface CacheEntry<T> {
  data: T;
  cachedAt: number;
  expiresAt: number;
}

export interface CacheReadResult<T> {
  data: T;
  cachedAt: number;
  isFromCache: boolean;
}

export class MemoryCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private inFlight = new Map<string, Promise<unknown>>();
  private defaultTtlMs: number;
  private maxEntries: number;

  constructor(defaultTtlMs = 30000, maxEntries = 500) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
  }

  getWithMeta<T>(key: string): CacheReadResult<T> | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return {
      data: entry.data as T,
      cachedAt: entry.cachedAt,
      isFromCache: true,
    };
  }

  get<T>(key: string): T | null {
    return this.getWithMeta<T>(key)?.data ?? null;
  }

  set<T>(key: string, data: T, ttlMs = this.defaultTtlMs): void {
    // Bounded cache: evict oldest entry if at capacity
    if (!this.cache.has(key) && this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    const now = Date.now();
    this.cache.set(key, {
      data,
      cachedAt: now,
      expiresAt: now + ttlMs,
    });
  }

  delete(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
    this.inFlight.clear();
  }

  /**
   * Fetch with cache and in-flight promise deduplication, returning provenance metadata
   * so callers can distinguish fresh LIVE responses from CACHED responses.
   */
  async dedupeWithMeta<T>(
    key: string,
    fn: () => Promise<T>,
    ttlMs = this.defaultTtlMs
  ): Promise<CacheReadResult<T>> {
    const cached = this.getWithMeta<T>(key);
    if (cached !== null) {
      return cached;
    }

    const running = this.inFlight.get(key) as Promise<CacheReadResult<T>> | undefined;
    if (running) {
      return running;
    }

    const promise = fn()
      .then((data) => {
        const now = Date.now();
        this.set(key, data, ttlMs);
        this.inFlight.delete(key);
        return {
          data,
          cachedAt: now,
          isFromCache: false,
        };
      })
      .catch((err) => {
        this.inFlight.delete(key);
        throw err;
      });

    this.inFlight.set(key, promise as Promise<unknown>);
    return promise;
  }

  /**
   * Fetch with cache and in-flight promise deduplication.
   * If two identical requests occur concurrently, only one executor executes.
   */
  async dedupe<T>(key: string, fn: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<T> {
    const result = await this.dedupeWithMeta(key, fn, ttlMs);
    return result.data;
  }
}

export const globalCache = new MemoryCache();
