import { validateAddress } from '../../utils/address-validation';

export const TRON_LOCAL_STORAGE_KEY = 'horizonx_tron_connected';

export interface TronWebRestorationState {
  ready?: boolean;
  defaultAddress?: { base58?: string; hex?: string };
  fullNode?: { host?: string };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export type TronSessionRestoreResult =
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
    // ignore
  }
}

function safeSetKey(storage: StorageLike | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // ignore
  }
}

export function isTronShastaHost(host: string | null | undefined): boolean {
  if (!host || typeof host !== 'string') return false;
  return host.toLowerCase().includes('shasta');
}

/**
 * Verifies both an active TronWeb address and that the connected TronLink node
 * is TRON Shasta Testnet before restoring a TRON wallet session.
 * Never trusts localStorage alone.
 */
export function verifyTronSession(
  tronWeb: TronWebRestorationState | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): TronSessionRestoreResult {
  const addr = tronWeb?.defaultAddress?.base58;
  if (!addr || !validateAddress('tron', addr)) {
    safeRemoveKey(storage, TRON_LOCAL_STORAGE_KEY);
    return { status: 'disconnected' };
  }

  const host = tronWeb?.fullNode?.host;
  if (!host) {
    safeRemoveKey(storage, TRON_LOCAL_STORAGE_KEY);
    return { status: 'disconnected' };
  }

  if (!isTronShastaHost(host)) {
    safeRemoveKey(storage, TRON_LOCAL_STORAGE_KEY);
    return {
      status: 'unsupported_network',
      error: 'TronLink is connected to an unsupported TRON network. Please switch to Shasta Testnet.',
    };
  }

  safeSetKey(storage, TRON_LOCAL_STORAGE_KEY, addr);
  return { status: 'connected', address: addr };
}

