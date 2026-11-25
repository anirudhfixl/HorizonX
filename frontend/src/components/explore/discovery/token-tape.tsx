import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { Token } from "@/api";
import { AssetMark } from "@/components/market/asset-mark";
import { cn } from "@/lib/utils";
import { formatPercent, formatPrice, tapeTokens, tokenChange, tokenPrice } from "./explore-model";
import { useAutoDrift } from "./use-rail";

/**
 * Slim market tape directly under the hero. It drifts slowly back and forth, can be scrolled by hand,
 * pauses on hover, focus and touch. No record is repeated.
 */
export function TokenTape({ tokens }: { tokens: Token[] }) {
  const items = tapeTokens(tokens);
  // The track mounts only once tokens have loaded, so the element itself is the effect dependency.
  const [track, setTrack] = useState<HTMLUListElement | null>(null);
  useAutoDrift(track, false);
  if (items.length === 0) return null;

  return (
    <section className="xd-tape" aria-label="Token market tape">
      <div className="xd-tape__label">
        <span>Market tape</span>
      </div>
      <ul ref={setTrack} className="xd-tape__track" tabIndex={0} aria-label="Tokens by market capitalisation, scrollable">
        {items.map((token) => {
          const change = tokenChange(token);
          return (
            <li key={token.id}>
              <Link to={`/tokens/${token.id}`} className="xd-tape__item">
                <AssetMark symbol={token.symbol} logoUrl={token.logoUrl || token.logo || token.image} size="sm" />
                <b>{token.symbol}</b>
                <span className="xd-tape__price">{formatPrice(tokenPrice(token))}</span>
                {typeof change === "number" && (
                  <span className={cn("xd-tape__chg", change > 0 && "is-up", change < 0 && "is-down")}>
                    {formatPercent(change)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
