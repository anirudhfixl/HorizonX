/**
 * Phase 3.1 Independent Audit Remediation Regression Test Suite
 *
 * Verifies:
 * 1. CR-1: Production provider initialization (hybrid in browser, local in Node, explicit overrides)
 * 2. MD-1: No fabricated liquidity (null preserved in CMC overview, listings, detail, and HybridMarketProvider)
 * 3. MD-2: No Math.random() order book; explicit SIMULATED provenance & disclaimer
 * 4. MD-3: Per-record provenance in Staking & Project providers and resolveRecordMarketProvenance()
 * 5. LW-1..LW-5: DefiLlama utility provenance/failures, CMC stale isLive=false,
 *    no fabricated stakerCount/recipientCount, CryptoRank proxy failures, non-wildcard CORS.
 */

import assert from 'node:assert/strict';
import {
  DATA_CONFIG,
  getActiveProvider,
  initializeDataProvider,
  resolveDefaultProviderMode,
  setActiveProvider,
} from '../api/config/data-config';
import { hybridDataProvider } from '../api/providers/hybrid-provider';
import { localDataProvider } from '../api/providers/local-provider';
import { CoinMarketCapClient } from '../api/client/cmc-client';
import { DefiLlamaClient } from '../api/client/defillama-client';
import { CryptoRankClient } from '../api/client/cryptorank-client';
import { globalCache } from '../api/client/cache';
import { resolveRecordMarketProvenance } from '../lib/data-provenance';
import { handleMarketRequest } from '../../api/market-handler';
import { handleCryptoRankRequest } from '../../api/cryptorank-handler';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createMockRes(headersOut: Record<string, string> = {}) {
  let statusCode = 200;
  let body: any = {};
  return {
    res: {
      setHeader(k: string, v: string) {
        headersOut[k.toLowerCase()] = v;
      },
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(data: any) {
        body = data;
        return this;
      },
      end() {},
    },
    getStatus: () => statusCode,
    getBody: () => body,
    headers: headersOut,
  };
}

