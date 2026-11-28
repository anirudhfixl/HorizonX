/**
 * DefiLlama Client for HorizonX.
 * Queries public DefiLlama REST endpoints for DeFi protocol statistics,
 * Total Value Locked (TVL), and live staking / yield pool APYs.
 * Includes in-memory caching, deduplication, and resilient fallback handling.
 */

import {
  createMarketProvenance,
  resolveExternalMarketProvenance,
  type MarketDataProvenance,
} from '../../lib/data-provenance';
import { globalCache } from './cache';
import { ApiError, createTimeoutSignal } from './request';

export interface DefiLlamaProtocolRaw {
  id: string;
  name: string;
  address?: string | null;
  symbol: string;
  url?: string;
  description?: string;
  chain?: string;
  logo?: string;
  audits?: string;
  gecko_id?: string | null;
  cmcId?: string | null;
  category?: string;
  chains?: string[];
  module?: string;
  twitter?: string | null;
  audit_links?: string[];
  tvl: number;
  mcap?: number | null;
  change_1d?: number | null;
  change_7d?: number | null;
  listedAt?: number;
  raises?: Array<{
    date: number;
    round?: string | null;
    amount: number;
    leadInvestors?: string[];
  }>;
}

export interface DefiLlamaYieldPoolRaw {
  chain: string;
  project: string;
  symbol: string;
  tvlUsd: number;
  apyBase?: number | null;
  apyReward?: number | null;
  apy: number;
  rewardTokens?: string[] | null;
  pool: string;
  apyPct1D?: number | null;
  apyPct7D?: number | null;
  apyPct30D?: number | null;
  stablecoin?: boolean;
  ilRisk?: string;
  exposure?: 'single' | 'multi';
  poolMeta?: string | null;
  underlyingTokens?: string[];
}

export interface DefiLlamaAirdropEntry {
  name: string;
  description: string;
  twitter?: string;
  discord?: string;
  page?: string;
  haveAirdropData?: boolean;
  tokenSymbol?: string;
  isActive?: boolean;
  endTime?: number;
}

export class DefiLlamaClient {
  private protocolsUrl = 'https://api.llama.fi/protocols';
  private protocolDetailBase = 'https://api.llama.fi/protocol';
  private yieldsUrl = 'https://yields.llama.fi/pools';
  private airdropRegistryUrl = 'https://raw.githubusercontent.com/DefiLlama/airdrop-checker/master/airdrop-config.json';
  private timeoutMs = 15000;

