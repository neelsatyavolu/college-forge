// The List tab: every application in one compact list, best average rank first.

function useRankingSchools() {
  const [state, setState] = React.useState({ schools: null, official: [], extra: null, career: null, kickstart: null, error: false });
  React.useEffect(() => {
    let live = true;
    const load = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    // The official lists only fill in schools the career file doesn't cover, so the list still shows without them.
    // They also hold the WSJ and Princeton Review lists the average adds.
    const official = load("/data/official-rankings.json").catch(() => null);
    Promise.all([load("/data/career-ranking.json"), official])
      .then(([j, o]) => {
        if (live) setState((s) => ({ ...s, schools: Array.isArray(j.schools) ? j.schools : [], official: o ? window.cfRankList.officialSchools(o) : [], extra: (o && o.extra) || null, error: false }));
      })
      .catch(() => { if (live) setState((s) => ({ ...s, schools: null, official: [], extra: null, error: true })); });
    // The Kickstart ranking joins the average when it arrives; the list still shows without it.
    load("/data/kickstart-ranking.json")
      .then((k) => { if (live && k && Array.isArray(k.colleges)) setState((s) => ({ ...s, kickstart: k.colleges })); })
      .catch(() => undefined);
    // The student's own career ranking (My path, with the majors and weights saved on the Career rankings page)
    // joins the average when it arrives; until then, or without it, the list averages the published rankings.
    fetch("/api/rankings/path", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live && j && Array.isArray(j.ranks)) setState((s) => ({ ...s, career: j.ranks })); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  return state;
}
// Scattergrams orders its charts by the same ranking.
window.cfUseRankingSchools = useRankingSchools;

const RANK_MODE_KEY = "cf.rankListMode";
const RANK_MODES = [{ id: "rank", label: "By rank" }, { id: "chances", label: "Rank + chances" }];

function RankList({ tracker, data, onWorkspaceChange }) {
  const { SchoolMark } = window.cfApp;
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const { schools, official, extra, career, kickstart, error } = useRankingSchools();
  const [copied, setCopied] = React.useState("");
  const [mode, setMode] = React.useState(() => { try { return localStorage.getItem(RANK_MODE_KEY) === "chances" ? "chances" : "rank"; } catch (e) { return "rank"; } });
  const pickMode = (m) => { setMode(m); try { localStorage.setItem(RANK_MODE_KEY, m); } catch (e) { /* private mode: lasts this visit */ } };
  const collegeOf = (app) => (app.slug && (data.colleges || []).find((c) => c.slug === app.slug)) || null;
  // An app's saved major picks a school inside a college on the Kickstart ranking (engineering, business).
  const apps = tracker.apps.map((a) => { const c = collegeOf(a); return c && c.major ? { ...a, majors: [c.major] } : a; });
  const ranked = schools ? window.cfRankList.rankList(apps, schools, official, extra, career, kickstart) : [];
  const chanceOf = (app) => { const o = window.cfOdds ? window.cfOdds.oddsForApp(data, app) : null; return o ? o.percent : null; };
  const withChances = mode === "chances";
  const rows = withChances ? window.cfRankList.chanceOrder(ranked, chanceOf) : ranked;
  const noEstimates = withChances && ranked.length > 0 && !rows.some((r) => r.chance != null && r.app.stage !== "admitted");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.cfRankList.copyText(rows));
      setCopied("Copied");
    } catch (e) {
      setCopied("Couldn’t copy");
    }
    setTimeout(() => setCopied(""), 1800);
  };
  return (
    <div className="cf-page">
      <nav className="cf-list-switch" aria-label="List">
        {window.cfNav.LIST_SWITCH.map((s) => <a key={s.id} href={s.href} aria-current={s.id === "list" ? "page" : undefined}>{s.label}</a>)}
      </nav>
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Ranked list</h1>
          <p className="cf-page-lede">Your schools, ordered by the average of five rankings.</p>
          <details className="cf-rank-how">
            <summary>How the order is set</summary>
            <p className="cf-page-lede">U.S. News, Forbes, WSJ, your own <a href="/rankings">career ranking</a> (My path, with the majors you picked there) and the <a href="/rankings?view=kickstart">Kickstart ranking</a> (how well a college launches careers) count equally. Where a college reports Kickstart results by school, the school holding your saved major counts. Liberal arts, career and Kickstart ranks count at the national rank of the same standing, and a list a school isn’t on is left out. <a href="/rankings/methodology">Full methodology</a></p>
          </details>
        </div>
        {rows.length ? <div className="cf-row-actions">
          <Button size="sm" variant="secondary" onClick={copy}>{copied || "Copy colleges"}</Button>
        </div> : null}
      </header>
      {tracker.apps.length ? (
        <div className="cf-rank-modes" role="group" aria-label="Order the list by">
          {RANK_MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} className={"cf-filter-pill cf-press" + (mode === m.id ? " is-active" : "")} onClick={() => pickMode(m.id)}>{m.label}</button>
          ))}
          {withChances ? <span className="cf-rank-modes__note">{noEstimates
            ? <>No chance estimates yet. Run them on <a href="#progress">Progress</a>.</>
            : "Average rank ÷ your chance: a #10 school at 50% sits level with a #20 at 100%."}</span> : null}
        </div>
      ) : null}
      {error ? <p role="alert" className="cf-help" style={{ color: "var(--error)" }}>Couldn’t load the rankings. Reload the page to try again.</p> : null}
      {!tracker.apps.length ? <div className="cf-empty">Add schools on <a href="#shortlist">Your shortlist</a> and they’ll show up here, ranked.</div> : null}
      {schools && rows.length ? (
        <ol className="cf-apps-list cf-rank-list">
          {rows.map((r, i) => {
            const admitted = r.app.stage === "admitted";
            return (
            <li key={r.app.id} className={"cf-rank-row" + (admitted ? " is-admitted" : "")}>
              <span className="cf-rank-row__pos">{r.avg == null || (withChances && r.group > 1) ? "" : i + 1}</span>
              <SchoolMark name={r.app.name} logo={r.app.logo} />
              <span className="cf-rank-row__name"><span className="cf-rank-row__label">{r.app.name}</span>{admitted ? <span className="cf-rank-row__tag">{r.app.status === "committed" ? "Committed" : "Admitted"}</span> : null}</span>
              <span className="cf-rank-row__src" title={window.cfRankList.rankSummary(r.ranks).title}>{r.avg == null ? "Not ranked" : (withChances ? `Avg ${r.avg.toFixed(1)} · ` : "") + window.cfRankList.rankSummary(r.ranks).text}</span>
              {withChances
                ? <span className="cf-rank-row__avg" title={r.chance == null ? "No chance estimate" : admitted ? "Admitted" : "Estimated chance (from Progress)"}>{r.chance == null ? "—" : `${r.chance}%`}</span>
                : <span className="cf-rank-row__avg" title="Weighted average rank">{r.avg == null ? "—" : r.avg.toFixed(1)}</span>}
              <span className="cf-rank-row__essay">{collegeOf(r.app) ? <window.EssaySchoolToggle data={data} school={collegeOf(r.app)} onWorkspaceChange={onWorkspaceChange} /> : null}</span>
            </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
window.RankList = RankList;
