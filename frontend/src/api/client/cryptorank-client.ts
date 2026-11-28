/**
 * CryptoRank API Client
 * Connects through the secure serverless proxy (/api/cryptorank).
 * Protects CRYPTORANK_API_KEY from ever reaching the client bundle.
 */

import { MemoryCache } from './cache';
import { ApiError, createTimeoutSignal, normalizeError } from './request';
import {
  createMarketProvenance,
  resolveExternalMarketProvenance,
  type MarketDataProvenance,
} from '../../lib/data-provenance';

export interface CryptoRankStatus {
  success: boolean;
  configured: boolean;
  planRestricted?: boolean;
  plan?: string;
  provider: string;
  timestamp: string;
}

export interface CryptoRankAirdropRaw {
  id: number | string;
  title?: string;
  name?: string;
  slug: string;
  status?: string;
  category?: string;
  categoryName?: string;
  description?: string;
  totalRaised?: number;
  funds?: Array<{ name: string; icon?: string }>;
  tasksCount?: number;
  estimatedCost?: string | number;
  reward?: string;
  stage?: string;
  startDate?: string;
  endDate?: string;
  networks?: Array<{ name: string; icon?: string }>;
  network?: string;
  icon?: string;
  logo?: string;
  image?: string;
  banner?: string;
  bannerImage?: string;
  links?: Array<{ type: string; value: string }>;
  [key: string]: any;
}

export interface CryptoRankPublicSaleRaw {
  id: number | string;
  slug: string;
  name: string;
  symbol: string;
  type?: string;
  status?: string;
  saleStatus?: string;
  startDate?: string;
  endDate?: string;
  price?: number | { currency: string; value: number };
  raised?: number;
  hardCap?: number;
  softCap?: number;
  launchpads?: Array<{ id: number; name: string; slug: string; icon?: string }>;
  network?: string;
  blockchain?: string;
  icon?: string;
  logo?: string;
  description?: string;
  category?: string;
  [key: string]: any;
}

export interface CryptoRankLaunchpadRaw {
  id: number | string;
  name: string;
  slug: string;
  icon?: string;
  type?: string;
  salesCount?: number;
  totalRaised?: number;
  avgRoi?: number;
  tierSystem?: boolean;
  [key: string]: any;
}

export class CryptoRankClient {
  private cache = new MemoryCache(180000, 200);
  private readonly defaultTtlMs = 180000; // 3 minutes
  private readonly timeoutMs = 15000;
  private readonly proxyUrl = '/api/cryptorank';

