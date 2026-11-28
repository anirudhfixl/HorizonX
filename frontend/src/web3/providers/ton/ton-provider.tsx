import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { TON_CONFIG, TON_TESTNET_CHAIN_ID } from '../../config/ton.config';
import { TON_TESTNET_CONFIG } from '../../config/networks';
import { fetchTonNativeBalance, fetchTonTokenHoldings } from '../../services/balances/ton-balance';
import { shortenAddress, validateAddress } from '../../utils/address-validation';
import type { EcosystemWalletState, TokenHolding, WalletConnectionStatus } from '../../types/wallet.types';
import {
  TON_LOCAL_STORAGE_KEY,
  TonSessionCoordinator,
  clearTonPersistedSession,
  extractTonAccountFromResponse,
  isTonMainnetNetwork,
  type GramWalletBridge,
} from './ton-session';

export type { GramWalletBridge } from './ton-session';

const TonWalletContext = createContext<EcosystemWalletState | undefined>(undefined);

/**
 * Official TON Connect wallet discovery for Gram Wallet.
 * Identified by registry jsBridgeKey "gramwallet" at window.tonconnect.gramwallet or window.gramwallet.
 * Does NOT assume window.ton identifies Gram Wallet.
 */
function getGramWalletBridge(): GramWalletBridge | null {
  if (typeof window === 'undefined') return null;
  const anyWin = window as unknown as {
    tonconnect?: Record<string, GramWalletBridge>;
    gramwallet?: GramWalletBridge;
    gramWallet?: GramWalletBridge;
  };

  // 1. Official TON Connect JS Bridge standard: window.tonconnect.gramwallet
  if (anyWin?.tonconnect?.gramwallet) {
    return anyWin.tonconnect.gramwallet;
  }

  // 2. Direct JS bridge injection under its official jsBridgeKey: window.gramwallet / window.gramWallet
  if (anyWin?.gramwallet) {
    return anyWin.gramwallet;
  }
  if (anyWin?.gramWallet) {
    return anyWin.gramWallet;
  }

  return null;
}

