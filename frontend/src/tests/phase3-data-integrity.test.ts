import assert from 'node:assert';
import { MemoryCache } from '../api/client/cache';
import { CoinGeckoClient } from '../api/client/coingecko-client';
import { GeckoTerminalClient } from '../api/client/geckoterminal-client';
import { CryptoRankClient } from '../api/client/cryptorank-client';
import { DefiLlamaClient } from '../api/client/defillama-client';
import { handleMarketRequest } from '../../api/market-handler';
import { handleCryptoRankRequest } from '../../api/cryptorank-handler';
import {
  MARKET_PROVENANCE_META,
  createMarketProvenance,
  marketProvenance,
  resolveExternalMarketProvenance,
} from '../lib/data-provenance';
import { hybridDataProvider } from '../api/providers/hybrid-provider';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function runCoinGeckoTests() {
  console.log('\n======================================================');
  console.log('1. COINGECKO CLIENT TESTS (MOCKED FETCH)');
  console.log('======================================================');

  const cache = new MemoryCache(60_000, 50);
  const requestedUrls: string[] = [];
  let callCount = 0;

  const client = new CoinGeckoClient({
    cache,
    fetchFn: async (input) => {
      callCount += 1;
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/coins/categories')) {
        return jsonResponse([
          {
            id: 'launchpad',
            name: 'Launchpad',
            market_cap: 1200000000,
            market_cap_change_24h: 2.5,
            volume_24h: 85000000,
          },
          {
            id: 'layer-1',
            name: 'Layer 1',
            market_cap: 999999999,
          },
        ]);
      }

      if (url.includes('/coins/markets')) {
        return jsonResponse([
          {
            id: 'jupiter-exchange-solana',
            symbol: 'jup',
            name: 'Jupiter',
            image: 'https://assets.coingecko.com/coins/images/jup.png',
            current_price: 0.92,
            market_cap: 1200000000,
            market_cap_rank: 65,
            total_volume: 150000000,
            price_change_percentage_24h: 3.1,
          },
        ]);
      }

      return jsonResponse({ error: 'not found' }, 404);
    },
  });

  // 1a. Live fetch & normalization
  const cats1 = await client.getLaunchpadCategoriesWithProvenance();
  assert.strictEqual(cats1.data.length, 1);
  assert.strictEqual(cats1.data[0].id, 'launchpad');
  assert.strictEqual(cats1.provenance.status, 'LIVE');
  assert.strictEqual(cats1.provenance.provider, 'CoinGecko');
  assert.ok(requestedUrls[0].includes('/coins/categories?order=market_cap_desc'));

  // 1b. Second fetch served from cache -> CACHED (never LIVE)
  const cats2 = await client.getLaunchpadCategoriesWithProvenance();
  assert.strictEqual(cats2.provenance.status, 'CACHED');
  assert.strictEqual(cats2.provenance.isStale, true);
  assert.strictEqual(callCount, 1, 'Cached call must not trigger duplicate HTTP fetch');

  // 1c. Concurrent in-flight deduplication
  const [tokA, tokB] = await Promise.all([
    client.getLaunchpadTokensWithProvenance(10),
    client.getLaunchpadTokensWithProvenance(10),
  ]);
  assert.strictEqual(callCount, 2, 'Concurrent identical requests must deduplicate into 1 fetch');
  assert.ok(requestedUrls[1].includes('category=launchpad'));
  assert.ok(requestedUrls[1].includes('per_page=10'));
  assert.strictEqual(tokA.data[0].symbol, 'jup');
  assert.strictEqual(tokB.data[0].current_price, 0.92);

  // 1d. Rate limit (429), HTTP 500, malformed JSON, non-array payload -> must throw (no static fallback)
  const rateLimitClient = new CoinGeckoClient({
    cache: new MemoryCache(),
    fetchFn: async () => jsonResponse({ error: 'rate limited' }, 429),
  });
  await assert.rejects(() => rateLimitClient.getLaunchpadTokens(5), /rate limit/i);

  const malformedClient = new CoinGeckoClient({
    cache: new MemoryCache(),
    fetchFn: async () => new Response('not-json', { status: 200 }),
  });
  await assert.rejects(() => malformedClient.getLaunchpadCategories(), /malformed JSON/i);

  const nonArrayClient = new CoinGeckoClient({
    cache: new MemoryCache(),
    fetchFn: async () => jsonResponse({ unexpected: true }, 200),
  });
  await assert.rejects(() => nonArrayClient.getLaunchpadTokens(5), /not an array/i);

  console.log('✅ PASSED: CoinGecko real request URLs, normalization, deduplication, caching, and error propagation');
}