  private async fetchProxyStrict<T>(
    endpoint: string,
    params: Record<string, any> = {},
    ttlMs = this.defaultTtlMs
  ): Promise<{ data: T; provenance: MarketDataProvenance }> {
    const searchParams = new URLSearchParams();
    searchParams.set('action', endpoint);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.set(key, String(value));
      }
    }

    const cacheKey = `cryptorank:strict:${endpoint}?${searchParams.toString()}`;
    const cacheResult = await this.cache.dedupeWithMeta<T>(
      cacheKey,
      async () => {
        const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);
        try {
          const url = `${this.proxyUrl}?${searchParams.toString()}`;
          const res = await fetch(url, {
            headers: { Accept: 'application/json' },
            signal,
          });

          if (!res.ok) {
            const fallbackUrl = `/api/market?action=cryptorank-${endpoint}&${searchParams.toString()}`;
            const fallbackRes = await fetch(fallbackUrl, {
              headers: { Accept: 'application/json' },
              signal,
            });

            if (!fallbackRes.ok) {
              const errData = await res.json().catch(() => ({}));
              throw new ApiError(
                errData.message || `CryptoRank proxy responded with HTTP ${res.status}`,
                res.status,
                errData.error || 'CRYPTORANK_PROXY_ERROR',
                errData
              );
            }

            return (await fallbackRes.json()) as T;
          }

          return (await res.json()) as T;
        } catch (err) {
          throw normalizeError(err);
        } finally {
          cleanup();
        }
      },
      ttlMs
    );

    const raw = cacheResult.data as Record<string, unknown> | null;
    const isStale = Boolean(raw && typeof raw === 'object' && raw.isStale);
    const fromCache = cacheResult.isFromCache || Boolean(raw && typeof raw === 'object' && raw.fromCache);

    return {
      data: cacheResult.data,
      provenance: resolveExternalMarketProvenance({
        provider: 'CryptoRank v3',
        isFromCache: fromCache,
        isStale,
        retrievedAt: cacheResult.cachedAt,
        ttlMs,
      }),
    };
  }

  private async fetchProxy<T>(
    endpoint: string,
    params: Record<string, any> = {},
    ttlMs = this.defaultTtlMs
  ): Promise<T> {
    try {
      const res = await this.fetchProxyStrict<T>(endpoint, params, ttlMs);
      return res.data;
    } catch (err: any) {
      return {
        success: false,
        configured: false,
        unavailable: true,
        provider: 'CryptoRank v3',
        error: err?.code || 'FETCH_ERROR',
        message: err?.message || 'Failed to communicate with CryptoRank proxy.',
        data: [],
        meta: { total: 0 },
      } as unknown as T;
    }
  }

  /**
   * Provenance-aware CryptoRank airdrops fetch. Propagates UNAVAILABLE provenance on proxy failure.
   */
  async getAirdropsWithProvenance(options: {
    limit?: number;
    page?: number;
    status?: string;
    search?: string;
  } = {}): Promise<{
    data: CryptoRankAirdropRaw[];
    configured: boolean;
    planRestricted?: boolean;
    provenance: MarketDataProvenance;
  }> {
    try {
      const res = await this.fetchProxyStrict<{
        success: boolean;
        configured: boolean;
        planRestricted?: boolean;
        data: CryptoRankAirdropRaw[];
        message?: string;
      }>('airdrops', options);
      if (!res.data.configured) {
        return {
          data: [],
          configured: false,
          planRestricted: res.data.planRestricted,
          provenance: createMarketProvenance({
            status: 'UNAVAILABLE',
            provider: 'CryptoRank v3',
            errorMessage: res.data.message || 'CryptoRank API key is not configured.',
          }),
        };
      }
      return {
        data: res.data.data || [],
        configured: true,
        planRestricted: res.data.planRestricted,
        provenance: res.provenance,
      };
    } catch (err: any) {
      return {
        data: [],
        configured: false,
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'CryptoRank v3',
          errorMessage: err?.message || 'CryptoRank proxy unavailable.',
        }),
      };
    }
  }

  /**
   * Provenance-aware CryptoRank public sales fetch. Propagates UNAVAILABLE provenance on proxy failure.
   */
  async getPublicSalesWithProvenance(options: {
    limit?: number;
    page?: number;
    status?: string;
  } = {}): Promise<{
    data: CryptoRankPublicSaleRaw[];
    configured: boolean;
    planRestricted?: boolean;
    provenance: MarketDataProvenance;
  }> {
    try {
      const res = await this.fetchProxyStrict<{
        success: boolean;
        configured: boolean;
        planRestricted?: boolean;
        data: CryptoRankPublicSaleRaw[];
        message?: string;
      }>('public-sales', options);
      if (!res.data.configured) {
        return {
          data: [],
          configured: false,
          planRestricted: res.data.planRestricted,
          provenance: createMarketProvenance({
            status: 'UNAVAILABLE',
            provider: 'CryptoRank v3',
            errorMessage: res.data.message || 'CryptoRank API key is not configured.',
          }),
        };
      }
      return {
        data: res.data.data || [],
        configured: true,
        planRestricted: res.data.planRestricted,
        provenance: res.provenance,
      };
    } catch (err: any) {
      return {
        data: [],
        configured: false,
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'CryptoRank v3',
          errorMessage: err?.message || 'CryptoRank proxy unavailable.',
        }),
      };
    }
  }

  /**
   * Check whether server-side CRYPTORANK_API_KEY is configured via /api/cryptorank?action=status.
   */
  async getStatus(): Promise<CryptoRankStatus> {
    const res = await this.fetchProxy<Partial<CryptoRankStatus>>('status', {}, 30000);
    return {
      success: Boolean(res?.success),
      configured: Boolean(res?.configured),
      planRestricted: Boolean(res?.planRestricted),
      plan: res?.plan,
      provider: res?.provider || 'CryptoRank v3',
      timestamp: res?.timestamp || new Date().toISOString(),
    };
  }

  /**
   * Fetch airdrops / drophunting list from CryptoRank v3.
   */
  async getAirdrops(params?: {
    limit?: number;
    page?: number;
    status?: string;
  }): Promise<{
    configured: boolean;
    planRestricted?: boolean;
    data: CryptoRankAirdropRaw[];
    meta?: any;
    isStale?: boolean;
    source?: string;
  }> {
    const res = await this.fetchProxy<{
      success: boolean;
      configured?: boolean;
      planRestricted?: boolean;
      data: CryptoRankAirdropRaw[];
      meta?: any;
      isStale?: boolean;
      source?: string;
    }>('airdrops', params || {});

    return {
      configured: Boolean(res?.configured),
      planRestricted: Boolean(res?.planRestricted),
      data: Array.isArray(res?.data) ? res.data : [],
      meta: res?.meta,
      isStale: res?.isStale,
      source: res?.source || 'CryptoRank Drophunting',
    };
  }

  /**
   * Fetch single drophunting airdrop by id or slug from CryptoRank v3.
   */
  async getAirdropById(id: string | number): Promise<{
    configured: boolean;
    data: CryptoRankAirdropRaw | null;
    isStale?: boolean;
  }> {
    const res = await this.fetchProxy<{
      success: boolean;
      configured?: boolean;
      data: CryptoRankAirdropRaw | null;
      isStale?: boolean;
    }>('airdrop-detail', { id });

    return {
      configured: Boolean(res?.configured),
      data: res?.data || null,
      isStale: res?.isStale,
    };
  }

  /**
   * Fetch public token sales (IDOs, ICOs, IEOs) from CryptoRank v3.
   */
  async getPublicSales(params?: {
    limit?: number;
    page?: number;
    status?: string;
  }): Promise<{
    configured: boolean;
    planRestricted?: boolean;
    data: CryptoRankPublicSaleRaw[];
    meta?: any;
    isStale?: boolean;
    source?: string;
  }> {
    const res = await this.fetchProxy<{
      success: boolean;
      configured?: boolean;
      planRestricted?: boolean;
      data: CryptoRankPublicSaleRaw[];
      meta?: any;
      isStale?: boolean;
      source?: string;
    }>('public-sales', params || {});

    return {
      configured: Boolean(res?.configured),
      planRestricted: Boolean(res?.planRestricted),
      data: Array.isArray(res?.data) ? res.data : [],
      meta: res?.meta,
      isStale: res?.isStale,
      source: res?.source || 'CryptoRank Public Sales',
    };
  }

  /**
   * Fetch single public sale by id or slug from CryptoRank v3.
   */
  async getPublicSaleById(id: string | number): Promise<{
    configured: boolean;
    data: CryptoRankPublicSaleRaw | null;
    isStale?: boolean;
  }> {
    const res = await this.fetchProxy<{
      success: boolean;
      configured?: boolean;
      data: CryptoRankPublicSaleRaw | null;
      isStale?: boolean;
    }>('public-sale-detail', { id });

    return {
      configured: Boolean(res?.configured),
      data: res?.data || null,
      isStale: res?.isStale,
    };
  }

  /**
   * Fetch launchpads list from CryptoRank v3.
   */
  async getLaunchpads(params?: {
    limit?: number;
    page?: number;
  }): Promise<{
    configured: boolean;
    data: CryptoRankLaunchpadRaw[];
    meta?: any;
  }> {
    const res = await this.fetchProxy<{
      success: boolean;
      configured?: boolean;
      data: CryptoRankLaunchpadRaw[];
      meta?: any;
    }>('launchpads', params || {});

    return {
      configured: Boolean(res?.configured),
      data: Array.isArray(res?.data) ? res.data : [],
      meta: res?.meta,
    };
  }

  /**
   * Clear in-memory client cache.
   */
  clearCache(): void {
    this.cache.clear();
  }
}

export const cryptoRankClient = new CryptoRankClient();

