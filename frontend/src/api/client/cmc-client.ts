/**
 * CoinMarketCap Client for HorizonX.
 * Communicates strictly with the secure serverless proxy (/api/market).
 * Never holds or exposes any API secret keys in the browser bundle.
 */

import {
  resolveExternalMarketProvenance,
  type MarketDataProvenance,
} from '../../lib/data-provenance';
import { globalCache } from './cache';
import { ApiError, createTimeoutSignal, normalizeError } from './request';
import type { Token } from '../types/token';
import type { MarketOverview } from '../types/market';

export interface CmcClientOptions {
  proxyBaseUrl?: string;
  defaultTtlMs?: number;
  timeoutMs?: number;
}

export interface CmcProxyEnvelope<T> {
  data: T;
  provenance: MarketDataProvenance;
}

export class CoinMarketCapClient {
  private proxyBaseUrl: string;
  private defaultTtlMs: number;
  private timeoutMs: number;

  constructor(options: CmcClientOptions = {}) {
    this.proxyBaseUrl = options.proxyBaseUrl || '';
    this.defaultTtlMs = options.defaultTtlMs || 30000;
    this.timeoutMs = options.timeoutMs || 15000;
  }

  private async fetchProxyWithMeta<T>(
    action: string,
    params: Record<string, string | number | undefined> = {},
    ttlMs = this.defaultTtlMs
  ): Promise<CmcProxyEnvelope<T>> {
    const searchParams = new URLSearchParams();
    searchParams.set('action', action);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        searchParams.set(key, String(value));
      }
    }

    const endpoint = `${this.proxyBaseUrl}/api/market?${searchParams.toString()}`;
    const cacheKey = `cmc:client:${action}:${searchParams.toString()}`;

    const cacheResult = await globalCache.dedupeWithMeta<{ data: T; isStale?: boolean; fromCache?: boolean }>(
      cacheKey,
      async () => {
        const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);
        try {
          const response = await fetch(endpoint, {
            method: 'GET',
            headers: {
              Accept: 'application/json',
            },
            signal,
          });

          if (!response.ok && response.status !== 200) {
            const errJson = await response.json().catch(() => ({}));
            throw new ApiError(
              errJson.message || `Proxy returned HTTP ${response.status}`,
              response.status,
              errJson.error || 'CMC_PROXY_ERROR',
              errJson
            );
          }

          const payload = await response.json();
          if (payload.success === false) {
            throw new ApiError(
              payload.message || 'Error from market proxy',
              response.status,
              payload.error || 'CMC_PROXY_ERROR',
              payload
            );
          }

          return {
            data: payload.data as T,
            isStale: Boolean(payload.isStale),
            fromCache: Boolean(payload.fromCache),
          };
        } catch (err) {
          throw normalizeError(err);
        } finally {
          cleanup();
        }
      },
      ttlMs
    );

    const provenance = resolveExternalMarketProvenance({
      provider: 'CoinMarketCap',
      isFromCache: cacheResult.isFromCache || Boolean(cacheResult.data.fromCache),
      isStale: Boolean(cacheResult.data.isStale),
      retrievedAt: cacheResult.cachedAt,
      ttlMs,
    });

    // Preserve stale/cached metadata on Token records so no consumer sees market.isLive=true on stale data.
    const rawData = cacheResult.data.data;
    const normalizedData = Array.isArray(rawData)
      ? (rawData.map((item: any) =>
          item && typeof item === 'object' && item.market
            ? {
                ...item,
                market: {
                  ...item.market,
                  isLive: provenance.status === 'LIVE' && !provenance.isStale && Boolean(item.market.isLive),
                  isStale: provenance.isStale,
                },
              }
            : item
        ) as unknown as T)
      : rawData && typeof rawData === 'object' && (rawData as any).market
        ? ({
            ...(rawData as any),
            market: {
              ...(rawData as any).market,
              isLive: provenance.status === 'LIVE' && !provenance.isStale && Boolean((rawData as any).market.isLive),
              isStale: provenance.isStale,
            },
          } as unknown as T)
        : rawData;

    return {
      data: normalizedData,
      provenance,
    };
  }

  private async fetchProxy<T>(
    action: string,
    params: Record<string, string | number | undefined> = {},
    ttlMs = this.defaultTtlMs
  ): Promise<T> {
    const res = await this.fetchProxyWithMeta<T>(action, params, ttlMs);
    return res.data;
  }

  /**
   * Check if CoinMarketCap API is configured on server
   */
  async getStatus(): Promise<{ configured: boolean; provider: string }> {
    const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);
    try {
      const response = await fetch(`${this.proxyBaseUrl}/api/market?action=status`, { signal });
      if (!response.ok) return { configured: false, provider: 'CoinMarketCap' };
      const payload = await response.json();
      return { configured: Boolean(payload.configured), provider: payload.provider || 'CoinMarketCap' };
    } catch {
      return { configured: false, provider: 'CoinMarketCap' };
    } finally {
      cleanup();
    }
  }

  async getOverviewWithProvenance(): Promise<CmcProxyEnvelope<MarketOverview>> {
    return this.fetchProxyWithMeta<MarketOverview>('overview', {}, 60000);
  }

  async getListingsWithProvenance(
    options: { start?: number; limit?: number; sort?: string; sortDir?: string } = {}
  ): Promise<CmcProxyEnvelope<Token[]>> {
    return this.fetchProxyWithMeta<Token[]>('listings', options, 30000);
  }

  /**
   * Fetch live global market metrics overview
   */
  async getOverview(): Promise<MarketOverview> {
    return this.fetchProxy<MarketOverview>('overview', {}, 60000);
  }

  /**
   * Fetch live cryptocurrency listings
   */
  async getListings(options: { start?: number; limit?: number; sort?: string; sortDir?: string } = {}): Promise<Token[]> {
    return this.fetchProxy<Token[]>('listings', options, 30000);
  }

  /**
   * Fetch token detail with quotes and metadata
   */
  async getTokenDetail(idOrSymbol: string): Promise<Token | null> {
    try {
      return await this.fetchProxy<Token>('detail', { id: idOrSymbol }, 30000);
    } catch (err: any) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  /**
   * Fetch raw metadata (logos, websites, descriptions)
   */
  async getMetadata(symbolsOrIds: string[]): Promise<Record<string, any>> {
    if (symbolsOrIds.length === 0) return {};
    return this.fetchProxy<Record<string, any>>('metadata', { symbols: symbolsOrIds.join(',') }, 86400000);
  }

  /**
   * Fetch specific quotes
   */
  async getQuotes(symbolsOrIds: string[]): Promise<Record<string, any>> {
    if (symbolsOrIds.length === 0) return {};
    return this.fetchProxy<Record<string, any>>('quotes', { symbols: symbolsOrIds.join(',') }, 30000);
  }
}

export const cmcClient = new CoinMarketCapClient();

