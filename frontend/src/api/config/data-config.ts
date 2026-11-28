// Centralized data configuration and provider registry

import type { IDataProvider } from '../providers/data-provider';
import { localDataProvider } from '../providers/local-provider';
import { externalDataProvider } from '../providers/external-provider';
import { hybridDataProvider } from '../providers/hybrid-provider';

export type ProviderMode = 'local' | 'hybrid' | 'external';

export interface DataConfig {
  activeProvider: ProviderMode;
  cacheTtlMs: number;
  enableSimulatedDelay: boolean;
  simulatedDelayMs: number;
}

function isProviderMode(value: unknown): value is ProviderMode {
  return value === 'local' || value === 'hybrid' || value === 'external';
}

/**
 * Resolves the default data provider mode explicitly.
 * - Honors explicit VITE_DATA_PROVIDER overrides when valid.
 * - Activates 'hybrid' by default in browser/production runtimes so live external
 *   market data is used alongside preserved HorizonX ecosystem catalog records.
 * - Defaults to 'local' in headless Node/test runtimes unless explicitly switched.
 */
export function resolveDefaultProviderMode(options?: {
  isBrowser?: boolean;
  envMode?: string;
}): ProviderMode {
  const envOverride =
    options?.envMode ??
    (typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_DATA_PROVIDER : undefined) ??
    (typeof process !== 'undefined' ? process.env?.VITE_DATA_PROVIDER : undefined);

  if (isProviderMode(envOverride)) {
    return envOverride;
  }

  const isBrowser =
    options?.isBrowser ??
    (typeof window !== 'undefined' && typeof document !== 'undefined');

  return isBrowser ? 'hybrid' : 'local';
}

function resolveProviderInstance(mode: ProviderMode): IDataProvider {
  if (mode === 'external') {
    return externalDataProvider;
  }
  if (mode === 'hybrid') {
    return hybridDataProvider;
  }
  return localDataProvider;
}

const initialMode = resolveDefaultProviderMode();

export const DATA_CONFIG: DataConfig = {
  activeProvider: initialMode,
  cacheTtlMs: 30000,
  enableSimulatedDelay: false,
  simulatedDelayMs: 150,
};

let currentProvider: IDataProvider = resolveProviderInstance(initialMode);

/**
 * Explicitly initializes the active data provider before dependent services execute.
 */
export function initializeDataProvider(mode?: ProviderMode): IDataProvider {
  const resolved = mode && isProviderMode(mode) ? mode : resolveDefaultProviderMode();
  return setActiveProvider(resolved);
}

/**
 * Returns the currently active data provider singleton
 */
export function getActiveProvider(): IDataProvider {
  return currentProvider;
}

/**
 * Switches the active data provider dynamically without modifying UI pages
 */
export function setActiveProvider(mode: ProviderMode): IDataProvider {
  DATA_CONFIG.activeProvider = mode;
  currentProvider = resolveProviderInstance(mode);
  return currentProvider;
}