export function TonWalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [nativeBalance, setNativeBalance] = useState<string>('0.0000');
  const [nativeBalanceRaw, setNativeBalanceRaw] = useState<bigint | null>(null);
  const [tokens, setTokens] = useState<TokenHolding[]>([]);
  const [isLoadingTokens, setIsLoadingTokens] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isUnsupportedNetwork, setIsUnsupportedNetwork] = useState<boolean>(false);
  const coordinatorRef = useRef<TonSessionCoordinator>(new TonSessionCoordinator());

  const isConnected = address !== null;

  const refreshBalance = useCallback(async () => {
    if (!address) {
      setNativeBalance('0.0000');
      setNativeBalanceRaw(null);
      setTokens([]);
      return;
    }

    try {
      const { balanceFormatted, balanceRaw } = await fetchTonNativeBalance(address);
      setNativeBalance(balanceFormatted);
      setNativeBalanceRaw(balanceRaw);

      setIsLoadingTokens(true);
      const holdings = await fetchTonTokenHoldings(address);
      setTokens(holdings);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve TON Testnet balance';
      setError(msg);
    } finally {
      setIsLoadingTokens(false);
    }
  }, [address]);

  useEffect(() => {
    refreshBalance();
  }, [refreshBalance]);

  // Verified session restoration & bridge event listener (race-safe via generation token)
  useEffect(() => {
    const coordinator = coordinatorRef.current;
    coordinator.resetForMount();
    const bridge = getGramWalletBridge();

    coordinator.restore(bridge, (result) => {
      if (result.status === 'connected') {
        setIsUnsupportedNetwork(false);
        setAddress(result.address);
      } else if (result.status === 'unsupported_network') {
        setAddress(null);
        setIsUnsupportedNetwork(true);
        setError(result.error);
      } else {
        setAddress(null);
      }
    });

    let unsubscribe: (() => void) | undefined;
    if (bridge && typeof bridge.listen === 'function') {
      unsubscribe = bridge.listen((event: unknown) => {
        if (!event || typeof event !== 'object') return;
        const ev = event as { event?: string; payload?: unknown };
        if (ev.event === 'disconnect') {
          coordinator.nextGeneration();
          setAddress(null);
          setNativeBalance('0.0000');
          setNativeBalanceRaw(null);
          setTokens([]);
          setIsUnsupportedNetwork(false);
          try {
            localStorage.removeItem(TON_LOCAL_STORAGE_KEY);
          } catch {
            // ignore
          }
        } else if (ev.event === 'connect') {
          coordinator.nextGeneration();
          const account = extractTonAccountFromResponse(ev, bridge.account);
          if (account && validateAddress('ton', account.address)) {
            if (isTonMainnetNetwork(account.network)) {
              setAddress(null);
              setIsUnsupportedNetwork(true);
              setError(
                'Gram Wallet is connected to TON Mainnet. Mainnet is strictly prohibited. Please switch to TON Testnet (-3).'
              );
            } else {
              setIsUnsupportedNetwork(false);
              setAddress(account.address);
              try {
                localStorage.setItem(TON_LOCAL_STORAGE_KEY, account.address);
              } catch {
                // ignore
              }
            }
          }
        }
      });
    }

    return () => {
      coordinator.dispose();
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, []);

  const connect = useCallback(async () => {
    const opGeneration = coordinatorRef.current.nextGeneration();
    setError(null);
    setIsConnecting(true);
    try {
      const bridge = getGramWalletBridge();
      if (bridge) {
        let resolvedAccount: { address: string; network: string | number | null } | null = null;

        // 1. Official TON Connect 2.0 JS Bridge connect protocol
        if (typeof bridge.connect === 'function') {
          const res = await bridge.connect(2, {
            manifestUrl: TON_CONFIG.manifestUrl,
            items: [{ name: 'ton_addr' }],
          });
          resolvedAccount = extractTonAccountFromResponse(res, bridge.account);
        } else if (bridge.account?.address) {
          // 2. Direct account property if already authorized
          resolvedAccount = extractTonAccountFromResponse(null, bridge.account);
        }

        if (!coordinatorRef.current.isCurrent(opGeneration)) {
          return;
        }

        if (resolvedAccount && validateAddress('ton', resolvedAccount.address)) {
          // Strictly enforce TON Testnet (-3); reject Mainnet (-239)
          if (isTonMainnetNetwork(resolvedAccount.network)) {
            setIsUnsupportedNetwork(true);
            throw new Error(
              'Gram Wallet is connected to TON Mainnet. Mainnet is strictly prohibited. Please switch to TON Testnet (-3).'
            );
          }

          setIsUnsupportedNetwork(false);
          setAddress(resolvedAccount.address);
          try {
            localStorage.setItem(TON_LOCAL_STORAGE_KEY, resolvedAccount.address);
          } catch {
            // ignore
          }
          return;
        }
      }

      // If no Gram Wallet extension injected, reject with clean actionable error
      // Never use window.prompt or accept unauthenticated manual addresses
      throw new Error('Gram Wallet extension is not installed. Please connect via TON Connect QR or install Gram Wallet.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gram Wallet connection rejected';
      if (!/reject|cancel|denied/i.test(msg)) {
        setError(msg);
      }
      throw err;
    } finally {
      setIsConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    coordinatorRef.current.nextGeneration();
    setError(null);
    const bridge = getGramWalletBridge();
    try {
      await clearTonPersistedSession(bridge);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'TON disconnect failed';
      setError(msg);
    } finally {
      setAddress(null);
      setNativeBalance('0.0000');
      setNativeBalanceRaw(null);
      setTokens([]);
      setIsUnsupportedNetwork(false);
    }
  }, []);

  const status: WalletConnectionStatus = isUnsupportedNetwork
    ? 'unsupported_network'
    : isConnecting
    ? 'connecting'
    : isConnected
    ? 'connected'
    : 'disconnected';

  const value: EcosystemWalletState = useMemo(
    () => ({
      ecosystem: 'ton',
      status,
      isConnected,
      isConnecting,
      isUnsupportedNetwork,
      address,
      shortAddress: address ? shortenAddress(address) : null,
      walletName: TON_CONFIG.preferredWallet,
      chainId: TON_TESTNET_CHAIN_ID,
      networkName: TON_TESTNET_CONFIG.networkName,
      isTestnet: true,
      nativeBalance,
      nativeBalanceRaw,
      nativeSymbol: 'TON',
      tokens,
      isLoadingTokens,
      error,
      connect,
      disconnect,
      clearError: () => setError(null),
      refreshBalance,
    }),
    [
      status,
      isConnected,
      isConnecting,
      isUnsupportedNetwork,
      address,
      nativeBalance,
      nativeBalanceRaw,
      tokens,
      isLoadingTokens,
      error,
      connect,
      disconnect,
      refreshBalance,
    ]
  );

  return <TonWalletContext.Provider value={value}>{children}</TonWalletContext.Provider>;
}

export function useTonWallet(): EcosystemWalletState {
  const context = useContext(TonWalletContext);
  if (!context) {
    throw new Error('useTonWallet must be used within a TonWalletProvider');
  }
  return context;
}
