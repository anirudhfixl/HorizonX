import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { AirdropCampaign, FairLaunch, Presale, StakingPool } from "@/api";
import { StatusBadge } from "@/components/shared/status-badge";
import { NetworkChip } from "@/components/shared/network-chip";
import {
  airdropsByStatus,
  amount,
  formatShortDay,
  launchRail,
  pickFeaturedPresale,
  ratio,
  stakingByApy,
  type LaunchItem,
} from "./explore-model";
import { Chapter, SectionHeader, Unavailable, ViewAll } from "./explore-ui";
import { Rail } from "./rail";

function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="xd-progress">
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ---------------------------- Launchpad ---------------------------- */

function Spotlight({ presale }: { presale: Presale }) {
  const raised = amount(presale.totalRaised);
  const hard = amount(presale.hardCap);
  const soft = amount(presale.softCap);
  const pct = ratio(raised, hard);
  const softPos = ratio(soft, hard);
  const ends = formatShortDay(presale.endTime ?? presale.endDate);
  return (
    <Link to={`/launchpad/presales/${presale.id}`} className="xd-spot">
      <div className="xd-spot__heading">
        <h3>{presale.title}</h3>
      </div>
      {presale.description && <p>{presale.description}</p>}
      <div className="xd-spot__raise">
        <strong>{presale.totalRaised ?? <Unavailable />}</strong>
        <span>{presale.hardCap ? `raised of ${presale.hardCap} hard cap` : "hard cap not reported"}</span>
      </div>
      {pct !== null ? (
        <div>
          <div className="xd-featured__bar">
            <Progress value={pct} label={`${presale.title} raised toward hard cap`} />
            {softPos !== null && <span aria-hidden="true" className="xd-featured__soft" style={{ left: `${Math.round(softPos * 100)}%` }} />}
          </div>
          <p className="xd-featured__caption">
            {Math.round(pct * 100)}% of hard cap{presale.softCap ? ` · soft cap ${presale.softCap}` : ""}
          </p>
        </div>
      ) : (
        <p className="xd-featured__caption">Progress unavailable: cap data is missing for this round.</p>
      )}
      <div className="xd-spot__foot">
        <span className="xd-featured__meta">
          <StatusBadge status={presale.status} className="xd-spot__status" />
          <NetworkChip network={presale.network} className="xd-spot__network" />
          {typeof presale.participantCount === "number" && <span>{presale.participantCount.toLocaleString("en-US")} participants</span>}
          {ends && <span>Ends {ends}</span>}
        </span>
        <span className="xd-lead__cta">Open presale <ArrowRight aria-hidden="true" /></span>
      </div>
    </Link>
  );
}

function LaunchCard({ item }: { item: LaunchItem }) {
  const start = formatShortDay(item.start);
  const end = formatShortDay(item.end);
  const when = start ? `Starts ${start}` : end ? `Ends ${end}` : "Dates not reported";
  return (
    <li>
      <Link to={item.href} className="xd-launch">
        <span className="xd-launch__when">{when}</span>
        <span className="xd-launch__top">
          <span className="xd-label">{item.kind === "presale" ? "Presale" : "Fair launch"}</span>
          <StatusBadge status={item.status} className="xd-launch__status" />
        </span>
        <b className="xd-launch__title">{item.title}</b>
        {item.progress !== null ? (
          <Progress value={item.progress} label={`${item.title} raised toward hard cap`} />
        ) : (
          <span className="xd-launch__rule" aria-hidden="true" />
        )}
        <span className="xd-launch__figure">
          {item.kind === "presale" ? (
            <>
              <strong>{item.raised ?? <Unavailable />}</strong>
              <small>{item.hardCap ? `of ${item.hardCap}` : "hard cap not reported"}</small>
            </>
          ) : (
            <>
              <strong>{item.tokenId.toUpperCase()}</strong>
              <small>{typeof item.participants === "number" ? `${item.participants.toLocaleString("en-US")} participants` : "token"}</small>
            </>
          )}
        </span>
        <NetworkChip network={item.network} className="xd-launch__network" />
      </Link>
    </li>
  );
}

interface LaunchpadProps {
  presales: Presale[];
  launches: FairLaunch[];
  showPresales: boolean;
  showLaunches: boolean;
  totals: { presales: number; launches: number };
}

export function LaunchpadSection({ presales, launches, showPresales, showLaunches, totals }: LaunchpadProps) {
  const featured = showPresales ? pickFeaturedPresale(presales) : undefined;
  const rail = launchRail(showPresales ? presales : [], showLaunches ? launches : [], featured?.id);
  if (!featured && rail.length === 0) return null;

  return (
    <Chapter labelledBy="xd-launchpad-title">
      <SectionHeader
        id="xd-launchpad-title"
        title="Launchpad"
        description="Presales and fair launches, live first and then by reported start date."
        aside={
          <div className="xd-head__tools">
            <ViewAll to="/explore/presales" className="xd-link--button">Presales</ViewAll>
            <ViewAll to="/explore/launches" className="xd-link--button">Fair launches</ViewAll>
          </div>
        }
      />
      <div className={featured && rail.length > 0 ? "xd-launchpad" : "xd-launchpad xd-launchpad--solo"}>
        {featured && <Spotlight presale={featured} />}
        {rail.length > 0 && (
          <Rail label="Upcoming and live launches" className="xd-launchpad__rail" trackClassName="xd-rail__track--launch" autoStep>
            {rail.map((item) => <LaunchCard key={item.key} item={item} />)}
          </Rail>
        )}
      </div>
    </Chapter>
  );
}

/* ------------------- Airdrops and staking (two lanes) ------------------- */

