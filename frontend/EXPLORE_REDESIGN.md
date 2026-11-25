# HorizonX Explore redesign: research, design decisions and plan

Status: Phases 1 and 2 (audit, research, design). Implementation follows in the same pass.

## 1. Audit of the current page

Source of truth: the uploaded `src.zip`. Explore lives in `src/pages/explore/page.tsx` and `src/components/explore/discovery/*`.

| Area | Current implementation | Problem |
|---|---|---|
| Page shell | One `max-w-[1520px]` column, `gap` between sections | Every section is a sibling block, so the page reads as a stack |
| Toolbar | `xd-panel` card with search, 7 tabs, 2 selects, 3 chips, count line | Four rows tall, form-like |
| Market snapshot | 4 to 5 equal cells in a strip | Generic. No lead metric, nothing to read at a glance |
| Token market | Bordered table card plus a bordered movers card | Admin dashboard feel, 10 identical rows |
| Projects | 4 identical bordered cards with banners | No hierarchy, banner fallback art repeats |
| Network and sector | Two bordered panels with bar rows and pill lists | Looks like statistics, not navigation |
| Launchpad | Featured card plus one bordered list card | Two boxes side by side |
| Airdrops and staking | Two equal bordered panels, one shared row component | Visually indistinguishable |
| Recently updated | Bordered list of 6 rows | Repetitive, vertical |
| Builder CTA | Bordered rectangle | Generic |

What is already good and is kept:

- `explore-model.ts` is pure and honest: facets, filtering, sorting, `featuredProjects`, `recentActivity` (source timestamps only), `formatXxx` helpers that return `null` for missing values.
- `use-explore-data.ts` composes the existing hooks only.
- Routing: `ENTITY_ROUTES` and `DETAIL_ROUTES`.
- The active provider is `local`, so every market figure is simulated. The page must keep saying so.

Data limits that shape the design:

- Token records carry price, 24h change, volume and market cap, but no price history. A price sparkline would have to be invented, so none is drawn.
- Presales carry `totalRaised`, `hardCap`, `softCap`, dates and participants as strings, so funding progress is real.
- Airdrops carry claimed and recipient counts. Staking carries `apy`, `lockPeriodDays` and `totalStaked`.
- Every record has network and sector fields, so network distribution and sector counts are real.
- No TVL history, no per-network volume.

## 2. Competitor research

Access notes. I tried each product directly first.

| Product | Access | What I could actually inspect |
|---|---|---|
| CoinGecko | Page fetched (Trending Categories page) | Global stats bar, highlight modules (Trending, Top Gainers, Narratives), tab and pill filters, dense table with 7-day sparklines |
| CoinMarketCap | Academy article and the markdown index fetched | Three highlight modules above the table (Trending, Biggest Gainers, Recently Added), view chips (Top, Trending, New, Most Visited), KPI strip. The markdown index is a summary, so layout details are partly hedged |
| DefiLlama | `defillama.com` blocked in this environment. Used a Bankless guide and search results | Overview dashboard: aggregate TVL with trend chart, chain filter tags that rescope the whole page, protocol table, side navigation to Yields, Volumes, Fees. I did not see the live interface |
| RootData | `rootdata.com` blocked. Used a 2023 ChainCatcher article | Linked pages: projects, ecosystem map ranking chains by project count, fundraising, investors, collections, tag map. Relationships are the organising idea. The article is old, so the current UI may differ |

Nothing below claims first-hand visual inspection of DefiLlama or RootData.

### Comparison

| Concern | CoinGecko | CoinMarketCap | DefiLlama | RootData |
|---|---|---|---|---|
| Large datasets | Dense table, paging, sparklines | Dense table, view chips | Table plus chart header | Many small linked pages |
| Mixed information | Highlight modules above table | Highlight modules above table | Sidebar to sibling dashboards | Cross-links between entity types |
| Related navigation | Category chips | Chip views | Chain tags rescope the page | Ecosystem map, collections |
| Hierarchy without cards | Whitespace and small caps labels | Same | Lead number plus chart | Rankings |
| Compact market info | Colour-coded delta, sparkline | Same | Delta columns | Rankings, tags |

