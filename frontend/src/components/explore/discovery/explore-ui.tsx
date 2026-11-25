import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Reveal } from "./rail";

/**
 * One chapter of the Explore page: a full-width band (flat on the page background, or a soft tint)
 * with a shared inner column, so every section aligns to the same edges.
 */
export function Chapter({
  labelledBy,
  tone = "flat",
  className,
  children,
}: {
  labelledBy: string;
  tone?: "flat" | "tint";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Reveal as="section" aria-labelledby={labelledBy} className={`xd-band xd-band--${tone} ${className ?? ""}`}>
      <div className="xd-wrap">{children}</div>
    </Reveal>
  );
}

/** One heading pattern for every Explore section. */
export function SectionHeader({
  id,
  title,
  description,
  aside,
}: {
  id: string;
  title: string;
  description?: string;
  aside?: React.ReactNode;
}) {
  return (
    <header className="xd-head">
      <div className="xd-head__copy">
        <h2 id={id}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {aside && <div className="xd-head__aside">{aside}</div>}
    </header>
  );
}

export function ViewAll({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) {
  return (
    <Link to={to} className={`xd-link ${className ?? ""}`}>
      {children}
      <ArrowUpRight aria-hidden="true" />
    </Link>
  );
}

/** Marks a value as unavailable instead of leaving it blank or guessing. */
export function Unavailable({ label = "Not reported" }: { label?: string }) {
  return (
    <span className="xd-na" title={label}>
      <span aria-hidden="true">—</span>
      <span className="xd-sr">{label}</span>
    </span>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={`xd-skeleton ${className ?? ""}`} aria-hidden="true" />;
}