function AirdropLane({ airdrops }: { airdrops: AirdropCampaign[] }) {
  const ordered = airdropsByStatus(airdrops);
  const [first, ...others] = ordered;
  const claimedOf = (a: AirdropCampaign) => ratio(a.claimedCount, a.recipientCount);
  const firstClaimed = claimedOf(first);
  return (
    <div className="xd-lane xd-lane--airdrop">
      <header className="xd-lane__head">
        <h3 id="xd-airdrops-title">Airdrops</h3>
        <ViewAll to="/explore/airdrops" className="xd-link--button">Visit</ViewAll>
      </header>
      <p className="xd-lane__note">Active campaigns ranked by claim activity.</p>
      <Link to={`/airdrops/campaigns/${first.id}`} className="xd-drop">
        <span className="xd-drop__top">
          <span className="xd-label">{first.type} distribution</span>
          <StatusBadge status={first.status} className="xd-status-plain" />
        </span>
        <span className="xd-drop__reward">{first.totalReward ?? <Unavailable />}</span>
        <span className="xd-drop__title">{first.title}</span>
        {firstClaimed !== null && <Progress value={firstClaimed} label={`${first.title} claimed`} />}
        <span className="xd-drop__sub">
          <NetworkChip network={first.network} className="xd-network-plain" />
          {firstClaimed !== null && <span>{(first.claimedCount ?? 0).toLocaleString("en-US")} of {(first.recipientCount ?? 0).toLocaleString("en-US")} claimed</span>}
        </span>
      </Link>
      {others.length > 0 && (
        <ul className="xd-list" aria-label="More airdrop campaigns">
          {others.slice(0, 4).map((a) => {
            const claimed = claimedOf(a);
            return (
              <li key={a.id}>
                <Link to={`/airdrops/campaigns/${a.id}`} className="xd-item">
                  <span className="xd-item__main">
                    <b>{a.title}</b>
                    <small>
                      <StatusBadge status={a.status} className="xd-status-plain" />
                      <NetworkChip network={a.network} className="xd-network-plain" />
                      {claimed !== null && <span>{Math.round(claimed * 100)}% claimed</span>}
                    </small>
                  </span>
                  <span className="xd-item__figure"><b>{a.totalReward ?? <Unavailable />}</b><small>total reward</small></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StakingLane({ pools }: { pools: StakingPool[] }) {
  const ordered = stakingByApy(pools).slice(0, 5);
  const [featured, ...others] = ordered;
  const lockLabel = (pool: StakingPool) =>
    (pool.lockPeriodDays ?? 0) > 0 ? `${pool.lockPeriodDays} day lock` : "Flexible unlock";

  return (
    <div className="xd-lane xd-lane--staking">
      <header className="xd-lane__head">
        <h3 id="xd-staking-title">Staking</h3>
        <ViewAll to="/explore/staking" className="xd-link--button">Visit</ViewAll>
      </header>
      <p className="xd-lane__note">Pools ranked by reported APY.</p>

      {featured && (
        <Link to={`/staking/pools/${featured.id}`} className="xd-yield-feature">
          <span className="xd-yield-feature__primary">
            <span className="xd-label">TOP APY</span>
            <span className="xd-yield-feature__apy">
              <strong>{featured.apy ?? <Unavailable />}</strong>
              <small>APY</small>
            </span>
            <b className="xd-yield-feature__title">{featured.name}</b>
            <span className="xd-yield-feature__meta">
              <NetworkChip network={featured.network} className="xd-network-plain" />
              <span className="xd-lockchip xd-lockchip--plain">{lockLabel(featured)}</span>
            </span>
          </span>
          <span className="xd-yield-feature__stats" aria-label="Staking pool details">
            <span>
              <small>TOTAL STAKED</small>
              <strong>{featured.totalStaked ?? <Unavailable />}</strong>
            </span>
            <span>
              <small>LOCK PERIOD</small>
              <strong>{lockLabel(featured)}</strong>
            </span>
          </span>
        </Link>
      )}

      {others.length > 0 && (
        <ol className="xd-yield" aria-label="More staking pools by APY">
          {others.map((pool) => (
            <li key={pool.id}>
              <Link to={`/staking/pools/${pool.id}`} className="xd-yield__row">
                <span className="xd-yield__apy">
                  <b>{pool.apy ?? <Unavailable />}</b>
                  <small>APY</small>
                </span>
                <span className="xd-yield__main">
                  <b>{pool.name}</b>
                  <small>
                    <NetworkChip network={pool.network} className="xd-network-plain" />
                    <span className="xd-lockchip xd-lockchip--plain">{lockLabel(pool)}</span>
                  </small>
                </span>
                <span className="xd-yield__figure">
                  <b>{pool.totalStaked ?? <Unavailable />}</b>
                  <small>total staked</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

interface OpportunitiesProps {
  airdrops: AirdropCampaign[];
  pools: StakingPool[];
}

/** Airdrops (reward and claims) and staking (APY and lock) share one band but keep different layouts. */
export function OpportunitiesSection({ airdrops, pools, totals }: OpportunitiesProps) {
  const hasAirdrops = airdrops.length > 0;
  const hasStaking = pools.length > 0;
  if (!hasAirdrops && !hasStaking) return null;
  return (
    <Chapter labelledBy="xd-opps-title">
      <SectionHeader
        id="xd-opps-title"
        title="Earn and claim"
        description="Reward campaigns to claim, and staking pools to earn from. Active airdrops come first."
      />
      <div className={hasAirdrops && hasStaking ? "xd-lanes" : "xd-lanes xd-lanes--solo"}>
        {hasAirdrops && <AirdropLane airdrops={airdrops} />}
        {hasStaking && <StakingLane pools={pools} />}
      </div>
    </Chapter>
  );
}