### Patterns worth borrowing

1. Highlights above the table (CMC, CoinGecko): three or four short lists such as gainers, losers and most traded, so the table does not have to carry discovery alone.
2. Scope-the-whole-page filters (DefiLlama chain tags): selecting a network or sector rescopes everything. HorizonX already does this. It becomes the main interaction.
3. One lead number (DefiLlama): a single large metric with supporting figures.
4. Entity-to-entity links (RootData): networks and sectors shown with what lives in them.
5. A thin global stats strip (CoinGecko): ambient market context without a card.

### Patterns that do not suit HorizonX

- Sparklines and trend charts: no history data exists. Drawing them would fabricate.
- 100-row paginated tables: this page is a hub that routes to `/explore/tokens`.
- AI summary panels (CoinGecko, CMC): no such data and out of scope.
- Dashboard builders and sidebars (DefiLlama): the global navbar is fixed and must not change.
- Investor and funding graphs (RootData): no such records.

## 3. Information architecture

Reading order, as chapters on one continuous page. Each chapter has a number and the same header pattern, and the page background changes only through gradual tint bands.

| # | Chapter | Composition | Data |
|---|---|---|---|
| tape | Market tape | Auto-moving token ticker, directly under the hero | tokens |
| cmd | Discovery bar | Search, record-type tabs, network and sector selects, quick filters, active-filter tokens, count, refresh. One block, no card | all |
| 01 | Market intelligence | Asymmetric bento: lead 24h volume, supporting metrics, market breadth bar, top gainer | market overview, token changes |
| 02 | Token market | Collection rail (gainers, losers, most traded) above a sortable ranked table | tokens |
| 03 | Featured projects | One lead project plus a ranked side list | projects |
| 04 | Ecosystem | Network rail with distribution bar, sector tile rail | facets |
| 05 | Launchpad | Spotlight presale plus a date-ordered horizontal rail | presales, fair launches |
| 06 | Opportunities | Airdrops (reward lane) and staking (yield lane) in one band, deliberately different treatments | airdrops, staking |
| 07 | Recently updated | Horizontal timeline rail on source timestamps | updatedAt, createdAt |
| end | Builder CTA | Full-width closing band, no box | none |

## 4. Visual direction

- Existing tokens only: `--page-bg`, `--surface-primary`, `--surface-elevated`, `--border-subtle`, `--border-strong`, `--primary`, `--text-primary`, `--text-muted`, `--status-active`, `--status-failed`. No new palette, no orange.
- Depth comes from tint bands (`color-mix` of `--primary` into the surface) and hairlines, not boxes. Borders only where they help: table rows, focus, selected states.
- The hero keeps its own identity. The page-level starfield is hidden under the content area so it does not compete with data.
- Typography: tabular mono for figures, tight sans headings, small-caps style chapter labels.
- Motion: one auto-moving element (the tape). Everything else scrolls manually. Reveals are transform and opacity only.

## 5. Layout choices and why

- Market intelligence as a bento: a lead metric gives the section a point of view, and breadth (share of tokens up, down, flat) is computed from real 24h changes.
- Token market as hybrid: rails answer "what is moving", the table answers "compare precisely". The table keeps sorting and has a stacked mobile treatment.
- Projects as lead plus list: the lead gets the banner and the description. The rest are scannable rows. Missing banners fall back to a neutral purple-tinted surface, never decorative art.
- Ecosystem as rails: a network is a destination, so it is a tile with a count, a composition bar and a click that rescopes the page.
- Launchpad as spotlight plus rail: time and progress are the story, so it runs horizontally and is ordered by start date.
- Opportunities as two lanes in one band: airdrops lead with reward and claimed share. Staking leads with APY and lock period. Same band, different grammar.
- Activity as a timeline: dates are real and sorted, the rail shows direction.

## 6. Motion rules