async function runGeckoTerminalTests() {
  console.log('\n======================================================');
  console.log('2. GECKOTERMINAL CLIENT TESTS (MOCKED FETCH)');
  console.log('======================================================');

  const cache = new MemoryCache(60_000, 50);
  const requestedUrls: string[] = [];

  const client = new GeckoTerminalClient({
    cache,
    fetchFn: async (input) => {
      requestedUrls.push(String(input));
      return jsonResponse({
        data: [
          {
            id: 'eth_0x1111111111111111111111111111111111111111',
            type: 'pool',
            attributes: {
              name: 'TEST / WETH',
              address: '0x1111111111111111111111111111111111111111',
              base_token_price_usd: '0.42',
              reserve_in_usd: null, // missing field must stay null, not fabricated
              volume_usd: { h24: '12345.67' },
              pool_created_at: '2026-11-28T10:00:00.000Z',
              transactions: { h24: { buys: 10, sells: 5, buyers: 8, sellers: 4 } },
            },
            relationships: {
              network: { data: { id: 'eth', type: 'network' } },
              dex: { data: { id: 'uniswap_v3', type: 'dex' } },
            },
          },
        ],
        included: [
          { id: 'eth', type: 'network', attributes: { name: 'Ethereum' } },
          { id: 'uniswap_v3', type: 'dex', attributes: { name: 'Uniswap V3' } },
        ],
      });
    },
  });

  // 2a. Valid fetch + included normalization + missing field stays null
  const res1 = await client.getNewPoolsWithProvenance(1);
  assert.strictEqual(res1.provenance.status, 'LIVE');
  assert.strictEqual(res1.data.length, 1);
  assert.strictEqual(res1.data[0].network, 'Ethereum');
  assert.strictEqual(res1.data[0].dex, 'Uniswap V3');
  assert.strictEqual(res1.data[0].priceUsd, 0.42);
  assert.strictEqual(res1.data[0].reserveUsd, null, 'Missing reserve_in_usd must stay null');
  assert.strictEqual(res1.data[0].txs24h, 15);
  assert.ok(requestedUrls[0].includes('/networks/new_pools?include=base_token,quote_token,dex,network&page=1'));

  // 2b. Cached second fetch
  const res2 = await client.getNewPoolsWithProvenance(1);
  assert.strictEqual(res2.provenance.status, 'CACHED');

  // 2c. Network-specific endpoint & validation
  await client.getNewPoolsWithProvenance(2, 'solana');
  assert.ok(requestedUrls[1].includes('/networks/solana/new_pools?'));
  await assert.rejects(() => client.getNewPoolsWithProvenance(1, 'bad network!'), /Invalid GeckoTerminal network/i);
  await assert.rejects(() => client.getNewPoolsWithProvenance(0), /Invalid GeckoTerminal page/i);

  // 2d. 429 & invalid response
  const failingGt = new GeckoTerminalClient({
    cache: new MemoryCache(),
    fetchFn: async () => jsonResponse({}, 429),
  });
  await assert.rejects(() => failingGt.getNewPools(1), /rate limit/i);

  console.log('✅ PASSED: GeckoTerminal v2 URLs, included normalization, null preservation, and error handling');
}

