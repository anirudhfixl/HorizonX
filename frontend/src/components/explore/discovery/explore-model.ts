/**
 * Pure data logic for the Explore page: filtering, facets, ranking and formatting.
 * Nothing here fetches or invents data; every figure is derived from the records
 * handed in, so the UI can never drift from what the catalogue actually holds.
 */
import type {
  AirdropCampaign,
  FairLaunch,
  Presale,
  Project,
  StakingPool,
  Token,
} from "@/api";

export type EntityKind = "tokens" | "projects" | "presales" | "launches" | "airdrops" | "staking";
export type EntityFilter = "all" | EntityKind;
export type IntentFilter = "live" | "audited" | "ethereum";

export interface ExploreDatasets {
  tokens: Token[];
  projects: Project[];
  presales: Presale[];
  launches: FairLaunch[];
  airdrops: AirdropCampaign[];
  staking: StakingPool[];
}

export interface ExploreFilters {
  query: string;
  entity: EntityFilter;
  intents: IntentFilter[];
  sector: string;
  network: string;
}

export const EMPTY_FILTERS: ExploreFilters = {
  query: "",
  entity: "all",
  intents: [],
  sector: "",
  network: "",
};

export const ENTITY_LABELS: Record<EntityKind, string> = {
  tokens: "Tokens",
  projects: "Projects",
  presales: "Presales",
  launches: "Fair launches",
  airdrops: "Airdrops",
  staking: "Staking",
};

export const ENTITY_ORDER: EntityKind[] = ["tokens", "projects", "presales", "launches", "airdrops", "staking"];

/** Route of the dedicated page for each record type. */
export const ENTITY_ROUTES: Record<EntityKind, string> = {
  tokens: "/explore/tokens",
  projects: "/explore/projects",
  presales: "/explore/presales",
  launches: "/explore/launches",
  airdrops: "/explore/airdrops",
  staking: "/explore/staking",
};

type Loose = Record<string, unknown>;
const asLoose = (record: unknown): Loose => record as Loose;
const strings = (values: unknown[]): string[] =>
  values.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim());

/** Network names a record reports (network, blockchain, ecosystem, chains). */
export function networkLabels(record: unknown): string[] {
  const r = asLoose(record);
  return [...new Set(strings([r.network, r.blockchain, r.ecosystem, ...(Array.isArray(r.chains) ? r.chains : [])]))];
}

/** Sector labels a record reports (category, tags, features). */
export function sectorLabels(record: unknown): string[] {
  const r = asLoose(record);
  return [...new Set(strings([r.category, ...(Array.isArray(r.tags) ? r.tags : []), ...(Array.isArray(r.features) ? r.features : [])]))];
}

const sameLabel = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const isLiveStatus = (status?: string) => ["active", "live"].includes((status ?? "").toLowerCase());
export const hasAudit = (record: unknown) => asLoose(record).verificationStatus === "audit_available";
export const isEthereumFamily = (record: unknown) => {
  const text = networkLabels(record).join(" ").toLowerCase();
  return text.includes("ethereum") || text.includes("sepolia");
};

const INTENT_TESTS: Record<IntentFilter, (record: unknown) => boolean> = {
  live: (record) => isLiveStatus(asLoose(record).status as string | undefined),
  audited: hasAudit,
  ethereum: isEthereumFamily,
};

/** Text fields searched for each record type (unchanged from the original page). */
const SEARCH_FIELDS: Record<EntityKind, string[]> = {
  tokens: ["name", "symbol", "description", "network"],
  projects: ["name", "description"],
  presales: ["title", "network"],
  launches: ["title", "network"],
  airdrops: ["title", "description", "network"],
  staking: ["name", "network"],
};

export function matchesRecord(kind: EntityKind, record: unknown, filters: ExploreFilters): boolean {
  const r = asLoose(record);
  const q = filters.query.trim().toLowerCase();
  if (q && !SEARCH_FIELDS[kind].some((field) => typeof r[field] === "string" && (r[field] as string).toLowerCase().includes(q))) {
    return false;
  }
  if (!filters.intents.every((intent) => INTENT_TESTS[intent](record))) return false;
  if (filters.sector && !sectorLabels(record).some((label) => sameLabel(label, filters.sector))) return false;
  if (filters.network && !networkLabels(record).some((label) => sameLabel(label, filters.network))) return false;
  return true;
}

export function filterDatasets(data: ExploreDatasets, filters: ExploreFilters): ExploreDatasets {
  const pick = <T,>(kind: EntityKind, items: T[]) => items.filter((item) => matchesRecord(kind, item, filters));
  return {
    tokens: pick("tokens", data.tokens),
    projects: pick("projects", data.projects),
    presales: pick("presales", data.presales),
    launches: pick("launches", data.launches),
    airdrops: pick("airdrops", data.airdrops),
    staking: pick("staking", data.staking),
  };
}

