import assert from 'node:assert';
import { Transaction } from '@solana/web3.js';
import {
  sendEvmTransfer,
  verifyInjectedEvmChain,
  type Eip1193Provider,
  type EvmPublicClientLike,
} from '../web3/services/transfers/evm-transfer';
import {
  TON_LOCAL_STORAGE_KEY,
  TonSessionCoordinator,
  type GramWalletBridge,
  type StorageLike,
} from '../web3/providers/ton/ton-session';
import {
  sendSolanaTransfer,
  type SolanaConnectionLike,
  type SolanaPhantomProvider,
} from '../web3/services/transfers/solana-transfer';
import { parseTonAmountToNano } from '../web3/services/transfers/ton-transfer';
import { parseTronAmountToSun } from '../web3/services/transfers/tron-transfer';
import {
  TRON_LOCAL_STORAGE_KEY,
  verifyTronSession,
} from '../web3/providers/tron/tron-session';
import {
  recordSubmittedSolanaTransaction,
  fetchSolanaTransactionHistory,
} from '../web3/services/transactions/solana-history';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

async function runEvmLiveChainTests() {
  console.log('\n======================================================');
  console.log('A. EVM LIVE eth_chainId VERIFICATION TESTS');
  console.log('======================================================');

  const sender = '0x71C9561E873f324A3B4323E56d3935a8286C4e39';
  const recipient = '0x2222222222222222222222222222222222222222';
  const usdcAddress = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
  const mockTxHash = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';

  const mockClient: EvmPublicClientLike = {
    readContract: async () => 6,
  };

  // A1. Correct chain (0xaa36a7 == 11155111) succeeds
  const validEth: Eip1193Provider = {
    request: async ({ method }) => {
      if (method === 'eth_chainId') return '0xaa36a7';
      return mockTxHash;
    },
  };
  assert.strictEqual(await verifyInjectedEvmChain(validEth, 11155111), 11155111);
  const res = await sendEvmTransfer(
    { recipient, amount: '5.0', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
    sender,
    11155111,
    { publicClient: mockClient, ethereum: validEth }
  );
  assert.strictEqual(res.hash, mockTxHash);
  console.log('✅ PASSED: Correct live eth_chainId (0xaa36a7 / Sepolia) verified');

  // A2. Chain mismatch (wallet on Mainnet 0x1 while React state says 11155111)
  let sendCalled = false;
  const mainnetEth: Eip1193Provider = {
    request: async ({ method }) => {
      if (method === 'eth_chainId') return '0x1';
      sendCalled = true;
      return mockTxHash;
    },
  };
  await assert.rejects(
    () =>
      sendEvmTransfer(
        { recipient, amount: '5.0', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
        sender,
        11155111,
        { publicClient: mockClient, ethereum: mainnetEth }
      ),
    /Mainnet connection detected|mismatch/i
  );
  assert.strictEqual(sendCalled, false, 'eth_sendTransaction must not be called on mismatched chain');
  console.log('✅ PASSED: Live eth_chainId mismatch (0x1) rejected before submission');

  // A3. Provider error on eth_chainId
  const errorEth: Eip1193Provider = {
    request: async ({ method }) => {
      if (method === 'eth_chainId') throw new Error('Provider disconnected');
      return mockTxHash;
    },
  };
  await assert.rejects(() => verifyInjectedEvmChain(errorEth, 11155111), /Failed to verify active chain/i);
  console.log('✅ PASSED: Provider error on eth_chainId handled explicitly');

  // A4. Chain change BETWEEN decimals() retrieval and eth_sendTransaction
  let chainCallCount = 0;
  let toctouSendCalled = false;
  const switchingEth: Eip1193Provider = {
    request: async ({ method }) => {
      if (method === 'eth_chainId') {
        chainCallCount += 1;
        // 1st call (before decimals): Sepolia; 2nd call (before eth_sendTransaction): Polygon (137)
        return chainCallCount === 1 ? '0xaa36a7' : '0x89';
      }
      toctouSendCalled = true;
      return mockTxHash;
    },
  };
  await assert.rejects(
    () =>
      sendEvmTransfer(
        { recipient, amount: '5.0', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
        sender,
        11155111,
        { publicClient: mockClient, ethereum: switchingEth }
      ),
    /Network mismatch|chain mismatch|expected Sepolia/i
  );
  assert.strictEqual(toctouSendCalled, false, 'Must abort before eth_sendTransaction when chain switches mid-flow');
  console.log('✅ PASSED: Chain switch between decimals() and eth_sendTransaction caught and aborted');
}

async function runTonRaceTests() {
  console.log('\n======================================================');
  console.log('B. TON ASYNC RESTORATION RACE CONDITION TESTS');
  console.log('======================================================');

  const validTonAddr = '0QC7q-154_mD9Hn73_K_839h3892_example_jetton_testn';
  const newerTonAddr = 'kQC7q-154_mD9Hn73_K_839h3892_example_jetton_testn';

  function makeDeferredBridge(): {
    bridge: GramWalletBridge;
    resolveRestore: (val: unknown) => void;
  } {
    let resolveRestore!: (val: unknown) => void;
    const bridge: GramWalletBridge = {
      restoreConnection: () =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        }),
    };
    return { bridge, resolveRestore: (v) => resolveRestore(v) };
  }

  // B1. Connect while restoration is pending -> restoration result discarded
  {
    const coordinator = new TonSessionCoordinator();
    const storage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
    const { bridge, resolveRestore } = makeDeferredBridge();

    let appliedAddr: string | null = null;
    const restorePromise = coordinator.restore(
      bridge,
      (res) => {
        if (res.status === 'connected') appliedAddr = res.address;
      },
      storage
    );

    // User manually connects with newerTonAddr while restore is still pending
    const connectGen = coordinator.nextGeneration();
    assert.strictEqual(coordinator.isCurrent(connectGen), true);
    appliedAddr = newerTonAddr;

    resolveRestore({
      event: 'connect',
      payload: { items: [{ name: 'ton_addr', address: validTonAddr, network: -3 }] },
    });
    const applied = await restorePromise;
    assert.strictEqual(applied, false, 'Stale restoration must not apply after newer connect');
    assert.strictEqual(appliedAddr, newerTonAddr);
    console.log('✅ PASSED: Connect while restoration pending discards stale restoration');
  }

  // B2. Disconnect while restoration is pending -> restoration result discarded
  {
    const coordinator = new TonSessionCoordinator();
    const storage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
    const { bridge, resolveRestore } = makeDeferredBridge();

    let stateAddr: string | null = null;
    const restorePromise = coordinator.restore(
      bridge,
      (res) => {
        if (res.status === 'connected') stateAddr = res.address;
      },
      storage
    );

    // User clicks disconnect while restore is pending
    coordinator.nextGeneration();
    stateAddr = null;

    resolveRestore({
      event: 'connect',
      payload: { items: [{ name: 'ton_addr', address: validTonAddr, network: -3 }] },
    });
    const applied = await restorePromise;
    assert.strictEqual(applied, false, 'Stale restoration must not overwrite manual disconnect');
    assert.strictEqual(stateAddr, null);
    console.log('✅ PASSED: Disconnect while restoration pending prevents zombie connected state');
  }

  // B3. Unmount / dispose during restoration
  {
    const coordinator = new TonSessionCoordinator();
    const storage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
    const { bridge, resolveRestore } = makeDeferredBridge();

    let called = false;
    const restorePromise = coordinator.restore(
      bridge,
      () => {
        called = true;
      },
      storage
    );

    coordinator.dispose();
    resolveRestore({
      event: 'connect',
      payload: { items: [{ name: 'ton_addr', address: validTonAddr, network: -3 }] },
    });
    const applied = await restorePromise;
    assert.strictEqual(applied, false);
    assert.strictEqual(called, false);
    console.log('✅ PASSED: Unmount/dispose during restoration prevents state update');
  }

  // B4. Repeated connect/disconnect generation invalidation
  {
    const coordinator = new TonSessionCoordinator();
    const g1 = coordinator.nextGeneration();
    const g2 = coordinator.nextGeneration();
    const g3 = coordinator.nextGeneration();
    assert.strictEqual(coordinator.isCurrent(g1), false);
    assert.strictEqual(coordinator.isCurrent(g2), false);
    assert.strictEqual(coordinator.isCurrent(g3), true);
    console.log('✅ PASSED: Repeated connect/disconnect events invalidate older generations');
  }
}

async function runSolanaHardeningTests() {
  console.log('\n======================================================');
  console.log('C. SOLANA WALLET IDENTITY & CONFIRMATION TIMEOUT TESTS');
  console.log('======================================================');

  const sender = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
  const mismatchedWallet = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
  const recipient = '11111111111111111111111111111111';
  const validBlockhash = '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi';
  const mockSig = '5UfD8vxyzabcdef1234567890abcdef1234567890abcdef1234567890abcdef';

  const baseConnection: SolanaConnectionLike = {
    getBalance: async () => 5_000_000_000,
    getLatestBlockhash: async () => ({ blockhash: validBlockhash, lastValidBlockHeight: 123456 }),
    getFeeForMessage: async () => ({ value: 5000 }),
    confirmTransaction: async () => ({ value: { err: null } }),
  };

  // C1. Mismatched phantom.publicKey rejected before signing
  let signedCalled = false;
  const mismatchedPhantom: SolanaPhantomProvider = {
    isPhantom: true,
    publicKey: {
      toBase58: () => mismatchedWallet,
      toString: () => mismatchedWallet,
    },
    signAndSendTransaction: async (_tx: Transaction) => {
      signedCalled = true;
      return { signature: mockSig };
    },
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '0.1', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: baseConnection, provider: mismatchedPhantom }
      ),
    /does not match sender address/i
  );
  assert.strictEqual(signedCalled, false, 'Must not sign when phantom.publicKey mismatches sender');
  console.log('✅ PASSED: Mismatched phantom.publicKey rejected before signing');

  // C2. Confirmation timeout after broadcast preserves signature as 'pending'
  const timeoutConnection: SolanaConnectionLike = {
    ...baseConnection,
    confirmTransaction: async () => {
      throw new Error('RPC request timed out after 30000ms');
    },
  };
  const matchingPhantom: SolanaPhantomProvider = {
    isPhantom: true,
    publicKey: {
      toBase58: () => sender,
      toString: () => sender,
    },
    signAndSendTransaction: async () => ({ signature: mockSig }),
  };

  const timeoutResult = await sendSolanaTransfer(
    { recipient, amount: '0.25', assetSymbol: 'SOL' },
    sender,
    'devnet',
    { connection: timeoutConnection, provider: matchingPhantom }
  );
  assert.strictEqual(timeoutResult.hash, mockSig, 'Signature must be preserved on confirmation timeout');
  assert.strictEqual(timeoutResult.status, 'pending', 'Status must be pending when confirmation times out');
  console.log('✅ PASSED: Confirmation timeout after broadcast preserves signature with pending status');

  // C3. Confirmed result maps accurately to transaction history
  const confirmedResult = await sendSolanaTransfer(
    { recipient, amount: '0.25', assetSymbol: 'SOL' },
    sender,
    'devnet',
    { connection: baseConnection, provider: matchingPhantom }
  );
  assert.strictEqual(confirmedResult.status, 'confirmed');
  recordSubmittedSolanaTransaction({
    hash: confirmedResult.hash,
    ecosystem: 'solana',
    direction: 'outgoing',
    assetSymbol: 'SOL',
    amount: '0.25',
    sender,
    recipient,
    timestamp: Date.now(),
    status: confirmedResult.status,
    networkName: 'Solana Devnet',
    explorerUrl: confirmedResult.explorerUrl,
  });
  const history = await fetchSolanaTransactionHistory(sender);
  assert.strictEqual(history[0].status, 'confirmed', 'History must record confirmed status from result.status');
  console.log('✅ PASSED: Confirmed Solana transaction status preserved in history');
}

