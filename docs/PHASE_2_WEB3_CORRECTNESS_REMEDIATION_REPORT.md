# HORIZONX — PHASE 2: WEB3 CORRECTNESS & TRANSACTION INTEGRITY REMEDIATION REPORT

**Date:** 2026-11-28  
**Scope:** Phase 2 Web3 Correctness & Transaction Integrity (Phase 1 excluded)  
**Status:** Complete  

---

## 1. Executive Summary

This report documents the audit, remediation, cross-chain regression review, and verification of all Phase 2 Web3 correctness issues in the HorizonX frontend (`frontend/`). Three critical correctness and security defects identified in the Kiro technical audit—along with related cross-chain edge cases discovered during the regression audit—were remediated:

1. **Solana Transaction Construction:** Replaced the plain JavaScript object passed to Phantom in `solana-transfer.ts` with a genuine `@solana/web3.js` `Transaction` (`SystemProgram.transfer`, `PublicKey`, `Connection`, `feePayer`, `blockhash`, `lastValidBlockHeight`), added balance/fee verification, exact integer lamport conversion, and on-chain confirmation with expired-blockhash handling.
2. **ERC-20 Token Decimal Handling:** Removed the hardcoded `18`-decimal assumption in `evm-transfer.ts`, added on-chain `decimals()` contract queries via `viem`'s `erc20Abi`, encoded `transfer(address,uint256)` calldata with `encodeFunctionData`, enforced strict decimal-precision validation, and preserved native ETH transfers separately.
3. **TON Wallet Restoration & Verification:** Replaced blind `localStorage` restoration in `ton-provider.tsx` with bridge-verified session restoration (`verifyAndRestoreTonSession` in `ton-session.ts`), rejecting forged/invalid storage entries, unavailable bridges, disconnected wallets, and TON Mainnet (`-239`), and ensuring `disconnect()` clears state and storage in a `finally` block.

---

## 2. Original Audit Findings

1. **Solana Transaction Construction (`solana-transfer.ts`):** `sendSolanaTransfer` constructed an untyped plain JavaScript object (`txObj`) with string keys and `BigInt` data and passed it to `phantom.signAndSendTransaction(txObj)` instead of a valid `@solana/web3.js` `Transaction`.
2. **ERC-20 Token Decimal Handling (`evm-transfer.ts`):** `sendEvmTransfer` hardcoded `viemParseUnits(params.amount, 18)` for all ERC-20 transfers, causing 6-decimal tokens like USDC/USDT to be scaled by `10^18` instead of `10^6` (1,000,000,000,000× over-transfer).
3. **TON Wallet Restoration (`ton-provider.tsx`):** `TonWalletProvider` read `localStorage.getItem('horizonx_ton_connected')` on mount and immediately called `setAddress(wasConnected)` without verifying the session against the TON Connect / Gram Wallet bridge.

---

## 3. Root Cause of Each Issue

| Area | Root Cause | Impact |
| :--- | :--- | :--- |
| **Solana** | `@solana/web3.js` was not installed in `frontend/package.json`; `solana-transfer.ts` attempted to mimic a transaction object manually, used floating-point `Math.round(parseFloat(...) * 1e9)`, did not check sender balance, did not confirm transactions, and did not reject SPL `tokenAddress` inputs. | Phantom rejects malformed plain objects; potential precision loss or silent native SOL transfer if an SPL token was selected. |
| **ERC-20** | `evm-transfer.ts` omitted an on-chain `decimals()` read and passed a constant `18` to `viemParseUnits`, while using `parseFloat` for amount validation and manual hex concatenation for `transfer(address,uint256)` calldata. | Severe amount miscalculation for 6-decimal tokens (e.g., USDC, USDT) and non-18-decimal ERC-20s; `waitForEvmReceipt` also returned `'confirmed'` on RPC error/timeout. |
| **TON** | `TonWalletProvider` trusted `localStorage` (`horizonx_ton_connected`) as proof of connection on mount without calling `bridge.restoreConnection()` or checking `bridge.account`, and `disconnect()` did not clear state inside a `finally` block. | Manually crafted `localStorage` entries, disconnected wallets, or unavailable bridges produced a false connected wallet state. |

---

## 4. Files Inspected and Modified

