import React, { useState, useEffect } from "react";
import { useModal } from "@/contexts/modal-context";
import { useWallet } from "@/contexts/wallet-context";
import { useMultiWallet } from "@/web3";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  ArrowLeft,
  Copy,
  Check,
  LogOut,
  ExternalLink,
  Send,
  QrCode,
  AlertCircle,
  RotateCw,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  Coins,
  Loader2,
  RefreshCw,
  Sparkles,
  Download,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { SUPPORTED_TESTNETS } from "@/web3/config/networks";
import { fetchEvmTransactionHistory } from "@/web3/services/transactions/evm-history";
import { fetchSolanaTransactionHistory } from "@/web3/services/transactions/solana-history";
import { fetchTonTransactionHistory } from "@/web3/services/transactions/ton-history";
import { fetchTronTransactionHistory } from "@/web3/services/transactions/tron-history";
import type { BlockchainEcosystem } from "@/web3/types/wallet.types";
import type { TransactionRecord } from "@/web3/types/transaction.types";
import {
  ECOSYSTEM_META,
  ECOSYSTEM_ORDER,
  EcosystemLogo,
  Identicon,
  IconButton,
  LogoTile,
  ModalHeaderBar,
  Notice,
  Pill,
  formatTxTime,
  shortenMiddle,
} from "./wallet-ui";

/** Fallback label used only when a wallet has not reported its own name yet. */
const DEFAULT_WALLET_NAMES: Record<BlockchainEcosystem, string> = {
  evm: "MetaMask",
  solana: "Phantom",
  ton: "Gram Wallet",
  tron: "TronLink",
};

function checkTronLinkInstalled(): boolean {
  if (typeof window === "undefined") return false;
  const anyWin = window as unknown as {
    tronLink?: { ready?: boolean };
    tronWeb?: { ready?: boolean; defaultAddress?: unknown };
  };
  return Boolean(anyWin?.tronLink || anyWin?.tronWeb);
}

