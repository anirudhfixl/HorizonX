import "./explore-page.css";
import "@/components/explore/discovery/explore-discovery.css";

import React, { useMemo, useState } from "react";
import { Layers, Search } from "lucide-react";
import { ExploreOrbitalHero } from "@/components/explore/orbital-explore-hero";
import { BuilderBand } from "@/components/explore/discovery/builder-band";
import { MarketIntelligence } from "@/components/explore/discovery/market-snapshot";
import { LaunchpadSection, OpportunitiesSection } from "@/components/explore/discovery/opportunities";
import { ProjectShowcase } from "@/components/explore/discovery/project-showcase";
import { RecentActivity } from "@/components/explore/discovery/recent-activity";
import { TokenTape } from "@/components/explore/discovery/token-tape";
import { TokenMarketTable } from "@/components/explore/discovery/token-market-table";
import { SkeletonBlock } from "@/components/explore/discovery/explore-ui";
import { useExploreData } from "@/components/explore/discovery/use-explore-data";
import {
  EMPTY_FILTERS,
  countRecords,
  filterDatasets,
  hasActiveFilters,
  recentActivity,
  type EntityKind,
  type ExploreFilters,
} from "@/components/explore/discovery/explore-model";

/**
 * Explore: the discovery hub. It routes people to the dedicated Tokens, Projects,
 * Launchpad, Airdrops and Staking pages.
 * Everything below the orbital hero is composed from the discovery components.
 */
export default function ExploreHubPage() {
  const { data, market, isLoading } = useExploreData();
  const [filters, setFilters] = useState<ExploreFilters>(EMPTY_FILTERS);
  const totalRecords = countRecords(data);
  const filtered = useMemo(() => filterDatasets(data, filters), [data, filters]);
  const isFiltering = hasActiveFilters(filters);

  const matchCount = countRecords(filtered);

  const activity = useMemo(() => recentActivity(data, 8), [data]);

  const show = (kind: EntityKind) => filters.entity === "all" || filters.entity === kind;
  const initialLoading = isLoading && totalRecords === 0;

  const showAirdrops = show("airdrops") && filtered.airdrops.length > 0;
  const showStaking = show("staking") && filtered.staking.length > 0;

  return (
    <div className="explore-page">
      <ExploreOrbitalHero />
      <main id="explore-discovery-content" className="hx-xd">
        {show("tokens") && <TokenTape tokens={filtered.tokens} />}

        {(initialLoading || totalRecords === 0 || (isFiltering && matchCount === 0)) && (
          <div className="xd-wrap xd-states">
            {initialLoading && (
              <div aria-busy="true" aria-label="Loading the ecosystem catalogue" className="xd-states__skeletons">
                <SkeletonBlock className="xd-skeleton--panel" />
                <SkeletonBlock className="xd-skeleton--panel" />
              </div>
            )}

            {!initialLoading && totalRecords === 0 && (
              <div className="xd-empty-panel" role="status">
                <Layers className="mx-auto mb-2 h-5 w-5" aria-hidden="true" />
                <strong className="block text-foreground">Catalogue is currently empty</strong>
                No records are available from the connected sources yet. Try refreshing later.
              </div>
            )}

            {totalRecords > 0 && isFiltering && matchCount === 0 && (
              <div className="xd-empty-panel" role="status">
                <Search className="mx-auto mb-2 h-5 w-5" aria-hidden="true" />
                <strong className="block text-foreground">No matching records</strong>
                Try a different search term or reset the filters.
                <div className="mt-3">
                  <button type="button" className="xd-btn" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
                </div>
              </div>
            )}
          </div>
        )}

        {totalRecords > 0 && !isFiltering && (
          <MarketIntelligence overview={market.overview} tokens={data.tokens} isLoading={market.isLoading} />
        )}

        {show("tokens") && filtered.tokens.length > 0 && (
          <TokenMarketTable tokens={filtered.tokens} />
        )}

        {show("projects") && filtered.projects.length > 0 && <ProjectShowcase projects={filtered.projects} />}


        <LaunchpadSection
          presales={filtered.presales}
          launches={filtered.launches}
          showPresales={show("presales")}
          showLaunches={show("launches")}
          totals={{ presales: data.presales.length, launches: data.launches.length }}
        />

        {(showAirdrops || showStaking) && (
          <OpportunitiesSection
            airdrops={showAirdrops ? filtered.airdrops : []}
            pools={showStaking ? filtered.staking : []}
          />
        )}

        {!isFiltering && totalRecords > 0 && <RecentActivity records={activity} />}

        <BuilderBand />
      </main>
    </div>
  );
}