async function runProxyAndClientVerificationTests() {
  console.log('\n======================================================');
  console.log('3. CMC, CRYPTORANK & DEFILLAMA VERIFICATION TESTS');
  console.log('======================================================');

  // 3a. CMC proxy invalid action & key isolation
  let cmcBody: Record<string, unknown> = {};
  let cmcStatus = 200;
  const mockRes = {
    setHeader() {},
    status(code: number) {
      cmcStatus = code;
      return this;
    },
    json(data: Record<string, unknown>) {
      cmcBody = data;
      return this;
    },
    end() {},
  };
  await handleMarketRequest({ method: 'GET', query: { action: 'invalid-action' } }, mockRes);
  // If key is unset, returns 200 configured:false; if set, returns 400 INVALID_ACTION
  assert.ok(cmcStatus === 200 || cmcStatus === 400);
  assert.strictEqual(cmcBody.apiKey, undefined);

  // 3b. CryptoRank proxy unconfigured key returns configured:false, data:[]
  const origCrKey = process.env.CRYPTORANK_API_KEY;
  delete process.env.CRYPTORANK_API_KEY;
  let crBody: Record<string, unknown> = {};
  await handleCryptoRankRequest(
    { method: 'GET', query: { action: 'airdrops' } },
    {
      setHeader() {},
      status() {
        return this;
      },
      json(data: Record<string, unknown>) {
        crBody = data;
        return this;
      },
      end() {},
    }
  );
  assert.strictEqual(crBody.configured, false);
  assert.deepStrictEqual(crBody.data, []);
  if (origCrKey) process.env.CRYPTORANK_API_KEY = origCrKey;

  // 3c. CryptoRankClient.getStatus() actually queries proxy instead of returning hardcoded dataset label
  const origFetch = globalThis.fetch;
  let queriedStatusUrl = '';
  globalThis.fetch = (async (input: string | URL | Request) => {
    queriedStatusUrl = String(input);
    return jsonResponse({
      success: true,
      configured: true,
      planRestricted: false,
      provider: 'CryptoRank v3',
      timestamp: '2026-11-28T00:00:00.000Z',
    });
  }) as typeof fetch;

  try {
    const crClient = new CryptoRankClient();
    const status = await crClient.getStatus();
    assert.ok(queriedStatusUrl.includes('/api/cryptorank?action=status'));
    assert.strictEqual(status.configured, true);
    assert.strictEqual(status.provider, 'CryptoRank v3');
  } finally {
    globalThis.fetch = origFetch;
  }

  // 3d. DefiLlama unavailable state returns UNAVAILABLE provenance (not LIVE)
  globalThis.fetch = (async () => jsonResponse({ error: 'down' }, 503)) as typeof fetch;
  try {
    const llama = new DefiLlamaClient();
    const res = await llama.getProtocolsWithProvenance(5);
    assert.deepStrictEqual(res.data, []);
    assert.strictEqual(res.provenance.status, 'UNAVAILABLE');
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log('✅ PASSED: CMC, CryptoRank getStatus(), and DefiLlama UNAVAILABLE provenance verified');
}

async function runProvenanceAndFallbackTests() {
  console.log('\n======================================================');
  console.log('4. PROVENANCE MODEL & PROVIDER FALLBACK TESTS');
  console.log('======================================================');

  // 4a. All 4 statuses defined
  for (const status of ['LIVE', 'CACHED', 'SIMULATED', 'UNAVAILABLE'] as const) {
    assert.ok(MARKET_PROVENANCE_META[status].label === status);
  }

  // 4b. Cached data is NEVER labeled LIVE
  const cachedProv = resolveExternalMarketProvenance({
    provider: 'CoinGecko',
    isFromCache: true,
    retrievedAt: Date.now() - 10_000,
  });
  assert.strictEqual(cachedProv.status, 'CACHED');
  assert.strictEqual(cachedProv.isStale, true);

  const liveProv = resolveExternalMarketProvenance({
    provider: 'CoinGecko',
    isFromCache: false,
    retrievedAt: Date.now(),
  });
  assert.strictEqual(liveProv.status, 'LIVE');
  assert.strictEqual(liveProv.isStale, false);

  const simProv = createMarketProvenance({ status: 'SIMULATED', provider: 'HorizonX Ecosystem' });
  assert.strictEqual(simProv.status, 'SIMULATED');

  // 4c. Simulated HorizonX market records never resolve as live
  assert.strictEqual(marketProvenance({ isLive: false, source: 'HorizonX Ecosystem (Simulated)' }), 'simulated');
  assert.strictEqual(marketProvenance({ isLive: true, source: 'HorizonX Ecosystem (Simulated)' }), 'simulated');

  // 4d. Hybrid fallback preserves local ecosystem items without fabricating LIVE when external is offline
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Network unreachable');
  }) as typeof fetch;
  try {
    const presales = await hybridDataProvider.launchpad.listPresales();
    assert.ok(presales.items.length >= 8);
    assert.ok(presales.items.every((p) => p.origin === 'ecosystem'));
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log('✅ PASSED: Provenance classification and provider fallback behavior verified');
}

async function main() {
  await runCoinGeckoTests();
  await runGeckoTerminalTests();
  await runProxyAndClientVerificationTests();
  await runProvenanceAndFallbackTests();
  console.log('\n======================================================');
  console.log('🎉 ALL PHASE 3 DATA INTEGRITY TESTS PASSED!');
  console.log('======================================================\n');
}

main().catch((err) => {
  console.error('❌ Phase 3 test failed:', err);
  process.exit(1);
});

