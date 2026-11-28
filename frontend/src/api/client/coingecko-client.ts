/**
 * CoinGecko Client for HorizonX Launchpad
 * Queries CoinGecko public REST v3 endpoints for Launchpad Categories
 * and associated Launchpad Ecosystem Tokens.
 * Features request deduplication, bounded in-memory caching (5 min TTL),
 * explicit error propagation (never returns hardcoded static fixtures),
 * and LIVE / CACHED provenance tracking.
 */

import {
  resolveExternalMarketProvenance,
  type MarketDataProvenance,
} from '../../lib/data-provenance';
import { MemoryCache, globalCache } from './cache';
import { ApiError, createTimeoutSignal, normalizeError } from './request';

export interface CoinGeckoCategoryRaw {
  id: string;
  name: string;
  market_cap?: number | null;
  market_cap_change_24h?: number | null;
  content?: string | null;
  top_3_coins?: string[];
  volume_24h?: number | null;
  updated_at?: string;
}

export interface CoinGeckoMarketTokenRaw {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  fully_diluted_valuation?: number | null;
  total_volume: number | null;
  high_24h?: number | null;
  low_24h?: number | null;
  price_change_24h?: number | null;
  price_change_percentage_24h?: number | null;
  circulating_supply?: number | null;
  total_supply?: number | null;
  max_supply?: number | null;
  ath?: number | null;
  last_updated?: string;
}

export interface CoinGeckoResult<T> {
  data: T;
  provenance: MarketDataProvenance;
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface CoinGeckoClientOptions {
  baseUrl?: string;
  apiKey?: string;
  ttlMs?: number;
  timeoutMs?: number;
  cache?: MemoryCache;
  fetchFn?: FetchLike;
}

function toFiniteNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeCategory(raw: unknown): CoinGeckoCategoryRaw | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim() || typeof obj.name !== 'string' || !obj.name.trim()) {
    return null;
  }
  return {
    id: obj.id.trim(),
    name: obj.name.trim(),
    market_cap: toFiniteNumberOrNull(obj.market_cap),
    market_cap_change_24h: toFiniteNumberOrNull(obj.market_cap_change_24h),
    content: typeof obj.content === 'string' ? obj.content : null,
    top_3_coins: Array.isArray(obj.top_3_coins)
      ? obj.top_3_coins.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : undefined,
    volume_24h: toFiniteNumberOrNull(obj.volume_24h),
    updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : undefined,
  };
}

function normalizeMarketToken(raw: unknown): CoinGeckoMarketTokenRaw | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    !obj.id.trim() ||
    typeof obj.symbol !== 'string' ||
    typeof obj.name !== 'string'
  ) {
    return null;
  }
  return {
    id: obj.id.trim(),
    symbol: obj.symbol.trim(),
    name: obj.name.trim(),
    image: typeof obj.image === 'string' ? obj.image : '',
    current_price: toFiniteNumberOrNull(obj.current_price),
    market_cap: toFiniteNumberOrNull(obj.market_cap),
    market_cap_rank: toFiniteNumberOrNull(obj.market_cap_rank),
    fully_diluted_valuation: toFiniteNumberOrNull(obj.fully_diluted_valuation),
    total_volume: toFiniteNumberOrNull(obj.total_volume),
    high_24h: toFiniteNumberOrNull(obj.high_24h),
    low_24h: toFiniteNumberOrNull(obj.low_24h),
    price_change_24h: toFiniteNumberOrNull(obj.price_change_24h),
    price_change_percentage_24h: toFiniteNumberOrNull(obj.price_change_percentage_24h),
    circulating_supply: toFiniteNumberOrNull(obj.circulating_supply),
    total_supply: toFiniteNumberOrNull(obj.total_supply),
    max_supply: toFiniteNumberOrNull(obj.max_supply),
    ath: toFiniteNumberOrNull(obj.ath),
    last_updated: typeof obj.last_updated === 'string' ? obj.last_updated : undefined,
  };
}

