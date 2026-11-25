import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import type { Project } from "@/api";
import { AssetMark } from "@/components/market/asset-mark";
import { featuredProjects, formatUsdCompact, isPlaceholderArt, networkLabels } from "./explore-model";
import { Chapter, SectionHeader, ViewAll } from "./explore-ui";

/** Banner only when the record carries real artwork. Shared placeholder art is never shown as project identity. */
function Banner({ project }: { project: Project }) {
  const src = project.bannerImage || project.banner || project.image;
  const [failed, setFailed] = useState(false);
  if (isPlaceholderArt(src) || failed) {
    return (
      <div className="xd-banner xd-banner--plain" aria-hidden="true">
        <span>{(project.name || "P").slice(0, 1)}</span>
      </div>
    );
  }
  return (
    <div className="xd-banner" aria-hidden="true">
      <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    </div>
  );
}

function Lead({ project }: { project: Project }) {
  const network = networkLabels(project)[0];
  const tvl = formatUsdCompact(project.tvl);
  return (
    <Link to={`/projects/${project.id}`} className="xd-lead">
      <Banner project={project} />
      <div className="xd-lead__scrim" aria-hidden="true" />
      <div key={project.id} className="xd-lead__body">
        <div className="xd-lead__badges">
          <span className="xd-lead__badge xd-lead__badge--featured"><i /> Featured</span>
          {network && <span className="xd-lead__badge">{network}</span>}
        </div>
        <div className="xd-lead__heading">
          <h3>{project.name}</h3>
          <span>{project.category || project.ecosystem || "Web3 project"}</span>
        </div>
        <div className="xd-lead__identity">
          <AssetMark symbol={project.name || "P"} logoUrl={project.logoUrl || project.logo} size="md" />
          <div>
            <b>{project.ecosystem || project.category || "Project ecosystem"}</b>
            <small>{project.category || "Project profile"}</small>
          </div>
        </div>
        <p>{project.description || "Explore the project profile, network information and ecosystem activity."}</p>
        <dl className="xd-lead__facts">
          <div><dt>TVL</dt><dd>{tvl ?? "Not reported"}</dd></div>
          <div><dt>NETWORK</dt><dd>{network ?? "Not specified"}</dd></div>
          <div><dt>SECURITY</dt><dd className={project.verificationStatus === "audit_available" ? "is-up" : ""}>{project.verificationStatus === "audit_available" ? <><ShieldCheck aria-hidden="true" /> Audit available</> : "Not reported"}</dd></div>
        </dl>
        <span className="xd-lead__cta">Open project <ArrowUpRight aria-hidden="true" /></span>
      </div>
    </Link>
  );
}

function ProjectThumb({ project }: { project: Project }) {
  const src = project.bannerImage || project.banner || project.image;
  const [failed, setFailed] = useState(false);
  if (src && !isPlaceholderArt(src) && !failed) {
    return (
      <span className="xd-prow__thumb" aria-hidden="true">
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      </span>
    );
  }
  return (
    <span className="xd-prow__thumb xd-prow__thumb--mark" aria-hidden="true">
      <AssetMark symbol={project.name || "P"} logoUrl={project.logoUrl || project.logo} size="md" />
    </span>
  );
}

function ProjectRow({ project, onSelect }: { project: Project; onSelect: () => void }) {
  const network = networkLabels(project)[0];
  const tvl = formatUsdCompact(project.tvl);
  const status = tvl ? `${tvl} TVL` : project.verificationStatus === "audit_available" ? "Audit available" : "Project details";
  return (
    <li>
      <button type="button" className="xd-prow" onClick={onSelect}>
        <ProjectThumb project={project} />
        <span className="xd-prow__text">
          <b>{project.name}</b>
          <small>{project.category || project.ecosystem || "Web3 project"}</small>
        </span>
        <span className="xd-prow__meta">
          <span className="xd-prow__network">{network ?? "Network not specified"}</span>
          <small className={project.verificationStatus === "audit_available" && !tvl ? "is-up" : ""}>{status}</small>
        </span>
      </button>
    </li>
  );
}

export function ProjectShowcase({ projects }: { projects: Project[] }) {
  // Keep the complete ranked catalogue available so choosing a row promotes it
  // into the lead card and the next project fills the vacated slot.
  const ranked = featuredProjects(projects, projects.length);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const lead = ranked.find((project) => project.id === selectedId) || ranked[0];
  if (!lead) return null;
  const visibleRows = ranked.filter((project) => project.id !== lead.id).slice(0, 5);
  return (
    <Chapter labelledBy="xd-projects-title">
      <SectionHeader
        id="xd-projects-title"
        title="Featured projects"
        description="Protocols, teams and infrastructure builders, ordered by reported TVL where available."
        aside={
          <div className="xd-head__tools">
            <ViewAll to="/explore/projects" className="xd-link--button">All projects</ViewAll>
          </div>
        }
      />
      <div className="xd-showcase">
        <Lead key={lead.id} project={lead} />
        <div className="xd-prows">
          <div className="xd-prows__head">
            <span>TOP PROJECTS</span>
            <span>{visibleRows.length}</span>
          </div>
          <ol className="xd-prows__list" aria-label="Ranked featured projects">
            {visibleRows.map((project) => (
              <ProjectRow key={project.id} project={project} onSelect={() => setSelectedId(project.id)} />
            ))}
          </ol>
        </div>
      </div>
    </Chapter>
  );
}
