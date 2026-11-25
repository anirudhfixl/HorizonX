import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useWallet } from "@/contexts/wallet-context";
import { useModal } from "@/contexts/modal-context";
import { useMultiWallet } from "@/web3";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Wallet,
  Sparkles,
  Loader2,
  AlertCircle,
  ArrowLeft,
  QrCode,
  Laptop,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Info,
  ShieldCheck,
  Download,
} from "lucide-react";
import {
  MetaMaskLogo,
  PhantomLogo,
  GramWalletLogo,
  TronLinkLogo,
  TonkeeperLogo,
} from "@/components/shared/wallet-icons";
import { QrCodeSvg } from "@/web3/utils/qr-code";
import { TON_CONFIG } from "@/web3/config/ton.config";
import type { BlockchainEcosystem } from "@/web3/types/wallet.types";
import { toast } from "sonner";
import {
  ConnectionMeter,
  InitialsTile,
  LogoTile,
  ModalHeaderBar,
  Notice,
  Pill,
  Segmented,
  WalletRow,
  ECOSYSTEM_META,
  ECOSYSTEM_ORDER,
  shortenMiddle,
} from "./wallet-ui";

interface EcosystemOption {
  id: BlockchainEcosystem;
  name: string;
  networkName: string;
  walletName: string;
  brand: string;
  renderIcon: (props: { className?: string }) => React.JSX.Element;
}

const ECOSYSTEM_OPTIONS: EcosystemOption[] = [
  {
    id: "evm",
    name: "Ethereum Sepolia",
    networkName: "Sepolia Testnet (11155111)",
    walletName: "MetaMask",
    brand: ECOSYSTEM_META.evm.brand,
    renderIcon: (props) => <MetaMaskLogo {...props} />,
  },
  {
    id: "solana",
    name: "Solana Devnet",
    networkName: "Devnet Cluster",
    walletName: "Phantom",
    brand: ECOSYSTEM_META.solana.brand,
    renderIcon: (props) => <PhantomLogo {...props} />,
  },
  {
    id: "ton",
    name: "TON Testnet",
    networkName: "Testnet Workchain (-3)",
    walletName: "Gram Wallet",
    brand: ECOSYSTEM_META.ton.brand,
    renderIcon: (props) => <GramWalletLogo {...props} />,
  },
  {
    id: "tron",
    name: "TRON Shasta",
    networkName: "Shasta Testnet (0x94a9059e)",
    walletName: "TronLink",
    brand: ECOSYSTEM_META.tron.brand,
    renderIcon: (props) => <TronLinkLogo {...props} />,
  },
];

/** Header copy for the dedicated per-ecosystem views (presentation only). */
const FLOW_COPY: Record<BlockchainEcosystem, { title: string; description: string; walletName: string }> = {
  evm: { title: "Connect MetaMask", description: "Ethereum Sepolia Testnet (11155111)", walletName: "MetaMask" },
  solana: { title: "Connect Solana", description: "Solana Devnet Cluster", walletName: "Phantom" },
  ton: { title: "Connect TON", description: "TON Testnet Workchain (-3)", walletName: "Gram Wallet" },
  tron: { title: "Connect TRON", description: "TRON Shasta Testnet (0x94a9059e)", walletName: "TronLink" },
};

