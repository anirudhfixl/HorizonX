import assert from 'node:assert';
import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { decodeFunctionData, erc20Abi, parseEther } from 'viem';
import {
  sendSolanaTransfer,
  type SolanaConnectionLike,
  type SolanaPhantomProvider,
} from '../web3/services/transfers/solana-transfer';
import {
  formatErc20Amount,
  getErc20TokenDecimals,
  sendEvmTransfer,
  type Eip1193Provider,
  type EvmPublicClientLike,
} from '../web3/services/transfers/evm-transfer';
import {
  TON_LOCAL_STORAGE_KEY,
  clearTonPersistedSession,
  verifyAndRestoreTonSession,
  type GramWalletBridge,
  type StorageLike,
} from '../web3/providers/ton/ton-session';

async function runSolanaTests() {
  console.log('\n======================================================');
  console.log('1. SOLANA TRANSACTION CONSTRUCTION TESTS (MOCKED RPC/PROVIDER)');
  console.log('======================================================');

  const sender = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
  const recipient = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
  const validBlockhash = '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi';
  const mockSig = '5UfD8vxyzabcdef1234567890abcdef1234567890abcdef1234567890abcdef';

  const capturedTxs: Transaction[] = [];
  const mockConnection: SolanaConnectionLike = {
    getBalance: async () => 5_000_000_000, // 5 SOL
    getLatestBlockhash: async () => ({
      blockhash: validBlockhash,
      lastValidBlockHeight: 123456,
    }),
    getFeeForMessage: async () => ({ value: 5000 }),
    confirmTransaction: async () => ({ value: { err: null } }),
  };

  const mockPhantom: SolanaPhantomProvider = {
    isPhantom: true,
    signAndSendTransaction: async (tx: Transaction) => {
      capturedTxs.push(tx);
      return { signature: mockSig };
    },
  };

  // 1a. Correct transaction construction, sender, recipient, and amount
  const res = await sendSolanaTransfer(
    { recipient, amount: '1.25', assetSymbol: 'SOL' },
    sender,
    'devnet',
    { connection: mockConnection, provider: mockPhantom }
  );

  const capturedTx = capturedTxs[0];
  assert.strictEqual(res.hash, mockSig);
  assert.strictEqual(res.status, 'confirmed');
  assert.ok(res.explorerUrl.includes('cluster=devnet'));
  assert.ok(capturedTx instanceof Transaction, 'Must pass a genuine @solana/web3.js Transaction instance');
  assert.strictEqual(capturedTx.feePayer?.toBase58(), sender, 'feePayer must match sender');
  assert.strictEqual(capturedTx.recentBlockhash, validBlockhash, 'recentBlockhash must be set');
  assert.strictEqual(capturedTx.lastValidBlockHeight, 123456, 'lastValidBlockHeight must be set');
  assert.strictEqual(capturedTx.instructions.length, 1, 'Must have 1 SystemProgram transfer instruction');

  const ix = capturedTx.instructions[0];
  assert.ok(ix.programId.equals(SystemProgram.programId), 'Instruction programId must be SystemProgram');
  assert.strictEqual(ix.keys[0].pubkey.toBase58(), sender, 'Instruction sender key must match');
  assert.strictEqual(ix.keys[0].isSigner, true);
  assert.strictEqual(ix.keys[0].isWritable, true);
  assert.strictEqual(ix.keys[1].pubkey.toBase58(), recipient, 'Instruction recipient key must match');
  assert.strictEqual(ix.keys[1].isWritable, true);

  // Decode SystemProgram.transfer data: 4-byte instruction index (2) + 8-byte little-endian uint64 lamports
  const lamportsDecoded = ix.data.readBigUInt64LE(4);
  assert.strictEqual(lamportsDecoded, 1_250_000_000n, 'Lamports in instruction data must equal 1.25 SOL');
  console.log('✅ PASSED: Solana constructs genuine Transaction with correct sender, recipient, and lamports');

  // 1b. Signing rejection
  const rejectingPhantom: SolanaPhantomProvider = {
    isPhantom: true,
    signAndSendTransaction: async () => {
      throw new Error('User rejected the request.');
    },
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '0.5', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: mockConnection, provider: rejectingPhantom }
      ),
    /cancelled in Phantom/i
  );
  console.log('✅ PASSED: Solana signing rejection handled cleanly');

  // 1c. RPC failure (getLatestBlockhash failure)
  const failingRpcConnection: SolanaConnectionLike = {
    ...mockConnection,
    getLatestBlockhash: async () => {
      throw new Error('HTTP 503 Service Unavailable');
    },
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '0.5', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: failingRpcConnection, provider: mockPhantom }
      ),
    /Solana RPC error while fetching latest blockhash/i
  );
  console.log('✅ PASSED: Solana RPC failure handled cleanly');

  // 1d. Transaction confirmation failure (on-chain err)
  const failingConfirmConnection: SolanaConnectionLike = {
    ...mockConnection,
    confirmTransaction: async () => ({ value: { err: { InstructionError: [0, 'Custom'] } } }),
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '0.5', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: failingConfirmConnection, provider: mockPhantom }
      ),
    /Transaction failed on-chain/i
  );
  console.log('✅ PASSED: Solana transaction confirmation failure handled cleanly');

  // 1e. Expired blockhash on confirmation
  const expiredConfirmConnection: SolanaConnectionLike = {
    ...mockConnection,
    confirmTransaction: async () => {
      const err = new Error('TransactionExpiredBlockheightExceededError: Signature has expired');
      err.name = 'TransactionExpiredBlockheightExceededError';
      throw err;
    },
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '0.5', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: expiredConfirmConnection, provider: mockPhantom }
      ),
    /blockhash expired/i
  );
  console.log('✅ PASSED: Solana expired blockhash handled cleanly');

  // 1f. Insufficient balance & invalid address
  const lowBalanceConnection: SolanaConnectionLike = {
    ...mockConnection,
    getBalance: async () => 100_000, // 0.0001 SOL
  };
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient, amount: '1.0', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: lowBalanceConnection, provider: mockPhantom }
      ),
    /Insufficient SOL balance/i
  );
  await assert.rejects(
    () =>
      sendSolanaTransfer(
        { recipient: 'not-a-solana-address', amount: '0.1', assetSymbol: 'SOL' },
        sender,
        'devnet',
        { connection: mockConnection, provider: mockPhantom }
      ),
    /Invalid recipient Solana address/i
  );
  // Ensure PublicKey import is exercised
  assert.ok(new PublicKey(sender).equals(new PublicKey(sender)));
  console.log('✅ PASSED: Solana insufficient balance and invalid address rejected');
}