async function runTonTronPrecisionAndTronRestoreTests() {
  console.log('\n======================================================');
  console.log('D & E. TON/TRON EXACT PARSING & TRON NETWORK RESTORATION TESTS');
  console.log('======================================================');

  // D1. TON 9-decimal exact parsing
  assert.strictEqual(parseTonAmountToNano('1'), 1_000_000_000n);
  assert.strictEqual(parseTonAmountToNano('0.000000001'), 1n);
  assert.strictEqual(parseTonAmountToNano('123.456789012'), 123_456_789_012n);
  assert.throws(() => parseTonAmountToNano('0'), /greater than zero/i);
  assert.throws(() => parseTonAmountToNano('-1.5'), /valid positive number/i);
  assert.throws(() => parseTonAmountToNano('1.5abc'), /valid positive number/i);
  assert.throws(() => parseTonAmountToNano('1.0000000001'), /more than 9 decimal/i);
  console.log('✅ PASSED: TON exact 9-decimal BigInt parsing and boundary rejections');

  // D2. TRON 6-decimal exact parsing
  assert.strictEqual(parseTronAmountToSun('1'), 1_000_000);
  assert.strictEqual(parseTronAmountToSun('0.000001'), 1);
  assert.strictEqual(parseTronAmountToSun('123.456789'), 123_456_789);
  assert.throws(() => parseTronAmountToSun('0'), /greater than zero/i);
  assert.throws(() => parseTronAmountToSun('-10'), /valid positive number/i);
  assert.throws(() => parseTronAmountToSun('10.2xyz'), /valid positive number/i);
  assert.throws(() => parseTronAmountToSun('1.0000001'), /more than 6 decimal/i);
  console.log('✅ PASSED: TRON exact 6-decimal parsing and boundary rejections');

  // E1. TRON restoration verifies Shasta host
  const validTronAddr = 'TG3XXyExBkPp9nzdajDZsozEu4BkaSJozs';
  const shastaStorage = createMemoryStorage();
  const shastaRes = verifyTronSession(
    {
      defaultAddress: { base58: validTronAddr },
      fullNode: { host: 'https://api.shasta.trongrid.io' },
    },
    shastaStorage
  );
  assert.deepStrictEqual(shastaRes, { status: 'connected', address: validTronAddr });
  assert.strictEqual(shastaStorage.getItem(TRON_LOCAL_STORAGE_KEY), validTronAddr);

  // E2. TRON mainnet host rejected and storage cleared
  const mainnetStorage = createMemoryStorage({ [TRON_LOCAL_STORAGE_KEY]: validTronAddr });
  const mainnetRes = verifyTronSession(
    {
      defaultAddress: { base58: validTronAddr },
      fullNode: { host: 'https://api.trongrid.io' },
    },
    mainnetStorage
  );
  assert.strictEqual(mainnetRes.status, 'unsupported_network');
  assert.strictEqual(mainnetStorage.getItem(TRON_LOCAL_STORAGE_KEY), null);

  // E3. Missing host rejected and storage cleared
  const noHostStorage = createMemoryStorage({ [TRON_LOCAL_STORAGE_KEY]: validTronAddr });
  const noHostRes = verifyTronSession(
    {
      defaultAddress: { base58: validTronAddr },
    },
    noHostStorage
  );
  assert.deepStrictEqual(noHostRes, { status: 'disconnected' });
  assert.strictEqual(noHostStorage.getItem(TRON_LOCAL_STORAGE_KEY), null);
  console.log('✅ PASSED: TRON network restoration verifies Shasta host and clears incompatible state');
}

async function main() {
  await runEvmLiveChainTests();
  await runTonRaceTests();
  await runSolanaHardeningTests();
  await runTonTronPrecisionAndTronRestoreTests();
  console.log('\n======================================================');
  console.log('🎉 ALL PHASE 2.1 EDGE-CASE HARDENING TESTS PASSED!');
  console.log('======================================================\n');
}

main().catch((err) => {
  console.error('❌ Phase 2.1 test failed:', err);
  process.exit(1);
});