export function ConnectWalletModal() {
  const { isDemoActive, demoAddress, connectDemo, disconnectDemo } = useWallet();
  const multiWallet = useMultiWallet();
  const { isOpen, closeModal, openModal, modalProps } = useModal();

  // Navigation state: null = 4-ecosystem overview, or dedicated ecosystem connection view
  const [selectedEcoFlow, setSelectedEcoFlow] = useState<BlockchainEcosystem | null>(null);

  // Sub-tabs inside dedicated views
  const [solanaTab, setSolanaTab] = useState<"extension" | "qr">("extension");
  const [tonTab, setTonTab] = useState<"qr" | "wallets">("qr");
  const [evmTab, setEvmTab] = useState<"extension" | "qr">("extension");

  // Error and pending states
  const [connectError, setConnectError] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  // Unique session ID for genuine QR handshake sessions
  const [sessionId] = useState(() => Math.random().toString(36).substring(2, 10) + Date.now().toString(36));

  // Provider detection state
  const [detectedExtensions, setDetectedExtensions] = useState({
    metaMask: false,
    phantom: false,
    gram: false,
    tronLink: false,
  });

  const checkExtensions = useCallback(() => {
    if (typeof window === "undefined") return;
    const anyWin = window as unknown as {
      ethereum?: { isMetaMask?: boolean; providers?: Array<{ isMetaMask?: boolean }> };
      phantom?: { solana?: { isPhantom?: boolean } };
      solana?: { isPhantom?: boolean };
      tonconnect?: { gramwallet?: unknown };
      gramwallet?: unknown;
      gramWallet?: unknown;
      tronWeb?: unknown;
      tronLink?: unknown;
    };

    const eth = anyWin?.ethereum;
    setDetectedExtensions({
      metaMask: Boolean(eth?.isMetaMask === true || eth?.providers?.some((p) => p?.isMetaMask === true)),
      phantom: Boolean(anyWin?.phantom?.solana?.isPhantom === true || anyWin?.solana?.isPhantom === true),
      gram: Boolean(anyWin?.tonconnect?.gramwallet || anyWin?.gramwallet || anyWin?.gramWallet),
      tronLink: Boolean(anyWin?.tronWeb || anyWin?.tronLink),
    });
  }, []);

  const open = isOpen("CONNECT_WALLET");

  // Reset or preset navigation when modal opens/closes
  useEffect(() => {
    if (open) {
      checkExtensions();
      setConnectError(null);
      if (
        modalProps?.ecosystem &&
        (modalProps.ecosystem === "evm" ||
          modalProps.ecosystem === "ton" ||
          modalProps.ecosystem === "tron" ||
          modalProps.ecosystem === "solana")
      ) {
        setSelectedEcoFlow(modalProps.ecosystem as BlockchainEcosystem);
      }
    } else {
      setSelectedEcoFlow(null);
      setConnectError(null);
    }
  }, [open, modalProps?.ecosystem, checkExtensions]);

  useEffect(() => {
    if (!connectError) return;
    const timeoutId = window.setTimeout(() => setConnectError(null), 6000);
    return () => window.clearTimeout(timeoutId);
  }, [connectError]);

  // Genuine QR payloads
  const solanaQrPayload = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://localhost";
    const dappUrl = `${origin}/?cluster=devnet&connect=solana&session=${sessionId}`;
    return `https://phantom.app/ul/browse/${encodeURIComponent(dappUrl)}?ref=${encodeURIComponent(origin)}`;
  }, [sessionId]);

  const tonQrPayload = useMemo(() => {
    const requestPayload = {
      manifestUrl: TON_CONFIG.manifestUrl,
      items: [{ name: "ton_addr" }],
    };
    return `https://connect.gramwallet.io/ton-connect?v=2&id=${sessionId}&r=${encodeURIComponent(JSON.stringify(requestPayload))}`;
  }, [sessionId]);

  const evmQrPayload = useMemo(() => {
    // MetaMask mobile deep link: opens this dApp inside the MetaMask in-app browser,
    // where the normal approval prompt appears. No connection is simulated.
    if (typeof window === "undefined") return "https://metamask.app.link/dapp/horizonx.io";
    return `https://metamask.app.link/dapp/${window.location.host}${window.location.pathname}${window.location.search}`;
  }, []);

  // One unified flow: as soon as the ecosystem being connected reports a live
  // connection (extension approval, QR hand-off or an already-restored session),
  // swap this popup for the Connected Wallet popup. openModal replaces the active
  // modal, so there is never a second dialog on screen.
  const flowConnected = selectedEcoFlow !== null ? multiWallet[selectedEcoFlow].isConnected : false;
  useEffect(() => {
    if (open && selectedEcoFlow !== null && flowConnected) {
      openModal("WALLET_DETAILS", { ecosystem: selectedEcoFlow });
    }
  }, [open, selectedEcoFlow, flowConnected, openModal]);

  // Guards against double submits (e.g. a second MetaMask request while one is pending).
  const connectingRef = useRef<BlockchainEcosystem | null>(null);

  const handleCopyPayload = (text: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedPayload(true);
      toast.success("Connection URI Copied", {
        description: `${label} payload copied to clipboard.`,
      });
      setTimeout(() => setCopiedPayload(false), 2000);
    }
  };

  const handleSelectEcosystem = (eco: BlockchainEcosystem) => {
    setConnectError(null);
    // Every ecosystem (including MetaMask / EVM) opens its dedicated HorizonX connection view
    setSelectedEcoFlow(eco);
  };

  const handleExecuteConnect = async (eco: BlockchainEcosystem) => {
    if (connectingRef.current) return;
    connectingRef.current = eco;
    setConnectError(null);
    try {
      // Success is picked up by the flowConnected effect above, which moves on to Connected Wallet.
      if (eco === "evm") {
        await multiWallet.evm.connect();
      } else if (eco === "solana") {
        await multiWallet.solana.connect();
      } else if (eco === "ton") {
        await multiWallet.ton.connect();
      } else if (eco === "tron") {
        await multiWallet.tron.connect();
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "Connection failed";
      if (
        !/user rejected|rejected|cancelled|canceled|user denied|declined|closed/i.test(raw)
      ) {
        setConnectError(
          eco === "evm" && /provider not found|not found/i.test(raw)
            ? "MetaMask was not detected in this browser. Install the extension or use the Mobile QR option."
            : raw
        );
      }
    } finally {
      connectingRef.current = null;
    }
  };

  const handleDemoConnect = () => {
    connectDemo();
    openModal("WALLET_DETAILS", { ecosystem: "evm", isDemo: true });
  };


  // ---------------------------------------------------------------------------
  // Presentation helpers (no new behaviour: every action calls an existing handler)
  // ---------------------------------------------------------------------------
  const demoShort = shortenMiddle(demoAddress);

  const optionFor = (eco: BlockchainEcosystem) => ECOSYSTEM_OPTIONS.find((o) => o.id === eco)!;

  const renderTile = (eco: BlockchainEcosystem, size: "sm" | "md" | "lg" = "md") => {
    const opt = optionFor(eco);
    return (
      <LogoTile brand={opt.brand} size={size} bleed={ECOSYSTEM_META[eco].bleed}>
        {opt.renderIcon({ className: "" })}
      </LogoTile>
    );
  };

  const handleBack = () => {
    setConnectError(null);
    if (modalProps?.returnTo === "WALLET_DETAILS") {
      openModal("WALLET_DETAILS", { ecosystem: selectedEcoFlow });
    } else {
      setSelectedEcoFlow(null);
    }
  };

  const errorNotice = connectError ? (
    <Notice
      tone="danger"
      role="alert"
      icon={<AlertCircle />}
      title="Connection failed"
      actions={
        <>
          {selectedEcoFlow !== null && (
            <button
              type="button"
              className="hx-w-btn hx-w-btn-outline hx-w-btn-sm"
              onClick={() => handleExecuteConnect(selectedEcoFlow)}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </button>
          )}
          <button type="button" className="hx-w-btn hx-w-btn-ghost hx-w-btn-sm" onClick={() => setConnectError(null)}>
            Dismiss
          </button>
        </>
      }
    >
      {connectError}
    </Notice>
  ) : null;

  const pendingNotice = (title: string, text: string, onCancel: () => void) => (
    <Notice
      tone="accent"
      role="status"
      icon={<Loader2 className="animate-spin" />}
      title={title}
      actions={
        <button type="button" className="hx-w-btn hx-w-btn-ghost hx-w-btn-sm" onClick={onCancel}>
          Cancel
        </button>
      }
    >
      {text}
    </Notice>
  );

  const connectButton = (eco: BlockchainEcosystem, connecting: boolean) => (
    <button
      type="button"
      className="hx-w-btn hx-w-btn-primary hx-w-btn-sm"
      disabled={connecting}
      onClick={() => handleExecuteConnect(eco)}
    >
      {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {connecting ? "Connecting" : "Connect"}
    </button>
  );

  const externalLink = (href: string, label: string, kind: "outline" | "ghost" = "outline") => (
    <a
      className={`hx-w-btn hx-w-btn-${kind} hx-w-btn-sm`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label} <ExternalLink className="h-3 w-3" />
    </a>
  );

  const installedPill = (detected: boolean) =>
    detected ? (
      <Pill tone="ok" dot>
        Installed
      </Pill>
    ) : (
      <Pill>Not installed</Pill>
    );

  const renderQrPanel = (opts: {
    payload: string;
    title: string;
    text: string;
    copyLabel: string;
    copyButton: string;
    steps: React.ReactNode[];
  }) => (
    <>
      <div className="hx-w-qr">
        <div className="hx-w-qr-frame">
          <QrCodeSvg value={opts.payload} size={190} />
        </div>
        <div>
          <p className="hx-w-qr-title">{opts.title}</p>
          <p className="hx-w-qr-text">{opts.text}</p>
        </div>
        <button
          type="button"
          className="hx-w-btn hx-w-btn-outline hx-w-btn-sm"
          onClick={() => handleCopyPayload(opts.payload, opts.copyLabel)}
        >
          {copiedPayload ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedPayload ? "Copied" : opts.copyButton}
        </button>
      </div>
      <ol className="hx-w-steps" aria-label="How to connect with QR">
        {opts.steps.map((step, i) => (
          <li key={i}>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={(val) => !val && closeModal()}>
      <DialogContent showCloseButton={false} className="hx-wallet-modal-content hx-w-shell">
        {selectedEcoFlow !== null ? (
          <>
            {/* ===================================================================== */}
            {/* Dedicated ecosystem flow: Solana / TON / TRON                          */}
            {/* ===================================================================== */}
            <ModalHeaderBar
              leading={
                <>
                  <button type="button" className="hx-w-back" onClick={handleBack} aria-label="Back">
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {renderTile(selectedEcoFlow, "sm")}
                </>
              }
              title={FLOW_COPY[selectedEcoFlow].title}
              description={FLOW_COPY[selectedEcoFlow].description}
              onClose={closeModal}
            />

            <div className="hx-w-body">
              <div className="hx-w-view" key={`flow-${selectedEcoFlow}`}>
                {errorNotice}

                {/* ------------------------- MetaMask / EVM ------------------------ */}
                {selectedEcoFlow === "evm" && (
                  <>
                    <Segmented
                      label="MetaMask connection method"
                      value={evmTab}
                      onChange={setEvmTab}
                      options={[
                        { value: "extension", label: "Browser extension", icon: <Laptop /> },
                        { value: "qr", label: "Mobile QR", icon: <QrCode /> },
                      ]}
                    />

                    {evmTab === "extension" ? (
                      <>
                        <div className="hx-w-list">
                          <WalletRow
                            leading={renderTile("evm")}
                            title="MetaMask"
                            status={installedPill(detectedExtensions.metaMask)}
                            subtitle={
                              detectedExtensions.metaMask ? (
                                <span className="is-ok">Extension detected</span>
                              ) : (
                                "MetaMask browser extension"
                              )
                            }
                            busy={multiWallet.evm.isConnecting}
                            trailing={
                              detectedExtensions.metaMask
                                ? connectButton("evm", multiWallet.evm.isConnecting)
                                : externalLink("https://metamask.io/download/", "Install")
                            }
                          />
                        </div>

                        {!detectedExtensions.metaMask && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" className="hx-w-btn hx-w-btn-outline hx-w-btn-sm" onClick={checkExtensions}>
                              <RefreshCw className="h-3.5 w-3.5" /> Check again
                            </button>
                          </div>
                        )}

                        {multiWallet.evm.isConnecting &&
                          pendingNotice(
                            "Waiting for MetaMask",
                            "Approve the connection request in the MetaMask popup.",
                            () => multiWallet.evm.clearError()
                          )}
                      </>
                    ) : (
                      renderQrPanel({
                        payload: evmQrPayload,
                        title: "Scan with MetaMask mobile",
                        text: "Open HorizonX inside MetaMask and connect on Ethereum Sepolia.",
                        copyLabel: "MetaMask connection",
                        copyButton: "Copy connection link",
                        steps: [
                          "Open your phone camera.",
                          "Scan the code to open HorizonX inside MetaMask.",
                          "Approve the connection on Ethereum Sepolia.",
                        ],
                      })
                    )}
                  </>
                )}

                {/* ---------------------------- Solana ---------------------------- */}
                {selectedEcoFlow === "solana" && (
                  <>
                    <Segmented
                      label="Solana connection method"
                      value={solanaTab}
                      onChange={setSolanaTab}
                      options={[
                        { value: "extension", label: "Browser extension", icon: <Laptop /> },
                        { value: "qr", label: "Mobile QR", icon: <QrCode /> },
                      ]}
                    />

                    {solanaTab === "extension" ? (
                      <>
                        <div className="hx-w-list">
                          <WalletRow
                            leading={renderTile("solana")}
                            title="Phantom"
                            status={installedPill(detectedExtensions.phantom)}
                            subtitle={
                              detectedExtensions.phantom ? (
                                <span className="is-ok">Extension detected</span>
                              ) : (
                                "Phantom browser extension"
                              )
                            }
                            busy={multiWallet.solana.isConnecting}
                            trailing={
                              detectedExtensions.phantom
                                ? connectButton("solana", multiWallet.solana.isConnecting)
                                : externalLink("https://phantom.app/download", "Install")
                            }
                          />
                        </div>

                        <p className="hx-w-section-label">Other compatible wallets</p>
                        <div className="hx-w-list">
                          <WalletRow
                            muted
                            leading={<InitialsTile initials="SF" />}
                            title="Solflare"
                            subtitle="Compatible Solana wallet"
                            trailing={externalLink("https://solflare.com/download", "Get wallet", "ghost")}
                          />
                        </div>

                        {multiWallet.solana.isConnecting &&
                          pendingNotice(
                            "Waiting for Phantom",
                            "Approve the connection request in the Phantom popup.",
                            () => multiWallet.solana.clearError()
                          )}
                      </>
                    ) : (
                      renderQrPanel({
                        payload: solanaQrPayload,
                        title: "Scan with Phantom mobile",
                        text: "Connect instantly on Solana Devnet from your phone.",
                        copyLabel: "Solana connection",
                        copyButton: "Copy connection link",
                        steps: [
                          "Open your phone camera.",
                          "Scan the code to open HorizonX inside Phantom.",
                          "Approve the connection on Solana Devnet.",
                        ],
                      })
                    )}
                  </>
                )}

                {/* ------------------------------ TON ----------------------------- */}
                {selectedEcoFlow === "ton" && (
                  <>
                    <Segmented
                      label="TON connection method"
                      value={tonTab}
                      onChange={setTonTab}
                      options={[
                        { value: "qr", label: "QR code", icon: <QrCode /> },
                        { value: "wallets", label: "Wallets", icon: <Wallet /> },
                      ]}
                    />

                    {tonTab === "qr" ? (
                      renderQrPanel({
                        payload: tonQrPayload,
                        title: "TON Connect QR code",
                        text: "Scan with Gram Wallet Mobile or any TON Connect wallet on TON Testnet (-3).",
                        copyLabel: "TON Connect",
                        copyButton: "Copy connection URI",
                        steps: [
                          "Open Gram Wallet or another TON Connect wallet.",
                          "Scan this code.",
                          "Approve the connection on TON Testnet.",
                        ],
                      })
                    ) : (
                      <>
                        <div className="hx-w-list">
                          <WalletRow
                            leading={renderTile("ton")}
                            title="Gram Wallet"
                            status={installedPill(detectedExtensions.gram)}
                            subtitle={
                              detectedExtensions.gram ? (
                                <span className="is-ok">JS bridge injected</span>
                              ) : (
                                "Official TON Connect bridge"
                              )
                            }
                            busy={multiWallet.ton.isConnecting}
                            trailing={
                              detectedExtensions.gram
                                ? connectButton("ton", multiWallet.ton.isConnecting)
                                : externalLink("https://gramwallet.io", "Install")
                            }
                          />
                        </div>

                        <p className="hx-w-section-label">Other TON Connect wallets</p>
                        <div className="hx-w-list">
                          <WalletRow
                            muted
                            leading={
                              <LogoTile size="md" bleed>
                                <TonkeeperLogo className="" />
                              </LogoTile>
                            }
                            title="Tonkeeper"
                            subtitle="TON Connect compatible"
                            trailing={externalLink("https://tonkeeper.com", "Open", "ghost")}
                          />
                          <WalletRow
                            muted
                            leading={<InitialsTile initials="MW" />}
                            title="MyTonWallet"
                            subtitle="TON Connect compatible"
                            trailing={externalLink("https://mytonwallet.io", "Open", "ghost")}
                          />
                        </div>
                      </>
                    )}

                    {multiWallet.ton.isConnecting &&
                      pendingNotice(
                        "Connecting to TON Testnet",
                        "Approve the request in Gram Wallet.",
                        () => multiWallet.ton.clearError()
                      )}
                  </>
                )}

                {/* ------------------------------ TRON ---------------------------- */}
                {selectedEcoFlow === "tron" && (
                  <>
                    <div className="hx-w-card">
                      <WalletRow
                        leading={renderTile("tron")}
                        title="TronLink"
                        status={installedPill(detectedExtensions.tronLink)}
                        subtitle={
                          detectedExtensions.tronLink ? (
                            <span className="is-ok">Extension detected</span>
                          ) : (
                            "TRON Shasta Testnet"
                          )
                        }
                        busy={multiWallet.tron.isConnecting}
                        trailing={
                          detectedExtensions.tronLink
                            ? connectButton("tron", multiWallet.tron.isConnecting)
                            : undefined
                        }
                      />

                      {!detectedExtensions.tronLink && (
                        <>
                          <Notice
                            tone="danger"
                            icon={<AlertCircle />}
                            title="TronLink wallet not detected"
                          >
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
                            <button type="button" className="hx-w-btn hx-w-btn-outline" onClick={checkExtensions}>
                              <RefreshCw className="h-3.5 w-3.5" /> Check again
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <Notice tone="info" icon={<Info />}>
                      QR connection is not supported by TronLink on Shasta Testnet. Connect with the TronLink browser
                      extension.
                    </Notice>

                    {multiWallet.tron.isConnecting &&
                      pendingNotice(
                        "Waiting for TronLink",
                        "Approve the connection request in the TronLink popup.",
                        () => multiWallet.tron.clearError()
                      )}
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* ===================================================================== */}
            {/* Overview: choose a wallet                                              */}
            {/* ===================================================================== */}
            <ModalHeaderBar
              title="Connect a wallet"
              description="Pick a network. Each wallet connects on its own testnet."
              trailing={<ConnectionMeter states={ECOSYSTEM_ORDER.map((id) => multiWallet[id].isConnected)} />}
              onClose={closeModal}
            />

            <div className="hx-w-body">
              <div className="hx-w-view" key="overview">
                {errorNotice}

                <div className="hx-w-list">
                  {ECOSYSTEM_OPTIONS.map((eco) => {
                    const state = multiWallet[eco.id];
                    const isConnected = state.isConnected;
                    const detected =
                      eco.id === "solana"
                        ? detectedExtensions.phantom
                        : eco.id === "ton"
                        ? detectedExtensions.gram
                        : eco.id === "tron"
                        ? detectedExtensions.tronLink
                        : null;

                    let status: React.ReactNode;
                    if (isConnected) {
                      status = (
                        <Pill tone="ok" dot>
                          Connected
                        </Pill>
                      );
                    } else if (eco.id === "evm") {
                      status = <Pill tone="accent">Recommended</Pill>;
                    } else if (detected) {
                      status = (
                        <Pill tone="ok" dot>
                          Installed
                        </Pill>
                      );
                    }

                    let subtitle: React.ReactNode;
                    if (isConnected && state.shortAddress) {
                      subtitle = (
                        <>
                          {eco.name} · <span className="hx-w-mono">{state.shortAddress}</span>
                        </>
                      );
                    } else if (eco.id === "evm") {
                      subtitle = `${eco.name} · Extension and mobile QR`;
                    } else if (eco.id === "tron") {
                      subtitle = `${eco.name} · Needs the browser extension`;
                    } else {
                      subtitle = `${eco.name} · QR code available`;
                    }

                    return (
                      <WalletRow
                        key={eco.id}
                        leading={renderTile(eco.id)}
                        title={eco.walletName}
                        status={status}
                        subtitle={subtitle}
                        connected={isConnected}
                        busy={state.isConnecting}
                        chevron={!isConnected}
                        onClick={() => {
                          if (isConnected) {
                            openModal("WALLET_DETAILS", { ecosystem: eco.id });
                          } else {
                            handleSelectEcosystem(eco.id);
                          }
                        }}
                        trailing={
                          isConnected ? (
                            <span className="hx-w-btn hx-w-btn-outline hx-w-btn-sm" aria-hidden="true">
                              Manage
                            </span>
                          ) : undefined
                        }
                      />
                    );
                  })}
                </div>

                <section className="hx-w-demo" aria-label="Demo mode">
                  <span className="hx-w-demo-icon">
                    <Sparkles className="h-[18px] w-[18px]" />
                  </span>
                  <div className="hx-w-demo-text">
                    <p className="hx-w-demo-title">
                      Demo mode
                      {isDemoActive ? (
                        <Pill tone="warn" dot pulse>
                          Active
                        </Pill>
                      ) : (
                        <Pill tone="warn">Simulated</Pill>
                      )}
                    </p>
                    <p className="hx-w-demo-sub">
                      {isDemoActive
                        ? `${demoShort} · balances are simulated`
                        : "Explore all four testnets with simulated balances. No wallet needed."}
                    </p>
                  </div>
                  {isDemoActive ? (
                    <button type="button" className="hx-w-btn hx-w-btn-warn hx-w-btn-sm" onClick={disconnectDemo}>
                      Disconnect Demo Wallet
                    </button>
                  ) : (
                    <button type="button" className="hx-w-btn hx-w-btn-warn hx-w-btn-sm" onClick={handleDemoConnect}>
                      Try demo
                    </button>
                  )}
                </section>

                <p className="hx-w-note">
                  <ShieldCheck /> Testnets only. Never share your seed phrase.
                </p>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