async function runTests() {
  console.log('\n======================================================');
  console.log('HORIZONX — PHASE 3.1 AUDIT REMEDIATION TESTS');
  console.log('======================================================\n');

  // 1. CR-1: Provider initialization & selection
  assert.strictEqual(resolveDefaultProviderMode({ isBrowser: true }), 'hybrid', 'Browser/production defaults to hybrid');
  assert.strictEqual(resolveDefaultProviderMode({ isBrowser: false }), 'local', 'Headless Node defaults to local');
  assert.strictEqual(
    resolveDefaultProviderMode({ isBrowser: true, envMode: 'local' }),
    'local',
    'Explicit env override honors local'
  );
  assert.strictEqual(
    resolveDefaultProviderMode({ isBrowser: false, envMode: 'hybrid' }),
    'hybrid',
    'Explicit env override honors hybrid'
  );

  initializeDataProvider('hybrid');
  assert.strictEqual(DATA_CONFIG.activeProvider, 'hybrid');
  assert.strictEqual(getActiveProvider().id, 'hybrid');

  // Local ecosystem preservation + external fallback on network failure
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Network offline');
  }) as typeof fetch;

  try {
    const fallbackTokens = await hybridDataProvider.tokens.list();
    assert.ok(fallbackTokens.items.length >= 8, 'Fallback preserves local HorizonX ecosystem tokens');
    assert.ok(
      fallbackTokens.items.every((t) => t.market.isLive === false),
      'Fallback local tokens remain SIMULATED (isLive: false)'
    );
  } finally {
    globalThis.fetch = origFetch;
    setActiveProvider('local');
  }
  console.log('✅ PASSED: 1. CR-1 production provider activation & graceful fallback');

  // 2. MD-1: No fabricated liquidity & LW-2 stale CMC metadata + LW-5 CORS
  const origCmcKey = process.env.COINMARKETCAP_API_KEY;
  process.env.COINMARKETCAP_API_KEY = 'test-cmc-key';

  let cmcFetchCount = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    cmcFetchCount += 1;
    if (url.includes('/v1/global-metrics/quotes/latest')) {
      return jsonResponse({
        data: {
          active_market_pairs: 12000,
          btc_dominance: 54.2,
          eth_dominance: 17.1,
          quote: {
            USD: {
              total_market_cap: 2_500_000_000_000,
              total_volume_24h: 85_000_000_000,
              last_updated: '2026-11-28T10:00:00.000Z',
            },
          },
        },
      });
    }
    if (url.includes('/v1/cryptocurrency/listings/latest')) {
      return jsonResponse({
        data: [
          {
            id: 1,
            name: 'Bitcoin',
            symbol: 'BTC',
            slug: 'bitcoin',
            cmc_rank: 1,
            circulating_supply: 19700000,
            quote: {
              USD: {
                price: 95000,
                percent_change_24h: 2.5,
                market_cap: 1870000000000,
                volume_24h: 40000000000,
                last_updated: '2026-11-28T10:00:00.000Z',
              },
            },
          },
        ],
      });
    }
    return jsonResponse({}, 404);
  }) as typeof fetch;

  try {
    const overviewMock = createMockRes();
    await handleMarketRequest(
      { method: 'GET', query: { action: 'overview' }, headers: { origin: 'https://evil.example.com' } },
      overviewMock.res
    );
    assert.strictEqual(overviewMock.getBody().data.totalLiquidity, null, 'CMC overview totalLiquidity must be null, not fabricated');
    assert.strictEqual(
      overviewMock.headers['access-control-allow-origin'],
      undefined,
      'Untrusted origin must not receive Access-Control-Allow-Origin'
    );

    const listingsMock = createMockRes();
    await handleMarketRequest(
      { method: 'GET', query: { action: 'listings', limit: '1' }, headers: { origin: 'http://localhost:5173' } },
      listingsMock.res
    );
    assert.strictEqual(
      listingsMock.headers['access-control-allow-origin'],
      'http://localhost:5173',
      'Localhost origin allowed with explicit reflection'
    );
    const btcListing = listingsMock.getBody().data[0];
    assert.strictEqual(btcListing.market.liquidity, null, 'CMC listing market.liquidity must be null, not volume24h * 0.45');
    assert.strictEqual(btcListing.market.isLive, true, 'Fresh CMC listing has isLive: true');

    // Second call hits server cache -> fromCache=true -> market.isLive must be false!
    const cachedListingsMock = createMockRes();
    await handleMarketRequest(
      { method: 'GET', query: { action: 'listings', limit: '1' } },
      cachedListingsMock.res
    );
    assert.strictEqual(cachedListingsMock.getBody().fromCache, true);
    assert.strictEqual(
      cachedListingsMock.getBody().data[0].market.isLive,
      false,
      'Cached CMC listing must NOT claim market.isLive: true'
    );

    // Client-side stale metadata propagation
    globalCache.clear();
    globalThis.fetch = (async () =>
      jsonResponse({
        success: true,
        source: 'CoinMarketCap',
        isStale: true,
        fromCache: true,
        data: [
          {
            id: 'bitcoin',
            name: 'Bitcoin',
            symbol: 'BTC',
            network: 'mainnet',
            status: 'active',
            market: { tokenId: 'bitcoin', price: 95000, liquidity: null, isLive: true },
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-11-28T10:00:00.000Z',
          },
        ],
      })) as typeof fetch;

    const cmc = new CoinMarketCapClient();
    const env = await cmc.getListingsWithProvenance({ limit: 1 });
    assert.strictEqual(env.provenance.status, 'CACHED');
    assert.strictEqual(env.provenance.isStale, true);
    assert.strictEqual(env.data[0].market.isLive, false, 'CmcClient forces market.isLive=false on stale/cached responses');
  } finally {
    globalThis.fetch = origFetch;
    if (origCmcKey !== undefined) process.env.COINMARKETCAP_API_KEY = origCmcKey;
    else delete process.env.COINMARKETCAP_API_KEY;
    globalCache.clear();
  }
  console.log('✅ PASSED: 2. MD-1 no fabricated liquidity, LW-2 stale metadata, LW-5 CORS policy');

  // 3. MD-2: Deterministic simulated order book with explicit disclosure
  const ob1 = await hybridDataProvider.exchange.getOrderBook('PMIN/USD');
  const ob2 = await hybridDataProvider.exchange.getOrderBook('PMIN/USD');
  assert.deepStrictEqual(ob1.bids, ob2.bids, 'Hybrid order book bids are deterministic (no Math.random)');
  assert.deepStrictEqual(ob1.asks, ob2.asks, 'Hybrid order book asks are deterministic (no Math.random)');
  assert.strictEqual(ob1.isSimulated, true, 'Order book explicitly flagged isSimulated: true');
  assert.strictEqual(ob1.provenance, 'SIMULATED', 'Order book provenance is SIMULATED');
  assert.ok(ob1.disclaimer && ob1.disclaimer.toLowerCase().includes('simulated'), 'Order book includes simulation disclaimer');

  const localOb = await localDataProvider.exchange.getOrderBook('PMIN/USD');
  assert.strictEqual(localOb.isSimulated, true);
  assert.strictEqual(localOb.provenance, 'SIMULATED');
  console.log('✅ PASSED: 3. MD-2 deterministic SIMULATED order book with disclosure');

  // 4. MD-3 & LW-1 & LW-3 & LW-4: Staking/Project provenance, DefiLlama/CryptoRank failures, no fabricated counts
  globalCache.clear();
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('yields.llama.fi/pools')) {
      return jsonResponse({
        data: [
          {
            pool: 'llama-pool-1',
            chain: 'Ethereum',
            project: 'lido',
            symbol: 'STETH',
            tvlUsd: 10000000,
            apy: 3.5,
          },
        ],
      });
    }
    if (url.includes('api.llama.fi/protocols')) {
      return jsonResponse([
        {
          id: '1',
          name: 'Lido',
          slug: 'lido',
          symbol: 'LDO',
          tvl: 10000000,
          category: 'Liquid Staking',
          chain: 'Ethereum',
        },
        {
          id: '2',
          name: 'TokenlessProto',
          slug: 'tokenless-proto',
          symbol: '-',
          tvl: 5000000,
          category: 'DeFi',
          chain: 'Arbitrum',
        },
      ]);
    }
    if (url.includes('airdrop-config.json')) {
      return jsonResponse({
        proto1: { name: 'Proto1', tokenSymbol: 'P1', isActive: true },
      });
    }
    if (url.includes('/api/cryptorank') || url.includes('/api/market?action=cryptorank')) {
      return jsonResponse({ success: false, configured: false, data: [] }, 502);
    }
    return jsonResponse({}, 404);
  }) as typeof fetch;

  try {
    const pools = await hybridDataProvider.staking.listPools();
    const extPool = pools.items.find((p) => p.isExternal);
    const ecoPool = pools.items.find((p) => p.isEcosystem);
    assert.ok(extPool, 'External DefiLlama pool returned');
    assert.strictEqual(extPool!.stakerCount, undefined, 'LW-3: External pool must not fabricate stakerCount');
    assert.strictEqual(
      resolveRecordMarketProvenance(extPool, 'DefiLlama Yields').status,
      'LIVE',
      'Fresh external pool provenance is LIVE'
    );
    assert.strictEqual(
      resolveRecordMarketProvenance(ecoPool, 'DefiLlama Yields').status,
      'SIMULATED',
      'Ecosystem pool provenance is SIMULATED (not collapsed into global LIVE)'
    );

    const projects = await hybridDataProvider.projects.list();
    const extProj = projects.items.find((p) => p.isExternal);
    const ecoProj = projects.items.find((p) => p.isEcosystem);
    assert.ok(extProj && ecoProj);
    assert.strictEqual(resolveRecordMarketProvenance(extProj, 'DefiLlama Protocols').status, 'LIVE');
    assert.strictEqual(resolveRecordMarketProvenance(ecoProj, 'DefiLlama Protocols').status, 'SIMULATED');

    const airdrops = await hybridDataProvider.airdrops.list();
    const extDrops = airdrops.items.filter((a) => a.isExternal);
    assert.ok(extDrops.length >= 2);
    assert.ok(
      extDrops.every((a) => a.recipientCount === undefined),
      'LW-3: External airdrops must not fabricate recipientCount'
    );

    // CryptoRank 502 -> UNAVAILABLE provenance
    const crClient = new CryptoRankClient();
    const crAirdrops = await crClient.getAirdropsWithProvenance({ limit: 5 });
    assert.strictEqual(crAirdrops.provenance.status, 'UNAVAILABLE', 'LW-4: CryptoRank proxy failure returns UNAVAILABLE');
    assert.ok(crAirdrops.provenance.errorMessage, 'CryptoRank failure preserves errorMessage');
  } finally {
    globalThis.fetch = origFetch;
    globalCache.clear();
  }

  // DefiLlama utility-method 503 failure -> UNAVAILABLE provenance (not cached)
  globalThis.fetch = (async () => jsonResponse({}, 503)) as typeof fetch;
  try {
    const llama = new DefiLlamaClient();
    const regFail = await llama.getAirdropRegistryWithProvenance();
    assert.strictEqual(regFail.provenance.status, 'UNAVAILABLE', 'LW-1: Airdrop registry 503 returns UNAVAILABLE');
    assert.deepStrictEqual(regFail.data, {});

    const tokFail = await llama.getTokenlessProtocolsWithProvenance(10);
    assert.strictEqual(tokFail.provenance.status, 'UNAVAILABLE', 'LW-1: Tokenless protocols 503 returns UNAVAILABLE');
    assert.deepStrictEqual(tokFail.data, []);
  } finally {
    globalThis.fetch = origFetch;
    globalCache.clear();
  }

  // CryptoRank handler CORS check
  const crCorsMock = createMockRes();
  await handleCryptoRankRequest(
    { method: 'GET', query: { action: 'status' }, headers: { origin: 'https://untrusted.example.com' } },
    crCorsMock.res
  );
  assert.strictEqual(
    crCorsMock.headers['access-control-allow-origin'],
    undefined,
    'LW-5: CryptoRank handler rejects wildcard/untrusted CORS'
  );

  console.log('✅ PASSED: 4. MD-3 & LW-1..LW-5 provenance, error propagation, and CORS checks');
  console.log('\n======================================================');
  console.log('🎉 ALL PHASE 3.1 AUDIT REMEDIATION TESTS PASSED!');
  console.log('======================================================\n');
}

runTests().catch((err) => {
  console.error('❌ PHASE 3.1 TEST SUITE FAILED:', err);
  process.exit(1);
});
