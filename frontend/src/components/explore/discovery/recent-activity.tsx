import React from "react";
import { Link } from "react-router-dom";
import { NetworkChip } from "@/components/shared/network-chip";
import { formatDay, relativeDays, type ActivityRecord } from "./explore-model";
import { Chapter, SectionHeader } from "./explore-ui";
import { Rail } from "./rail";

/** Latest catalogue updates as a timeline rail. Only records with a source-supplied timestamp appear. */
export function RecentActivity({ records }: { records: ActivityRecord[] }) {
  return (
    <Chapter labelledBy="xd-recent-title">
      <SectionHeader
        id="xd-recent-title"
        title="Recently updated"
        description="Catalogue records with an update or creation date supplied by their source, newest first."
      />
      {records.length > 0 ? (
        <Rail label="Recently updated records" trackClassName="xd-rail__track--timeline">
          {records.map((record) => (
            <li key={record.key} className="xd-event">
              <time dateTime={new Date(record.time).toISOString()} className="xd-event__time">
                {formatDay(record.time)}
                <small>{relativeDays(record.time)}</small>
              </time>
              <span className="xd-event__dot" aria-hidden="true" />
              <Link to={record.href} className="xd-event__body">
                <span className="xd-label">{record.label}</span>
                <b>{record.title}</b>
                {record.network ? <NetworkChip network={record.network} /> : <small>Network not reported</small>}
              </Link>
            </li>
          ))}
        </Rail>
      ) : (
        <p className="xd-empty-line">No source timestamps are available yet. Activity appears here once catalogue providers supply reliable dates.</p>
      )}
    </Chapter>
  );
}
