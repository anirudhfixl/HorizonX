/**
 * Data provenance for HorizonX (Token module + Market Data integrity).
 *
 * Token-module provenance (`DataProvenance`):
 * - catalog   Stored HorizonX catalog metadata.
 * - simulated Illustrative values produced by the application.
 * - session   Browser-session record (sessionStorage).
 * - onchain   Read directly from a blockchain and verified.
 *
 * Market-data provenance (`MarketDataStatus`):
 * - LIVE        Retrieved successfully from a genuine external provider in this request.
 * - CACHED      Previously retrieved genuine provider data, currently served from cache.
 * - SIMULATED   Deliberately generated demonstration data.
 * - UNAVAILABLE No valid data is currently available.
 */

export type DataProvenance = "catalog" | "simulated" | "session" | "onchain";

export type MarketDataStatus = "LIVE" | "CACHED" | "SIMULATED" | "UNAVAILABLE";

export interface MarketDataProvenance {
  status: MarketDataStatus;
  provider: string;
  retrievedAt: string | null;
  isStale: boolean;
  ttlMs?: number;
  errorMessage?: string;
}

export interface MarketProvenanceMeta {
  status: MarketDataStatus;
  label: string;
  description: string;
}

export const MARKET_PROVENANCE_META: Record<MarketDataStatus, MarketProvenanceMeta> = {
  LIVE: {
    status: "LIVE",
    label: "LIVE",
    description: "Retrieved directly from an external market-data provider.",
  },
  CACHED: {
    status: "CACHED",
    label: "CACHED",
    description: "Previously retrieved genuine provider data, currently served from cache.",
  },
  SIMULATED: {
    status: "SIMULATED",
    label: "SIMULATED",
    description: "Deliberately generated demonstration data. Not real market data.",
  },
  UNAVAILABLE: {
    status: "UNAVAILABLE",
    label: "UNAVAILABLE",
    description: "No valid market data is currently available from the provider.",
  },
};

export function createMarketProvenance(params: {
  status: MarketDataStatus;
  provider: string;
  retrievedAt?: number | string | null;
  isStale?: boolean;
  ttlMs?: number;
  errorMessage?: string;
}): MarketDataProvenance {
  let isoTimestamp: string | null = null;
  if (typeof params.retrievedAt === "number" && Number.isFinite(params.retrievedAt)) {
    isoTimestamp = new Date(params.retrievedAt).toISOString();
  } else if (typeof params.retrievedAt === "string" && params.retrievedAt.trim().length > 0) {
    isoTimestamp = params.retrievedAt;
  } else if (params.status === "LIVE" || params.status === "CACHED") {
    isoTimestamp = new Date().toISOString();
  }

  return {
    status: params.status,
    provider: params.provider,
    retrievedAt: isoTimestamp,
    isStale: Boolean(params.isStale ?? params.status === "CACHED"),
    ttlMs: params.ttlMs,
    errorMessage: params.errorMessage,
  };
}

/**
 * Resolves market provenance from cache/freshness metadata.
 * Cached data is NEVER labeled LIVE merely because its original source was external.
 */
export function resolveExternalMarketProvenance(options: {
  provider: string;
  isFromCache: boolean;
  isStale?: boolean;
  retrievedAt?: number | string | null;
  ttlMs?: number;
}): MarketDataProvenance {
  const isCachedOrStale = options.isFromCache || Boolean(options.isStale);
  return createMarketProvenance({
    status: isCachedOrStale ? "CACHED" : "LIVE",
    provider: options.provider,
    retrievedAt: options.retrievedAt,
    isStale: Boolean(options.isStale ?? options.isFromCache),
    ttlMs: options.ttlMs,
  });
}

/**
 * Resolves per-record market provenance for mixed catalog/external directory items
 * (e.g. Staking pools, Projects) without collapsing distinct sources into one global badge.
 */
export function resolveRecordMarketProvenance(
  record: {
    provenance?: MarketDataProvenance;
    isEcosystem?: boolean;
    isExternal?: boolean;
    origin?: string;
    source?: string;
  } | null | undefined,
  defaultExternalProvider = "External Provider"
): MarketDataProvenance {
  if (!record) {
    return createMarketProvenance({
      status: "UNAVAILABLE",
      provider: defaultExternalProvider,
    });
  }
  if (record.provenance) {
    return record.provenance;
  }
  const sourceLower = (record.source || "").toLowerCase();
  if (
    record.isEcosystem ||
    record.origin === "ecosystem" ||
    record.origin === "session" ||
    sourceLower.includes("simulated") ||
    sourceLower.includes("horizonx") ||
    !record.isExternal
  ) {
    return createMarketProvenance({
      status: "SIMULATED",
      provider: "HorizonX Ecosystem",
    });
  }
  return createMarketProvenance({
    status: "LIVE",
    provider: record.source || defaultExternalProvider,
  });
}

export interface ProvenanceMeta {
  /** Short label shown in the badge. */
  label: string;
  /** One-sentence explanation shown as a tooltip and read by assistive technology. */
  description: string;
}

export const PROVENANCE_META: Record<DataProvenance, ProvenanceMeta> = {
  catalog: {
    label: "Catalog",
    description:
      "Stored HorizonX catalog record. It has not been verified against a blockchain.",
  },
  simulated: {
    label: "Simulated",
    description:
      "Illustrative value generated by the application. It does not come from a blockchain or a live market feed.",
  },
  session: {
    label: "Session",
    description:
      "Created in this browser session. It is stored temporarily in your browser and is not on a blockchain.",
  },
  onchain: {
    label: "On-chain",
    description: "Read from the blockchain and verified.",
  },
};

export const PROVENANCE_ORDER: readonly DataProvenance[] = [
  "catalog",
  "simulated",
  "session",
  "onchain",
];

/** sessionStorage key holding tokens created through the Create Token simulation. */
export const SESSION_TOKENS_STORAGE_KEY = "prominers_session_tokens";

/**
 * Provenance of a token's market figures (price, volume, liquidity, market cap).
 *
 * When a market record explicitly carries `isLive: true` and an external source
 * (not HorizonX / Simulated) without being stale, it maps to `catalog`/`onchain`
 * in the legacy token badge or `LIVE`/`CACHED` in `MarketProvenanceBadge`.
 * Mock/local records always remain `simulated`.
 */
export function marketProvenance(market?: { isLive?: boolean; source?: string }): DataProvenance {
  if (market?.isLive === true && market.source && !/simulated|horizonx|mock/i.test(market.source)) {
    return "catalog";
  }
  return "simulated";
}

/**
 * Provenance of a token record as a whole.
 */
export function tokenRecordProvenance(
  token: { contractAddress?: string },
  sessionContractAddresses: Iterable<string> = []
): DataProvenance {
  const address = token.contractAddress?.toLowerCase();
  if (!address) return "catalog";
  for (const sessionAddress of sessionContractAddresses) {
    if (sessionAddress.toLowerCase() === address) return "session";
  }
  return "catalog";
}
