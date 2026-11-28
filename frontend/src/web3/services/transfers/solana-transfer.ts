import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  type TransactionSignature,
} from '@solana/web3.js';
import { SOLANA_DEVNET_CONFIG } from '../../config/networks';
import { validateAddress } from '../../utils/address-validation';
import { parseUnits } from '../../utils/formatters';
import { validateTestnetNetwork } from '../../utils/network-validation';
import type { SendTransactionParams, SendTransactionResult } from '../../types/transaction.types';

const SOLANA_RPC_URL = SOLANA_DEVNET_CONFIG.rpcUrls[0];
const SOL_DECIMALS = 9;
const DEFAULT_SIGNATURE_FEE_LAMPORTS = 5000n;
const POSITIVE_DECIMAL_REGEX = /^\d+(\.\d+)?$/;

export interface SolanaPhantomProvider {
  isPhantom?: boolean;
  publicKey?: { toBase58: () => string; toString: () => string };
  signAndSendTransaction?: (transaction: Transaction) => Promise<{ signature: string }>;
  signTransaction?: (transaction: Transaction) => Promise<Transaction>;
  connect?: (args?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString: () => string } }>;
  disconnect?: () => Promise<void>;
  on?: (event: string, callback: (...args: unknown[]) => void) => void;
  off?: (event: string, callback: (...args: unknown[]) => void) => void;
}

export interface SolanaConnectionLike {
  getBalance: (publicKey: PublicKey, commitment?: 'confirmed' | 'finalized' | 'processed') => Promise<number>;
  getLatestBlockhash: (
    commitment?: 'confirmed' | 'finalized' | 'processed'
  ) => Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  getFeeForMessage?: (
    message: ReturnType<Transaction['compileMessage']>,
    commitment?: 'confirmed' | 'finalized' | 'processed'
  ) => Promise<{ value: number | null }>;
  sendRawTransaction?: (rawTransaction: Uint8Array | Buffer) => Promise<TransactionSignature>;
  confirmTransaction: (
    strategy: { signature: string; blockhash: string; lastValidBlockHeight: number },
    commitment?: 'confirmed' | 'finalized' | 'processed'
  ) => Promise<{ value: { err: unknown } }>;
  getSignatureStatuses?: (
    signatures: string[],
    config?: { searchTransactionHistory: boolean }
  ) => Promise<{ value: Array<{ confirmationStatus?: string; err?: unknown } | null> }>;
}

export interface SolanaTransferDependencies {
  connection?: SolanaConnectionLike;
  provider?: SolanaPhantomProvider | null;
}

function getDefaultConnection(): Connection {
  return new Connection(SOLANA_RPC_URL, 'confirmed');
}

function getPhantomProvider(): SolanaPhantomProvider | null {
  if (typeof window === 'undefined') return null;
  const anyWindow = window as unknown as {
    phantom?: { solana?: SolanaPhantomProvider };
    solana?: SolanaPhantomProvider;
  };

  if (anyWindow?.phantom?.solana?.isPhantom === true) {
    return anyWindow.phantom.solana;
  }
  if (anyWindow?.solana?.isPhantom === true) {
    return anyWindow.solana;
  }
  return null;
}

function parseSolAmountToLamports(amountStr: string): bigint {
  const trimmed = amountStr.trim();
  if (!POSITIVE_DECIMAL_REGEX.test(trimmed)) {
    throw new Error('Transfer amount must be a valid positive number.');
  }

  const [, fraction = ''] = trimmed.split('.');
  if (fraction.length > SOL_DECIMALS) {
    throw new Error(`SOL amount cannot have more than ${SOL_DECIMALS} decimal places.`);
  }

  const lamports = parseUnits(trimmed, SOL_DECIMALS);
  if (lamports <= 0n) {
    throw new Error('Transfer amount must be greater than zero.');
  }
  if (lamports > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Transfer amount exceeds maximum safe lamport range.');
  }
  return lamports;
}

function parseSolanaPublicKey(address: string, role: 'sender' | 'recipient'): PublicKey {
  if (!validateAddress('solana', address)) {
    throw new Error(`Invalid ${role} Solana address: ${address}`);
  }
  try {
    return new PublicKey(address.trim());
  } catch {
    throw new Error(`Invalid ${role} Solana public key: ${address}`);
  }
}

function isWalletRejection(err: unknown): boolean {
  const code = (err as { code?: number } | null)?.code;
  if (code === 4001) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /reject|cancel|denied|user closed/i.test(msg);
}

function isBlockhashExpiredError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'TransactionExpiredBlockheightExceededError') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /block height exceeded|blockhash.*expired|expired.*blockhash/i.test(msg);
}

export async function estimateSolanaTransferFee(): Promise<{ feeLamports: bigint; estimatedFeeSol: string }> {
  const feeLamports = DEFAULT_SIGNATURE_FEE_LAMPORTS;
  const estimatedFeeSol = '0.000005';
  return { feeLamports, estimatedFeeSol };
}

export async function getLatestBlockhash(
  connection: SolanaConnectionLike = getDefaultConnection()
): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  return connection.getLatestBlockhash('confirmed');
}