### Modified / Added Files
- `frontend/package.json` — Added `@solana/web3.js` (`^1.98.0`, resolved `1.99.0`) and registered `phase2-web3-correctness.test.ts` in `scripts.test`.
- `frontend/package-lock.json` — Updated lockfile for `@solana/web3.js`.
- `frontend/src/web3/services/transfers/solana-transfer.ts` — Rewrote transfer construction, validation, signing, and confirmation using `@solana/web3.js`.
- `frontend/src/web3/services/transfers/evm-transfer.ts` — Added `getErc20TokenDecimals`, `formatErc20Amount`, `erc20Abi` encoding, strict amount validation, and safer `waitForEvmReceipt`.
- `frontend/src/web3/providers/ton/ton-session.ts` — New module for bridge-verified TON session restoration (`verifyAndRestoreTonSession`) and cleanup (`clearTonPersistedSession`).
- `frontend/src/web3/providers/ton/ton-provider.tsx` — Integrated verified session restoration, bridge event listeners (`connect`/`disconnect`), and `finally`-guaranteed disconnect cleanup.
- `frontend/src/web3/providers/tron/tron-provider.tsx` — Cross-chain regression fix: removed unverified `localStorage` fallback restoration when TronLink/TronWeb is absent.
- `frontend/src/web3/services/transfers/ton-transfer.ts` — Cross-chain regression fix: added guard rejecting unsupported Jetton `tokenAddress` transfers.
- `frontend/src/web3/services/transfers/tron-transfer.ts` — Cross-chain regression fix: added guard rejecting unsupported TRC-20 `tokenAddress` transfers.
- `frontend/src/tests/phase2-web3-correctness.test.ts` — Added unit tests for Solana, ERC-20, and TON remediations.
- `docs/PHASE_2_WEB3_CORRECTNESS_REMEDIATION_REPORT.md` — This remediation report.

### Inspected (No Changes Required)
- `frontend/src/web3/providers/solana/solana-provider.tsx`
- `frontend/src/web3/config/solana.config.ts`
- `frontend/src/web3/config/evm.config.ts`
- `frontend/src/web3/config/ton.config.ts`
- `frontend/src/web3/services/balances/evm-balance.ts`
- `frontend/src/web3/services/balances/solana-balance.ts`
- `frontend/src/web3/providers/evm/evm-provider.tsx`
- `frontend/src/web3/providers/multi-wallet-provider.tsx`
- `frontend/src/web3/hooks/use-multi-wallet.ts`
- `frontend/src/web3/utils/formatters.ts`
- `frontend/src/web3/utils/address-validation.ts`
- `frontend/src/components/modals/send-transaction-modal.tsx`

---

## 5. Exact Implementation Changes

### A. Solana (`solana-transfer.ts`)
- Installed `@solana/web3.js@^1.98.0` (compatible with Phantom `signAndSendTransaction(Transaction)` and React 19 / Vite 7).
- Constructed a real `Transaction({ feePayer: fromPubkey, blockhash, lastValidBlockHeight })` with `SystemProgram.transfer({ fromPubkey, toPubkey, lamports })`.
- Validated sender and recipient with both `validateAddress('solana', ...)` and `new PublicKey(...)`.
- Parsed SOL amounts using `parseUnits(trimmed, 9)` with strict regex `/^\d+(\.\d+)?$/` and max-9-decimal enforcement.
- Checked `connection.getBalance(fromPubkey, 'confirmed')` against `lamports + estimatedFeeLamports`.
- Supported both `phantom.signAndSendTransaction(transaction)` and `phantom.signTransaction(transaction)` + `connection.sendRawTransaction(...)`.
- Confirmed transactions via `connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')`, explicitly handling `confirmation.value.err`, `TransactionExpiredBlockheightExceededError`, RPC failures, and Phantom rejections.
- Added an explicit guard rejecting `params.tokenAddress` so SPL tokens cannot silently trigger a native SOL transfer.

### B. ERC-20 (`evm-transfer.ts`)
- Implemented `getErc20TokenDecimals(tokenAddress, client)` using `client.readContract({ address, abi: erc20Abi, functionName: 'decimals' })` and validating integer bounds `0 <= decimals <= 77`.
- Removed the hardcoded `18` in `sendEvmTransfer`; ERC-20 transfers now query `decimals()`, parse with `viemParseUnits(trimmed, decimals)`, and encode calldata via `encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [recipient, tokenAmountBaseUnits] })`.
- Enforced strict decimal validation (`POSITIVE_DECIMAL_REGEX` and `fraction.length <= decimals`), rejecting malformed strings (e.g., `"1.5abc"`) and over-precision amounts.
- Preserved native ETH transfers (`!params.tokenAddress`) using 18-decimal `wei` without querying `decimals()`.
- Updated `waitForEvmReceipt` to return `'pending'` instead of `'confirmed'` when receipt polling fails or times out.

### C. TON (`ton-session.ts` & `ton-provider.tsx`)
- Created `verifyAndRestoreTonSession(bridge, storage)` which:
  - Rejects missing, boolean-string (`'true'`/`'false'`), or invalid TON addresses in `localStorage` and clears the key.
  - Returns `'disconnected'` and clears `localStorage` when `bridge` is `null`.
  - Calls `bridge.restoreConnection()` (or checks `bridge.account` if `restoreConnection` is absent), extracts and validates the TON address, rejects TON Mainnet (`-239` / `'mainnet'`), and only then returns `{ status: 'connected', address }`.