export function WalletDetailsModal() {
  const { isOpen, closeModal, openModal, modalProps } = useModal();
  const { isDemoActive, demoAddress, balance: demoBalance, disconnectDemo } = useWallet();
  const multiWallet = useMultiWallet();

  const initialEcosystem = (modalProps?.ecosystem as BlockchainEcosystem) || "evm";
  const [selectedEcosystem, setSelectedEcosystem] = useState<BlockchainEcosystem>(initialEcosystem);

  useEffect(() => {
    if (modalProps?.ecosystem) {
      setSelectedEcosystem(modalProps.ecosystem as BlockchainEcosystem);
    }
  }, [modalProps?.ecosystem]);

  const activeWallet = multiWallet[selectedEcosystem];
  const networkConfig = SUPPORTED_TESTNETS[selectedEcosystem];

  const [activeTab, setActiveTab] = useState<"overview" | "tokens" | "history">("overview");
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<TransactionRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const open = isOpen("WALLET_DETAILS");

  // Load transaction history when history tab is selected or address changes
  useEffect(() => {
    if (!open || activeTab !== "history" || !activeWallet.address) return;

    let isCancelled = false;
    setIsLoadingHistory(true);

    async function loadHistory() {
      try {
        let records: TransactionRecord[] = [];
        if (selectedEcosystem === "evm") {
          records = await fetchEvmTransactionHistory(activeWallet.address!);
        } else if (selectedEcosystem === "solana") {
          records = await fetchSolanaTransactionHistory(activeWallet.address!);
        } else if (selectedEcosystem === "ton") {
          records = await fetchTonTransactionHistory(activeWallet.address!);
        } else if (selectedEcosystem === "tron") {
          records = await fetchTronTransactionHistory(activeWallet.address!);
        }
        if (!isCancelled) setHistory(records);
      } catch {
        if (!isCancelled) setHistory([]);
      } finally {
        if (!isCancelled) setIsLoadingHistory(false);
      }
    }

    loadHistory();
    return () => {
      isCancelled = true;
    };
  }, [open, activeTab, selectedEcosystem, activeWallet.address]);

  const handleCopy = () => {
    if (activeWallet.address) {
      navigator.clipboard.writeText(activeWallet.address);
      setCopied(true);
      toast.success("Address Copied", {
        description: `${networkConfig.shortName} address copied to clipboard`,
      });
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDisconnect = async () => {
    await activeWallet.disconnect();
    toast.info("Wallet Disconnected", {
      description: `${networkConfig.shortName} connection has been disconnected.`,
    });
  };

  const [isTronDetected, setIsTronDetected] = useState<boolean>(checkTronLinkInstalled);

  useEffect(() => {
    if (open) {
      setIsTronDetected(checkTronLinkInstalled());
    }
  }, [open, selectedEcosystem]);

  const handleCheckTronAgain = () => {
    const installed = checkTronLinkInstalled();
    setIsTronDetected(installed);
    if (installed) {
      toast.success("TronLink Detected", {
        description: "TronLink extension found! You can now connect to TRON Shasta.",
      });
    } else {
      toast.info("TronLink Not Detected", {
        description: "TronLink was not detected. Please make sure the extension is enabled.",
      });
    }
  };

  const handleConnectEcosystem = async () => {
    if (selectedEcosystem === "evm") {
      // Same HorizonX connection view as every other wallet; Back returns to this screen.
      openModal("CONNECT_WALLET", { ecosystem: "evm", returnTo: "WALLET_DETAILS" });
      return;
    }
    if (selectedEcosystem === "ton") {
      // Never use manual address prompt! Open the shared TON Connect modal experience
      openModal("CONNECT_WALLET", { ecosystem: "ton", returnTo: "WALLET_DETAILS" });
      return;
    }
    if (selectedEcosystem === "solana") {
      const anyWin = window as unknown as { phantom?: { solana?: { isPhantom?: boolean } }; solana?: { isPhantom?: boolean } };
      const hasPhantom = Boolean(anyWin?.phantom?.solana?.isPhantom || anyWin?.solana?.isPhantom);
      if (hasPhantom) {
        try {
          await activeWallet.connect();
          toast.success("Phantom Connected", {
            description: "Connected to Solana Devnet",
          });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Connection failed";
          if (!/reject|cancel|denied/i.test(msg)) {
            toast.error("Solana Connection", { description: msg });
          }
        }
      } else {
        openModal("CONNECT_WALLET", { ecosystem: "solana", returnTo: "WALLET_DETAILS" });
      }
      return;
    }
    if (selectedEcosystem === "tron") {
      if (!isTronDetected) {
        openModal("CONNECT_WALLET", { ecosystem: "tron", returnTo: "WALLET_DETAILS" });
        return;
      }
      try {
        await activeWallet.connect();
        toast.success("TronLink Connected", {
          description: "Connected to TRON Shasta Testnet",
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Connection failed";
        if (!/reject|cancel|denied/i.test(msg)) {
          toast.error("TRON Connection", { description: msg });
        }
      }
    }
  };


  // ---------------------------------------------------------------------------
  // Presentation-only derived values
  // ---------------------------------------------------------------------------
  const ecoMeta = ECOSYSTEM_META[selectedEcosystem];
  const walletLabel = activeWallet.walletName || DEFAULT_WALLET_NAMES[selectedEcosystem];
  const addressValue = activeWallet.address || "";
  const addressShort = activeWallet.shortAddress || shortenMiddle(addressValue);

  const tronInstallGuide = (
    <div className="hx-w-card" style={{ width: "100%", textAlign: "left" }}>
      <Notice tone="danger" icon={<AlertCircle />} title="TronLink wallet not detected">
        The TronLink browser extension is required to connect to TRON Shasta testnet.
      </Notice>
      <ol className="hx-w-steps" aria-label="Installation steps">
        <li>
          <span>Install TronLink from the official Chrome Web Store.</span>
        </li>
        <li>
          <span>
            In TronLink, switch your network node to <strong>Shasta Testnet</strong>.
          </span>
        </li>
        <li>
          <span>
            Return to HorizonX and select <strong>Check again</strong>.
          </span>
        </li>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <a
          className="hx-w-btn hx-w-btn-primary"
          style={{ flex: "1 1 auto" }}
          href="https://chromewebstore.google.com/detail/tronlink/ibnejdfjmmkpcnlpebklmnkoeoihofec"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Download className="h-4 w-4" /> Install TronLink
        </a>
        <button type="button" className="hx-w-btn hx-w-btn-outline" onClick={handleCheckTronAgain}>
          <RefreshCw className="h-3.5 w-3.5" /> Check again
        </button>
        <a
          className="hx-w-btn hx-w-btn-ghost"
          href="https://www.tronlink.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Official site <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(val) => !val && closeModal()}>
      <DialogContent showCloseButton={false} className="hx-wallet-modal-content hx-w-shell">
        <ModalHeaderBar
          leading={
            <button
              type="button"
              className="hx-w-back"
              onClick={() => openModal("CONNECT_WALLET")}
              aria-label="Back to wallet overview"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          }
          title="Wallet"
          description={`${walletLabel} · ${networkConfig.networkName}`}
          trailing={<Pill tone="accent">{networkConfig.shortName}</Pill>}
          onClose={closeModal}
        />

        <div className="hx-w-body">
          <div className="hx-w-view">
            {/* Demo identification (existing demo wallet, clearer presentation) */}
            {isDemoActive && (
              <div className="hx-w-demobar">
                <span className="hx-w-demo-icon">
                  <Sparkles className="h-[18px] w-[18px]" />
                </span>
                <div className="hx-w-demobar-text">
                  <p className="hx-w-demobar-title">
                    Demo mode
                    <Pill tone="warn" dot pulse>
                      Demo active
                    </Pill>
                  </p>
                  <p className="hx-w-demobar-sub" title={demoAddress}>
                    {shortenMiddle(demoAddress)} · {demoBalance} ETH (Simulated)
                  </p>
                </div>
                <button
                  type="button"
                  className="hx-w-btn hx-w-btn-warn hx-w-btn-sm"
                  onClick={() => disconnectDemo()}
                >
                  Disconnect Demo Wallet
                </button>
              </div>
            )}

            {/* Network rail: one tab per supported ecosystem */}
            <div className="hx-w-chains" role="tablist" aria-label="Network">
              {ECOSYSTEM_ORDER.map((eco) => {
                const w = multiWallet[eco];
                const isSelected = selectedEcosystem === eco;
                return (
                  <button
                    key={eco}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className="hx-w-chain"
                    data-active={isSelected || undefined}
                    data-connected={w.isConnected || undefined}
                    onClick={() => setSelectedEcosystem(eco)}
                  >
                    <EcosystemLogo eco={eco} className="" />
                    <span>{ECOSYSTEM_META[eco].label}</span>
                    <i className="hx-w-chain-dot" aria-hidden="true" />
                    <span className="sr-only">{w.isConnected ? "Connected" : "Not connected"}</span>
                  </button>
                );
              })}
            </div>

            {!activeWallet.isConnected ? (
              /* --------------------------- Not connected --------------------------- */
              <div className="hx-w-offline">
                <LogoTile brand={ecoMeta.brand} size="lg" bleed={ecoMeta.bleed}>
                  <EcosystemLogo eco={selectedEcosystem} className="" />
                </LogoTile>
                <div>
                  <h3>{networkConfig.networkName} not connected</h3>
                  <p>
                    Connect {walletLabel} to manage your testnet balance, send and receive assets, and view
                    transaction history.
                  </p>
                </div>

                {selectedEcosystem === "tron" && !isTronDetected ? (
                  tronInstallGuide
                ) : (
                  <button
                    type="button"
                    className="hx-w-btn hx-w-btn-primary"
                    onClick={handleConnectEcosystem}
                    disabled={activeWallet.isConnecting}
                  >
                    {activeWallet.isConnecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wallet className="h-4 w-4" />
                    )}
                    Connect {walletLabel}
                  </button>
                )}
              </div>
            ) : (
              <>
                {activeWallet.isUnsupportedNetwork && (
                  <Notice tone="warn" role="alert" icon={<AlertCircle />} title="Unsupported network">
                    Switch your wallet to {networkConfig.networkName} to continue.
                  </Notice>
                )}
                {activeWallet.error && (
                  <Notice
                    tone="danger"
                    role="alert"
                    icon={<AlertCircle />}
                    title="Wallet error"
                    actions={
                      <button
                        type="button"
                        className="hx-w-btn hx-w-btn-ghost hx-w-btn-sm"
                        onClick={() => activeWallet.clearError()}
                      >
                        Dismiss
                      </button>
                    }
                  >
                    {activeWallet.error}
                  </Notice>
                )}

                {/* Identity + balance */}
                <section className="hx-w-id" aria-label="Wallet identity">
                  <div className="hx-w-id-top">
                    <div className="hx-w-avatar">
                      <Identicon seed={addressValue} size={54} />
                      <span className="hx-w-avatar-badge">
                        <EcosystemLogo eco={selectedEcosystem} className="" />
                      </span>
                    </div>
                    <div className="hx-w-id-main">
                      <div className="hx-w-id-name">
                        <span>{walletLabel}</span>
                        {activeWallet.isUnsupportedNetwork ? (
                          <Pill tone="danger">Wrong network</Pill>
                        ) : (
                          <Pill tone="ok" dot pulse>
                            {networkConfig.shortName}
                          </Pill>
                        )}
                      </div>
                      <div className="hx-w-id-addr">
                        <span className="hx-w-mono" title={addressValue}>
                          {addressShort}
                        </span>
                        <IconButton
                          label={copied ? "Address copied" : "Copy address"}
                          tone={copied ? "success" : "default"}
                          onClick={handleCopy}
                        >
                          {copied ? <Check /> : <Copy />}
                        </IconButton>
                        <IconButton label="View on explorer" href={networkConfig.explorerAddressUrl(addressValue)}>
                          <ExternalLink />
                        </IconButton>
                      </div>
                    </div>
                  </div>

                  <div className="hx-w-balance">
                    <div style={{ minWidth: 0 }}>
                      <span className="hx-w-balance-label">Testnet balance</span>
                      <div className="hx-w-balance-value">
                        <span className="hx-w-balance-num">{activeWallet.nativeBalance}</span>
                        <span className="hx-w-balance-sym">{activeWallet.nativeSymbol}</span>
                      </div>
                    </div>
                    <IconButton label="Refresh balance" onClick={() => activeWallet.refreshBalance()}>
                      <RotateCw />
                    </IconButton>
                  </div>
                </section>

                {/* Quick actions */}
                <div className="hx-w-actions">
                  <button
                    type="button"
                    className="hx-w-action is-primary"
                    onClick={() => {
                      closeModal();
                      openModal("SEND_TRANSACTION", { ecosystem: selectedEcosystem });
                    }}
                  >
                    <Send /> Send {activeWallet.nativeSymbol}
                  </button>
                  <button
                    type="button"
                    className="hx-w-action"
                    onClick={() => {
                      closeModal();
                      openModal("RECEIVE_TRANSACTION", { ecosystem: selectedEcosystem });
                    }}
                  >
                    <QrCode /> Receive {activeWallet.nativeSymbol}
                  </button>
                </div>

                {/* Tabs: Overview / Tokens / History */}
                <div className="hx-w-tabs" role="tablist" aria-label="Wallet sections">
                  <button
                    type="button"
                    role="tab"
                    className="hx-w-tab"
                    aria-selected={activeTab === "overview"}
                    onClick={() => setActiveTab("overview")}
                  >
                    Overview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="hx-w-tab"
                    aria-selected={activeTab === "tokens"}
                    onClick={() => setActiveTab("tokens")}
                  >
                    Tokens
                    <span className="hx-w-tab-count">{activeWallet.tokens.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="hx-w-tab"
                    aria-selected={activeTab === "history"}
                    onClick={() => setActiveTab("history")}
                  >
                    History
                  </button>
                </div>

                {activeTab === "overview" ? (
                  <div className="hx-w-kv">
                    <div className="hx-w-kv-row">
                      <span className="hx-w-kv-key">Wallet</span>
                      <span className="hx-w-kv-val">{walletLabel}</span>
                    </div>
                    <div className="hx-w-kv-row">
                      <span className="hx-w-kv-key">Network</span>
                      <span className="hx-w-kv-val">{networkConfig.networkName}</span>
                    </div>
                    <div className="hx-w-kv-row">
                      <span className="hx-w-kv-key">Chain ID</span>
                      <span className="hx-w-kv-val hx-w-mono">{String(networkConfig.chainId)}</span>
                    </div>
                    <div className="hx-w-kv-row">
                      <span className="hx-w-kv-key">Native asset</span>
                      <span className="hx-w-kv-val">
                        {networkConfig.nativeCurrency.name} ({activeWallet.nativeSymbol})
                      </span>
                    </div>
                    <div className="hx-w-kv-row">
                      <span className="hx-w-kv-key">Address</span>
                      <span className="hx-w-kv-val hx-w-mono">{addressValue}</span>
                    </div>
                  </div>
                ) : activeTab === "tokens" ? (
                  <div className="hx-w-scroll">
                    {activeWallet.tokens.length === 0 ? (
                      <div className="hx-w-empty">
                        <Coins />
                        <strong>No tokens yet</strong>
                        <span>No supported token holdings registered for this testnet.</span>
                      </div>
                    ) : (
                      activeWallet.tokens.map((token) => (
                        <div key={token.address} className="hx-w-asset">
                          <span className="hx-w-asset-ico" aria-hidden="true">
                            {token.logoUrl ? <img src={token.logoUrl} alt="" /> : token.symbol.slice(0, 1)}
                          </span>
                          <div className="hx-w-asset-text">
                            <span className="hx-w-asset-name">{token.name}</span>
                            <span className="hx-w-asset-sub">{token.symbol}</span>
                          </div>
                          <div className="hx-w-asset-amt">
                            {token.balance}
                            <small>{token.symbol}</small>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  /* Transaction history */
                  <div className="hx-w-scroll">
                    {isLoadingHistory ? (
                      <>
                        <span className="sr-only" role="status">
                          Querying testnet explorer...
                        </span>
                        <div className="hx-w-skel" />
                        <div className="hx-w-skel" />
                        <div className="hx-w-skel" />
                      </>
                    ) : history.length === 0 ? (
                      <div className="hx-w-empty">
                        <Clock />
                        <strong>No recent transactions found</strong>
                        <span>
                          Transactions submitted from HorizonX or indexed on {networkConfig.shortName} will appear
                          here.
                        </span>
                      </div>
                    ) : (
                      history.map((tx) => (
                        <div key={tx.hash} className="hx-w-asset">
                          <span
                            className={`hx-w-asset-ico ${tx.direction === "outgoing" ? "is-out" : "is-in"}`}
                            aria-hidden="true"
                          >
                            {tx.direction === "outgoing" ? <ArrowUpRight /> : <ArrowDownLeft />}
                          </span>
                          <div className="hx-w-asset-text">
                            <span className="hx-w-asset-name">
                              <span className="capitalize">{tx.direction} transfer</span>
                              <Pill
                                tone={
                                  tx.status === "confirmed" ? "ok" : tx.status === "failed" ? "danger" : "warn"
                                }
                              >
                                {tx.status}
                              </Pill>
                            </span>
                            <span className="hx-w-asset-sub hx-w-mono" title={tx.hash}>
                              {formatTxTime(tx.timestamp)}
                              {formatTxTime(tx.timestamp) ? " · " : ""}
                              {tx.hash.slice(0, 8)}…{tx.hash.slice(-6)}
                            </span>
                          </div>
                          <div className="hx-w-asset-amt">
                            {tx.direction === "outgoing" ? "-" : "+"}
                            {tx.amount} {tx.assetSymbol}
                            <a href={tx.explorerUrl} target="_blank" rel="noopener noreferrer">
                              Explorer <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {activeWallet.isConnected && (
          <div className="hx-w-footer">
            <button type="button" className="hx-w-btn hx-w-btn-danger hx-w-btn-block" onClick={handleDisconnect}>
              <LogOut className="h-4 w-4" /> Disconnect {walletLabel}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
