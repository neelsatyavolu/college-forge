import { useState } from "react";
import type { KickstartData } from "@/lib/kickstart-ranking";
import { useJson } from "./hooks";
import KickstartList from "./KickstartList";

/** The Kickstart tab: how well each college launches careers. Loads its own data only when opened. */
export default function KickstartView() {
  const data = useJson<KickstartData>("/data/kickstart-ranking.json");
  const [query, setQuery] = useState("");
  return (
    <>
      <h2 className="rk-listtitle">Ranked on getting your career started</h2>
      <p className="rk-resultline rk-kick__lede">
        Internships, and a job or grad school soon after graduating, not pay: what happened to recent graduates, from each
        college’s own report and federal records, plus co-ops and funded internships where enough colleges publish them.
        Every figure links to its source. <a href="/rankings/methodology#kickstart">How it works</a>
      </p>
      <div className="rk-filters">
        <label className="rk-field rk-field--grow">
          <span>Find a college</span>
          <input className="rk-input" type="search" placeholder="Find a college" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {data.error && <div className="cf-notice" role="alert">{data.error}</div>}
      {!data.data && !data.error && <p className="rk-resultline">Loading the ranking…</p>}
      {data.data && (
        <>
          <p className="rk-resultline">
            <strong>{data.data.colleges.length}</strong> colleges: the U.S. News top 100 national universities and top 50
            liberal arts colleges on one list. {data.data.reporters} publish a usable outcomes report; the rest are ranked with
            estimates and wider ranges. The small number under each rank is its likely range. Tap a college for its figures and
            sources.
          </p>
          <KickstartList data={data.data} query={query} />
        </>
      )}
    </>
  );
}
