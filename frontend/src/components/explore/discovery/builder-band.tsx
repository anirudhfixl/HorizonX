import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus } from "lucide-react";
import { Reveal } from "./rail";

/** Closing band: the same ecosystem, now with a way in. No box, just the page's own gradient. */
export function BuilderBand() {
  return (
    <Reveal as="section" aria-labelledby="xd-builder-title" className="xd-band xd-band--end">
      <div className="xd-wrap xd-builder">
        <div>
          <span className="xd-label">Build on HorizonX</span>
          <h2 id="xd-builder-title">Bring your project into the ecosystem</h2>
          <p>Create assets, launch fundraising rounds and publish project information with HorizonX tools.</p>
        </div>
        <div className="xd-builder__actions">
          <Link to="/tokens/create" className="xd-btn xd-btn--primary"><Plus aria-hidden="true" />Create token</Link>
          <Link to="/launchpad/presales/create" className="xd-btn">Create presale</Link>
          <Link to="/explore/projects" className="xd-btn xd-btn--ghost">Project directory <ArrowRight aria-hidden="true" /></Link>
        </div>
      </div>
    </Reveal>
  );
}
