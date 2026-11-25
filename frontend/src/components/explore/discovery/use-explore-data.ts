import { useMemo, useState } from "react";
import {
  useAirdrops,
  useFairLaunches,
  usePresales,
  useProjects,
  useStakingPools,
  useTokens,
} from "@/api";
import { useMarketOverview } from "@/api/hooks/use-market-data";
import type { ExploreDatasets } from "./explore-model";

/**
 * Single entry point for every data source the Explore page reads.
 * It only composes the existing hooks; no provider or normalisation logic lives here.
 */
export function useExploreData() {
  const tokensQ = useTokens();
  const projectsQ = useProjects();
  const presalesQ = usePresales();
  const launchesQ = useFairLaunches();
  const airdropsQ = useAirdrops();
  const stakingQ = useStakingPools();
  const marketQ = useMarketOverview();

  const tokens = tokensQ.data;
  const projects = projectsQ.data;
  const presales = presalesQ.data;
  const launches = launchesQ.data;
  const airdrops = airdropsQ.data;
  const staking = stakingQ.data;

  const data = useMemo<ExploreDatasets>(
    () => ({ tokens, projects, presales, launches, airdrops, staking }),
    [tokens, projects, presales, launches, airdrops, staking]
  );

  const catalogueQueries = [tokensQ, projectsQ, presalesQ, launchesQ, airdropsQ, stakingQ];
  const isLoading = catalogueQueries.some((q) => q.isLoading);
  const hasError = catalogueQueries.some((q) => q.isError);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([tokensQ, projectsQ, presalesQ, launchesQ, airdropsQ, stakingQ, marketQ].map((q) => q.refetch()));
    } catch {
      // Each hook keeps its own error state, surfaced through `hasError`.
    } finally {
      setIsRefreshing(false);
    }
  };

  return {
    data,
    market: { overview: marketQ.overview, isLoading: marketQ.isLoading, isError: marketQ.isError },
    isLoading,
    hasError,
    isRefreshing,
    refresh,
  };
}
