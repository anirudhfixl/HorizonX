/**
 * Presentation-only building blocks for the Connect Wallet and Wallet Details
 * popups. Nothing in this file talks to a wallet, provider or context: every
 * value arrives through props from the modals, which keep all existing logic.
 */
import React, { useMemo } from "react";
import { X, ChevronRight } from "lucide-react";
import { DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  MetaMaskLogo,
  PhantomLogo,
  GramWalletLogo,
  TronLinkLogo,
} from "@/components/shared/wallet-icons";
import type { BlockchainEcosystem } from "@/web3/types/wallet.types";

/* -------------------------------------------------------------------------- */
/* Ecosystem metadata (labels + brand colours only)                           */
/* -------------------------------------------------------------------------- */

export interface EcosystemMeta {
  id: BlockchainEcosystem;
  /** Short chain label used in tab rails. */
  label: string;
  /** Brand colour used to tint the logo tile. */
  brand: string;
  /** Logo already ships its own rounded-square background, so it fills the tile. */
  bleed: boolean;
}

export const ECOSYSTEM_META: Record<BlockchainEcosystem, EcosystemMeta> = {
  evm: { id: "evm", label: "EVM", brand: "#a99aff", bleed: false },
  solana: { id: "solana", label: "Solana", brand: "#ab9ff2", bleed: true },
  ton: { id: "ton", label: "TON", brand: "#0098ea", bleed: false },
  tron: { id: "tron", label: "TRON", brand: "#ff0613", bleed: true },
};

export const ECOSYSTEM_ORDER: BlockchainEcosystem[] = ["evm", "solana", "ton", "tron"];

export function EcosystemLogo({
  eco,
  className = "h-6 w-6 object-contain",
}: {
  eco: BlockchainEcosystem;
  className?: string;
}) {
  switch (eco) {
    case "evm":
      return <MetaMaskLogo className={className} />;
    case "solana":
      return <PhantomLogo className={className} />;
    case "ton":
      return <GramWalletLogo className={className} />;
    default:
      return <TronLinkLogo className={className} />;
  }
}

/* -------------------------------------------------------------------------- */
/* Logo tile                                                                  */
/* -------------------------------------------------------------------------- */

export function LogoTile({
  brand,
  size = "md",
  bleed = false,
  children,
  className = "",
}: {
  brand?: string;
  size?: "sm" | "md" | "lg";
  bleed?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`hx-w-tile hx-w-tile-${size} ${bleed ? "hx-w-tile-bleed" : ""} ${className}`}
      style={brand ? ({ "--tile": brand } as React.CSSProperties) : undefined}
    >
      {children}
    </span>
  );
}

