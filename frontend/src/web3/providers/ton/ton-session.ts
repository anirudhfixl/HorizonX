import { validateAddress } from '../../utils/address-validation';

export const TON_LOCAL_STORAGE_KEY = 'horizonx_ton_connected';

export interface TonConnectItem {
  name: string;
  address?: string;
  network?: string | number;
  publicKey?: string;
}

export interface TonConnectResponse {
  event: 'connect';
  payload: {
    items: TonConnectItem[];
    device?: unknown;
  };
}

export interface GramWalletBridge {
  deviceInfo?: {
    platform?: string;
    appName?: string;
    appVersion?: string;
    maxProtocolVersion?: number;
    features?: unknown[];
  };
  walletInfo?: {
    name?: string;
    app_name?: string;
    image?: string;
    about_url?: string;
  };
  protocolVersion?: number;
  connect?: (
    protocolVersion: number,
    message?: { manifestUrl?: string; items?: Array<{ name: string }> }
  ) => Promise<TonConnectResponse | { address: string; chain?: string | number }>;
  restoreConnection?: () => Promise<unknown>;
  disconnect?: () => Promise<void>;
  send?: (message: unknown) => Promise<unknown>;
  sendTransaction?: (tx: unknown) => Promise<{ boc: string }>;
  listen?: (callback: (event: unknown) => void) => () => void;
  account?: { address: string; chain?: string | number };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export type TonSessionRestoreResult =
  | { status: 'connected'; address: string }
  | { status: 'unsupported_network'; error: string }
  | { status: 'disconnected' };

function getDefaultStorage(): StorageLike | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage;
}

function safeRemoveKey(storage: StorageLike | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function safeSetKey(storage: StorageLike | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Ignore storage access errors
  }
}

export function isTonMainnetNetwork(network: string | number | null | undefined): boolean {
  if (network === null || network === undefined) return false;
  const netStr = String(network).trim().toLowerCase();
  return netStr === '-239' || netStr === 'mainnet';
}

export function extractTonAccountFromResponse(
  res: unknown,
  fallbackAccount?: { address: string; chain?: string | number } | null
): { address: string; network: string | number | null } | null {
  if (res && typeof res === 'object') {
    const asObj = res as Record<string, unknown>;

    // TON Connect 2.0 payload.items format
    if ('payload' in asObj && asObj.payload && typeof asObj.payload === 'object') {
      const payload = asObj.payload as { items?: TonConnectItem[] };
      if (Array.isArray(payload.items)) {
        const addrItem = payload.items.find((it) => it?.name === 'ton_addr');
        if (addrItem?.address && typeof addrItem.address === 'string') {
          return {
            address: addrItem.address.trim(),
            network: addrItem.network ?? null,
          };
        }
      }
    }

    // Direct { address, chain } format
    if ('address' in asObj && typeof asObj.address === 'string' && asObj.address.trim()) {
      return {
        address: asObj.address.trim(),
        network: (asObj.chain as string | number | undefined) ?? (asObj.network as string | number | undefined) ?? null,
      };
    }

    // Nested { account: { address, chain } } format
    if ('account' in asObj && asObj.account && typeof asObj.account === 'object') {
      const acc = asObj.account as { address?: unknown; chain?: string | number };
      if (typeof acc.address === 'string' && acc.address.trim()) {
        return {
          address: acc.address.trim(),
          network: acc.chain ?? null,
        };
      }
    }
  }

  if (fallbackAccount?.address && typeof fallbackAccount.address === 'string') {
    return {
      address: fallbackAccount.address.trim(),
      network: fallbackAccount.chain ?? null,
    };
  }

  return null;
}

/**
 * Verifies a persisted TON wallet session against the actual TON Connect bridge/provider.
 * Never treats localStorage alone as proof of an active wallet connection.
 */
export async function verifyAndRestoreTonSession(
  bridge: GramWalletBridge | null,
  storage: StorageLike | null = getDefaultStorage()
): Promise<TonSessionRestoreResult> {
  let storedAddress: string | null = null;
  try {
    storedAddress = storage?.getItem(TON_LOCAL_STORAGE_KEY) ?? null;
  } catch {
    storedAddress = null;
  }

  // Reject missing, boolean-string, or syntactically invalid stored addresses
  if (!storedAddress || storedAddress === 'false' || storedAddress === 'true' || !validateAddress('ton', storedAddress)) {
    if (storedAddress !== null) {
      safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
    }
    return { status: 'disconnected' };
  }

  // Cannot verify session if bridge/provider is unavailable
  if (!bridge) {
    safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
    return { status: 'disconnected' };
  }

  let verifiedAccount: { address: string; network: string | number | null } | null = null;

  try {
    if (typeof bridge.restoreConnection === 'function') {
      const res = await bridge.restoreConnection();
      // If restoreConnection explicitly returns false, treat as disconnected/expired
      if (res === false) {
        safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
        return { status: 'disconnected' };
      }
      verifiedAccount = extractTonAccountFromResponse(res, bridge.account);
    } else if (bridge.account?.address) {
      verifiedAccount = extractTonAccountFromResponse(null, bridge.account);
    }
  } catch {
    safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
    return { status: 'disconnected' };
  }

  if (!verifiedAccount || !validateAddress('ton', verifiedAccount.address)) {
    safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
    return { status: 'disconnected' };
  }

  if (isTonMainnetNetwork(verifiedAccount.network)) {
    safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
    return {
      status: 'unsupported_network',
      error: 'Gram Wallet is connected to TON Mainnet. Mainnet is strictly prohibited. Please switch to TON Testnet (-3).',
    };
  }

  // Persist only the bridge-verified address
  safeSetKey(storage, TON_LOCAL_STORAGE_KEY, verifiedAccount.address);
  return { status: 'connected', address: verifiedAccount.address };
}

export async function clearTonPersistedSession(
  bridge: GramWalletBridge | null,
  storage: StorageLike | null = getDefaultStorage()
): Promise<void> {
  try {
    if (bridge?.disconnect && typeof bridge.disconnect === 'function') {
      await bridge.disconnect();
    }
  } finally {
    safeRemoveKey(storage, TON_LOCAL_STORAGE_KEY);
  }
}

/**
 * Coordinates asynchronous TON wallet restoration, manual connect/disconnect,
 * bridge events, and unmount disposal using a monotonic generation token so stale
 * async operations can never overwrite newer user or bridge state.
 */
export class TonSessionCoordinator {
  private generation = 0;
  private disposed = false;

  nextGeneration(): number {
    this.generation += 1;
    return this.generation;
  }

  isCurrent(gen: number): boolean {
    return !this.disposed && gen === this.generation;
  }

  dispose(): void {
    this.disposed = true;
    this.generation += 1;
  }

  resetForMount(): void {
    this.disposed = false;
    this.generation += 1;
  }

  async restore(
    bridge: GramWalletBridge | null,
    onApply: (result: TonSessionRestoreResult) => void,
    storage: StorageLike | null = getDefaultStorage()
  ): Promise<boolean> {
    const gen = this.nextGeneration();
    const result = await verifyAndRestoreTonSession(bridge, storage);
    if (!this.isCurrent(gen)) {
      return false;
    }
    onApply(result);
    return true;
  }
}