  private async fetchJsonWithTimeout(url: string): Promise<Response> {
    const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);
    try {
      return await fetch(url, {
        headers: { Accept: 'application/json' },
        signal,
      });
    } finally {
      cleanup();
    }
  }

  /**
   * Fetches top protocols ordered by TVL descending with explicit provenance.
   */
  async getProtocolsWithProvenance(limit = 100): Promise<{
    data: DefiLlamaProtocolRaw[];
    provenance: MarketDataProvenance;
  }> {
    const cacheKey = `defillama:protocols:limit:${limit}`;
    try {
      const res = await globalCache.dedupeWithMeta(
        cacheKey,
        async () => {
          const response = await this.fetchJsonWithTimeout(this.protocolsUrl);
          if (!response.ok) {
            throw new ApiError(`DefiLlama returned HTTP ${response.status}`, response.status, 'DEFILLAMA_HTTP_ERROR');
          }
          const list: DefiLlamaProtocolRaw[] = await response.json();
          if (!Array.isArray(list)) {
            throw new ApiError('DefiLlama protocols response is not an array', 502, 'DEFILLAMA_INVALID_RESPONSE');
          }

          return list
            .filter((p) => p.category !== 'CEX' && (p.tvl ?? 0) > 0)
            .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
            .slice(0, limit);
        },
        300000
      );

      return {
        data: res.data,
        provenance: resolveExternalMarketProvenance({
          provider: 'DefiLlama',
          isFromCache: res.isFromCache,
          retrievedAt: res.cachedAt,
          ttlMs: 300000,
        }),
      };
    } catch (err) {
      const msg = (err as Error).message;
      console.warn('[DefiLlamaClient] Could not fetch protocols:', msg);
      return {
        data: [],
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'DefiLlama',
          errorMessage: msg,
        }),
      };
    }
  }

  async getProtocols(limit = 100): Promise<DefiLlamaProtocolRaw[]> {
    const res = await this.getProtocolsWithProvenance(limit);
    return res.data;
  }

  /**
   * Fetches single protocol details including historical TVL and fundraising raises.
   */
  async getProtocolDetail(slugOrId: string): Promise<DefiLlamaProtocolRaw | null> {
    const clean = slugOrId.toLowerCase().replace(/^llama-/, '');
    const cacheKey = `defillama:protocol:${clean}`;
    return globalCache.dedupe(
      cacheKey,
      async () => {
        try {
          const res = await this.fetchJsonWithTimeout(`${this.protocolDetailBase}/${encodeURIComponent(clean)}`);
          if (res.status === 404) return null;
          if (!res.ok) {
            throw new ApiError(`DefiLlama returned HTTP ${res.status}`, res.status, 'DEFILLAMA_HTTP_ERROR');
          }
          const data: DefiLlamaProtocolRaw = await res.json();
          return data;
        } catch (err) {
          console.warn(`[DefiLlamaClient] Could not fetch protocol detail for ${clean}:`, (err as Error).message);
          return null;
        }
      },
      300000
    );
  }

  /**
   * Fetches real yield pools ordered by TVL descending with explicit provenance.
   */
  async getYieldPoolsWithProvenance(limit = 100): Promise<{
    data: DefiLlamaYieldPoolRaw[];
    provenance: MarketDataProvenance;
  }> {
    const cacheKey = `defillama:yields:limit:${limit}`;
    try {
      const res = await globalCache.dedupeWithMeta(
        cacheKey,
        async () => {
          const response = await this.fetchJsonWithTimeout(this.yieldsUrl);
          if (!response.ok) {
            throw new ApiError(`DefiLlama returned HTTP ${response.status}`, response.status, 'DEFILLAMA_HTTP_ERROR');
          }
          const payload = await response.json();
          const list: DefiLlamaYieldPoolRaw[] = payload.data || [];
          if (!Array.isArray(list)) {
            throw new ApiError('DefiLlama yields response is not an array', 502, 'DEFILLAMA_INVALID_RESPONSE');
          }

          return list
            .filter((p) => (p.tvlUsd ?? 0) >= 1000000 && (p.apy ?? 0) > 0 && (p.apy ?? 0) < 500)
            .sort((a, b) => (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0))
            .slice(0, limit);
        },
        300000
      );

      return {
        data: res.data,
        provenance: resolveExternalMarketProvenance({
          provider: 'DefiLlama Yields',
          isFromCache: res.isFromCache,
          retrievedAt: res.cachedAt,
          ttlMs: 300000,
        }),
      };
    } catch (err) {
      const msg = (err as Error).message;
      console.warn('[DefiLlamaClient] Could not fetch yields:', msg);
      return {
        data: [],
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'DefiLlama Yields',
          errorMessage: msg,
        }),
      };
    }
  }

  async getYieldPools(limit = 100): Promise<DefiLlamaYieldPoolRaw[]> {
    const res = await this.getYieldPoolsWithProvenance(limit);
    return res.data;
  }

  /**
   * Finds a specific yield pool by its UUID.
   */
  async getYieldPoolById(poolId: string): Promise<DefiLlamaYieldPoolRaw | null> {
    const pools = await this.getYieldPools(500);
    const found = pools.find((p) => p.pool.toLowerCase() === poolId.toLowerCase());
    return found || null;
  }

  /**
   * Fetches the official DefiLlama airdrop registry of tracked snapshot airdrops with explicit provenance.
   */
  async getAirdropRegistryWithProvenance(): Promise<{
    data: Record<string, DefiLlamaAirdropEntry>;
    provenance: MarketDataProvenance;
  }> {
    const cacheKey = 'defillama:airdrop-registry';
    try {
      const res = await globalCache.dedupeWithMeta(
        cacheKey,
        async () => {
          const response = await this.fetchJsonWithTimeout(this.airdropRegistryUrl);
          if (!response.ok) {
            throw new ApiError(
              `DefiLlama airdrop registry HTTP ${response.status}`,
              response.status,
              'DEFILLAMA_AIRDROP_ERROR'
            );
          }
          const data: Record<string, DefiLlamaAirdropEntry> = await response.json();
          if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new ApiError(
              'DefiLlama airdrop registry response is invalid',
              502,
              'DEFILLAMA_INVALID_RESPONSE'
            );
          }
          return data;
        },
        300000 // 5 minutes TTL
      );

      return {
        data: res.data,
        provenance: resolveExternalMarketProvenance({
          provider: 'DefiLlama Airdrop Registry',
          isFromCache: res.isFromCache,
          retrievedAt: res.cachedAt,
          ttlMs: 300000,
        }),
      };
    } catch (err) {
      const msg = (err as Error).message;
      console.warn('[DefiLlamaClient] Could not fetch airdrop registry:', msg);
      return {
        data: {},
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'DefiLlama Airdrop Registry',
          errorMessage: msg,
        }),
      };
    }
  }

  async getAirdropRegistry(): Promise<Record<string, DefiLlamaAirdropEntry>> {
    const res = await this.getAirdropRegistryWithProvenance();
    return res.data;
  }

  /**
   * Fetches tokenless protocols from DefiLlama that are candidates for retroactive airdrops with explicit provenance.
   */
  async getTokenlessProtocolsWithProvenance(limit = 60): Promise<{
    data: DefiLlamaProtocolRaw[];
    provenance: MarketDataProvenance;
  }> {
    const cacheKey = `defillama:tokenless:limit:${limit}`;
    try {
      const res = await globalCache.dedupeWithMeta(
        cacheKey,
        async () => {
          const response = await this.fetchJsonWithTimeout(this.protocolsUrl);
          if (!response.ok) {
            throw new ApiError(`DefiLlama returned HTTP ${response.status}`, response.status, 'DEFILLAMA_HTTP_ERROR');
          }
          const list: DefiLlamaProtocolRaw[] = await response.json();
          if (!Array.isArray(list)) {
            throw new ApiError('DefiLlama tokenless protocols response is not an array', 502, 'DEFILLAMA_INVALID_RESPONSE');
          }

          // Exclude CEXs and zero-TVL entries; filter for tokenless protocols (no symbol or symbol is '-')
          return list
            .filter((p) => {
              if (p.category === 'CEX') return false;
              if ((p.tvl ?? 0) <= 0) return false;
              const hasNoSymbol = !p.symbol || p.symbol === '-' || p.symbol.trim() === '';
              return hasNoSymbol;
            })
            .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
            .slice(0, limit);
        },
        300000 // 5 minutes TTL
      );

      return {
        data: res.data,
        provenance: resolveExternalMarketProvenance({
          provider: 'DefiLlama Tokenless Protocols',
          isFromCache: res.isFromCache,
          retrievedAt: res.cachedAt,
          ttlMs: 300000,
        }),
      };
    } catch (err) {
      const msg = (err as Error).message;
      console.warn('[DefiLlamaClient] Could not fetch tokenless protocols:', msg);
      return {
        data: [],
        provenance: createMarketProvenance({
          status: 'UNAVAILABLE',
          provider: 'DefiLlama Tokenless Protocols',
          errorMessage: msg,
        }),
      };
    }
  }

  async getTokenlessProtocols(limit = 60): Promise<DefiLlamaProtocolRaw[]> {
    const res = await this.getTokenlessProtocolsWithProvenance(limit);
    return res.data;
  }
}

export const defillamaClient = new DefiLlamaClient();