- Updated `TonWalletProvider` to use `verifyAndRestoreTonSession`, listen to bridge `connect`/`disconnect` events via `bridge.listen`, and execute `clearTonPersistedSession` with state reset in `finally`.

### D. Cross-Chain Regression Fixes
- **`tron-provider.tsx`:** Removed the unverified `else if (wasConnected && wasConnected !== 'false')` fallback so TRON only restores when `tronLink?.tronWeb?.defaultAddress?.base58` is actively present.
- **`ton-transfer.ts` & `tron-transfer.ts`:** Added explicit guards rejecting `params.tokenAddress` so Jetton/TRC-20 selections cannot silently send native TON/TRX.

---

## 6. Security and Correctness Improvements

- Eliminated false-positive wallet authentication states on TON and TRON from forged or stale `localStorage` entries.
- Eliminated 10^12× scaling errors for 6-decimal ERC-20 tokens (USDC, USDT) and prevented silent 18-decimal fallback on RPC failure.
- Eliminated invalid plain-object transaction payloads for Phantom on Solana and added pre-flight balance/fee checks and on-chain confirmation checks.
- Prevented accidental native-currency transfers when a token address is passed to Solana, TON, or TRON native transfer services.

---

## 7. Test Cases and Actual Results

All unit tests use mocked blockchain RPCs and mocked wallet providers (`SolanaConnectionLike`, `SolanaPhantomProvider`, `EvmPublicClientLike`, `Eip1193Provider`, `GramWalletBridge`, `StorageLike`). No live on-chain transactions were broadcast.

### `src/tests/phase2-web3-correctness.test.ts` (Executed — Passed)
- **Solana (6 test groups):**
  - Genuine `Transaction` construction with `feePayer`, `recentBlockhash`, `lastValidBlockHeight`, `SystemProgram.transfer`, sender/recipient keys, and exact `1_250_000_000n` lamports for `1.25 SOL`.
  - Phantom signing rejection handling.
  - RPC `getLatestBlockhash` failure handling.
  - On-chain confirmation `err` failure handling.
  - `TransactionExpiredBlockheightExceededError` handling.
  - Insufficient SOL balance and invalid recipient address rejection.
- **ERC-20 (6 test groups):**
  - On-chain `decimals()` retrieval (`6` and `18`) and matching `formatErc20Amount` output.
  - 6-decimal transfer (`USDC`, `10.5` -> `10_500_000n` decoded from calldata).
  - 18-decimal transfer (`LINK`, `1.5` -> `1_500_000_000_000_000_000n` decoded from calldata).
  - Malformed (`"1.5abc"`) and over-precision (`"1.1234567"` for 6 decimals) amount rejection.
  - RPC failure on `decimals()` fails explicitly without falling back to `18`.
  - Native ETH transfer regression (`0.25 ETH` via `value` without calling `decimals()`).
- **TON (6 test groups):**
  - Valid session restoration via `bridge.restoreConnection()`.
  - Rejection and cleanup of invalid/crafted `localStorage` entries.
  - Disconnected state when `bridge` is unavailable (`null`).
  - Disconnected state when bridge returns `false`.
  - Rejection of expired session (`restoreConnection` throws) and TON Mainnet (`-239`).
  - `clearTonPersistedSession` clears `localStorage` even when `bridge.disconnect()` throws.

### Existing Web3 Regression Suites (Executed — Passed)
- `src/tests/multi-chain-wallet-isolation.test.ts` — Passed.
- `src/tests/multi-chain-transfers-and-history.test.ts` — Passed.

---

## 8. Build and TypeScript Verification Results

- **Production Build (`cd frontend && npm run build`):** Succeeded (`vite v7.3.7`, built in 48.05s, exit code 0).
- **TypeScript (`cd frontend && npm run typecheck`):** Zero errors in `src/web3/` and all Phase 2 modified/created files. *(5 pre-existing unrelated TypeScript errors exist in `src/components/explore/discovery/opportunities.tsx`, `src/pages/airdrops/campaigns/_id/page.tsx`, `src/pages/airdrops/my/_id/page.tsx`, `src/pages/airdrops/my/page.tsx`, and `src/pages/tokens/_id/page.tsx`.)*

---

## 9. Remaining Limitations

- Automated tests verify transaction construction, encoding, error handling, and session verification using mocked providers/RPCs; live browser wallet signing (Phantom, MetaMask, Gram Wallet, TronLink) on testnets was not executed in this headless environment.
- SPL token (Solana), Jetton (TON), and TRC-20 (TRON) token transfers are explicitly guarded against rather than implemented, as only native transfers are supported on those three chains in the current architecture.

---

## 10. Final Phase 2 Completion Status

**COMPLETE.** All Phase 2 requirements, cross-chain regression checks, unit tests, and production build verifications are complete.

