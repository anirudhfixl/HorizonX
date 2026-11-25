import React from "react";
import { Link } from "react-router-dom";
import type { MarketOverview, Token } from "@/api";
import { cn } from "@/lib/utils";
import { formatPercent, formatUsdCompact, marketBreadth } from "./explore-model";
import { Chapter, SectionHeader, Unavailable } from "./explore-ui";

interface MarketIntelligenceProps {
  overview: MarketOverview | null;
  tokens: Token[];
  isLoading: boolean;
}

/** Market intelligence as an asymmetric bento: one lead figure, supporting figures, and breadth from the token records. */
export function MarketIntelligence({ overview, tokens, isLoading }: MarketIntelligenceProps) {
  const updated =
    overview?.lastUpdated && Number.isFinite(Date.parse(overview.lastUpdated))
      ? new Date(overview.lastUpdated).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
      : null;
  const gainer = overview?.topGainer;
  const loading = isLoading && !overview;
  const breadth = marketBreadth(tokens);
  const pct = (n: number) => (breadth.total ? (n / breadth.total) * 100 : 0);
  const skeleton = <span className="xd-skeleton xd-skeleton--text" aria-label="Loading" />;

  const supporting: { label: string; value: React.ReactNode; detail?: React.ReactNode }[] = [
    { label: "Total liquidity", value: formatUsdCompact(overview?.totalLiquidity) ?? <Unavailable /> },
    typeof overview?.totalMarketCap === "number"
      ? { label: "Total market cap", value: formatUsdCompact(overview.totalMarketCap) ?? <Unavailable /> }
      : {
          label: "Active markets",
          value: overview && Number.isFinite(overview.activeMarketsCount) ? overview.activeMarketsCount.toLocaleString("en-US") : <Unavailable />,
        },
    {
      label: "Top 24h gainer",
      value: gainer?.symbol ? (
        gainer.tokenId ? <Link to={`/tokens/${gainer.tokenId}`} className="xd-inline-link">{gainer.symbol}</Link> : gainer.symbol
      ) : (
        <Unavailable />
      ),
      detail: gainer?.symbol ? (
        <span className={cn(gainer.changePercent > 0 ? "is-up" : gainer.changePercent < 0 ? "is-down" : undefined)}>
          {formatPercent(gainer.changePercent) ?? "—"} · {gainer.name}
        </span>
      ) : undefined,
    },
  ];

  return (
    <Chapter labelledBy="xd-snapshot-title" tone="flat">
      <SectionHeader
        id="xd-snapshot-title"
        title="Market intelligence"
        description="Ecosystem-wide activity reported by the connected market data provider."
        aside={
          isLoading || updated ? (
            <div className="xd-provenance">
              <small>{isLoading ? "Updating…" : `Updated ${updated}`}</small>
            </div>
          ) : undefined
        }
      />
      <div className="xd-bento">
        <div className="xd-bento__lead">
          <span className="xd-label">24h volume</span>
          <strong className="xd-bento__figure">{loading ? skeleton : formatUsdCompact(overview?.volume24h) ?? <Unavailable />}</strong>
          <span className="xd-bento__sub">
            {overview && Number.isFinite(overview.activeMarketsCount)
              ? `Across ${overview.activeMarketsCount.toLocaleString("en-US")} active markets`
              : "Active market count not reported"}
          </span>
        </div>

        <dl className="xd-bento__stats">
          {supporting.map((cell) => (
            <div key={cell.label}>
              <dt className="xd-label">{cell.label}</dt>
              <dd>{loading ? skeleton : cell.value}</dd>
              {cell.detail && <small>{cell.detail}</small>}
            </div>
          ))}
        </dl>

        <div className="xd-bento__breadth">
          <div className="xd-bento__breadth-head">
            <span className="xd-label">Token breadth · 24h</span>
            <small>
              {breadth.total > 0
                ? `${breadth.total.toLocaleString("en-US")} tokens with a reported change`
                : "No token reports a 24h change"}
            </small>
          </div>
          {breadth.total > 0 && (
            <>
              <div
                className="xd-breadth"
                role="img"
                aria-label={`${breadth.up} tokens up, ${breadth.flat} unchanged, ${breadth.down} down over 24 hours`}
              >
                <i className="is-up" style={{ width: `${pct(breadth.up)}%` }} />
                <i className="is-flat" style={{ width: `${pct(breadth.flat)}%` }} />
                <i className="is-down" style={{ width: `${pct(breadth.down)}%` }} />
              </div>
              <p className="xd-breadth__legend">
                <span className="is-up">{breadth.up.toLocaleString("en-US")} up</span>
                <span>{breadth.flat.toLocaleString("en-US")} unchanged</span>
                <span className="is-down">{breadth.down.toLocaleString("en-US")} down</span>
              </p>
            </>
          )}
        </div>
      </div>
    </Chapter>
  );
}