export async function sendSolanaTransfer(
  params: SendTransactionParams,
  fromAddress: string,
  networkCluster: string | null | undefined,
  deps?: SolanaTransferDependencies
): Promise<SendTransactionResult> {
  // 1. Validate Network strictly
  validateTestnetNetwork('solana', networkCluster || 'devnet');

  // Guard against silently sending native SOL when an SPL token mint was selected
  if (params.tokenAddress) {
    throw new Error('SPL token transfers are not supported in this flow. Please select native SOL.');
  }

  // 2. Validate Addresses and construct PublicKeys
  const fromPubkey = parseSolanaPublicKey(fromAddress, 'sender');
  const toPubkey = parseSolanaPublicKey(params.recipient, 'recipient');
  if (fromPubkey.equals(toPubkey)) {
    throw new Error('Sender and recipient addresses cannot be identical.');
  }

  // 3. Validate Amount in lamports without floating-point rounding
  const lamports = parseSolAmountToLamports(params.amount);

  // 4. Resolve Phantom provider and verify wallet identity
  const phantom = deps?.provider !== undefined ? deps.provider : getPhantomProvider();
  if (!phantom) {
    throw new Error('No Solana wallet (Phantom) found in this browser. Please install Phantom.');
  }

  if (phantom.publicKey) {
    const phantomAddr =
      typeof phantom.publicKey.toBase58 === 'function'
        ? phantom.publicKey.toBase58()
        : phantom.publicKey.toString();
    let phantomPubkey: PublicKey;
    try {
      phantomPubkey = new PublicKey(phantomAddr);
    } catch {
      throw new Error(`Connected Phantom wallet returned an invalid public key: ${phantomAddr}`);
    }
    if (!phantomPubkey.equals(fromPubkey)) {
      throw new Error(
        `Connected Phantom wallet (${phantomAddr}) does not match sender address (${fromAddress}). Please reconnect your wallet.`
      );
    }
  }

  const connection = deps?.connection ?? getDefaultConnection();

  // 5. Fetch recent blockhash and construct genuine Solana Transaction
  let blockhash: string;
  let lastValidBlockHeight: number;
  try {
    const latest = await connection.getLatestBlockhash('confirmed');
    blockhash = latest.blockhash;
    lastValidBlockHeight = latest.lastValidBlockHeight;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Solana RPC error while fetching latest blockhash: ${msg}`);
  }

  const transaction = new Transaction({
    feePayer: fromPubkey,
    blockhash,
    lastValidBlockHeight,
  }).add(
    SystemProgram.transfer({
      fromPubkey,
      toPubkey,
      lamports,
    })
  );

  // 6. Verify sender has sufficient SOL balance for transfer + fee
  let estimatedFeeLamports = DEFAULT_SIGNATURE_FEE_LAMPORTS;
  if (typeof connection.getFeeForMessage === 'function') {
    try {
      const feeResult = await connection.getFeeForMessage(transaction.compileMessage(), 'confirmed');
      if (typeof feeResult?.value === 'number' && feeResult.value > 0) {
        estimatedFeeLamports = BigInt(feeResult.value);
      }
    } catch {
      // Fall back to standard signature fee estimate if fee RPC call is unavailable
    }
  }

  let senderBalanceLamports: number;
  try {
    senderBalanceLamports = await connection.getBalance(fromPubkey, 'confirmed');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Solana RPC error while checking sender balance: ${msg}`);
  }

  if (BigInt(senderBalanceLamports) < lamports + estimatedFeeLamports) {
    throw new Error('Insufficient SOL balance to cover the transfer amount and network fee.');
  }

  // 7. Sign & Submit via Phantom
  let signature: string;
  try {
    if (typeof phantom.signAndSendTransaction === 'function') {
      const res = await phantom.signAndSendTransaction(transaction);
      signature = res?.signature;
    } else if (typeof phantom.signTransaction === 'function' && typeof connection.sendRawTransaction === 'function') {
      const signedTx = await phantom.signTransaction(transaction);
      signature = await connection.sendRawTransaction(signedTx.serialize());
    } else {
      throw new Error('Connected Phantom provider does not support transaction signing.');
    }

    if (!signature || typeof signature !== 'string') {
      throw new Error('Phantom did not return a valid transaction signature.');
    }
  } catch (err: unknown) {
    if (isWalletRejection(err)) {
      throw new Error('Transaction was cancelled in Phantom.');
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Solana transfer failed: ${msg}`);
  }

  // 8. Confirm transaction on-chain
  try {
    const confirmation = await connection.confirmTransaction(
      {
        signature,
        blockhash,
        lastValidBlockHeight,
      },
      'confirmed'
    );

    if (confirmation?.value?.err) {
      throw new Error(`Transaction failed on-chain: ${JSON.stringify(confirmation.value.err)}`);
    }
  } catch (err: unknown) {
    if (isBlockhashExpiredError(err)) {
      throw new Error('Solana transaction expired before confirmation (blockhash expired). Please retry.');
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith('Transaction failed on-chain:')) {
      throw new Error(msg);
    }
    // Broadcast succeeded (signature exists), but confirmation timed out or RPC dropped.
    // Preserve signature as 'pending' rather than claiming failure or encouraging duplicate sends.
    return {
      hash: signature,
      explorerUrl: SOLANA_DEVNET_CONFIG.explorerTxUrl(signature),
      status: 'pending',
    };
  }

  return {
    hash: signature,
    explorerUrl: SOLANA_DEVNET_CONFIG.explorerTxUrl(signature),
    status: 'confirmed',
  };
}

export async function checkSolanaSignatureStatus(
  signature: string,
  connection: SolanaConnectionLike = getDefaultConnection()
): Promise<'confirmed' | 'failed' | 'pending'> {
  try {
    if (typeof connection.getSignatureStatuses !== 'function') {
      return 'pending';
    }
    const result = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
    const statusObj = result?.value?.[0];
    if (!statusObj) return 'pending';
    if (statusObj.err) return 'failed';
    if (statusObj.confirmationStatus === 'confirmed' || statusObj.confirmationStatus === 'finalized') {
      return 'confirmed';
    }
    return 'pending';
  } catch {
    return 'pending';
  }
}