/** Tile for wallets that have no bundled logo: initials on a neutral surface. */
export function InitialsTile({
  initials,
  size = "md",
}: {
  initials: string;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span className={`hx-w-tile hx-w-tile-${size} hx-w-tile-plain`} aria-hidden="true">
      {initials}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Pills, buttons, notices                                                    */
/* -------------------------------------------------------------------------- */

export type PillTone = "ok" | "warn" | "accent" | "neutral" | "danger";

export function Pill({
  tone = "neutral",
  dot = false,
  pulse = false,
  children,
  title,
}: {
  tone?: PillTone;
  dot?: boolean;
  pulse?: boolean;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span className={`hx-w-pill hx-w-pill-${tone}`} title={title}>
      {dot && <i className={`hx-w-pill-dot ${pulse ? "is-pulse" : ""}`} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  href,
  tone = "default",
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  href?: string;
  tone?: "default" | "success";
}) {
  const cls = `hx-w-iconbtn ${tone === "success" ? "is-success" : ""}`;
  if (href) {
    return (
      <a className={cls} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick} aria-label={label} title={label}>
      {children}
    </button>
  );
}

export function Notice({
  tone = "info",
  icon,
  title,
  children,
  actions,
  role,
}: {
  tone?: "info" | "danger" | "warn" | "accent";
  icon?: React.ReactNode;
  title?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div className={`hx-w-notice hx-w-notice-${tone}`} role={role}>
      {icon && <span className="hx-w-notice-icon">{icon}</span>}
      <div className="hx-w-notice-main">
        {title && <p className="hx-w-notice-title">{title}</p>}
        {children && <div className="hx-w-notice-text">{children}</div>}
        {actions && <div className="hx-w-notice-actions">{actions}</div>}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Modal header                                                               */
/* -------------------------------------------------------------------------- */

export function ModalHeaderBar({
  leading,
  title,
  description,
  trailing,
  onClose,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  trailing?: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="hx-w-head">
      {leading}
      <div className="hx-w-head-text">
        <DialogTitle className="hx-w-title">{title}</DialogTitle>
        {description && <DialogDescription className="hx-w-desc">{description}</DialogDescription>}
      </div>
      {trailing}
      <button type="button" className="hx-w-close" onClick={onClose} aria-label="Close">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented control                                                          */
/* -------------------------------------------------------------------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  label: string;
}) {
  return (
    <div
      className="hx-w-seg"
      role="tablist"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          data-active={value === o.value || undefined}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Wallet row (list item)                                                     */
/* -------------------------------------------------------------------------- */

export function WalletRow({
  leading,
  title,
  subtitle,
  status,
  trailing,
  onClick,
  href,
  connected = false,
  busy = false,
  muted = false,
  disabled = false,
  chevron = false,
}: {
  leading: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  status?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  connected?: boolean;
  busy?: boolean;
  muted?: boolean;
  disabled?: boolean;
  chevron?: boolean;
}) {
  const body = (
    <>
      {leading}
      <span className="hx-w-row-text">
        <span className="hx-w-row-title">
          <span className="hx-w-row-name">{title}</span>
          {status}
        </span>
        {subtitle && <span className="hx-w-row-sub">{subtitle}</span>}
      </span>
      {trailing}
      {chevron && <ChevronRight className="hx-w-row-chevron" aria-hidden="true" />}
    </>
  );
  const cls = `hx-w-row ${connected ? "is-connected" : ""} ${busy ? "is-busy" : ""} ${muted ? "is-muted" : ""}`;

  if (href) {
    return (
      <a className={cls} href={href} target="_blank" rel="noopener noreferrer">
        {body}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} disabled={disabled}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/* -------------------------------------------------------------------------- */
/* Identicon — deterministic avatar derived from the address string           */
/* -------------------------------------------------------------------------- */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function Identicon({
  seed,
  size = 48,
  className = "",
}: {
  seed: string;
  size?: number;
  className?: string;
}) {
  const cells = useMemo(() => {
    const h = hashString(seed || "horizonx");
    // Hue stays inside the lavender → violet → rose range of the brand palette.
    const hue = 255 + (h % 70);
    const hue2 = 255 + ((h >>> 8) % 70);
    const grid: boolean[] = [];
    let bits = hashString(`${seed}:grid`);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) {
        grid.push((bits & 1) === 1);
        bits = (bits >>> 1) | ((bits & 1) << 30);
      }
    }
    return { hue, hue2, grid };
  }, [seed]);

  const rects: React.ReactNode[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const mirrored = col > 2 ? 4 - col : col;
      if (cells.grid[row * 3 + mirrored]) {
        rects.push(<rect key={`${row}-${col}`} x={col} y={row} width="1" height="1" />);
      }
    }
  }

  return (
    <svg
      className={`hx-w-identicon ${className}`}
      width={size}
      height={size}
      viewBox="-1 -1 7 7"
      role="img"
      aria-hidden="true"
      style={{
        background: `linear-gradient(145deg, hsl(${cells.hue} 62% 30%), hsl(${cells.hue2} 55% 18%))`,
      }}
    >
      <g fill={`hsl(${cells.hue} 90% 82%)`} shapeRendering="crispEdges">
        {rects}
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Connection meter (n of 4)                                                  */
/* -------------------------------------------------------------------------- */

export function ConnectionMeter({ states }: { states: boolean[] }) {
  const count = states.filter(Boolean).length;
  return (
    <div className="hx-w-meter" role="img" aria-label={`${count} of ${states.length} wallets connected`}>
      <span className="hx-w-meter-bars" aria-hidden="true">
        {states.map((on, i) => (
          <i key={i} data-on={on || undefined} />
        ))}
      </span>
      <span className="hx-w-meter-text">
        {count}/{states.length}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

export function shortenMiddle(value: string, head = 6, tail = 4): string {
  if (!value) return "";
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatTxTime(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) return "";
  const date = new Date(timestamp);
  const diff = Date.now() - date.getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff >= 0 && diff < minute) return "Just now";
  if (diff >= 0 && diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff >= 0 && diff < day) return `${Math.floor(diff / hour)}h ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
