# HorizonX wallet popups: UI redesign report

## Summary of UI changes

**Connect Wallet popup**
- New 440px modal (bottom sheet on phones) with a lavender wash behind the header and a four-segment connection meter (n of 4) in place of the old text badge.
- Wallets are large, whole-row buttons: logo tile, wallet name, network, and a status tag (Recommended, Installed, Connected). Connected rows show the short address and a Manage button.
- Per-ecosystem views (Solana, TON, TRON) have a back button, segmented method switch, framed QR panel with numbered steps, "other compatible wallets" rows, and a TRON install guide with Check again.
- Error banner now has Try again and Dismiss. Pending banner has a spinner and Cancel. Busy rows show a subtle sweep.
- Demo mode is a distinct dashed amber card labelled Simulated / Active.

**Connected Wallet popup**
- Network rail (EVM, Solana, TON, TRON) with connected dots replaces the On/Off tabs.
- Identity card: generated avatar (derived from the address), chain badge, wallet name, network tag, short address, copy and explorer buttons.
- Balance sits in the same card with a refresh button. Send / Receive are full-width actions. Disconnect is a pinned footer.
- Overview / Tokens / History tabs. Overview now lists wallet, network, chain ID, native asset, full address. Tokens and History use consistent rows; history shows relative time, status tag, and a loading skeleton.
- Demo bar clearly marks DEMO and labels the balance "(Simulated)".
- Presentation of existing data added: wrong-network notice (`isUnsupportedNetwork`) and wallet error notice with Dismiss (`error`, `clearError`).

**Navbar:** the connected wallet button shows the generated avatar instead of a dot.

## Files created
- `src/components/modals/wallet-ui.tsx` (presentation-only components)
- `src/styles/wallet-modals.css` (scoped to `.hx-w-shell`; Send/Receive modals are unaffected)
- `HORIZONX_WALLET_UI_REDESIGN_REPORT.md`

## Files modified
- `src/components/modals/connect-wallet-modal.tsx` (imports, option table, JSX)
- `src/components/modals/wallet-details-modal.tsx` (imports, JSX)
- `src/components/layout/top-nav.tsx` (one import, avatar in place of a dot)
- `src/styles/globals.css` (one `@import` line)

## Functionality preservation (from code inspection and diff)
- Connect modal: the state, effects, extension detection, QR payload builders and all handlers (lines 90-228 of the original) are byte-identical, except one line that now also reads `demoAddress` from the existing `useWallet()` context. This replaces a hardcoded demo address string in the label.
- Details modal: the TronLink check, state, history loading, copy, disconnect and connect handlers (original lines 48-203) are byte-identical.
- Same call sites for `multiWallet.{solana,ton,tron}.connect()`, `openReownAppKit`, `connectDemo` / `disconnectDemo`, `activeWallet.disconnect()` / `refreshBalance()`, the four history fetchers, and the SEND/RECEIVE/WALLET_DETAILS/CONNECT_WALLET modal openers.
- Retry buttons call the existing `handleExecuteConnect`. No hooks, contexts, providers, or config were touched. QR and demo wallet are retained.

## Tests actually performed
- TypeScript syntax parse of all four changed TSX files: no errors.
- TypeScript pass for undefined names and unused imports: none found.
- Line diff of the preserved logic blocks against the originals; handler reference counts compared (see above).
- CSS brace balance check.
- ZIP integrity test and file-list comparison against the original ZIP.

## Known limitations
- **Not run or visually verified.** `node_modules` is absent and the sandbox has no network, so the app was not built or launched and `vite build` / full `tsc` / ESLint were not run. A full type-check against React, wagmi and Reown types was therefore not possible. Please run `npm install && npm run build` before merging.
- **Desktop and mobile layout was reviewed by reading the CSS only.** No browser was available to render it, so spacing and the phone bottom-sheet behaviour are unverified visually.
- **No real wallet connection was exercised** (no wallet in the environment); behaviour is preserved by code inspection only.
- **Reference research was limited:** Uniswap's app is JavaScript-only and Phantom's site is a marketing page, so neither wallet popup could be viewed; Rainbow was not fetched. Design decisions drew on general knowledge of those products' patterns, not observation.
- Solflare and MyTonWallet use initials tiles because no logo assets exist in the project.
- Phantom and TronLink logos fill their tiles because the bundled SVGs include their own rounded backgrounds.