1. Only the market tape moves by itself.
2. Every rail is a native `overflow-x: auto` scroller with scroll-snap, arrow buttons and touch scrolling.
3. Auto-movement pauses on hover, focus, touch and manual scroll, and does not run under `prefers-reduced-motion`.
4. No duplicated records to fake an endless loop. The tape ping-pongs.
5. Reveals never change layout: opacity and transform only, and content is visible if observers are unavailable.

## 7. Responsive plan

| Width | Behaviour |
|---|---|
| 1440 | 12-column bands, bento at full ratio, tables with all columns |
| 1280 | Same grid, tighter gutters |
| 820 | Bento collapses to two columns, lanes stack, table drops volume column |
| 390 | Single column, rails keep touch scrolling, table becomes token, price, 24h with market cap under the name, controls wrap |

## 8. Implementation plan

1. `explore-model.ts`: add derived helpers only (breadth, collections, network share, launch ordering). Existing exports unchanged.
2. `use-rail.ts` and `rail.tsx`: shared scroller with arrows, plus the auto-move and reveal hooks.
3. Rewrite each section component, keeping props that carry data and filters.
4. Rewrite `explore-discovery.css` (scoped to `.hx-xd`) and trim `.explore-page` rules.
5. Rewrite `page.tsx` composition only. Hero, navbar, footer untouched.
6. Verify: typecheck, lint, existing tests, production bundle, rendered review at 1440, 1280, 820 and 390.

---

# Result

## Files
New: `src/components/explore/discovery/{rail.tsx, use-rail.ts, token-tape.tsx}`, `EXPLORE_REDESIGN.md`.
Modified: `src/pages/explore/page.tsx`, and in `src/components/explore/discovery/`: `explore-discovery.css` (rewritten), `explore-model.ts` (helpers appended, existing exports unchanged), `explore-ui.tsx`, `discovery-toolbar.tsx`, `market-snapshot.tsx`, `token-market-table.tsx`, `project-showcase.tsx`, `ecosystem-browser.tsx`, `opportunities.tsx`, `recent-activity.tsx`, `builder-band.tsx`.
Removed: nothing. `AirdropsPanel`, `StakingPanel` and `MarketSnapshot` are replaced by `OpportunitiesSection` and `MarketIntelligence` (the only importer was page.tsx). Navbar, footer, hero, `use-explore-data.ts`, `explore-page.css` untouched.

## Preserved
Search, record-type tabs and counts, network and sector selects, quick filters, reset, refresh, sorting, facet tiles that filter the page, all routes, simulated/live labelling, missing values shown as unavailable, source timestamps only for activity. No new dependencies.

## Behaviour changes to know about
- Staking pools now ranked by APY (was catalogue order). Airdrops list active first.
- Launch rail ordered live first, then by start date.
- Shared placeholder banner art is no longer shown on projects (neutral surface with initial instead).

## QA actually run
- Real original code and data layer bundled with esbuild, Tailwind compiled, rendered in Chromium at 1440, 1280, 820, 390. The hero was stubbed. Fonts fell back to system fonts.
- 47 scripted browser checks passed: search, tabs, selects, chips, reset, refresh, sorting, collections, rail paging, facet tiles, tape drift/pause on hover, focus and button, reduced motion, reveal, link routes, no overflow outside scrollers, table fits at all four widths. These found and I fixed one bug (tape never started).
- Existing tests data-provenance, cross-ecosystem-relationships, token-explorer pass.
- NOT run: `npm run build`, `npm run lint`, the project's real `tsc` (no node_modules, installs blocked). A shimmed typecheck of the Explore files showed no genuine errors but is weaker than the real one. Please run `npm run typecheck && npm run build` locally.

## Limitations
- No screenshots were attached to the brief, so I worked from the code.
- DefiLlama and RootData could not be opened directly; research used third-party descriptions.
- No price history exists, so no sparklines. Most projects have no TVL, so the lead project falls back to catalogue order.
- Not tested on a real touch device or in other browsers.
