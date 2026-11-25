import React, { useMemo, useState } from "react";
import { ENTITY_LABELS, ENTITY_ORDER, networkShare, type FacetRow } from "./explore-model";
import { Chapter, SectionHeader } from "./explore-ui";

interface EcosystemBrowserProps {
  networks: FacetRow[];
  sectors: FacetRow[];
  selectedNetwork: string;
  selectedSector: string;
  onSelectNetwork: (label: string) => void;
  onSelectSector: (label: string) => void;
}

const number = (value: number) => value.toLocaleString("en-US");

/** Interactive, read-only ecosystem intelligence. Local selections never filter Explore. */
export function EcosystemBrowser({ networks, sectors }: EcosystemBrowserProps) {
  const [activeNetwork, setActiveNetwork] = useState(networks[0]?.label ?? "");
  const [activeSector, setActiveSector] = useState(sectors[0]?.label ?? "");
  const [view, setView] = useState<"networks" | "sectors">("networks");

  const network = networks.find((item) => item.label === activeNetwork) ?? networks[0];
  const sector = sectors.find((item) => item.label === activeSector) ?? sectors[0];
  const networkTotal = networks.reduce((sum, item) => sum + item.total, 0);
  const sectorTotal = sectors.reduce((sum, item) => sum + item.total, 0);
  const entityTotals = useMemo(() => ENTITY_ORDER.map((kind) => ({
    kind,
    label: ENTITY_LABELS[kind],
    total: networks.reduce((sum, item) => sum + item.byKind[kind], 0),
  })).filter((item) => item.total > 0), [networks]);
  const networkKinds = network ? ENTITY_ORDER.filter((kind) => network.byKind[kind] > 0) : [];
  const topSectors = sectors.slice(0, 6);
  const share = networkShare(networks, networks.length);

  if (networks.length === 0 && sectors.length === 0) return null;

  return (
    <Chapter labelledBy="xd-browse-title" tone="tint">
      <SectionHeader
        id="xd-browse-title"
        title="Ecosystem intelligence"
        description="A closer look at the networks and sectors represented across HorizonX."
      />

      <div className="xd-intel-v2">
        <div className="xd-intel-v2__topline">
          <div className="xd-intel-v2__metrics">
            <div className="xd-intel-v2__metric xd-intel-v2__metric--lead">
              <span>CATALOGUE NETWORK TAGS</span>
              <strong>{number(networkTotal)}</strong>
              <small>Across all listed networks</small>
            </div>
            <div className="xd-intel-v2__metric">
              <span>NETWORKS</span>
              <strong>{number(networks.length)}</strong>
              <small>Connected ecosystems</small>
            </div>
            <div className="xd-intel-v2__metric">
              <span>SECTORS</span>
              <strong>{number(sectors.length)}</strong>
              <small>Classified categories</small>
            </div>
            <div className="xd-intel-v2__metric">
              <span>ENTITY TYPES</span>
              <strong>{number(entityTotals.length)}</strong>
              <small>Across the catalogue</small>
            </div>
          </div>
          <div className="xd-intel-v2__switch" role="tablist" aria-label="Ecosystem breakdown">
            <button type="button" role="tab" aria-selected={view === "networks"} className={view === "networks" ? "is-active" : ""} onClick={() => setView("networks")}>Networks</button>
            <button type="button" role="tab" aria-selected={view === "sectors"} className={view === "sectors" ? "is-active" : ""} onClick={() => setView("sectors")}>Sectors</button>
          </div>
        </div>

        {view === "networks" && network && (
          <section className="xd-intel-v2__workspace" aria-label="Network insights">
            <div className="xd-intel-v2__list-panel">
              <div className="xd-intel-v2__section-title">
                <div><span>NETWORK OVERVIEW</span><h3>Distribution by chain</h3></div>
                <small>{number(networkTotal)} tags</small>
              </div>
              <div className="xd-intel-v2__sharebar" aria-label="Network share distribution">
                {share.map((item, index) => (
                  <span key={item.label} style={{ flexGrow: item.total, opacity: index === 0 ? 1 : 0.72 }} />
                ))}
              </div>
              <div className="xd-intel-v2__network-list">
                {networks.map((item, index) => {
                  const pct = networkTotal ? Math.round((item.total / networkTotal) * 100) : 0;
                  const isActive = item.label === network.label;
                  return (
                    <button key={item.label} type="button" className={`xd-intel-v2__network-row ${isActive ? "is-active" : ""}`} aria-pressed={isActive} onClick={() => setActiveNetwork(item.label)}>
                      <span className="xd-intel-v2__rank">{String(index + 1).padStart(2, "0")}</span>
                      <span className="xd-intel-v2__network-main">
                        <b>{item.label}</b>
                        <span className="xd-intel-v2__row-track"><i style={{ width: `${pct}%` }} /></span>
                      </span>
                      <strong>{number(item.total)}</strong>
                      <small>{pct}%</small>
                      <span className="xd-intel-v2__chevron">›</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className="xd-intel-v2__detail-panel" aria-live="polite">
              <div className="xd-intel-v2__detail-head">
                <span>NETWORK PROFILE</span>
                <span className="xd-intel-v2__live-dot">CATALOGUE DATA</span>
              </div>
              <h3>{network.label}</h3>
              <div className="xd-intel-v2__detail-total"><strong>{number(network.total)}</strong><span>records tagged to this network</span></div>
              <div className="xd-intel-v2__detail-divider" />
              <span className="xd-intel-v2__detail-label">ENTITY BREAKDOWN</span>
              <div className="xd-intel-v2__entity-rows">
                {networkKinds.map((kind) => {
                  const pct = network.total ? Math.round((network.byKind[kind] / network.total) * 100) : 0;
                  return (
                    <div className="xd-intel-v2__entity-row" key={kind}>
                      <div><span>{ENTITY_LABELS[kind]}</span><b>{number(network.byKind[kind])}</b></div>
                      <i><span style={{ width: `${pct}%` }} /></i>
                    </div>
                  );
                })}
              </div>
              <p className="xd-intel-v2__note">Select another network to compare its catalogue composition. This view is informational and does not change Explore results.</p>
            </aside>
          </section>
        )}

        {view === "sectors" && sector && (
          <section className="xd-intel-v2__sector-workspace" aria-label="Sector insights">
            <div className="xd-intel-v2__sector-list-panel">
              <div className="xd-intel-v2__section-title">
                <div><span>SECTOR LANDSCAPE</span><h3>Browse category distribution</h3></div>
                <small>{number(sectorTotal)} sector tags</small>
              </div>
              <div className="xd-intel-v2__sector-list">
                {sectors.map((item, index) => {
                  const pct = sectorTotal ? Math.round((item.total / sectorTotal) * 100) : 0;
                  const isActive = item.label === sector.label;
                  return (
                    <button key={item.label} type="button" className={`xd-intel-v2__sector-row ${isActive ? "is-active" : ""}`} aria-pressed={isActive} onClick={() => setActiveSector(item.label)}>
                      <span className="xd-intel-v2__rank">{String(index + 1).padStart(2, "0")}</span>
                      <b>{item.label}</b>
                      <span className="xd-intel-v2__sector-track"><i style={{ width: `${(item.total / Math.max(1, ...sectors.map((s) => s.total))) * 100}%` }} /></span>
                      <strong>{number(item.total)}</strong>
                      <small>{pct}%</small>
                    </button>
                  );
                })}
              </div>
            </div>
            <aside className="xd-intel-v2__sector-detail" aria-live="polite">
              <span>SELECTED SECTOR</span>
              <h3>{sector.label}</h3>
              <strong>{number(sector.total)}</strong>
              <p>catalogue entries carry this sector classification.</p>
              <div className="xd-intel-v2__sector-share"><i style={{ width: `${sectorTotal ? (sector.total / sectorTotal) * 100 : 0}%` }} /></div>
              <small>{sectorTotal ? ((sector.total / sectorTotal) * 100).toFixed(1) : "0.0"}% of all sector tags</small>
              <div className="xd-intel-v2__top-sectors">
                <span>LEADING SECTORS</span>
                {topSectors.slice(0, 3).map((item, index) => <div key={item.label}><small>0{index + 1}</small><b>{item.label}</b><strong>{number(item.total)}</strong></div>)}
              </div>
              <p className="xd-intel-v2__note">Choose a sector to inspect its catalogue footprint. This is an overview only; it does not filter other Explore sections.</p>
            </aside>
          </section>
        )}

        <div className="xd-intel-v2__footer">
          <span>CATALOGUE COMPOSITION</span>
          {entityTotals.map((item) => <span key={item.kind}><i />{item.label} <b>{number(item.total)}</b></span>)}
        </div>
      </div>
    </Chapter>
  );
}
