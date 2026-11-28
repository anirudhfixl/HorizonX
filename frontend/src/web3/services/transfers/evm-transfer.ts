import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  http,
  parseEther,
  parseUnits as viemParseUnits,
} from 'viem';
import { sepolia } from 'viem/chains';
import { EVM_SEPOLIA_CONFIG } from '../../config/networks';
import { SEPOLIA_CHAIN_ID } from '../../config/evm.config';
import { validateAddress } from '../../utils/address-validation';
import { formatUnits } from '../../utils/formatters';
import { validateTestnetNetwork } from '../../utils/network-validation';
import type { SendTransactionParams, SendTransactionResult } from '../../types/transaction.types';

const POSITIVE_DECIMAL_REGEX = /^\d+(\.\d+)?$/;
const MAX_SUPPORTED_DECIMALS = 77;

const defaultPublicClient = createPublicClient({
  chain: sepolia,
  transport: http(EVM_SEPOLIA_CONFIG.rpcUrls[0], { timeout: 15_000 }),
});

export interface EvmPublicClientLike {
  readContract: (args: {
    address: `0x${string}`;
    abi: typeof erc20Abi;
    functionName: 'decimals';
  }) => Promise<number | bigint>;
  waitForTransactionReceipt?: (args: {
    hash: `0x${string}`;
    timeout?: number;
  }) => Promise<{ status: 'success' | 'reverted' }>;
}

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export interface EvmTransferDependencies {
  publicClient?: EvmPublicClientLike;
  ethereum?: Eip1193Provider | null;
}

function getInjectedEthereum(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { ethereum?: Eip1193Provider };
  return win.ethereum ?? null;
}

function validateAndParseTokenAmount(amountStr: string, decimals: number): bigint {
  const trimmed = amountStr.trim();
  if (!POSITIVE_DECIMAL_REGEX.test(trimmed)) {
    throw new Error('Transfer amount must be a valid positive number.');
  }

  const [, fraction = ''] = trimmed.split('.');
  if (fraction.length > decimals) {
    throw new Error(
      `Transfer amount "${trimmed}" has ${fraction.length} decimal places, exceeding token precision (${decimals}).`
    );
  }

  const parsed = viemParseUnits(trimmed, decimals);
  if (parsed <= 0n) {
    throw new Error('Transfer amount must be greater than zero.');
  }
  return parsed;
}

/**
 * Queries the on-chain ERC-20 contract `decimals()` function and validates the result.
 * Never falls back to a hardcoded default (such as 18) on RPC or contract failure.
 */