async function runErc20Tests() {
  console.log('\n======================================================');
  console.log('2. ERC-20 DECIMAL HANDLING & NATIVE TRANSFER TESTS (MOCKED RPC/PROVIDER)');
  console.log('======================================================');

  const sender = '0x71C9561E873f324A3B4323E56d3935a8286C4e39';
  const recipient = '0x2222222222222222222222222222222222222222';
  const usdcAddress = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
  const linkAddress = '0x779877A7B0D9E8603169DdbD7836e478b4624789';
  const mockTxHash = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';

  const makeMockClient = (decimalsByToken: Record<string, number>): EvmPublicClientLike => ({
    readContract: async ({ address, functionName }) => {
      assert.strictEqual(functionName, 'decimals');
      const key = address.toLowerCase();
      if (!(key in decimalsByToken)) {
        throw new Error('Contract call reverted');
      }
      return decimalsByToken[key];
    },
  });

  // 2a. Actual decimals retrieval & formatting
  const mockClient = makeMockClient({
    [usdcAddress.toLowerCase()]: 6,
    [linkAddress.toLowerCase()]: 18,
  });

  assert.strictEqual(await getErc20TokenDecimals(usdcAddress, mockClient), 6);
  assert.strictEqual(await getErc20TokenDecimals(linkAddress, mockClient), 18);
  assert.strictEqual(formatErc20Amount(10_500_000n, 6, 4), '10.5000');
  assert.strictEqual(formatErc20Amount(1_500_000_000_000_000_000n, 18, 4), '1.5000');
  console.log('✅ PASSED: ERC-20 actual decimals retrieval and matching formatting verified');

  // 2b. 6-decimal token transfer (USDC)
  let lastEthRequest: { method: string; params?: unknown[] } | null = null;
  const mockEthereum: Eip1193Provider = {
    request: async (args) => {
      if (args.method === 'eth_chainId') {
        return '0xaa36a7'; // Sepolia (11155111)
      }
      lastEthRequest = args;
      return mockTxHash;
    },
  };

  await sendEvmTransfer(
    { recipient, amount: '10.5', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
    sender,
    11155111,
    { publicClient: mockClient, ethereum: mockEthereum }
  );

  assert.ok(lastEthRequest);
  const txParam6 = (lastEthRequest as { params: Array<{ to: string; data: `0x${string}` }> }).params[0];
  assert.strictEqual(txParam6.to.toLowerCase(), usdcAddress.toLowerCase());
  const decoded6 = decodeFunctionData({ abi: erc20Abi, data: txParam6.data });
  assert.strictEqual(decoded6.functionName, 'transfer');
  assert.strictEqual((decoded6.args[0] as string).toLowerCase(), recipient.toLowerCase());
  assert.strictEqual(decoded6.args[1], 10_500_000n, '6-decimal token amount must be 10_500_000n');
  console.log('✅ PASSED: 6-decimal ERC-20 transfer (USDC) encodes 10.5 -> 10_500_000n');

  // 2c. 18-decimal token transfer (LINK)
  await sendEvmTransfer(
    { recipient, amount: '1.5', tokenAddress: linkAddress, assetSymbol: 'LINK' },
    sender,
    11155111,
    { publicClient: mockClient, ethereum: mockEthereum }
  );
  const txParam18 = (lastEthRequest as { params: Array<{ to: string; data: `0x${string}` }> }).params[0];
  const decoded18 = decodeFunctionData({ abi: erc20Abi, data: txParam18.data });
  assert.strictEqual(decoded18.args[1], 1_500_000_000_000_000_000n, '18-decimal token amount must be 1.5e18');
  console.log('✅ PASSED: 18-decimal ERC-20 transfer (LINK) encodes 1.5 -> 1_500_000_000_000_000_000n');

  // 2d. Invalid amount handling (malformed string & precision exceeding token decimals)
  await assert.rejects(
    () =>
      sendEvmTransfer(
        { recipient, amount: '1.5abc', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
        sender,
        11155111,
        { publicClient: mockClient, ethereum: mockEthereum }
      ),
    /valid positive number/i
  );
  await assert.rejects(
    () =>
      sendEvmTransfer(
        { recipient, amount: '1.1234567', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
        sender,
        11155111,
        { publicClient: mockClient, ethereum: mockEthereum }
      ),
    /exceeding token precision \(6\)/i
  );
  console.log('✅ PASSED: Malformed and over-precision ERC-20 amounts rejected');

  // 2e. RPC failure on decimals() — must NOT fall back to 18
  const failingClient: EvmPublicClientLike = {
    readContract: async () => {
      throw new Error('RPC timeout');
    },
  };
  await assert.rejects(
    () =>
      sendEvmTransfer(
        { recipient, amount: '10', tokenAddress: usdcAddress, assetSymbol: 'USDC' },
        sender,
        11155111,
        { publicClient: failingClient, ethereum: mockEthereum }
      ),
    /Failed to retrieve ERC-20 token decimals/i
  );
  console.log('✅ PASSED: ERC-20 decimals() RPC failure fails explicitly without 18-decimal fallback');

  // 2f. Native ETH transfer regression (must not call decimals())
  let readContractCalled = false;
  const spyClient: EvmPublicClientLike = {
    readContract: async () => {
      readContractCalled = true;
      return 18;
    },
  };
  await sendEvmTransfer(
    { recipient, amount: '0.25', assetSymbol: 'ETH' },
    sender,
    11155111,
    { publicClient: spyClient, ethereum: mockEthereum }
  );
  assert.strictEqual(readContractCalled, false, 'Native ETH transfer must not query ERC-20 decimals()');
  const nativeTxParam = (lastEthRequest as { params: Array<{ to: string; value: string }> }).params[0];
  assert.strictEqual(nativeTxParam.to.toLowerCase(), recipient.toLowerCase());
  assert.strictEqual(nativeTxParam.value, `0x${parseEther('0.25').toString(16)}`);
  console.log('✅ PASSED: Native ETH transfer preserved separately from ERC-20');
}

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

async function runTonTests() {
  console.log('\n======================================================');
  console.log('3. TON WALLET RESTORATION & VERIFICATION TESTS (MOCKED BRIDGE)');
  console.log('======================================================');

  const validTonAddr = '0QC7q-154_mD9Hn73_K_839h3892_example_jetton_testn';

  // 3a. Valid wallet restoration
  const validStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const validBridge: GramWalletBridge = {
    restoreConnection: async () => ({
      event: 'connect',
      payload: {
        items: [{ name: 'ton_addr', address: validTonAddr, network: -3 }],
      },
    }),
  };
  const validRes = await verifyAndRestoreTonSession(validBridge, validStorage);
  assert.deepStrictEqual(validRes, { status: 'connected', address: validTonAddr });
  assert.strictEqual(validStorage.getItem(TON_LOCAL_STORAGE_KEY), validTonAddr);
  console.log('✅ PASSED: Valid TON wallet session restored after bridge verification');

  // 3b. Invalid / manually crafted localStorage data
  for (const badValue of ['true', 'false', 'not-a-ton-address', '0x71C9561E873f324A3B4323E56d3935a8286C4e39']) {
    const badStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: badValue });
    const res = await verifyAndRestoreTonSession(validBridge, badStorage);
    assert.deepStrictEqual(res, { status: 'disconnected' });
    assert.strictEqual(badStorage.getItem(TON_LOCAL_STORAGE_KEY), null, `Invalid storage "${badValue}" must be cleared`);
  }
  console.log('✅ PASSED: Invalid/crafted localStorage entries rejected and cleared');

  // 3c. Wallet bridge unavailable (even with valid address in localStorage)
  const orphanStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const noBridgeRes = await verifyAndRestoreTonSession(null, orphanStorage);
  assert.deepStrictEqual(noBridgeRes, { status: 'disconnected' });
  assert.strictEqual(orphanStorage.getItem(TON_LOCAL_STORAGE_KEY), null);
  console.log('✅ PASSED: Unavailable TON bridge prevents false connected state from localStorage');

  // 3d. Disconnected wallet (bridge returns false / no account)
  const discStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const discBridge: GramWalletBridge = {
    restoreConnection: async () => false,
  };
  const discRes = await verifyAndRestoreTonSession(discBridge, discStorage);
  assert.deepStrictEqual(discRes, { status: 'disconnected' });
  assert.strictEqual(discStorage.getItem(TON_LOCAL_STORAGE_KEY), null);
  console.log('✅ PASSED: Disconnected TON wallet on bridge is not restored');

  // 3e. Reconnection verification failure & Mainnet rejection
  const rejStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const rejBridge: GramWalletBridge = {
    restoreConnection: async () => {
      throw new Error('Session expired');
    },
  };
  const rejRes = await verifyAndRestoreTonSession(rejBridge, rejStorage);
  assert.deepStrictEqual(rejRes, { status: 'disconnected' });
  assert.strictEqual(rejStorage.getItem(TON_LOCAL_STORAGE_KEY), null);

  const mainnetStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const mainnetBridge: GramWalletBridge = {
    restoreConnection: async () => ({
      event: 'connect',
      payload: { items: [{ name: 'ton_addr', address: validTonAddr, network: -239 }] },
    }),
  };
  const mainnetRes = await verifyAndRestoreTonSession(mainnetBridge, mainnetStorage);
  assert.strictEqual(mainnetRes.status, 'unsupported_network');
  assert.strictEqual(mainnetStorage.getItem(TON_LOCAL_STORAGE_KEY), null);
  console.log('✅ PASSED: Expired session & TON Mainnet (-239) rejected during restoration');

  // 3f. Disconnect cleanup (clears localStorage even if bridge.disconnect throws)
  const cleanupStorage = createMemoryStorage({ [TON_LOCAL_STORAGE_KEY]: validTonAddr });
  const throwingBridge: GramWalletBridge = {
    disconnect: async () => {
      throw new Error('Bridge disconnect error');
    },
  };
  await assert.rejects(() => clearTonPersistedSession(throwingBridge, cleanupStorage), /Bridge disconnect error/);
  assert.strictEqual(cleanupStorage.getItem(TON_LOCAL_STORAGE_KEY), null, 'localStorage must be cleared in finally');
  console.log('✅ PASSED: TON disconnect cleanup clears persisted state even on bridge error');
}

async function main() {
  await runSolanaTests();
  await runErc20Tests();
  await runTonTests();
  console.log('\n======================================================');
  console.log('🎉 ALL PHASE 2 WEB3 CORRECTNESS TESTS PASSED!');
  console.log('======================================================\n');
}

main().catch((err) => {
  console.error('❌ Phase 2 test failed:', err);
  process.exit(1);
});