export function countRecords(data: ExploreDatasets, entity: EntityFilter = "all"): number {
  return ENTITY_ORDER.reduce((sum, kind) => (entity === "all" || entity === kind ? sum + data[kind].length : sum), 0);
}

export function hasActiveFilters(filters: ExploreFilters): boolean {
  return Boolean(filters.query.trim()) || filters.entity !== "all" || filters.intents.length > 0 || Boolean(filters.sector) || Boolean(filters.network);
}

/* ------------------------------------------------------------------ */
/* Facets                                                              */
/* ------------------------------------------------------------------ */

export interface FacetRow {
  label: string;
  total: number;
  byKind: Record<EntityKind, number>;
}

function buildFacet(data: ExploreDatasets, labelsOf: (record: unknown) => string[]): FacetRow[] {
  const rows = new Map<string, FacetRow>();
  for (const kind of ENTITY_ORDER) {
    for (const record of data[kind] as unknown[]) {
      for (const label of labelsOf(record)) {
        const key = label.toLowerCase();
        let row = rows.get(key);
        if (!row) {
          row = { label, total: 0, byKind: { tokens: 0, projects: 0, presales: 0, launches: 0, airdrops: 0, staking: 0 } };
          rows.set(key, row);
        }
        row.total += 1;
        row.byKind[kind] += 1;
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

export const buildNetworkFacets = (data: ExploreDatasets) => buildFacet(data, networkLabels);
export const buildSectorFacets = (data: ExploreDatasets) => buildFacet(data, sectorLabels);

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

export type TokenSortKey = "marketCap" | "price" | "change" | "volume";

export const tokenPrice = (t: Token) => t.market?.price ?? t.price;
export const tokenChange = (t: Token) => t.market?.priceChange24h ?? t.priceChange24h;
export const tokenVolume = (t: Token) => t.market?.volume24h ?? t.volume24h;
export const tokenMarketCap = (t: Token) => t.market?.marketCap ?? t.marketCap;

const TOKEN_ACCESSORS: Record<TokenSortKey, (t: Token) => number | undefined> = {
  marketCap: tokenMarketCap,
  price: tokenPrice,
  change: tokenChange,
  volume: tokenVolume,
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Sorts a copy; tokens without the metric always sort last, whichever the direction. */
export function sortTokens(tokens: Token[], key: TokenSortKey, direction: "asc" | "desc"): Token[] {
  const get = TOKEN_ACCESSORS[key];
  return tokens
    .map((token, index) => ({ token, index, value: get(token) }))
    .sort((a, b) => {
      const av = isNum(a.value);
      const bv = isNum(b.value);
      if (av && bv) {
        const diff = direction === "desc" ? (b.value as number) - (a.value as number) : (a.value as number) - (b.value as number);
        return diff || a.index - b.index;
      }
      if (av !== bv) return av ? -1 : 1;
      return a.index - b.index;
    })
    .map((entry) => entry.token);
}

export function tokenMovers(tokens: Token[], limit = 3) {
  const withChange = tokens.filter((t) => isNum(tokenChange(t)));
  const gainers = sortTokens(withChange, "change", "desc").filter((t) => (tokenChange(t) as number) > 0).slice(0, limit);
  const losers = sortTokens(withChange, "change", "asc").filter((t) => (tokenChange(t) as number) < 0).slice(0, limit);
  return { gainers, losers };
}

export type MarketSource = "live" | "simulated" | "mixed" | "none";

/** Whether the token figures come from a live provider, simulated data, or both. */
export function marketSource(tokens: Token[], providerMode: string): MarketSource {
  const priced = tokens.filter((t) => isNum(tokenPrice(t)));
  if (priced.length === 0) return "none";
  if (providerMode === "local") return "simulated";
  const live = priced.filter((t) => t.market?.isLive).length;
  return live === priced.length ? "live" : live === 0 ? "simulated" : "mixed";
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

/** Featured projects: highest reported TVL first, then catalogue order. No score is invented. */
export function featuredProjects(projects: Project[], limit = 4): Project[] {
  return projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => {
      const at = isNum(a.project.tvl) ? a.project.tvl : -1;
      const bt = isNum(b.project.tvl) ? b.project.tvl : -1;
      return bt - at || a.index - b.index;
    })
    .slice(0, limit)
    .map((entry) => entry.project);
}

/* ------------------------------------------------------------------ */
/* Opportunities                                                       */
/* ------------------------------------------------------------------ */

/** Leading number of strings such as "118.5 ETH"; null when absent. */
export function amount(value?: string): number | null {
  if (!value) return null;
  const n = parseFloat(value.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** 0..1 ratio only when both figures exist and the divisor is positive. */
export function ratio(part?: number | null, whole?: number | null): number | null {
  if (part == null || whole == null || whole <= 0) return null;
  return Math.min(1, Math.max(0, part / whole));
}

/** The presale to feature: a live one if there is one, otherwise the first in the list. */
export function pickFeaturedPresale(presales: Presale[]): Presale | undefined {
  return presales.find((p) => p.status === "live") ?? presales[0];
}

/* ------------------------------------------------------------------ */
/* Recent activity                                                     */
/* ------------------------------------------------------------------ */

export interface ActivityRecord {
  key: string;
  kind: EntityKind;
  label: string;
  title: string;
  network: string | null;
  href: string;
  time: number;
}

const ACTIVITY_LABEL: Record<EntityKind, string> = {
  tokens: "Token",
  projects: "Project",
  presales: "Presale",
  launches: "Fair launch",
  airdrops: "Airdrop",
  staking: "Staking pool",
};

export const DETAIL_ROUTES: Record<EntityKind, (id: string) => string> = {
  tokens: (id) => `/tokens/${id}`,
  projects: (id) => `/projects/${id}`,
  presales: (id) => `/launchpad/presales/${id}`,
  launches: (id) => `/launchpad/launches/${id}`,
  airdrops: (id) => `/airdrops/campaigns/${id}`,
  staking: (id) => `/staking/pools/${id}`,
};

/**
 * Only records that carry a usable source timestamp are listed. Position in an
 * API response is never treated as evidence that a record is new.
 */
export function recentActivity(data: ExploreDatasets, limit = 6): ActivityRecord[] {
  const out: ActivityRecord[] = [];
  for (const kind of ENTITY_ORDER) {
    for (const record of data[kind] as Array<{ id: string }>) {
      const r = asLoose(record);
      const stamp = [r.updatedAt, r.updated_at, r.createdAt, r.created_at].find(
        (v) => typeof v === "string" && Number.isFinite(Date.parse(v))
      ) as string | undefined;
      const title = [r.name, r.title, r.symbol].find((v) => typeof v === "string" && v.trim()) as string | undefined;
      if (!stamp || !title) continue;
      out.push({
        key: `${kind}-${record.id}`,
        kind,
        label: ACTIVITY_LABEL[kind],
        title,
        network: networkLabels(record)[0] ?? null,
        href: DETAIL_ROUTES[kind](record.id),
        time: Date.parse(stamp),
      });
    }
  }
  return out.sort((a, b) => b.time - a.time).slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

/** Compact USD ($1.23B). Returns null when the value is missing so callers show an unavailable state. */
export function formatUsdCompact(value?: number | null): string | null {
  if (!isNum(value)) return null;
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

export function formatPrice(value?: number | null): string | null {
  if (!isNum(value)) return null;
  const digits = Math.abs(value) >= 1 ? 2 : Math.abs(value) >= 0.01 ? 4 : 6;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits })}`;
}

export function formatPercent(value?: number | null): string | null {
  if (!isNum(value)) return null;
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

/** Deterministic day-level date (UTC) so server and client render identically. */
export function formatDay(iso?: string | number): string | null {
  if (iso === undefined) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatShortDay(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "today", "3 days ago", "2 months ago" — day granularity, matching the data. */
export function relativeDays(time: number, now: number = Date.now()): string {
  const days = Math.floor((now - time) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

/* ------------------------------------------------------------------ */
/* Derived views used by the redesigned sections                       */
/* ------------------------------------------------------------------ */

export interface MarketBreadth {
  up: number;
  down: number;
  flat: number;
  /** Tokens that report a 24h change. Tokens without one are not counted. */
  total: number;
}

/** Share of tokens moving up, down or flat. Only tokens with a reported 24h change count. */
export function marketBreadth(tokens: Token[]): MarketBreadth {
  const out: MarketBreadth = { up: 0, down: 0, flat: 0, total: 0 };
  for (const t of tokens) {
    const c = tokenChange(t);
    if (!isNum(c)) continue;
    out.total += 1;
    if (c > 0) out.up += 1;
    else if (c < 0) out.down += 1;
    else out.flat += 1;
  }
  return out;
}

export type TokenCollection = "gainers" | "losers" | "volume";

export const TOKEN_COLLECTIONS: { key: TokenCollection; label: string }[] = [
  { key: "gainers", label: "Gainers" },
  { key: "losers", label: "Losers" },
  { key: "volume", label: "Most traded" },
];

/** Token collections for the rail. Only tokens that report the ranking metric are included. */
export function tokenCollection(tokens: Token[], key: TokenCollection, limit = 10): Token[] {
  if (key === "gainers") return sortTokens(tokens.filter((t) => (tokenChange(t) ?? 0) > 0), "change", "desc").slice(0, limit);
  if (key === "losers") return sortTokens(tokens.filter((t) => (tokenChange(t) ?? 0) < 0), "change", "asc").slice(0, limit);
  return sortTokens(tokens.filter((t) => isNum(tokenVolume(t))), "volume", "desc").slice(0, limit);
}

/** Tokens for the market tape: those with a reported price, in market-cap order. */
export function tapeTokens(tokens: Token[], limit = 24): Token[] {
  return sortTokens(tokens.filter((t) => isNum(tokenPrice(t))), "marketCap", "desc").slice(0, limit);
}

/** Share of all catalogue records per network, largest first, with the tail folded into "Other". */
export function networkShare(networks: FacetRow[], keep = 4): { label: string; total: number }[] {
  const head = networks.slice(0, keep).map((n) => ({ label: n.label, total: n.total }));
  const rest = networks.slice(keep).reduce((sum, n) => sum + n.total, 0);
  return rest > 0 ? [...head, { label: "Other", total: rest }] : head;
}

/** Artwork shared by every catalogue record is not project identity, so it is not shown as a banner. */
export const isPlaceholderArt = (src?: string) => !src || /placeholder/i.test(src);

export interface LaunchItem {
  key: string;
  kind: "presale" | "launch";
  id: string;
  href: string;
  title: string;
  network: string;
  status: string;
  /** Start or end date reported by the source, as an ISO string. */
  start?: string;
  end?: string;
  raised?: string;
  hardCap?: string;
  progress: number | null;
  participants?: number;
  tokenId: string;
}

const dateMs = (iso?: string) => (iso && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : null);

/**
 * Launch rail order: live first, then by reported start date (earliest first), then the rest in catalogue order.
 * Nothing is added or inferred; records without dates simply sort last.
 */
export function launchRail(presales: Presale[], launches: FairLaunch[], excludePresaleId?: string, limit = 10): LaunchItem[] {
  const items: LaunchItem[] = [
    ...presales.filter((p) => p.id !== excludePresaleId).map<LaunchItem>((p) => ({
      key: `presale-${p.id}`, kind: "presale", id: p.id, href: DETAIL_ROUTES.presales(p.id), title: p.title, network: p.network, status: p.status,
      start: p.startTime ?? p.startDate, end: p.endTime ?? p.endDate, raised: p.totalRaised, hardCap: p.hardCap,
      progress: ratio(amount(p.totalRaised), amount(p.hardCap)), participants: p.participantCount, tokenId: p.tokenId,
    })),
    ...launches.map<LaunchItem>((l) => ({
      key: `launch-${l.id}`, kind: "launch", id: l.id, href: DETAIL_ROUTES.launches(l.id), title: l.title, network: l.network, status: l.status,
      start: l.startTime ?? l.startDate, end: l.endTime ?? l.endDate, raised: l.totalRaised, hardCap: undefined,
      progress: null, participants: l.participantCount, tokenId: l.tokenId,
    })),
  ];
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const al = isLiveStatus(a.item.status) ? 0 : 1;
      const bl = isLiveStatus(b.item.status) ? 0 : 1;
      if (al !== bl) return al - bl;
      const as = dateMs(a.item.start);
      const bs = dateMs(b.item.start);
      if (as !== null && bs !== null && as !== bs) return as - bs;
      if ((as === null) !== (bs === null)) return as === null ? 1 : -1;
      return a.index - b.index;
    })
    .slice(0, limit)
    .map((e) => e.item);
}

/** Staking pools ordered by reported APY (highest first); pools without a parsable APY keep catalogue order after. */
export function stakingByApy(pools: StakingPool[]): StakingPool[] {
  return pools
    .map((pool, index) => ({ pool, index, apy: amount(pool.apy) }))
    .sort((a, b) => (a.apy !== null && b.apy !== null ? b.apy - a.apy || a.index - b.index : a.apy !== null ? -1 : b.apy !== null ? 1 : a.index - b.index))
    .map((e) => e.pool);
}

/** Active campaigns first, otherwise catalogue order. */
export function airdropsByStatus(airdrops: AirdropCampaign[]): AirdropCampaign[] {
  return airdrops
    .map((a, index) => ({ a, index, live: isLiveStatus(a.status) ? 0 : 1 }))
    .sort((x, y) => x.live - y.live || x.index - y.index)
    .map((e) => e.a);
}
