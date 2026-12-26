// The List tab: every application in one compact list, best average rank first.

function useRankingSchools() {
  const [state, setState] = React.useState({ schools: null, official: [], extra: null, career: null, weights: null, error: false });
  React.useEffect(() => {
    let live = true;
    const load = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    // The official lists only fill in schools the career file doesn't cover, so the list still shows without them.
    const official = load("/data/official-rankings.json").catch(() => null);
    Promise.all([load("/data/career-ranking.json"), official])
      .then(([j, o]) => {
        if (live) setState((s) => ({ ...s, schools: Array.isArray(j.schools) ? j.schools : [], official: o ? window.cfRankList.officialSchools(o) : [], extra: (o && o.extra) || null, error: false }));
      })
      .catch(() => { if (live) setState((s) => ({ ...s, schools: null, official: [], extra: null, error: true })); });
    // The student's own career ranking (My path, with the majors and weights saved on the Career rankings page)
    // joins the average when it arrives; until then, or without it, the list averages U.S. News and Forbes.
    // The weights the student set for the three come with it.
    fetch("/api/rankings/path", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live && j && Array.isArray(j.ranks)) setState((s) => ({ ...s, career: j.ranks, weights: j.weights || null })); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  return state;
}
// Scattergrams orders its charts by the same ranking.
window.cfUseRankingSchools = useRankingSchools;

const RANK_MODE_KEY = "cf.rankListMode";
const RANK_MODES = [{ id: "rank", label: "By rank" }, { id: "chances", label: "Rank + chances" }];

const LIST_WEIGHTS = [{ key: "usn", label: "U.S. News" }, { key: "forbes", label: "Forbes" }, { key: "career", label: "Career ranking", short: "Career" }];
const EQUAL_WEIGHTS = { usn: 50, forbes: 50, career: 50 };
const WEIGHT_SAVE_MS = 600;

/**
 * Saves the weights on the workspace a moment after the last change, one save at a time in edit order;
 * a pending one goes out when the page or tab is left. Returns [save, failed].
 */
function useWeightSaver() {
  const pending = React.useRef(null);
  const timer = React.useRef(null);
  const chain = React.useRef(Promise.resolve());
  const [failed, setFailed] = React.useState(false);
  const flush = React.useCallback(() => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    const body = JSON.stringify({ listWeights: pending.current });
    pending.current = null;
    chain.current = chain.current
      .then(() => fetch("/api/rankings/me", { method: "PUT", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body }))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setFailed(!(j && j.saved)))
      .catch(() => setFailed(true));
  }, []);
  React.useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [flush]);
  const save = React.useCallback((w) => {
    pending.current = w;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, WEIGHT_SAVE_MS);
  }, [flush]);
  return [save, failed];
}

/** The sliders for how much each ranking counts. The last one above 0 can't go to 0. */
function RankWeights({ weights, onChange, failed }) {
  const total = LIST_WEIGHTS.reduce((sum, w) => sum + weights[w.key], 0);
  const share = (key) => `${Math.round((100 * weights[key]) / total)}%`;
  const equal = LIST_WEIGHTS.every((w) => weights[w.key] === weights.usn);
  const set = (key, value) => {
    const next = { ...weights, [key]: value };
    if (LIST_WEIGHTS.some((w) => next[w.key] > 0)) onChange(next);
  };
  return (
    <details className="cf-rank-weights">
      <summary>Weights <span className="cf-rank-weights__sum">{equal ? "All equal" : LIST_WEIGHTS.map((w) => `${w.short || w.label} ${share(w.key)}`).join(" \u00b7 ")}</span></summary>
      <div className="cf-rank-weights__grid">
        {LIST_WEIGHTS.map((w) => (
          <label key={w.key} className="cf-rank-weight">
            <span>{w.label}</span>
            <output>{share(w.key)}</output>
            <input type="range" min={0} max={100} step={5} value={weights[w.key]} aria-valuetext={share(w.key)} onChange={(e) => set(w.key, Number(e.target.value))} />
          </label>
        ))}
      </div>
      <p className="cf-rank-weights__foot">
        <span>At 0 a ranking is left out.</span>
        {equal ? null : <button type="button" className="cf-link-btn" onClick={() => onChange({ ...EQUAL_WEIGHTS })}>Reset to equal</button>}
        {failed ? <span role="alert" style={{ color: "var(--error)" }}>Couldn’t save your weights. Change one to try again.</span> : null}
      </p>
    </details>
  );
}

function RankList({ tracker, data, onWorkspaceChange }) {
  const { SchoolMark } = window.cfApp;
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const { schools, official, extra, career, weights: savedWeights, error } = useRankingSchools();
  const [editedWeights, setEditedWeights] = React.useState(null);
  const [saveWeights, saveFailed] = useWeightSaver();
  const weights = editedWeights || savedWeights;
  const changeWeights = (w) => { setEditedWeights(w); saveWeights(w); };
  const [copied, setCopied] = React.useState("");
  const [mode, setMode] = React.useState(() => { try { return localStorage.getItem(RANK_MODE_KEY) === "chances" ? "chances" : "rank"; } catch (e) { return "rank"; } });
  const pickMode = (m) => { setMode(m); try { localStorage.setItem(RANK_MODE_KEY, m); } catch (e) { /* private mode: lasts this visit */ } };
  const collegeOf = (app) => (app.slug && (data.colleges || []).find((c) => c.slug === app.slug)) || null;
  const ranked = schools ? window.cfRankList.rankList(tracker.apps, schools, official, extra, career, null, weights) : [];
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
          <p className="cf-page-lede">Your schools, ordered by the average of three rankings. You choose how much each one counts.</p>
          <details className="cf-rank-how">
            <summary>How the order is set</summary>
            <p className="cf-page-lede">U.S. News, Forbes and your own <a href="/rankings">career ranking</a> (My path, with the majors you picked there) count equally unless you change their weights. Liberal arts and career ranks count at the national rank of the same standing, and a list a school isn’t on is left out. <a href="/rankings/methodology">Full methodology</a></p>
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
      {tracker.apps.length && schools && weights ? <RankWeights weights={weights} onChange={changeWeights} failed={saveFailed} /> : null}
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