export async function getErc20TokenDecimals(
  tokenAddress: string,
  client: EvmPublicClientLike = defaultPublicClient
): Promise<number> {
  if (!validateAddress('evm', tokenAddress)) {
    throw new Error(`Invalid ERC-20 token contract address: ${tokenAddress}`);
  }

  let rawDecimals: number | bigint;
  try {
    rawDecimals = await client.readContract({
      address: tokenAddress.trim() as `0x${string}`,
      abi: erc20Abi,
      functionName: 'decimals',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to retrieve ERC-20 token decimals for ${tokenAddress}: ${msg}`);
  }

  const decimals = typeof rawDecimals === 'bigint' ? Number(rawDecimals) : Number(rawDecimals);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_SUPPORTED_DECIMALS) {
    throw new Error(
      `Invalid ERC-20 decimals (${String(rawDecimals)}) returned by token contract ${tokenAddress}.`
    );
  }

  return decimals;
}

export function formatErc20Amount(rawAmount: bigint, decimals: number, maxDisplayDecimals = 4): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_SUPPORTED_DECIMALS) {
    throw new Error(`Invalid token decimals: ${decimals}`);
  }
  return formatUnits(rawAmount, decimals, maxDisplayDecimals);
}

export async function estimateEvmTransferGas(
  from: string,
  to: string,
  amountEth: string
): Promise<{ gasLimit: bigint; maxFeePerGas: bigint; estimatedFeeEth: string }> {
  validateAddress('evm', from);
  validateAddress('evm', to);

  const trimmed = (amountEth || '0').trim();
  const value = POSITIVE_DECIMAL_REGEX.test(trimmed) ? parseEther(trimmed) : 0n;
  const [gasLimit, feeData] = await Promise.all([
    defaultPublicClient
      .estimateGas({
        account: from as `0x${string}`,
        to: to as `0x${string}`,
        value,
      })
      .catch(() => 21000n),
    defaultPublicClient.estimateFeesPerGas().catch(() => ({
      maxFeePerGas: 2000000000n, // 2 gwei fallback
      maxPriorityFeePerGas: 1000000000n,
    })),
  ]);

  const maxFeePerGas = feeData.maxFeePerGas ?? 2000000000n;
  const estimatedCostWei = gasLimit * maxFeePerGas;
  const estimatedFeeEth = (Number(estimatedCostWei) / 1e18).toFixed(6);

  return { gasLimit, maxFeePerGas, estimatedFeeEth };
}

export async function sendEvmTransfer(
  params: SendTransactionParams,
  fromAddress: string,
  chainId: number | string | null | undefined,
  deps?: EvmTransferDependencies
): Promise<SendTransactionResult> {
  // 1. Validate Network strictly
  validateTestnetNetwork('evm', chainId);
  if (Number(chainId) !== SEPOLIA_CHAIN_ID) {
    throw new Error(`Invalid EVM Chain ID ${chainId}. Only Sepolia (${SEPOLIA_CHAIN_ID}) is permitted.`);
  }

  // 2. Validate Addresses
  if (!validateAddress('evm', fromAddress)) {
    throw new Error(`Invalid sender EVM address: ${fromAddress}`);
  }
  if (!validateAddress('evm', params.recipient)) {
    throw new Error(`Invalid recipient EVM address: ${params.recipient}`);
  }
  if (fromAddress.toLowerCase() === params.recipient.toLowerCase()) {
    throw new Error('Sender and recipient addresses cannot be identical.');
  }

  // 3. Resolve Injected Provider (MetaMask / EIP-1193)
  const ethereum = deps?.ethereum !== undefined ? deps.ethereum : getInjectedEthereum();
  if (!ethereum) {
    throw new Error('No Ethereum wallet provider (MetaMask) found in this browser.');
  }

  const client = deps?.publicClient ?? defaultPublicClient;
  let txHash: unknown;

  if (!params.tokenAddress) {
    // Native ETH Transfer (18 decimals)
    const nativeWei = validateAndParseTokenAmount(params.amount, 18);
    const valueHex = `0x${nativeWei.toString(16)}`;
    txHash = await ethereum.request({
      method: 'eth_sendTransaction',
      params: [
        {
          from: fromAddress,
          to: params.recipient,
          value: valueHex,
        },
      ],
    });
  } else {
    // ERC-20 Token Transfer — fetch actual on-chain decimals from token contract
    const decimals = await getErc20TokenDecimals(params.tokenAddress, client);
    const tokenAmountBaseUnits = validateAndParseTokenAmount(params.amount, decimals);

    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [params.recipient.trim() as `0x${string}`, tokenAmountBaseUnits],
    });

    txHash = await ethereum.request({
      method: 'eth_sendTransaction',
      params: [
        {
          from: fromAddress,
          to: params.tokenAddress.trim(),
          data,
        },
      ],
    });
  }

  if (typeof txHash !== 'string' || !txHash.startsWith('0x')) {
    throw new Error('Transaction submission failed: no valid transaction hash returned by wallet.');
  }

  return {
    hash: txHash,
    explorerUrl: EVM_SEPOLIA_CONFIG.explorerTxUrl(txHash),
    status: 'pending',
  };
}

export async function waitForEvmReceipt(
  txHash: string,
  client: EvmPublicClientLike = defaultPublicClient
): Promise<'confirmed' | 'reverted' | 'pending'> {
  try {
    if (!client.waitForTransactionReceipt) {
      return 'pending';
    }
    const receipt = await client.waitForTransactionReceipt({
      hash: txHash as `0x${string}`,
      timeout: 60_000,
    });
    return receipt.status === 'success' ? 'confirmed' : 'reverted';
  } catch {
    return 'pending';
  }
}
