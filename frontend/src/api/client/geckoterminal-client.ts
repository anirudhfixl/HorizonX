/**
 * GeckoTerminal Client for HorizonX Launchpad
 * Queries GeckoTerminal public REST v2 endpoints for live on-chain newly created DEX pools.
 * Features request deduplication, bounded caching (2 min TTL), strict validation,
 * explicit error propagation (never returns hardcoded static fixtures),
 * and LIVE / CACHED provenance tracking.
 */

import {
  resolveExternalMarketProvenance,
  type MarketDataProvenance,
} from '../../lib/data-provenance';
import { MemoryCache, globalCache } from './cache';
import type { FetchLike } from './coingecko-client';
import { ApiError, createTimeoutSignal, normalizeError } from './request';

export interface GeckoTerminalPoolRaw {
  id: string;
  type: string;
  attributes: {
    name: string;
    address: string;
    base_token_price_usd?: string | null;
    quote_token_price_usd?: string | null;
    reserve_in_usd?: string | null;
    fdv_usd?: string | null;
    pool_created_at?: string;
    price_change_percentage?: {
      m5?: string;
      m15?: string;
      m30?: string;
      h1?: string;
      h6?: string;
      h24?: string;
    };
    transactions?: {
      m5?: { buys: number; sells: number; buyers: number; sellers: number };
      h1?: { buys: number; sells: number; buyers: number; sellers: number };
      h24?: { buys: number; sells: number; buyers: number; sellers: number };
    };
    volume_usd?: {
      m5?: string;
      h1?: string;
      h6?: string;
      h24?: string;
    };
  };
  relationships?: {
    base_token?: { data?: { id: string; type: string } };
    quote_token?: { data?: { id: string; type: string } };
    network?: { data?: { id: string; type: string } };
    dex?: { data?: { id: string; type: string } };
  };
}

interface GeckoTerminalIncludedItem {
  id: string;
  type: string;
  attributes?: {
    name?: string;
    identifier?: string;
    symbol?: string;
  };
}

export interface FormattedDEXPool {
  id: string;
  name: string;
  address: string;
  network: string;
  dex: string;
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  fdvUsd?: number | null;
  createdAt: string;
  priceChange24h?: number | null;
  txs24h?: number | null;
  terminalUrl: string;
  source: string;
  origin: 'external';
  isExternal: true;
  isEcosystem: false;
}

export interface GeckoTerminalResult<T> {
  data: T;
  provenance: MarketDataProvenance;
}

export interface GeckoTerminalClientOptions {
  baseUrl?: string;
  ttlMs?: number;
  timeoutMs?: number;
  cache?: MemoryCache;
  fetchFn?: FetchLike;
}

const NETWORK_ID_REGEX = /^[a-z0-9_-]{1,32}$/i;
const POOL_ADDRESS_REGEX = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,64}|[a-zA-Z0-9_-]{20,80})$/;

function toFiniteFloatOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseIncludedMap(included: unknown): Map<string, GeckoTerminalIncludedItem> {
  const map = new Map<string, GeckoTerminalIncludedItem>();
  if (!Array.isArray(included)) return map;
  for (const item of included) {
    if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
      const typed = item as GeckoTerminalIncludedItem;
      map.set(`${typed.type}:${typed.id}`, typed);
    }
  }
  return map;
}

function extractNetworkFromId(poolId: string, relNetworkId?: string): string {
  if (relNetworkId && relNetworkId.trim()) return relNetworkId.trim();
  const idx = poolId.indexOf('_');
  if (idx > 0) return poolId.slice(0, idx);
  return 'unknown';
}

function normalizePool(
  raw: unknown,
  includedMap: Map<string, GeckoTerminalIncludedItem>
): FormattedDEXPool | null {
  if (!raw || typeof raw !== 'object') return null;
  const pool = raw as GeckoTerminalPoolRaw;
  const attrs = pool.attributes;
  if (!pool.id || !attrs || typeof attrs.name !== 'string' || typeof attrs.address !== 'string') {
    return null;
  }

  const address = attrs.address.trim();
  if (!POOL_ADDRESS_REGEX.test(address)) {
    return null;
  }

  const relNetworkId = pool.relationships?.network?.data?.id;
  const networkId = extractNetworkFromId(pool.id, relNetworkId);
  const includedNetwork = includedMap.get(`network:${networkId}`);
  const network = includedNetwork?.attributes?.name || networkId;

  const dexId = pool.relationships?.dex?.data?.id || 'unknown-dex';
  const includedDex = includedMap.get(`dex:${dexId}`);
  const dex = includedDex?.attributes?.name || dexId;

  const h24Tx = attrs.transactions?.h24;
  const txs24h =
    h24Tx && typeof h24Tx.buys === 'number' && typeof h24Tx.sells === 'number'
      ? h24Tx.buys + h24Tx.sells
      : null;

  return {
    id: pool.id,
    name: attrs.name.trim(),
    address,
    network,
    dex,
    priceUsd: toFiniteFloatOrNull(attrs.base_token_price_usd),
    reserveUsd: toFiniteFloatOrNull(attrs.reserve_in_usd),
    volume24hUsd: toFiniteFloatOrNull(attrs.volume_usd?.h24),
    fdvUsd: toFiniteFloatOrNull(attrs.fdv_usd),
    createdAt: typeof attrs.pool_created_at === 'string' ? attrs.pool_created_at : new Date(0).toISOString(),
    priceChange24h: toFiniteFloatOrNull(attrs.price_change_percentage?.h24),
    txs24h,
    terminalUrl: `https://www.geckoterminal.com/${encodeURIComponent(networkId)}/pools/${encodeURIComponent(address)}`,
    source: 'GeckoTerminal DEX Stream',
    origin: 'external',
    isExternal: true,
    isEcosystem: false,
  };
}