export class CoinGeckoClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly ttlMs: number;
  private readonly timeoutMs: number;
  private readonly cache: MemoryCache;
  private readonly fetchFn: FetchLike;

  constructor(options: CoinGeckoClientOptions = {}) {
    this.baseUrl = (options.baseUrl || 'https://api.coingecko.com/api/v3').replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.ttlMs = options.ttlMs ?? 300_000; // 5 minutes
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.cache = options.cache ?? globalCache;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  }

  private async requestJson(path: string): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (this.apiKey) {
      headers['x-cg-demo-api-key'] = this.apiKey;
    }

    try {
      const response = await this.fetchFn(url, { method: 'GET', headers, signal });
      if (response.status === 429) {
        throw new ApiError('CoinGecko API rate limit exceeded (HTTP 429).', 429, 'COINGECKO_RATE_LIMIT');
      }
      if (!response.ok) {
        throw new ApiError(
          `CoinGecko API returned HTTP ${response.status}`,
          response.status,
          'COINGECKO_HTTP_ERROR'
        );
      }

      try {
        return await response.json();
      } catch {
        throw new ApiError('CoinGecko API returned malformed JSON.', 502, 'COINGECKO_INVALID_RESPONSE');
      }
    } catch (err) {
      throw normalizeError(err);
    } finally {
      cleanup();
    }
  }

  /**
   * Queries CoinGecko `/coins/categories` and returns launchpad-related categories
   * with explicit LIVE / CACHED provenance. Throws ApiError on failure.
   */
  async getLaunchpadCategoriesWithProvenance(): Promise<CoinGeckoResult<CoinGeckoCategoryRaw[]>> {
    const cacheKey = 'coingecko:launchpad:categories';
    const result = await this.cache.dedupeWithMeta(
      cacheKey,
      async () => {
        const raw = await this.requestJson('/coins/categories?order=market_cap_desc');
        if (!Array.isArray(raw)) {
          throw new ApiError(
            'CoinGecko categories response is not an array.',
            502,
            'COINGECKO_INVALID_RESPONSE'
          );
        }

        const normalized = raw
          .map(normalizeCategory)
          .filter((item): item is CoinGeckoCategoryRaw => item !== null);

        const launchpadFiltered = normalized.filter(
          (cat) =>
            cat.id.toLowerCase().includes('launchpad') ||
            cat.name.toLowerCase().includes('launchpad') ||
            cat.id.toLowerCase() === 'gamefi'
        );

        return launchpadFiltered.length > 0 ? launchpadFiltered : normalized.slice(0, 20);
      },
      this.ttlMs
    );

    return {
      data: result.data,
      provenance: resolveExternalMarketProvenance({
        provider: 'CoinGecko',
        isFromCache: result.isFromCache,
        retrievedAt: result.cachedAt,
        ttlMs: this.ttlMs,
      }),
    };
  }

  async getLaunchpadCategories(): Promise<CoinGeckoCategoryRaw[]> {
    const res = await this.getLaunchpadCategoriesWithProvenance();
    return res.data;
  }

  /**
   * Queries CoinGecko `/coins/markets?category=launchpad` with explicit LIVE / CACHED provenance.
   * Throws ApiError on failure (never returns fabricated fallback tokens).
   */
  async getLaunchpadTokensWithProvenance(limit = 25): Promise<CoinGeckoResult<CoinGeckoMarketTokenRaw[]>> {
    const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 100);
    const cacheKey = `coingecko:launchpad:tokens:${safeLimit}`;

    const result = await this.cache.dedupeWithMeta(
      cacheKey,
      async () => {
        const raw = await this.requestJson(
          `/coins/markets?vs_currency=usd&category=launchpad&order=market_cap_desc&per_page=${safeLimit}&page=1&sparkline=false`
        );
        if (!Array.isArray(raw)) {
          throw new ApiError(
            'CoinGecko markets response is not an array.',
            502,
            'COINGECKO_INVALID_RESPONSE'
          );
        }

        return raw
          .map(normalizeMarketToken)
          .filter((item): item is CoinGeckoMarketTokenRaw => item !== null)
          .slice(0, safeLimit);
      },
      this.ttlMs
    );

    return {
      data: result.data,
      provenance: resolveExternalMarketProvenance({
        provider: 'CoinGecko',
        isFromCache: result.isFromCache,
        retrievedAt: result.cachedAt,
        ttlMs: this.ttlMs,
      }),
    };
  }

  async getLaunchpadTokens(limit = 25): Promise<CoinGeckoMarketTokenRaw[]> {
    const res = await this.getLaunchpadTokensWithProvenance(limit);
    return res.data;
  }
}

export const coinGeckoClient = new CoinGeckoClient();
