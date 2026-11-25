import React from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ENTITY_LABELS,
  ENTITY_ORDER,
  type EntityFilter,
  type ExploreFilters,
  type FacetRow,
  type IntentFilter,
} from "./explore-model";

const INTENTS: { key: IntentFilter; label: string }[] = [
  { key: "live", label: "Live now" },
  { key: "audited", label: "Audit available" },
  { key: "ethereum", label: "Ethereum / Sepolia" },
];

interface DiscoveryToolbarProps {
  filters: ExploreFilters;
  onChange: (patch: Partial<ExploreFilters>) => void;
  onReset: () => void;
  isFiltering: boolean;
  /** Matching record count per entity, given every other active filter. */
  entityCounts: Record<EntityFilter, number>;
  networks: FacetRow[];
  sectors: FacetRow[];
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
}

/** The discovery command bar: search, record type, scope and quick filters in one block with no card around it. */
export const DiscoveryToolbar = React.forwardRef<HTMLElement, DiscoveryToolbarProps>(function DiscoveryToolbar(
  { filters, onChange, onReset, isFiltering, entityCounts, networks, sectors, isLoading, isRefreshing, onRefresh },
  ref
) {
  const toggleIntent = (key: IntentFilter) =>
    onChange({ intents: filters.intents.includes(key) ? filters.intents.filter((i) => i !== key) : [...filters.intents, key] });

  const tabs: { key: EntityFilter; label: string }[] = [
    { key: "all", label: "All" },
    ...ENTITY_ORDER.map((key) => ({ key, label: ENTITY_LABELS[key] })),
  ];
  const count = entityCounts[filters.entity];
  const scoped: { key: string; label: string; clear: () => void }[] = [
    ...(filters.query.trim() ? [{ key: "q", label: `“${filters.query.trim()}”`, clear: () => onChange({ query: "" }) }] : []),
    ...(filters.network ? [{ key: "n", label: filters.network, clear: () => onChange({ network: "" }) }] : []),
    ...(filters.sector ? [{ key: "s", label: filters.sector, clear: () => onChange({ sector: "" }) }] : []),
  ];

  return (
    <section ref={ref} className="xd-cmd" aria-label="Search and filter the HorizonX ecosystem">
      <div className="xd-wrap">
        <div className="xd-cmd__row">
          <div className="xd-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={filters.query}
              onChange={(e) => onChange({ query: e.target.value })}
              placeholder="Search tokens, projects, networks"
              aria-label="Search the HorizonX ecosystem"
              autoComplete="off"
            />
            {filters.query && (
              <button type="button" onClick={() => onChange({ query: "" })} aria-label="Clear search">
                <X aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="xd-cmd__count" aria-live="polite">
            <strong>{count.toLocaleString("en-US")}</strong> {count === 1 ? "record" : "records"}
            {isLoading && <span className="xd-cmd__updating"> · Updating…</span>}
          </p>
          <button type="button" className="xd-btn" onClick={onRefresh} disabled={isRefreshing} aria-label="Refresh catalogue data">
            <RefreshCw className={cn(isRefreshing && "xd-spin")} aria-hidden="true" />
            <span className="xd-btn__text">{isRefreshing ? "Refreshing" : "Refresh"}</span>
          </button>
        </div>

        <div className="xd-tabs" role="group" aria-label="Record type">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={filters.entity === tab.key}
              onClick={() => onChange({ entity: tab.key })}
              className={cn("xd-tab", filters.entity === tab.key && "is-active")}
            >
              {tab.label}
              <span>{entityCounts[tab.key].toLocaleString("en-US")}</span>
            </button>
          ))}
        </div>

        <div className="xd-cmd__filters">
          <label className="xd-select">
            <span>Network</span>
            <select value={filters.network} onChange={(e) => onChange({ network: e.target.value })} disabled={networks.length === 0}>
              <option value="">All</option>
              {networks.map((n) => (
                <option key={n.label} value={n.label}>{n.label} ({n.total})</option>
              ))}
            </select>
          </label>
          <label className="xd-select">
            <span>Sector</span>
            <select value={filters.sector} onChange={(e) => onChange({ sector: e.target.value })} disabled={sectors.length === 0}>
              <option value="">All</option>
              {sectors.map((s) => (
                <option key={s.label} value={s.label}>{s.label} ({s.total})</option>
              ))}
            </select>
          </label>
          <span className="xd-cmd__sep" aria-hidden="true" />
          <div className="xd-chips" role="group" aria-label="Quick filters">
            {INTENTS.map((intent) => (
              <button
                key={intent.key}
                type="button"
                aria-pressed={filters.intents.includes(intent.key)}
                onClick={() => toggleIntent(intent.key)}
                className={cn("xd-chip", filters.intents.includes(intent.key) && "is-active")}
              >
                {intent.label}
              </button>
            ))}
          </div>
        </div>

        {isFiltering && (
          <div className="xd-cmd__active" aria-label="Active filters">
            <span className="xd-cmd__active-label">Filtered by</span>
            {scoped.map((f) => (
              <button key={f.key} type="button" className="xd-token" onClick={f.clear} aria-label={`Remove filter ${f.label}`}>
                {f.label} <X aria-hidden="true" />
              </button>
            ))}
            {filters.entity !== "all" && (
              <button type="button" className="xd-token" onClick={() => onChange({ entity: "all" })} aria-label={`Show all record types instead of ${ENTITY_LABELS[filters.entity]}`}>
                {ENTITY_LABELS[filters.entity]} <X aria-hidden="true" />
              </button>
            )}
            <button type="button" className="xd-reset" onClick={onReset}>Reset all</button>
          </div>
        )}
      </div>
    </section>
  );
});
