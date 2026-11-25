import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { Token } from "@/api";
import { AssetMark } from "@/components/market/asset-mark";
import { cn } from "@/lib/utils";
import {
  TOKEN_COLLECTIONS,
  formatPercent,
  formatPrice,
  formatUsdCompact,
  sortTokens,
  tokenChange,
  tokenCollection,
  tokenMarketCap,
  tokenPrice,
  tokenVolume,
  type TokenCollection,
  type TokenSortKey,
} from "./explore-model";
import { Chapter, SectionHeader, Unavailable, ViewAll } from "./explore-ui";
import { Rail } from "./rail";

const ROW_LIMIT = 10;

const COLUMNS: { key: TokenSortKey; label: string; className: string }[] = [
  { key: "price", label: "Price", className: "xd-col-price" },
  { key: "change", label: "24h", className: "xd-col-change" },
  { key: "volume", label: "24h volume", className: "xd-col-volume" },
  { key: "marketCap", label: "Market cap", className: "xd-col-cap" },
];

function ChangeValue({ value }: { value?: number }) {
  const text = formatPercent(value);
  if (!text || value === undefined) return <Unavailable />;
  return (
    <span className={cn("xd-change", value > 0 && "is-up", value < 0 && "is-down")}>
      <span aria-hidden="true">{value > 0 ? "▲" : value < 0 ? "▼" : ""}</span> {text.replace(/^[+-]/, "")}
      <span className="xd-sr">{value > 0 ? "up" : value < 0 ? "down" : "unchanged"}</span>
    </span>
  );
}

function CollectionTile({ token, metric }: { token: Token; metric: TokenCollection }) {
  const volume = formatUsdCompact(tokenVolume(token));
  return (
    <li>
      <Link to={`/tokens/${token.id}`} className="xd-tile">
        <span className="xd-tile__id">
          <AssetMark symbol={token.symbol} logoUrl={token.logoUrl || token.logo || token.image} size="md" />
          <span><b>{token.symbol}</b><small>{token.name}</small></span>
        </span>
        <span className="xd-tile__price">{formatPrice(tokenPrice(token)) ?? <Unavailable />}</span>
        <span className="xd-tile__foot">
          {metric === "volume" ? (
            <span className="xd-tile__metric">{volume ?? <Unavailable />}<small> 24h vol</small></span>
          ) : (
            <ChangeValue value={tokenChange(token)} />
          )}
          <small>{token.network}</small>
        </span>
      </Link>
    </li>
  );
}

/** Hybrid token discovery: a collection rail for what is moving, and a sortable ranked table for precise comparison. */
export function TokenMarketTable({ tokens }: { tokens: Token[] }) {
  const [sortKey, setSortKey] = useState<TokenSortKey>("marketCap");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [collection, setCollection] = useState<TokenCollection>("gainers");

  const sorted = useMemo(() => sortTokens(tokens, sortKey, direction), [tokens, sortKey, direction]);
  const rows = sorted.slice(0, ROW_LIMIT);
  const picks = useMemo(() => tokenCollection(tokens, collection, 10), [tokens, collection]);

  const toggleSort = (key: TokenSortKey) => {
    if (key === sortKey) setDirection((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setDirection("desc");
    }
  };

  return (
    <Chapter labelledBy="xd-tokens-title">
      <SectionHeader
        id="xd-tokens-title"
        title="Token market"
        description={`${tokens.length.toLocaleString("en-US")} tokens. Browse what is moving, then compare in the ranked table.`}
        aside={
          <div className="xd-head__tools">
            <ViewAll to="/explore/tokens" className="xd-link--button">All tokens</ViewAll>
          </div>
        }
      />

      <div className="xd-subhead">
        <div className="xd-seg" role="group" aria-label="Token collection">
          {TOKEN_COLLECTIONS.map((c) => (
            <button key={c.key} type="button" aria-pressed={collection === c.key} className={cn(collection === c.key && "is-active")} onClick={() => setCollection(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
        <small>{collection === "volume" ? "Ranked by 24h volume" : "Ranked by 24h change"}</small>
      </div>
      {picks.length > 0 ? (
        <Rail label={`${TOKEN_COLLECTIONS.find((c) => c.key === collection)?.label} rail`} autoLoop>
          {picks.map((t) => <CollectionTile key={`${collection}-${t.id}`} token={t} metric={collection} />)}
        </Rail>
      ) : (
        <p className="xd-empty-line">{collection === "gainers" ? "No token reports a 24h gain." : collection === "losers" ? "No token reports a 24h loss." : "No token reports a 24h volume."}</p>
      )}

      <div className="xd-table-wrap">
        <table className="xd-table">
          <caption className="xd-sr">Top {rows.length} tokens ranked by {COLUMNS.find((c) => c.key === sortKey)?.label}. Column headers sort the table.</caption>
          <thead>
            <tr>
              <th scope="col" className="xd-col-rank">#</th>
              <th scope="col" className="xd-col-asset">Token</th>
              <th scope="col" className="xd-col-network">Network</th>
              {COLUMNS.map((col) => {
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={cn("xd-num", col.className)}
                    aria-sort={active ? (direction === "desc" ? "descending" : "ascending") : "none"}
                  >
                    <button type="button" onClick={() => toggleSort(col.key)} className={cn(active && "is-active")}>
                      {col.label}
                      {active ? direction === "desc" ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" /> : <ArrowUpDown aria-hidden="true" />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((token, index) => (
              <tr key={token.id}>
                <td className="xd-col-rank">{index + 1}</td>
                <td className="xd-col-asset">
                  <Link to={`/tokens/${token.id}`} className="xd-asset">
                    <AssetMark symbol={token.symbol} logoUrl={token.logoUrl || token.logo || token.image} size="md" />
                    <span className="xd-asset__text">
                      <b>{token.name}</b>
                      <small>{token.symbol}<span className="xd-asset__net"> · {token.network}</span></small>
                      <small className="xd-asset__cap">Mkt cap {formatUsdCompact(tokenMarketCap(token)) ?? "not reported"}</small>
                    </span>
                  </Link>
                </td>
                <td className="xd-col-network"><span className="xd-tag">{token.network}</span></td>
                <td className="xd-num xd-col-price">{formatPrice(tokenPrice(token)) ?? <Unavailable />}</td>
                <td className="xd-num xd-col-change"><ChangeValue value={tokenChange(token)} /></td>
                <td className="xd-num xd-col-volume">{formatUsdCompact(tokenVolume(token)) ?? <Unavailable />}</td>
                <td className="xd-num xd-col-cap">{formatUsdCompact(tokenMarketCap(token)) ?? <Unavailable />}</td>
              </tr>
            ))}
          </tbody>
        </table>

      </div>
    </Chapter>
  );
}