export class GeckoTerminalClient {
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly timeoutMs: number;
  private readonly cache: MemoryCache;
  private readonly fetchFn: FetchLike;

  constructor(options: GeckoTerminalClientOptions = {}) {
    this.baseUrl = (options.baseUrl || 'https://api.geckoterminal.com/api/v2').replace(/\/+$/, '');
    this.ttlMs = options.ttlMs ?? 120_000; // 2 minutes
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.cache = options.cache ?? globalCache;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  }

  private async requestJson(path: string): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const { signal, cleanup } = createTimeoutSignal(this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json;version=20230302',
        },
        signal,
      });

      if (response.status === 429) {
        throw new ApiError('GeckoTerminal API rate limit exceeded (HTTP 429).', 429, 'GECKOTERMINAL_RATE_LIMIT');
      }
      if (!response.ok) {
        throw new ApiError(
          `GeckoTerminal API returned HTTP ${response.status}`,
          response.status,
          'GECKOTERMINAL_HTTP_ERROR'
        );
      }

      try {
        return await response.json();
      } catch {
        throw new ApiError('GeckoTerminal API returned malformed JSON.', 502, 'GECKOTERMINAL_INVALID_RESPONSE');
      }
    } catch (err) {
      throw normalizeError(err);
    } finally {
      cleanup();
    }
  }

  /**
   * Fetches newly created DEX pools from GeckoTerminal v2 API with LIVE / CACHED provenance.
   * Throws ApiError on unsupported network, invalid page, or API failure.
   */
  async getNewPoolsWithProvenance(
    page = 1,
    network?: string
  ): Promise<GeckoTerminalResult<FormattedDEXPool[]>> {
    const safePage = Math.floor(Number(page));
    if (!Number.isInteger(safePage) || safePage < 1 || safePage > 10) {
      throw new ApiError(`Invalid GeckoTerminal page '${page}'. Must be between 1 and 10.`, 400, 'INVALID_PAGE');
    }

    let path = `/networks/new_pools?include=base_token,quote_token,dex,network&page=${safePage}`;
    let cacheKey = `geckoterminal:new_pools:all:${safePage}`;

    if (network !== undefined && network.trim() !== '') {
      const cleanNet = network.trim().toLowerCase();
      if (!NETWORK_ID_REGEX.test(cleanNet)) {
        throw new ApiError(`Unsupported or invalid GeckoTerminal network '${network}'.`, 400, 'INVALID_NETWORK');
      }
      path = `/networks/${encodeURIComponent(cleanNet)}/new_pools?include=base_token,quote_token,dex,network&page=${safePage}`;
      cacheKey = `geckoterminal:new_pools:${cleanNet}:${safePage}`;
    }

    const result = await this.cache.dedupeWithMeta(
      cacheKey,
      async () => {
        const raw = await this.requestJson(path);
        if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { data?: unknown }).data)) {
          throw new ApiError(
            'GeckoTerminal response missing expected data array.',
            502,
            'GECKOTERMINAL_INVALID_RESPONSE'
          );
        }

        const typed = raw as { data: unknown[]; included?: unknown[] };
        const includedMap = parseIncludedMap(typed.included);

        return typed.data
          .map((item) => normalizePool(item, includedMap))
          .filter((pool): pool is FormattedDEXPool => pool !== null);
      },
      this.ttlMs
    );

    return {
      data: result.data,
      provenance: resolveExternalMarketProvenance({
        provider: 'GeckoTerminal',
        isFromCache: result.isFromCache,
        retrievedAt: result.cachedAt,
        ttlMs: this.ttlMs,
      }),
    };
  }

  async getNewPools(page = 1, network?: string): Promise<FormattedDEXPool[]> {
    const res = await this.getNewPoolsWithProvenance(page, network);
    return res.data;
  }
}

export const geckoTerminalClient = new GeckoTerminalClient();
